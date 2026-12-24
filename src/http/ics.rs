//! Archivo de calendario (RFC 5545) para guardar la reserva en el teléfono.

use jiff::{Timestamp, civil::Date, tz::TimeZone};

use super::view::{ADDRESS, PHONE};
use crate::{
    domain::{Block, calendar::TIME_ZONE},
    store::Reservation,
};

pub fn event(reservation: &Reservation, url: &str) -> Option<String> {
    let booking = &reservation.booking;
    let start = instant(booking.date, booking.start)?;
    let end = instant(booking.date, Block::from_index(booking.start.index() + booking.menu.blocks()))?;
    let lines = [
        "BEGIN:VCALENDAR".to_owned(),
        "VERSION:2.0".to_owned(),
        "PRODID:-//La Casa del Mattarello//Reservas//ES".to_owned(),
        "BEGIN:VEVENT".to_owned(),
        format!("UID:{}@mattarello", reservation.code),
        format!("DTSTAMP:{}", utc(Timestamp::now())),
        format!("DTSTART:{}", utc(start)),
        format!("DTEND:{}", utc(end)),
        format!("SUMMARY:{}", escape(&format!("La Casa del Mattarello: mesa para {}", booking.party))),
        format!("LOCATION:{}", escape(ADDRESS)),
        format!("DESCRIPTION:{}", escape(&format!("{} metros. Teléfono: {PHONE}", booking.menu.metres()))),
        format!("URL:{url}"),
        "END:VEVENT".to_owned(),
        "END:VCALENDAR".to_owned(),
    ];
    Some(lines.iter().map(|line| fold(line) + "\r\n").collect())
}

fn instant(date: Date, block: Block) -> Option<Timestamp> {
    let midnight = date.to_zoned(TimeZone::get(TIME_ZONE).ok()?).ok()?;
    // La hora de reloj, no «medianoche más N horas»: así aguanta el cambio de horario.
    let (days, half_hours) = (block.index() / 48, block.index() % 48);
    let hour = i8::try_from(half_hours / 2).ok()?;
    let day = midnight.checked_add(jiff::Span::new().days(i64::from(days))).ok()?;
    day.with().hour(hour).minute(if half_hours % 2 == 0 { 0 } else { 30 }).build().ok().map(|time| time.timestamp())
}

fn utc(time: Timestamp) -> String {
    time.strftime("%Y%m%dT%H%M%SZ").to_string()
}

fn escape(text: &str) -> String {
    text.replace('\\', "\\\\").replace(';', "\\;").replace(',', "\\,").replace('\n', "\\n")
}

/// Las líneas no pasan de 75 bytes; las largas siguen en la próxima con un espacio.
fn fold(line: &str) -> String {
    let mut folded = String::with_capacity(line.len() + 8);
    let mut width = 0;
    for character in line.chars() {
        if width + character.len_utf8() > 75 {
            folded.push_str("\r\n ");
            width = 1;
        }
        folded.push(character);
        width += character.len_utf8();
    }
    folded
}

#[cfg(test)]
mod tests {
    use jiff::civil::date;

    use super::*;
    use crate::domain::{Booking, Menu, Status, TABLES, booking::Contact};

    #[test]
    fn dinner_is_written_in_universal_time() {
        let reservation = Reservation {
            code: "ABCD2345".into(),
            booking: Booking {
                party: 2,
                menu: Menu::Dodici,
                pairing: false,
                date: date(2027, 7, 2),
                start: "20:30".parse().expect("hora"),
                contact: Contact { name: "Ana".into(), email: "ana@ejemplo.com".into(), phone: "+39 0850000".into() },
                notes: String::new(),
            },
            table: &TABLES[0],
            total_cents: 290_00,
            status: Status::Confirmada,
        };
        let file = event(&reservation, "http://localhost/reserva/ABCD2345").expect("evento");
        assert!(file.contains("DTSTART:20270702T183000Z\r\n"), "en verano Italia va dos horas adelante");
        assert!(file.contains("DTEND:20270702T220000Z\r\n"), "termina a medianoche");
        assert!(file.contains("LOCATION:Via del Mulino 12\\, 65010"));
        assert!(file.split("\r\n").all(|line| line.len() <= 75));
    }
}
