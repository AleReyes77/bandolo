//! Datos ya preparados para plantillas y para la API.

use std::{convert::Infallible, future::ready};

use axum::{extract::FromRequestParts, http::request::Parts};
use jiff::{Zoned, civil::Date};
use serde::Serialize;

use super::{AppState, error::AppError};
use crate::{
    domain::{
        Block, Menu, Service, booking, calendar,
        room::{self, Taken},
    },
    store::Reservation,
};

pub const ADDRESS: &str = "Via del Mulino 12, 65010 Elice (Pescara)";
pub const PHONE: &str = "+39 085 000 0012";

/// Lo que necesita `base.html` en cualquier página.
pub struct Shell {
    pub css: String,
    pub js: String,
    pub title: String,
    pub description: String,
    pub url: String,
    pub image: String,
    /// Nombre de la página para el navegador: decide qué dibuja la escena.
    pub page: &'static str,
    /// Las páginas personales no deben aparecer en buscadores.
    pub indexed: bool,
    /// Quien llega de fuera ve la carga; quien ya estaba dentro, no.
    pub arrival: bool,
    /// Qué se sirve hoy y qué hora es en el restaurante.
    pub today: String,
    pub time: String,
}

/// Si la visita empieza aquí. El navegador lo declara en cada solicitud; si no
/// dice nada, la página se muestra sin carga.
pub struct Arrival(pub bool);

impl<S: Sync> FromRequestParts<S> for Arrival {
    type Rejection = Infallible;

    fn from_request_parts(parts: &mut Parts, _: &S) -> impl Future<Output = Result<Self, Self::Rejection>> {
        let site = parts.headers.get("sec-fetch-site").and_then(|site| site.to_str().ok());
        ready(Ok(Self(site.is_some_and(|site| site != "same-origin"))))
    }
}

impl Shell {
    pub async fn new(
        state: &AppState,
        page: &'static str,
        path: &str,
        title: &str,
        description: &str,
    ) -> Result<Self, AppError> {
        let base = &state.config.base_url;
        let now = calendar::now();
        let closed = state.store.closure_on(now.date()).await?.is_some();
        Ok(Self {
            css: state.assets.url("app.css"),
            js: state.assets.url("app.js"),
            title: title.to_owned(),
            description: description.to_owned(),
            url: format!("{base}{path}"),
            image: format!("{base}/static/img/compartir.webp"),
            page,
            indexed: true,
            arrival: false,
            today: if closed { calendar::CLOSED_TODAY.into() } else { calendar::today_line(now.date()) },
            time: format!("{:02}:{:02}", now.hour(), now.minute()),
        })
    }

    pub fn arriving(mut self, Arrival(arrival): Arrival) -> Self {
        self.arrival = arrival;
        self
    }

    pub fn private(mut self) -> Self {
        self.indexed = false;
        self
    }
}

/// Importe en euros, sin decimales cuando son cero: «1.152 €». El espacio no se parte.
pub fn euros(cents: u32) -> String {
    let (whole, rest) = (cents / 100, cents % 100);
    let digits = whole.to_string();
    let mut grouped = String::new();
    for (i, digit) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            grouped.push('.');
        }
        grouped.push(digit);
    }
    if rest == 0 { format!("{grouped}\u{a0}€") } else { format!("{grouped},{rest:02}\u{a0}€") }
}

