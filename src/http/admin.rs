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
    view::{ReservationView, euros, people},
};
use crate::{
    domain::{Service, Status, calendar, room},
    store::{Reservation, StoreError, WaitingEntry},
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

/// Lo que necesita `panel/base.html`.
pub struct PanelShell {
    pub css: String,
    pub title: String,
    pub today: Date,
    pub query: String,
}

impl PanelShell {
    pub fn new(state: &AppState, title: &str) -> Self {
        Self {
            css: state.assets.url("app.css"),
            title: title.to_owned(),
            today: calendar::now().date(),
            query: String::new(),
        }
    }

    pub fn searching(mut self, query: String) -> Self {
        self.query = query;
        self
    }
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

/// Alguien en la lista de espera, listo para mostrarse.
pub struct Waiting {
    pub entry: WaitingEntry,
    pub people: String,
    pub day: String,
}

impl From<WaitingEntry> for Waiting {
    fn from(entry: WaitingEntry) -> Self {
        Self { people: people(entry.party), day: calendar::long_date(entry.date), entry }
    }
}

#[derive(Template)]
#[template(path = "panel/day.html")]
struct DayPage {
    shell: PanelShell,
    date: Date,
    previous: Date,
    next: Date,
    /// Si el horario de la casa abre ese día.
    open: bool,
    closable: bool,
    /// El motivo, si se cerró desde aquí.
    closure: Option<String>,
    /// Reservas que siguen en pie: si el día se cierra, hay que llamarlas.
    active: usize,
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
    let (reservations, waiting, closure) = tokio::try_join!(
        state.store.reservations_on(date),
        state.store.waitlist_on(date),
        state.store.closure_on(date)
    )?;
    let page = DayPage {
        closable: calendar::is_open(date) && date >= today,
        shell: PanelShell::new(&state, &calendar::long_date(date)),
        previous: date.saturating_sub(1.day()),
        next: date.saturating_add(1.day()),
        open: calendar::is_open(date),
        closure,
        active: reservations.iter().filter(|saved| saved.status.holds_table()).count(),
        shifts: [Service::Comida, Service::Cena].into_iter().filter_map(|it| Shift::new(it, &reservations)).collect(),
        waiting: waiting.into_iter().map(Waiting::from).collect(),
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
    Form(form): Form<StatusForm>,
) -> Result<Redirect, PageError> {
    let saved = state.store.set_status(&code, form.status).await.map_err(|error| match error {
        StoreError::Full => AppError::Invalid("Esa mesa ya se dio a otra reserva."),
        other => other.into(),
    })?;
    Ok(back_to(saved.booking.date))
}

fn back_to(date: Date) -> Redirect {
    Redirect::to(&format!("/admin?fecha={date}"))
}

#[derive(Deserialize)]
pub struct ClosureForm {
    reason: String,
}

/// Cierra un día. Las reservas que ya había no se tocan: alguien tiene que
/// llamar a esas personas, y el panel lo recuerda.
pub async fn close_day(
    State(state): State<AppState>,
    Path(date): Path<Date>,
    Form(form): Form<ClosureForm>,
) -> Result<Redirect, PageError> {
    let reason = form.reason.trim();
    if !(1..=80).contains(&reason.chars().count()) {
        return Err(AppError::Invalid("Escribe el motivo del cierre, en 80 caracteres o menos.").into());
    }
    state.store.close_day(date, reason).await?;
    tracing::info!(%date, "día cerrado desde el panel");
    Ok(back_to(date))
}

pub async fn open_day(State(state): State<AppState>, Path(date): Path<Date>) -> Result<Redirect, PageError> {
    state.store.open_day(date).await?;
    tracing::info!(%date, "día abierto desde el panel");
    Ok(back_to(date))
}

pub async fn leave_waitlist(State(state): State<AppState>, Path(id): Path<i64>) -> Result<Redirect, PageError> {
    Ok(back_to(state.store.leave_waitlist(id).await?))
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
