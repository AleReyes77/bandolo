//! Buscar, corregir y borrar los datos de una persona. Es lo que la página de
//! privacidad promete a quien llama.

use askama::Template;
use axum::{
    Form,
    extract::{Path, Query, State},
    http::StatusCode,
    response::{Html, IntoResponse, Redirect, Response},
};
use jiff::civil::Date;
use serde::Deserialize;

use super::{
    AppState,
    admin::{PanelShell, Waiting},
    error::PageError,
    view::ReservationView,
};
use crate::domain::{FieldError, Search, booking::Correction};

#[derive(Deserialize)]
pub struct SearchQuery {
    #[serde(default)]
    q: String,
}

#[derive(Template)]
#[template(path = "panel/search.html")]
struct SearchPage {
    shell: PanelShell,
    too_short: bool,
    reservations: Vec<ReservationView>,
    waiting: Vec<Waiting>,
}

pub async fn search(
    State(state): State<AppState>,
    Query(SearchQuery { q }): Query<SearchQuery>,
) -> Result<Html<String>, PageError> {
    let search = Search::new(&q);
    let (reservations, waiting) = match &search {
        Some(search) => tokio::try_join!(state.store.search(search), state.store.search_waitlist(search))?,
        None => Default::default(),
    };
    let page = SearchPage {
        shell: PanelShell::new(&state, "Buscar").searching(q),
        too_short: search.is_none(),
        reservations: reservations.into_iter().map(ReservationView::from).collect(),
        waiting: waiting.into_iter().map(Waiting::from).collect(),
    };
    Ok(Html(page.render()?))
}

#[derive(Template)]
#[template(path = "panel/record.html")]
struct RecordPage {
    shell: PanelShell,
    day: Date,
    it: ReservationView,
    /// Lo que hay en los campos: lo guardado o lo que se acaba de escribir mal.
    form: Correction,
    errors: Vec<FieldError>,
}

impl RecordPage {
    async fn load(state: &AppState, code: &str) -> Result<Self, PageError> {
        let saved = state.store.reservation(code).await?;
        let contact = saved.booking.contact.clone();
        Ok(Self {
            shell: PanelShell::new(state, &format!("Reserva de {}", contact.name)),
            day: saved.booking.date,
            form: Correction {
                name: contact.name,
                email: contact.email,
                phone: contact.phone,
                notes: saved.booking.notes.clone(),
            },
            it: saved.into(),
            errors: Vec::new(),
        })
    }
}

pub async fn show(State(state): State<AppState>, Path(code): Path<String>) -> Result<Html<String>, PageError> {
    Ok(Html(RecordPage::load(&state, &code).await?.render()?))
}

/// Si algo está mal, vuelve la misma página con lo escrito y qué corregir.
pub async fn correct(
    State(state): State<AppState>,
    Path(code): Path<String>,
    Form(form): Form<Correction>,
) -> Result<Response, PageError> {
    match form.review() {
        Ok((contact, notes)) => {
            state.store.correct(&code, &contact, &notes).await?;
            Ok(Redirect::to(&format!("/admin/reservas/{code}")).into_response())
        }
        Err(rejection) => {
            let page = RecordPage { form, errors: rejection.0, ..RecordPage::load(&state, &code).await? };
            Ok((StatusCode::UNPROCESSABLE_ENTITY, Html(page.render()?)).into_response())
        }
    }
}

pub async fn erase(State(state): State<AppState>, Path(code): Path<String>) -> Result<Redirect, PageError> {
    let day = state.store.erase(&code).await?;
    tracing::info!(date = %day, "datos de una reserva borrados a petición");
    Ok(Redirect::to(&format!("/admin?fecha={day}")))
}