pub fn people(party: u8) -> String {
    if party == 1 { "1 persona".into() } else { format!("{party} personas") }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DayState {
    Libre,
    Lleno,
    Cerrado,
}

#[derive(Debug, Serialize)]
pub struct Day {
    pub date: Date,
    pub label: String,
    pub state: DayState,
}

#[derive(Debug, Serialize)]
pub struct Hour {
    pub time: String,
    pub service: Service,
    /// Mesas que quedan a esa hora para ese grupo.
    pub tables: usize,
}

pub fn hours(date: Date, party: u8, menu: Menu, taken: &Taken, now: &Zoned) -> Vec<Hour> {
    calendar::arrivals(date, menu, now)
        .into_iter()
        .map(|start| Hour {
            time: start.to_string(),
            service: Service::of(start),
            tables: room::free_tables(taken, party, start, menu.blocks()).count(),
        })
        .collect()
}

pub fn day(date: Date, party: u8, menu: Menu, taken: &Taken, now: &Zoned) -> Day {
    let hours = hours(date, party, menu, taken, now);
    let state = match (hours.is_empty(), hours.iter().any(|hour| hour.tables > 0)) {
        (true, _) => DayState::Cerrado,
        (false, true) => DayState::Libre,
        (false, false) => DayState::Lleno,
    };
    Day { date, label: calendar::long_date(date), state }
}

/// Un día que el personal cerró desde el panel.
pub fn closed_day(date: Date) -> Day {
    Day { date, label: calendar::long_date(date), state: DayState::Cerrado }
}

/// Una reserva lista para mostrarse.
pub struct ReservationView {
    pub code: String,
    pub name: String,
    pub email: String,
    pub phone: String,
    pub notes: String,
    pub people: String,
    pub date: String,
    pub start: String,
    pub end: String,
    pub menu: Menu,
    pub pairing: bool,
    pub table: u8,
    pub spot: &'static str,
    pub total: String,
    pub status: crate::domain::Status,
}

impl From<Reservation> for ReservationView {
    fn from(saved: Reservation) -> Self {
        let booking = saved.booking;
        let end = Block::from_index(booking.start.index() + booking.menu.blocks());
        Self {
            people: people(booking.party),
            date: calendar::long_date(booking.date),
            start: booking.start.to_string(),
            end: end.to_string(),
            menu: booking.menu,
            pairing: booking.pairing,
            table: saved.table.number,
            spot: saved.table.spot,
            total: euros(saved.total_cents),
            status: saved.status,
            name: booking.contact.name,
            email: booking.contact.email,
            phone: booking.contact.phone,
            notes: booking.notes,
            code: saved.code,
        }
    }
}

/// Precios que el formulario usa para mostrar el total antes de enviar. El
/// servidor lo vuelve a calcular al guardar.
#[derive(Serialize)]
pub struct MenuPrice {
    slug: &'static str,
    metres: u8,
    price: u32,
    pairing: u32,
}

pub fn menu_prices() -> Vec<MenuPrice> {
    Menu::ALL
        .into_iter()
        .map(|menu| MenuPrice {
            slug: menu.slug(),
            metres: menu.metres(),
            price: booking::total_cents(menu, false, 1),
            pairing: menu.pairing_cents(),
        })
        .collect()
}

/// JSON apto para una etiqueta `<script>`: ningún `<` puede cerrarla.
pub fn embed_json(value: &impl Serialize) -> Result<String, AppError> {
    let json = serde_json::to_string(value).map_err(|error| AppError::Internal(error.into()))?;
    Ok(json.replace('<', "\\u003c"))
}

/// Filtros disponibles en las plantillas.
pub mod filters {
    use std::borrow::Borrow;

    #[allow(clippy::unnecessary_wraps)] // firma que exige Askama
    pub fn euros(cents: impl Borrow<u32>, _: &dyn askama::Values) -> askama::Result<String> {
        Ok(super::euros(*cents.borrow()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn money_is_written_the_european_way() {
        assert_eq!(euros(58_00), "58\u{a0}€");
        assert_eq!(euros(1_152_00), "1.152\u{a0}€");
        assert_eq!(euros(99_05), "99,05\u{a0}€");
    }

    #[test]
    fn embedded_json_cannot_close_its_script_tag() {
        let json = embed_json(&"</script><b>").expect("serializable");
        assert!(!json.contains('<'));
        assert_eq!(serde_json::from_str::<String>(&json).expect("JSON válido"), "</script><b>");
    }
}
