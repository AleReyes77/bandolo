//! Panel privado del día, con autenticación básica sobre HTTPS.

use askama::Template;
use axum::{
    Form,
    extract::{Path, Query, Request, State, rejection::QueryRejection},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    middleware::Next,
    response::{Html, IntoResponse, Redirect, Response},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use jiff::{ToSpan, civil::Date};
use serde::Deserialize;
use subtle::ConstantTimeEq;

use super::{
    AppState,
    error::{AppError, PageError},
    security::is_same_site,
    view::{ReservationView, euros, people},
};
use crate::{
    domain::{Service, Status, calendar, room},
    store::{Reservation, WaitingEntry},
};

const USER: &str = "admin";

pub async fn require_password(State(state): State<AppState>, request: Request, next: Next) -> Response {
    if is_admin(request.headers(), &state.config.admin_password) {
        return next.run(request).await;
    }
    let challenge = HeaderValue::from_static("Basic realm=\"La Casa del Mattarello\", charset=\"UTF-8\"");
    (StatusCode::UNAUTHORIZED, [(header::WWW_AUTHENTICATE, challenge)], "Acceso restringido.").into_response()
}

fn is_admin(headers: &HeaderMap, password: &str) -> bool {
    let given = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Basic "))
        .and_then(|encoded| STANDARD.decode(encoded).ok())
        .unwrap_or_default();
    // Comparación de tiempo constante: no revela cuántos caracteres acertó.
    given.ct_eq(format!("{USER}:{password}").as_bytes()).into()
}

struct Shift {
    label: &'static str,
    guests: u32,
    seats: u32,
    revenue: String,
    reservations: Vec<ReservationView>,
}

impl Shift {
    fn new(service: Service, all: &[Reservation]) -> Option<Self> {
        let mine: Vec<_> = all.iter().filter(|saved| Service::of(saved.booking.start) == service).collect();
        if mine.is_empty() {
            return None;
        }
        let active = || mine.iter().filter(|saved| saved.status.holds_table());
        Some(Self {
            label: service.label(),
            guests: active().map(|saved| u32::from(saved.booking.party)).sum(),
            seats: room::seats(),
            revenue: euros(active().map(|saved| saved.total_cents).sum()),
            reservations: mine.into_iter().cloned().map(ReservationView::from).collect(),
        })
    }
}

struct Waiting {
    entry: WaitingEntry,
    people: String,
}

#[derive(Template)]
#[template(path = "admin.html")]
struct AdminPage {
    css: String,
    date: Date,
    title: String,
    previous: Date,
    next: Date,
    today: Date,
    open: bool,
    shifts: Vec<Shift>,
    waiting: Vec<Waiting>,
    statuses: [Status; 4],
}

#[derive(Deserialize)]
pub struct DayQuery {
    fecha: Option<Date>,
}

pub async fn day(
    State(state): State<AppState>,
    query: Result<Query<DayQuery>, QueryRejection>,
) -> Result<Html<String>, PageError> {
    let today = calendar::now().date();
    let date = query?.0.fecha.unwrap_or(today);
    let (reservations, waiting) = tokio::try_join!(state.store.reservations_on(date), state.store.waitlist_on(date))?;
    let page = AdminPage {
        css: state.assets.url("app.css"),
        title: calendar::long_date(date),
        previous: date.saturating_sub(1.day()),
        next: date.saturating_add(1.day()),
        today,
        open: calendar::is_open(date),
        shifts: [Service::Comida, Service::Cena].into_iter().filter_map(|it| Shift::new(it, &reservations)).collect(),
        waiting: waiting.into_iter().map(|entry| Waiting { people: people(entry.party), entry }).collect(),
        statuses: Status::ALL,
        date,
    };
    Ok(Html(page.render()?))
}

#[derive(Deserialize)]
pub struct StatusForm {
    status: Status,
}

pub async fn set_status(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Form(form): Form<StatusForm>,
) -> Result<Redirect, PageError> {
    if !is_same_site(&headers, &state.config.base_url) {
        return Err(AppError::CrossSite.into());
    }
    let saved = state.store.set_status(&code, form.status).await.map_err(|error| match error {
        crate::store::StoreError::Full => AppError::Invalid("Esa mesa ya se dio a otra reserva."),
        other => other.into(),
    })?;
    Ok(Redirect::to(&format!("/admin?fecha={}", saved.booking.date)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_exact_credentials_open_the_panel() {
        let with = |credentials: &str| {
            let mut headers = HeaderMap::new();
            let value = format!("Basic {}", STANDARD.encode(credentials));
            headers.insert(header::AUTHORIZATION, value.parse().expect("cabecera"));
            headers
        };
        assert!(is_admin(&with("admin:clave-de-prueba"), "clave-de-prueba"));
        assert!(!is_admin(&with("admin:clave-de-prueb"), "clave-de-prueba"));
        assert!(!is_admin(&with("otra:clave-de-prueba"), "clave-de-prueba"));
        assert!(!is_admin(&HeaderMap::new(), "clave-de-prueba"));
    }
}
