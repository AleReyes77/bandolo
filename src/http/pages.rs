//! Páginas del sitio.

use askama::Template;
use axum::{
    extract::{Path, State},
    http::{HeaderMap, HeaderName, StatusCode, Uri, header},
    response::{Html, IntoResponse, Redirect, Response},
};

use super::{
    AppState,
    error::{AppError, PageError, for_path},
    ics,
    security::is_same_site,
    view::{self, ADDRESS, Arrival, PHONE, ReservationView, Shell, filters},
};
use crate::{
    domain::{DISHES, Dish, Menu, Status, TABLES, calendar, room},
    store::Reservation,
};

type Page = Result<Html<String>, PageError>;

/// La carga solo va en la primera página: una caché no debe confundir las dos versiones.
type PublicPage = Result<([(HeaderName, &'static str); 1], Html<String>), PageError>;
const VARY: [(HeaderName, &str); 1] = [(header::VARY, "sec-fetch-site")];

#[derive(Template)]
#[template(path = "home.html")]
struct HomePage {
    shell: Shell,
    dishes: &'static [Dish],
    menus: [Menu; 3],
    tables: usize,
    seats: u32,
    max_party: u8,
    prices: String,
    address: &'static str,
    phone: &'static str,
}

pub async fn home(State(state): State<AppState>, arrival: Arrival) -> PublicPage {
    let page = HomePage {
        shell: Shell::new(
            &state,
            "inicio",
            "/",
            "La Casa del Mattarello, pasta de Abruzzo extendida a mano",
            "Restaurante de pasta en Elice, Abruzzo. La masa se abre con rodillo y se pide por metros: 3, 7 o 12.",
        )
        .arriving(arrival),
        dishes: &DISHES,
        menus: Menu::ALL,
        tables: TABLES.len(),
        seats: room::seats(),
        max_party: room::MAX_PARTY,
        prices: view::embed_json(&view::menu_prices())?,
        address: ADDRESS,
        phone: PHONE,
    };
    Ok((VARY, Html(page.render()?)))
}

#[derive(Template)]
#[template(path = "menu.html")]
struct MenuPage {
    shell: Shell,
    dishes: &'static [Dish],
    menus: [Menu; 3],
    address: &'static str,
    phone: &'static str,
}

pub async fn menu(State(state): State<AppState>, arrival: Arrival) -> PublicPage {
    let page = MenuPage {
        shell: Shell::new(
            &state,
            "carta",
            "/carta",
            "La carta, por metros | La Casa del Mattarello",
            "Los doce platos de la casa, con sus vinos, alérgenos y precios.",
        )
        .arriving(arrival),
        dishes: &DISHES,
        menus: Menu::ALL,
        address: ADDRESS,
        phone: PHONE,
    };
    Ok((VARY, Html(page.render()?)))
}

#[derive(Template)]
#[template(path = "privacy.html")]
struct PrivacyPage {
    shell: Shell,
    address: &'static str,
    phone: &'static str,
}

pub async fn privacy(State(state): State<AppState>, arrival: Arrival) -> PublicPage {
    let shell =
        Shell::new(&state, "texto", "/privacidad", "Privacidad | La Casa del Mattarello", "Qué datos guardamos.")
            .arriving(arrival);
    Ok((VARY, Html(PrivacyPage { shell, address: ADDRESS, phone: PHONE }.render()?)))
}

#[derive(Template)]
#[template(path = "reservation.html")]
struct ReservationPage {
    shell: Shell,
    reservation: ReservationView,
    can_cancel: bool,
    address: &'static str,
    phone: &'static str,
}

/// Solo se cancela lo que está confirmado y todavía no empieza.
fn can_cancel(reservation: &Reservation) -> bool {
    let booking = &reservation.booking;
    let now = calendar::now();
    let started = booking.date < now.date()
        || (booking.date == now.date() && i32::from(booking.start.index()) * 30 <= i32::from(now.hour()) * 60);
    reservation.status == Status::Confirmada && !started
}

pub async fn reservation(State(state): State<AppState>, Path(code): Path<String>) -> Page {
    let saved = state.store.reservation(&code).await?;
    let title = if saved.status == Status::Cancelada { "Reserva cancelada" } else { "Tu reserva" };
    let page = ReservationPage {
        shell: Shell::new(&state, "reserva", "/", &format!("{title} | La Casa del Mattarello"), "Tu mesa.").private(),
        can_cancel: can_cancel(&saved),
        reservation: saved.into(),
        address: ADDRESS,
        phone: PHONE,
    };
    Ok(Html(page.render()?))
}

pub async fn calendar_file(State(state): State<AppState>, Path(code): Path<String>) -> Result<Response, PageError> {
    let saved = state.store.reservation(&code).await?;
    let url = format!("{}/reserva/{}", state.config.base_url, saved.code);
    let file = ics::event(&saved, &url).ok_or_else(|| AppError::Internal(anyhow::anyhow!("fecha sin hora local")))?;
    let headers = [
        (header::CONTENT_TYPE, "text/calendar; charset=utf-8"),
        (header::CONTENT_DISPOSITION, "attachment; filename=\"mattarello.ics\""),
    ];
    Ok((headers, file).into_response())
}

pub async fn cancel(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
) -> Result<Redirect, PageError> {
    if !is_same_site(&headers, &state.config.base_url) {
        return Err(AppError::CrossSite.into());
    }
    let saved = state.store.reservation(&code).await?;
    if saved.status != Status::Cancelada {
        if !can_cancel(&saved) {
            return Err(AppError::Invalid("Esta reserva ya no se puede cancelar en línea. Llámanos.").into());
        }
        state.store.set_status(&code, Status::Cancelada).await?;
        tracing::info!(date = %saved.booking.date, "reserva cancelada por el cliente");
    }
    Ok(Redirect::to(&format!("/reserva/{}", saved.code)))
}

pub async fn not_found(uri: Uri, headers: HeaderMap) -> Response {
    for_path(uri.path(), &headers, AppError::NotFound)
}

pub async fn ready(State(state): State<AppState>) -> Result<&'static str, AppError> {
    state.store.ping().await?;
    Ok("ok")
}

pub async fn robots(State(state): State<AppState>) -> String {
    let base = &state.config.base_url;
    format!("User-agent: *\nDisallow: /admin\nDisallow: /reserva/\nDisallow: /api/\n\nSitemap: {base}/sitemap.xml\n")
}

pub async fn sitemap(State(state): State<AppState>) -> impl IntoResponse {
    let base = &state.config.base_url;
    let urls = ["/", "/carta", "/privacidad"].map(|path| format!("<url><loc>{base}{path}</loc></url>")).concat();
    let xml = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?><urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">{urls}</urlset>"
    );
    (StatusCode::OK, [(header::CONTENT_TYPE, "application/xml")], xml)
}
