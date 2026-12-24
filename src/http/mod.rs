//! Rutas, capas y estado compartido del servidor.

mod admin;
mod api;
mod assets;
mod error;
mod ics;
mod limit;
mod pages;
mod records;
mod security;
mod view;

use std::{sync::Arc, time::Duration};

use axum::{
    Router,
    extract::DefaultBodyLimit,
    http::{HeaderName, HeaderValue, Request, StatusCode, header},
    middleware,
    routing::{get, post},
};
use tower::ServiceBuilder;
use tower_http::{
    catch_panic::CatchPanicLayer,
    compression::CompressionLayer,
    request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer},
    services::ServeDir,
    set_header::SetResponseHeaderLayer,
    timeout::TimeoutLayer,
    trace::TraceLayer,
};

use crate::{
    config::{AppEnv, Config},
    store::Store,
};
use assets::Assets;
use limit::RateLimit;

const BODY_LIMIT: usize = 16 * 1024;
const REQUEST_ID: HeaderName = HeaderName::from_static("x-request-id");

#[derive(Clone)]
pub struct AppState {
    config: Arc<Config>,
    store: Store,
    assets: Arc<Assets>,
}

/// Arma la aplicación completa. Las pruebas usan esta misma función.
pub fn app(config: Config, store: Store) -> anyhow::Result<Router> {
    let development = config.env == AppEnv::Development;
    let state = AppState {
        assets: Arc::new(Assets::load(&config.root.join("dist"), development)?),
        config: Arc::new(config),
        store,
    };
    let config = &state.config;

    // Mirar horas ocurre en cada cambio del formulario; reservar, una vez.
    let read_limit = RateLimit::per_minute(240, 60, config.trust_proxy);
    let write_limit = RateLimit::per_minute(12, 6, config.trust_proxy);
    // El código abre la reserva: este límite impide probar códigos al azar.
    let private_limit = RateLimit::per_minute(40, 20, config.trust_proxy);
    let admin_limit = RateLimit::per_minute(60, 20, config.trust_proxy);

    let writes = Router::new()
        .route("/api/reservas", post(api::book))
        .route("/api/espera", post(api::join_waitlist))
        .route_layer(middleware::from_fn_with_state(write_limit, limit::enforce));
    let reads = Router::new()
        .route("/api/calendario", get(api::calendar))
        .route("/api/horas", get(api::hours))
        .route_layer(middleware::from_fn_with_state(read_limit, limit::enforce));
    let private = Router::new()
        .route("/reserva/{code}", get(pages::reservation))
        .route("/reserva/{code}/calendario.ics", get(pages::calendar_file))
        .route("/reserva/{code}/cancelar", post(pages::cancel))
        .route_layer(middleware::from_fn(security::private))
        .route_layer(middleware::from_fn_with_state(private_limit, limit::enforce));
    let admin = Router::new()
        .route("/admin", get(admin::day))
        .route("/admin/buscar", get(records::search))
        .route("/admin/dias/{date}/cerrar", post(admin::close_day))
        .route("/admin/dias/{date}/abrir", post(admin::open_day))
        .route("/admin/espera/{id}/quitar", post(admin::leave_waitlist))
        .route("/admin/reservas/{code}", get(records::show))
        .route("/admin/reservas/{code}/estado", post(admin::set_status))
        .route("/admin/reservas/{code}/datos", post(records::correct))
        .route("/admin/reservas/{code}/borrar", post(records::erase))
        .route_layer(middleware::from_fn_with_state(state.clone(), security::own_writes))
        .route_layer(middleware::from_fn_with_state(state.clone(), admin::require_password))
        .route_layer(middleware::from_fn(security::private))
        .route_layer(middleware::from_fn_with_state(admin_limit, limit::enforce));
    let site = Router::new()
        .route("/", get(pages::home))
        .route("/carta", get(pages::menu))
        .route("/privacidad", get(pages::privacy))
        .route("/robots.txt", get(pages::robots))
        .route("/sitemap.xml", get(pages::sitemap))
        .route("/health/live", get(|| async { "ok" }))
        .route("/health/ready", get(pages::ready));

    let static_cache = if development { "no-cache" } else { "public, max-age=86400" };
    let router = Router::new()
        .merge(site)
        .merge(reads)
        .merge(writes)
        .merge(private)
        .merge(admin)
        .fallback(pages::not_found)
        .layer(CompressionLayer::new())
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        // `dist/` lleva la huella en el nombre: puede guardarse para siempre.
        .nest_service("/build", files(&config.root.join("dist"), "public, max-age=31536000, immutable"))
        .nest_service("/static", files(&config.root.join("static"), static_cache))
        .layer(
            ServiceBuilder::new()
                .layer(SetRequestIdLayer::new(REQUEST_ID, MakeRequestUuid))
                .layer(TraceLayer::new_for_http().make_span_with(|request: &Request<_>| {
                    let id = request.headers().get(&REQUEST_ID).and_then(|id| id.to_str().ok()).unwrap_or("-");
                    tracing::info_span!("http", method = %request.method(), path = public_path(request.uri().path()), id)
                }))
                .layer(PropagateRequestIdLayer::new(REQUEST_ID))
                .layer(middleware::from_fn_with_state(state.clone(), security::headers))
                .layer(CatchPanicLayer::new())
                .layer(TimeoutLayer::with_status_code(StatusCode::REQUEST_TIMEOUT, Duration::from_secs(15))),
        )
        .with_state(state);
    Ok(router)
}

/// La ruta que va al registro. El código de una reserva da acceso a ella, así
/// que no se escribe; la consulta tampoco.
fn public_path(path: &str) -> &str {
    [("/reserva/", "/reserva/…"), ("/admin/reservas/", "/admin/reservas/…")]
        .into_iter()
        .find_map(|(prefix, public)| path.starts_with(prefix).then_some(public))
        .unwrap_or(path)
}

type Files = tower_http::set_header::SetResponseHeader<ServeDir, HeaderValue>;

fn files(folder: &std::path::Path, cache: &'static str) -> Files {
    use tower::Layer;
    let serve = ServeDir::new(folder).precompressed_br().precompressed_gzip().append_index_html_on_directories(false);
    SetResponseHeaderLayer::if_not_present(header::CACHE_CONTROL, HeaderValue::from_static(cache)).layer(serve)
}

#[cfg(test)]
mod tests {
    use super::public_path;

    #[test]
    fn booking_codes_stay_out_of_the_log() {
        assert_eq!(public_path("/reserva/ABCD2345/cancelar"), "/reserva/…");
        assert_eq!(public_path("/admin/reservas/ABCD2345/estado"), "/admin/reservas/…");
        assert_eq!(public_path("/carta"), "/carta");
    }
}
