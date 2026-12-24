//! Una reserva y las reglas para aceptarla.

use std::str::FromStr;

use jiff::{Zoned, civil::Date};
use serde::{Deserialize, Serialize};

use super::{calendar, calendar::Block, menu::Menu, room::MAX_PARTY};

/// Lo que llega del formulario, sin revisar.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BookingRequest {
    pub party: u8,
    pub menu: Menu,
    #[serde(default)]
    pub pairing: bool,
    pub date: Date,
    #[serde(default)]
    pub time: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub phone: String,
    #[serde(default)]
    pub notes: String,
}

/// Una reserva revisada, lista para buscarle mesa.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Booking {
    pub party: u8,
    pub menu: Menu,
    pub pairing: bool,
    pub date: Date,
    pub start: Block,
    pub contact: Contact,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Contact {
    pub name: String,
    pub email: String,
    pub phone: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FieldError {
    pub field: &'static str,
    pub message: &'static str,
}

/// Todos los campos que hay que corregir, no solo el primero.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("Revisa los campos marcados.")]
pub struct Rejection(pub Vec<FieldError>);

#[derive(Default)]
struct Review(Vec<FieldError>);

impl Review {
    fn require(&mut self, valid: bool, field: &'static str, message: &'static str) {
        if !valid {
            self.0.push(FieldError { field, message });
        }
    }

    fn contact(&mut self, name: &str, email: &str, phone: &str) -> Contact {
        let contact = Contact { name: tidy(name), email: email.trim().to_lowercase(), phone: tidy(phone) };
        self.require((2..=80).contains(&contact.name.chars().count()), "name", "Escribe tu nombre.");
        self.require(is_email(&contact.email), "email", "Escribe un correo como nombre@ejemplo.com.");
        self.require(is_phone(&contact.phone), "phone", "Escribe un teléfono con su prefijo, como +39 085 000 0012.");
        contact
    }

    fn notes(&mut self, notes: &str) -> String {
        let notes = notes.trim().to_owned();
        self.require(notes.chars().count() <= 400, "notes", "Resume la nota a 400 caracteres.");
        notes
    }

    fn party(&mut self, party: u8) {
        self.require((1..=MAX_PARTY).contains(&party), "party", "Las mesas son de 1 a 8 personas.");
    }

    fn finish(self) -> Result<(), Rejection> {
        if self.0.is_empty() { Ok(()) } else { Err(Rejection(self.0)) }
    }
}

impl BookingRequest {
    pub fn review(self, now: &Zoned) -> Result<Booking, Rejection> {
        let mut review = Review::default();
        review.party(self.party);
        let start =
            self.time.parse().ok().filter(|block| calendar::arrivals(self.date, self.menu, now).contains(block));
        review.require(start.is_some(), "time", "Elige una de las horas disponibles.");
        let contact = review.contact(&self.name, &self.email, &self.phone);
        let notes = review.notes(&self.notes);
        review.finish()?;
        let start = start.ok_or_else(|| Rejection(Vec::new()))?;
        Ok(Booking {
            party: self.party,
            menu: self.menu,
            pairing: self.pairing,
            date: self.date,
            start,
            contact,
            notes,
        })
    }
}

impl Booking {
    pub const fn total_cents(&self) -> u32 {
        total_cents(self.menu, self.pairing, self.party)
    }

    /// Si ya pasó la hora de llegada. `now` va en la hora de Italia.
    pub fn has_started(&self, now: &Zoned) -> bool {
        let minute = i32::from(now.hour()) * 60 + i32::from(now.minute());
        (self.date, self.start.minutes()) <= (now.date(), minute)
    }
}

pub const fn total_cents(menu: Menu, pairing: bool, party: u8) -> u32 {
    let wine = if pairing { menu.pairing_cents() } else { 0 };
    (menu.price_cents() + wine) * party as u32
}

/// Aviso para un día completo.
#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WaitRequest {
    pub party: u8,
    pub date: Date,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub phone: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Waiting {
    pub party: u8,
    pub date: Date,
    pub contact: Contact,
}

impl WaitRequest {
    pub fn review(self, now: &Zoned) -> Result<Waiting, Rejection> {
        let mut review = Review::default();
        review.party(self.party);
        let offered = calendar::is_open(self.date) && calendar::bookable_days(now).any(|day| day == self.date);
        review.require(offered, "date", "Ese día no abrimos.");
        let contact = review.contact(&self.name, &self.email, &self.phone);
        review.finish()?;
        Ok(Waiting { party: self.party, date: self.date, contact })
    }
}

/// Datos corregidos desde el panel, cuando alguien llama para cambiarlos.
#[derive(Debug, Clone, Deserialize)]
pub struct Correction {
    pub name: String,
    pub email: String,
    pub phone: String,
    #[serde(default)]
    pub notes: String,
}

impl Correction {
    pub fn review(&self) -> Result<(Contact, String), Rejection> {
        let mut review = Review::default();
        let contact = review.contact(&self.name, &self.email, &self.phone);
        let notes = review.notes(&self.notes);
        review.finish()?;
        Ok((contact, notes))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Confirmada,
    Sentada,
    Ausente,
    Cancelada,
}

impl Status {
    pub const ALL: [Self; 4] = [Self::Confirmada, Self::Sentada, Self::Ausente, Self::Cancelada];

    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Confirmada => "confirmada",
            Self::Sentada => "sentada",
            Self::Ausente => "ausente",
            Self::Cancelada => "cancelada",
        }
    }

    pub const fn label(self) -> &'static str {
        match self {
            Self::Confirmada => "Confirmada",
            Self::Sentada => "En la mesa",
            Self::Ausente => "No vino",
            Self::Cancelada => "Cancelada",
        }
    }

    /// Una reserva cancelada o ausente devuelve su mesa.
    pub const fn holds_table(self) -> bool {
        matches!(self, Self::Confirmada | Self::Sentada)
    }
}

