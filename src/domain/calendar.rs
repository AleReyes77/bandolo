//! Horario del restaurante, siempre en la hora de Italia.

use std::{fmt, str::FromStr};

use jiff::{
    Timestamp, ToSpan, Zoned,
    civil::{Date, Weekday},
    tz::TimeZone,
};
use serde::Serialize;

use super::menu::Menu;

pub const TIME_ZONE: &str = "Europe/Rome";
/// Días que se pueden reservar, contando hoy.
pub const HORIZON_DAYS: usize = 42;
/// Antelación mínima, en minutos.
const NOTICE_MINUTES: i32 = 120;

/// Media hora del día, contada desde la medianoche. Pasa de 47 cuando la cena
/// termina después de las doce.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Block(u8);

impl Block {
    const fn at(hour: u8, minute: u8) -> Self {
        Self(hour * 2 + minute / 30)
    }

    pub const fn index(self) -> u8 {
        self.0
    }

    pub const fn from_index(index: u8) -> Self {
        Self(index)
    }

    pub fn span(self, blocks: u8) -> impl Iterator<Item = Self> {
        (self.0..self.0 + blocks).map(Self)
    }

    pub fn minutes(self) -> i32 {
        i32::from(self.0) * 30
    }
}

impl fmt::Display for Block {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{:02}:{:02}", self.0 / 2 % 24, self.0 % 2 * 30)
    }
}

impl FromStr for Block {
    type Err = ();

    fn from_str(text: &str) -> Result<Self, Self::Err> {
        let (hour, minute) = text.split_once(':').ok_or(())?;
        match (hour.parse::<u8>(), minute) {
            (Ok(hour @ 0..24), "00") => Ok(Self::at(hour, 0)),
            (Ok(hour @ 0..24), "30") => Ok(Self::at(hour, 30)),
            _ => Err(()),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Service {
    Comida,
    Cena,
}

impl Service {
    pub const fn label(self) -> &'static str {
        match self {
            Self::Comida => "Comida",
            Self::Cena => "Cena",
        }
    }

    pub const fn of(block: Block) -> Self {
        if block.0 < Block::at(17, 0).0 { Self::Comida } else { Self::Cena }
    }

    /// Primera llegada, última llegada y hora a la que cierra la sala.
    const fn hours(self) -> (Block, Block, Block) {
        match self {
            Self::Comida => (Block::at(12, 30), Block::at(14, 0), Block::at(17, 30)),
            Self::Cena => (Block::at(19, 0), Block::at(21, 30), Block(48)),
        }
    }

    /// Horas de llegada que dejan tiempo para terminar el menú.
    fn arrivals(self, menu: Menu) -> impl Iterator<Item = Block> {
        let (first, last, close) = self.hours();
        (first.0..=last.0).filter(move |start| start + menu.blocks() <= close.0).map(Block)
    }
}

/// Servicios de un día. Vacío si está cerrado.
fn services(date: Date) -> &'static [Service] {
    if is_holiday(date) {
        return &[];
    }
    match date.weekday() {
        Weekday::Monday => &[],
        Weekday::Saturday | Weekday::Sunday => &[Service::Comida, Service::Cena],
        _ => &[Service::Cena],
    }
}

fn is_holiday(date: Date) -> bool {
    matches!((date.month(), date.day()), (1, 1) | (8, 15) | (12, 24..=26))
}

pub fn is_open(date: Date) -> bool {
    !services(date).is_empty()
}

pub const CLOSED_TODAY: &str = "Hoy cerramos";

/// Lo que se sirve ese día, para el encabezado: «Hoy, cena de 19:00 a 21:30».
pub fn today_line(date: Date) -> String {
    let hours = |service: &Service| {
        let (first, last, _) = service.hours();
        format!("{} de {first} a {last}", service.label().to_lowercase())
    };
    match services(date) {
        [] => CLOSED_TODAY.to_owned(),
        open => format!("Hoy, {}", open.iter().map(hours).collect::<Vec<_>>().join(" y ")),
    }
}

pub fn now() -> Zoned {
    // La zona viene incluida en el programa: solo faltaría si se compila sin ella.
    let zone = TimeZone::get(TIME_ZONE).unwrap_or(TimeZone::UTC);
    Timestamp::now().to_zoned(zone)
}

/// Días que se ofrecen, desde hoy.
pub fn bookable_days(now: &Zoned) -> impl Iterator<Item = Date> {
    now.date().series(1.day()).take(HORIZON_DAYS)
}

/// Horas de llegada que todavía se pueden pedir ese día.
pub fn arrivals(date: Date, menu: Menu, now: &Zoned) -> Vec<Block> {
    if !bookable_days(now).any(|day| day == date) {
        return Vec::new();
    }
    let earliest =
        if date == now.date() { i32::from(now.hour()) * 60 + i32::from(now.minute()) + NOTICE_MINUTES } else { 0 };
    services(date)
        .iter()
        .flat_map(|service| service.arrivals(menu))
        .filter(|block| block.minutes() >= earliest)
        .collect()
}

const WEEKDAYS: [&str; 7] = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const MONTHS: [&str; 12] = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
];

