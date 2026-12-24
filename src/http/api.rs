//! API que usa el formulario de reserva.

use axum::{
    Json,
    extract::{
        Query, State,
        rejection::{JsonRejection, QueryRejection},
    },
    http::{HeaderMap, StatusCode},
};
use jiff::{ToSpan, civil::Date};
use serde::{Deserialize, Serialize};

use super::{
    AppState,
    error::AppError,
    security::is_same_site,
    view::{self, Day, Hour},
};
use crate::domain::{
    BookingRequest, Menu,
    booking::WaitRequest,
    calendar::{self, HORIZON_DAYS},
    room::{MAX_PARTY, Taken},
};

#[derive(Deserialize)]
pub struct CalendarQuery {
    party: u8,
    menu: Menu,
}

fn check_party(party: u8) -> Result<u8, AppError> {
    if (1..=MAX_PARTY).contains(&party) {
        Ok(party)
    } else {
        Err(AppError::Invalid("Las mesas son de 1 a 8 personas."))
    }
}

/// Estado de cada día reservable para un grupo y un menú.
pub async fn calendar(
    State(state): State<AppState>,
    query: Result<Query<CalendarQuery>, QueryRejection>,
) -> Result<Json<Vec<Day>>, AppError> {
    let Query(CalendarQuery { party, menu }) = query?;
    let party = check_party(party)?;
    let now = calendar::now();
    let today = now.date();
    let last = today.saturating_add(i64::try_from(HORIZON_DAYS).unwrap_or(0).days());
    let (taken, closed) =
        tokio::try_join!(state.store.taken_between(today, last), state.store.closed_between(today, last))?;
    let nothing = Taken::new();
    let days = calendar::bookable_days(&now)
        .map(|date| {
            if closed.contains(&date) {
                return view::closed_day(date);
            }
            view::day(date, party, menu, taken.get(&date).unwrap_or(&nothing), &now)
        })
        .collect();
    Ok(Json(days))
}

#[derive(Deserialize)]
pub struct HoursQuery {
    date: Date,
    party: u8,
    menu: Menu,
}

/// Horas de llegada de un día y cuántas mesas quedan en cada una.
pub async fn hours(
    State(state): State<AppState>,
    query: Result<Query<HoursQuery>, QueryRejection>,
) -> Result<Json<Vec<Hour>>, AppError> {
    let Query(HoursQuery { date, party, menu }) = query?;
    let party = check_party(party)?;
    if state.store.closure_on(date).await?.is_some() {
        return Ok(Json(Vec::new()));
    }
    let taken = state.store.taken_between(date, date).await?.remove(&date).unwrap_or_default();
    Ok(Json(view::hours(date, party, menu, &taken, &calendar::now())))
}

#[derive(Serialize)]
pub struct Booked {
    code: String,
    url: String,
}

const MAX_KEY: usize = 64;

/// Guarda la reserva. La cabecera `Idempotency-Key` evita que un reintento
/// ocupe dos mesas.
pub async fn book(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Json<BookingRequest>, JsonRejection>,
) -> Result<(StatusCode, Json<Booked>), AppError> {
    if !is_same_site(&headers, &state.config.base_url) {
        return Err(AppError::CrossSite);
    }
    let key = headers
        .get("idempotency-key")
        .and_then(|key| key.to_str().ok())
        .filter(|key| (16..=MAX_KEY).contains(&key.len()))
        .ok_or(AppError::Invalid("Falta la clave del envío. Recarga la página."))?
        .to_owned();
    let Json(request) = body?;
    let booking = request.review(&calendar::now())?;
    let saved = state.store.book(&booking, &key).await?;
    tracing::info!(date = %booking.date, party = booking.party, menu = booking.menu.slug(), "reserva guardada");
    let url = format!("/reserva/{}", saved.code);
    Ok((StatusCode::CREATED, Json(Booked { code: saved.code, url })))
}

pub async fn join_waitlist(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Result<Json<WaitRequest>, JsonRejection>,
) -> Result<StatusCode, AppError> {
    if !is_same_site(&headers, &state.config.base_url) {
        return Err(AppError::CrossSite);
    }
    let Json(request) = body?;
    let waiting = request.review(&calendar::now())?;
    state.store.join_waitlist(&waiting).await?;
    Ok(StatusCode::NO_CONTENT)
}