impl FromStr for Status {
    type Err = ();

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        Self::ALL.into_iter().find(|status| status.as_str() == text).ok_or(())
    }
}

/// Quita espacios repetidos y saltos de línea.
fn tidy(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Comprueba la forma; que exista solo se sabe al escribirle.
fn is_email(email: &str) -> bool {
    let Some((user, domain)) = email.split_once('@') else { return false };
    let clean = |part: &str| !part.is_empty() && !part.chars().any(|c| c.is_whitespace() || c.is_control() || c == '@');
    let dotted = domain.contains('.') && domain.split('.').all(|label| !label.is_empty());
    email.len() <= 254 && clean(user) && clean(domain) && dotted
}

fn is_phone(phone: &str) -> bool {
    let digits = phone.chars().filter(char::is_ascii_digit).count();
    (7..=15).contains(&digits) && phone.chars().all(|c| c.is_ascii_digit() || "+-() .".contains(c))
}

#[cfg(test)]
mod tests {
    use jiff::civil::date;

    use super::*;

    fn now() -> Zoned {
        "2027-03-01T09:00[Europe/Rome]".parse().expect("fecha")
    }

    fn request() -> BookingRequest {
        BookingRequest {
            party: 2,
            menu: Menu::Sette,
            pairing: true,
            date: date(2027, 3, 5),
            time: "20:30".into(),
            name: "  Ana   Rossi ".into(),
            email: " Ana@Ejemplo.com ".into(),
            phone: "+39 085 000 0012".into(),
            notes: String::new(),
        }
    }

    fn fields(result: Result<Booking, Rejection>) -> Vec<&'static str> {
        result.expect_err("debía rechazarse").0.into_iter().map(|error| error.field).collect()
    }

    #[test]
    fn a_valid_request_is_cleaned_and_priced() {
        let booking = request().review(&now()).expect("válida");
        assert_eq!(booking.contact.name, "Ana Rossi");
        assert_eq!(booking.contact.email, "ana@ejemplo.com");
        assert_eq!(booking.total_cents(), 2 * (96_00 + 48_00));
    }

    #[test]
    fn every_wrong_field_is_reported_at_once() {
        let wrong = BookingRequest {
            party: 0,
            time: "20:15".into(),
            name: "A".into(),
            email: "ana@".into(),
            phone: "123".into(),
            ..request()
        };
        assert_eq!(fields(wrong.review(&now())), ["party", "time", "name", "email", "phone"]);
    }

    #[test]
    fn the_hour_must_leave_time_for_the_menu() {
        let late = BookingRequest { menu: Menu::Dodici, time: "21:30".into(), ..request() };
        assert_eq!(fields(late.review(&now())), ["time"]);
        let monday = BookingRequest { date: date(2027, 3, 8), ..request() };
        assert_eq!(fields(monday.review(&now())), ["time"]);
    }

    #[test]
    fn a_visit_starts_at_its_minute() {
        let booking = request().review(&now()).expect("válida");
        let at = |time: &str| format!("2027-03-{time}[Europe/Rome]").parse::<Zoned>().expect("fecha");
        assert!(!booking.has_started(&at("05T20:29")));
        assert!(booking.has_started(&at("05T20:30")) && booking.has_started(&at("05T20:45")));
        assert!(booking.has_started(&at("06T09:00")) && !booking.has_started(&at("04T23:00")));
    }

    #[test]
    fn emails_and_phones_are_checked_by_shape() {
        assert!(["a@b.it", "nome.cognome+x@posta.example"].iter().all(|email| is_email(email)));
        assert!(["", "a", "@b.it", "a@b", "a@b..it", "a b@c.it", "a@b@c.it"].iter().all(|email| !is_email(email)));
        assert!(is_phone("(505) 8888-0000"));
        assert!(!is_phone("llámame al 88880000"));
    }

    #[test]
    fn only_active_bookings_hold_a_table() {
        let holding: Vec<_> = Status::ALL.into_iter().filter(|status| status.holds_table()).collect();
        assert_eq!(holding, [Status::Confirmada, Status::Sentada]);
    }
}