pub fn weekday_name(date: Date) -> &'static str {
    WEEKDAYS[date.weekday().to_monday_zero_offset().unsigned_abs() as usize]
}

/// «viernes 26 de diciembre».
pub fn long_date(date: Date) -> String {
    let month = MONTHS[usize::from(date.month().unsigned_abs()) - 1];
    format!("{} {} de {month}", weekday_name(date), date.day())
}

#[cfg(test)]
mod tests {
    use jiff::civil::date;

    use super::*;

    fn at(text: &str) -> Zoned {
        format!("{text}[{TIME_ZONE}]").parse().expect("fecha con zona")
    }

    fn times(date: Date, menu: Menu, now: &Zoned) -> Vec<String> {
        arrivals(date, menu, now).iter().map(ToString::to_string).collect()
    }

    #[test]
    fn weekdays_have_dinner_and_weekends_also_lunch() {
        let now = at("2027-03-01T09:00");
        assert!(times(date(2027, 3, 1), Menu::Tre, &now).is_empty(), "los lunes se descansa");
        assert_eq!(times(date(2027, 3, 2), Menu::Tre, &now).first().map(String::as_str), Some("19:00"));
        assert_eq!(times(date(2027, 3, 6), Menu::Tre, &now).first().map(String::as_str), Some("12:30"));
    }

    #[test]
    fn the_header_says_what_is_served_today() {
        assert_eq!(today_line(date(2027, 3, 1)), "Hoy cerramos");
        assert_eq!(today_line(date(2027, 3, 2)), "Hoy, cena de 19:00 a 21:30");
        assert_eq!(today_line(date(2027, 3, 6)), "Hoy, comida de 12:30 a 14:00 y cena de 19:00 a 21:30");
        assert_eq!(today_line(date(2027, 12, 25)), "Hoy cerramos", "en Navidad también");
    }

    #[test]
    fn long_menus_must_start_early_enough() {
        let now = at("2027-03-01T09:00");
        let last = |menu| times(date(2027, 3, 2), menu, &now).pop();
        assert_eq!(last(Menu::Tre).as_deref(), Some("21:30"));
        assert_eq!(last(Menu::Sette).as_deref(), Some("21:30"));
        assert_eq!(last(Menu::Dodici).as_deref(), Some("20:30"));
    }

    #[test]
    fn today_needs_two_hours_of_notice() {
        let today = date(2027, 3, 2);
        assert_eq!(times(today, Menu::Tre, &at("2027-03-02T18:10")).first().map(String::as_str), Some("20:30"));
        assert!(times(today, Menu::Tre, &at("2027-03-02T20:00")).is_empty());
    }

    #[test]
    fn only_the_published_days_can_be_booked() {
        let now = at("2027-03-02T09:00");
        assert!(times(date(2027, 2, 27), Menu::Tre, &now).is_empty(), "ya pasó");
        assert!(!times(date(2027, 4, 11), Menu::Tre, &now).is_empty());
        assert!(times(date(2027, 4, 13), Menu::Tre, &now).is_empty(), "todavía no se abre");
    }

    #[test]
    fn holidays_are_closed() {
        assert!(!is_open(date(2026, 12, 25)));
        assert!(!is_open(date(2027, 8, 15)));
        assert!(is_open(date(2026, 12, 27)));
    }

    #[test]
    fn blocks_read_like_a_clock() {
        assert_eq!("20:30".parse::<Block>().map(|block| block.to_string()), Ok("20:30".into()));
        assert_eq!(Block(49).to_string(), "00:30");
        assert!(["20:15", "24:00", "8", ""].iter().all(|text| text.parse::<Block>().is_err()));
    }

    #[test]
    fn dates_are_written_in_spanish() {
        assert_eq!(long_date(date(2026, 12, 27)), "domingo 27 de diciembre");
    }
}
