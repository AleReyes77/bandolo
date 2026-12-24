//! Pruebas de extremo a extremo sobre la aplicación real y una base en memoria.

use std::{net::IpAddr, path::PathBuf, sync::LazyLock};

use axum::{
    Router,
    body::Body,
    http::{Request, Response, StatusCode, header},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use http_body_util::BodyExt;
use mattarello::{
    config::{AppEnv, Config},
    http,
    store::Store,
};
use serde_json::{Value, json};
use tower::ServiceExt;

const BASE: &str = "http://localhost:5560";
const PASSWORD: &str = "clave-solo-para-pruebas";

/// Carpeta con una interfaz mínima: las pruebas no dependen de `npm run build`.
/// Se escribe una sola vez, porque las pruebas corren en paralelo.
static ROOT: LazyLock<PathBuf> = LazyLock::new(|| {
    let root = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("sitio");
    std::fs::create_dir_all(root.join("dist")).expect("carpeta de prueba");
    std::fs::create_dir_all(root.join("static")).expect("carpeta de prueba");
    std::fs::write(root.join("dist/manifest.json"), r#"{"app.js":"app-1.js","app.css":"app-1.css"}"#)
        .expect("manifiesto");
    std::fs::write(root.join("dist/app-1.js"), "0").expect("archivo");
    root
});

fn config() -> Config {
    Config {
        env: AppEnv::Development,
        host: IpAddr::from([127, 0, 0, 1]),
        port: 0,
        base_url: BASE.into(),
        database_url: String::new(),
        admin_password: PASSWORD.into(),
        admin_password_is_temporary: false,
        // Cada solicitud puede fingir otra dirección y no topar con el límite.
        trust_proxy: true,
        root: ROOT.clone(),
    }
}

async fn app() -> Router {
    let store = Store::open("sqlite::memory:").await.expect("base en memoria");
    http::app(config(), store).expect("aplicación")
}

async fn send(app: &Router, request: Request<Body>) -> Response<Body> {
    app.clone().oneshot(request).await.expect("respuesta")
}

async fn get(app: &Router, path: &str) -> Response<Body> {
    send(app, Request::get(path).body(Body::empty()).expect("solicitud")).await
}

async fn text(response: Response<Body>) -> String {
    let bytes = response.into_body().collect().await.expect("cuerpo").to_bytes();
    String::from_utf8(bytes.to_vec()).expect("texto")
}

async fn body(response: Response<Body>) -> Value {
    serde_json::from_str(&text(response).await).expect("JSON")
}

/// Envía una reserva desde una dirección propia de cada clave.
fn booking(key: &str, data: &Value) -> Request<Body> {
    let address = key.bytes().fold(7u32, |sum, byte| sum.wrapping_mul(31).wrapping_add(u32::from(byte)));
    let [_, a, b, c] = address.to_be_bytes();
    Request::post("/api/reservas")
        .header(header::CONTENT_TYPE, "application/json")
        .header("sec-fetch-site", "same-origin")
        .header("x-forwarded-for", format!("10.{a}.{b}.{c}"))
        .header("idempotency-key", format!("{key}-0000000000000000"))
        .body(Body::from(data.to_string()))
        .expect("solicitud")
}

/// El primer día abierto, dejando pasar hoy y mañana, para el menú dado.
async fn open_day(app: &Router, party: u8, menu: &str) -> String {
    let days = body(get(app, &format!("/api/calendario?party={party}&menu={menu}")).await).await;
    let day =
        days.as_array().expect("lista").iter().skip(2).find(|day| day["state"] == "libre").expect("un día abierto");
    day["date"].as_str().expect("fecha").to_owned()
}

fn request(date: &str, party: u8, time: &str) -> Value {
    json!({ "party": party, "menu": "sette", "pairing": true, "date": date, "time": time,
            "name": "Ana Rossi", "email": "ana@ejemplo.com", "phone": "+39 085 000 0012", "notes": "Mesa junto a la <ventana>" })
}

#[tokio::test]
async fn only_visitors_from_outside_see_the_loading_screen() {
    let app = app().await;
    let shows = async |site: &str| {
        let request = Request::get("/").header("sec-fetch-site", site).body(Body::empty()).expect("solicitud");
        let response = send(&app, request).await;
        assert_eq!(response.headers()[header::VARY], "sec-fetch-site");
        text(response).await.contains("class=\"carga\"")
    };
    assert!(shows("none").await && shows("cross-site").await);
    assert!(!shows("same-origin").await);
}

#[tokio::test]
async fn pages_load_with_security_headers() {
    let app = app().await;
    for path in ["/", "/carta", "/privacidad"] {
        let response = get(&app, path).await;
        assert_eq!(response.status(), StatusCode::OK, "{path}");
        let policy = response.headers()[header::CONTENT_SECURITY_POLICY].to_str().expect("texto").to_owned();
        assert!(policy.contains("script-src 'self'") && !policy.contains("unsafe-inline"));
        assert!(response.headers().contains_key("x-request-id"));
        let html = text(response).await;
        assert!(html.contains("/build/app-1.js"), "{path}");
        assert!(!html.contains(" style="), "la política bloquea los estilos en línea: {path}");
    }
}

#[tokio::test]
async fn every_photo_in_the_pages_exists_in_modern_formats() {
    let app = app().await;
    let folder = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    for path in ["/", "/carta"] {
        let html = text(get(&app, path).await).await;
        let files: Vec<_> = html
            .split(['"', ' ', ','])
            .filter_map(|part| part.strip_prefix("/static/img/"))
            .filter(|file| !file.is_empty())
            .collect();
        assert!(files.len() > 40, "{path} trae {} fotos", files.len());
        for file in files {
            assert!([".avif", ".webp", ".svg"].iter().any(|kind| file.ends_with(kind)), "{file}");
            assert!(folder.join("static/img").join(file).is_file(), "falta static/img/{file}");
        }
    }
}

#[tokio::test]
async fn a_booking_can_be_made_seen_and_cancelled() {
    let app = app().await;
    let date = open_day(&app, 2, "sette").await;
    let response = send(&app, booking("ana", &request(&date, 2, "20:00"))).await;
    assert_eq!(response.status(), StatusCode::CREATED);
    let url = body(response).await["url"].as_str().expect("dirección").to_owned();

    let page = get(&app, &url).await;
    assert_eq!(page.headers()[header::CACHE_CONTROL], "no-store");
    assert_eq!(page.headers()[header::REFERRER_POLICY], "no-referrer");
    let html = text(page).await;
    assert!(html.contains("Mesa apartada") && html.contains("288\u{a0}€"), "2 × (96 + 48)");

    let calendar = get(&app, &format!("{url}/calendario.ics")).await;
    assert_eq!(calendar.headers()[header::CONTENT_TYPE], "text/calendar; charset=utf-8");
    assert!(text(calendar).await.starts_with("BEGIN:VCALENDAR\r\n"));

    let cancel = |site: &'static str| {
        let request = Request::post(format!("{url}/cancelar")).header("sec-fetch-site", site);
        send(&app, request.body(Body::empty()).expect("solicitud"))
    };
    assert_eq!(cancel("cross-site").await.status(), StatusCode::FORBIDDEN);
    assert_eq!(cancel("same-origin").await.status(), StatusCode::SEE_OTHER);
    assert!(text(get(&app, &url).await).await.contains("Reserva cancelada"));
}

#[tokio::test]
async fn repeating_a_request_does_not_take_another_table() {
    let app = app().await;
    let date = open_day(&app, 8, "sette").await;
    let first = body(send(&app, booking("misma", &request(&date, 8, "20:00"))).await).await;
    let again = body(send(&app, booking("misma", &request(&date, 8, "20:00"))).await).await;
    assert_eq!(first["code"], again["code"]);
}

#[tokio::test]
async fn a_table_is_never_given_twice_and_comes_back_when_cancelled() {
    let app = app().await;
    // Solo la mesa 12 recibe a ocho personas.
    let date = open_day(&app, 8, "sette").await;
    let first = body(send(&app, booking("uno", &request(&date, 8, "20:00"))).await).await;
    let second = send(&app, booking("dos", &request(&date, 8, "21:00"))).await;
    assert_eq!(second.status(), StatusCode::CONFLICT, "las visitas se cruzan");

    let hours = body(get(&app, &format!("/api/horas?date={date}&party=8&menu=sette")).await).await;
    let at_nine = hours.as_array().expect("lista").iter().find(|hour| hour["time"] == "21:00").expect("21:00");
    assert_eq!(at_nine["tables"], 0);

    let url = format!("{}/cancelar", first["url"].as_str().expect("dirección"));
    let cancel = Request::post(url).header("sec-fetch-site", "same-origin").body(Body::empty()).expect("solicitud");
    send(&app, cancel).await;
    let third = send(&app, booking("tres", &request(&date, 8, "21:00"))).await;
    assert_eq!(third.status(), StatusCode::CREATED);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn simultaneous_requests_get_one_table() {
    let folder = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("simultaneas");
    std::fs::remove_dir_all(&folder).ok();
    std::fs::create_dir_all(&folder).expect("carpeta");
    // Una base en archivo usa varias conexiones, como en producción.
    let url = format!("sqlite://{}", folder.join("prueba.db").display().to_string().replace('\\', "/"));
    let app = http::app(config(), Store::open(&url).await.expect("base")).expect("aplicación");
    let date = open_day(&app, 8, "sette").await;
    let tries: Vec<_> = (0..12)
        .map(|i| {
            let (app, request) = (app.clone(), booking(&format!("cliente-{i}"), &request(&date, 8, "20:00")));
            tokio::spawn(async move { send(&app, request).await.status() })
        })
        .collect();
    let mut created = 0;
    for attempt in tries {
        match attempt.await.expect("tarea") {
            StatusCode::CREATED => created += 1,
            status => assert_eq!(status, StatusCode::CONFLICT),
        }
    }
    assert_eq!(created, 1);
}

#[tokio::test]
async fn wrong_data_is_explained_field_by_field() {
    let app = app().await;
    let date = open_day(&app, 2, "sette").await;
    let mut wrong = request(&date, 2, "03:00");
    wrong["email"] = json!("ana");
    let response = send(&app, booking("mal", &wrong)).await;
    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let error = body(response).await;
    let fields: Vec<_> = error["error"]["fields"].as_array().expect("campos").iter().map(|it| &it["field"]).collect();
    assert_eq!(fields, ["time", "email"]);

    let foreign = Request::post("/api/reservas").header("sec-fetch-site", "cross-site");
    assert_eq!(send(&app, foreign.body(Body::empty()).expect("solicitud")).await.status(), StatusCode::FORBIDDEN);
    assert_eq!(get(&app, "/api/horas?date=ayer&party=2&menu=tre").await.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(get(&app, "/api/calendario?party=9&menu=tre").await.status(), StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn the_panel_needs_the_password_and_escapes_notes() {
    let app = app().await;
    let date = open_day(&app, 2, "sette").await;
    send(&app, booking("panel", &request(&date, 2, "20:00"))).await;
    let wait =
        json!({ "party": 4, "date": date, "name": "Luis", "email": "luis@ejemplo.com", "phone": "+505 8888 0000" });
    let join = Request::post("/api/espera")
        .header(header::CONTENT_TYPE, "application/json")
        .header("sec-fetch-site", "same-origin")
        .body(Body::from(wait.to_string()))
        .expect("solicitud");
    assert_eq!(send(&app, join).await.status(), StatusCode::NO_CONTENT);

    let path = format!("/admin?fecha={date}");
    assert_eq!(get(&app, &path).await.status(), StatusCode::UNAUTHORIZED);
    let credentials = format!("Basic {}", STANDARD.encode(format!("admin:{PASSWORD}")));
    let request =
        Request::get(&path).header(header::AUTHORIZATION, credentials).body(Body::empty()).expect("solicitud");
    let html = text(send(&app, request).await).await;
    assert!(html.contains("Ana Rossi") && html.contains("Luis"));
    assert!(html.contains("2 de 46 asientos"));
    assert!(!html.contains("<ventana>"), "la nota se muestra como texto");
}

/// Un envío desde el panel, con su clave.
async fn panel(app: &Router, path: &str, site: &str, form: &'static str) -> Response<Body> {
    let request = Request::post(path)
        .header(header::AUTHORIZATION, format!("Basic {}", STANDARD.encode(format!("admin:{PASSWORD}"))))
        .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
        .header("sec-fetch-site", site);
    send(app, request.body(Body::from(form)).expect("solicitud")).await
}

async fn see_panel(app: &Router, path: &str) -> String {
    let credentials = format!("Basic {}", STANDARD.encode(format!("admin:{PASSWORD}")));
    let request = Request::get(path).header(header::AUTHORIZATION, credentials);
    text(send(app, request.body(Body::empty()).expect("solicitud")).await).await
}

#[tokio::test]
async fn a_day_closed_from_the_panel_takes_no_bookings() {
    let app = app().await;
    let date = open_day(&app, 2, "sette").await;
    send(&app, booking("antes", &request(&date, 2, "20:00"))).await;
    let state = async || {
        let days = body(get(&app, "/api/calendario?party=2&menu=sette").await).await;
        days.as_array().expect("lista").iter().find(|day| day["date"] == *date).expect("el día")["state"].clone()
    };

    let close = format!("/admin/dias/{date}/cerrar");
    assert_eq!(panel(&app, &close, "cross-site", "reason=Obras").await.status(), StatusCode::FORBIDDEN);
    assert_eq!(panel(&app, &close, "same-origin", "reason=+").await.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(state().await, "libre");
    assert_eq!(panel(&app, &close, "same-origin", "reason=Obras").await.status(), StatusCode::SEE_OTHER);
    assert_eq!(state().await, "cerrado");
    assert_eq!(body(get(&app, &format!("/api/horas?date={date}&party=2&menu=sette")).await).await, json!([]));
    assert_eq!(send(&app, booking("despues", &request(&date, 2, "20:00"))).await.status(), StatusCode::CONFLICT);
    let page = see_panel(&app, &format!("/admin?fecha={date}")).await;
    assert!(page.contains("Obras") && page.contains("Queda una reserva en pie"));

    panel(&app, &format!("/admin/dias/{date}/abrir"), "same-origin", "").await;
    assert_eq!(state().await, "libre");
    assert_eq!(send(&app, booking("reabierto", &request(&date, 2, "20:00"))).await.status(), StatusCode::CREATED);
}

#[tokio::test]
async fn personal_data_can_be_found_corrected_and_erased() {
    let app = app().await;
    // Ocho personas: solo cabe una reserva, así se ve que la mesa vuelve.
    let date = open_day(&app, 8, "sette").await;
    let saved = body(send(&app, booking("datos", &request(&date, 8, "20:00"))).await).await;
    let (code, url) = (saved["code"].as_str().expect("código"), saved["url"].as_str().expect("dirección"));
    assert!(see_panel(&app, "/admin/buscar?q=ROSSI").await.contains(code));
    assert!(see_panel(&app, "/admin/buscar?q=marco").await.contains("No hay nadie"));
    assert_eq!(get(&app, "/admin/buscar?q=ana").await.status(), StatusCode::UNAUTHORIZED);

    let edit = format!("/admin/reservas/{code}/datos");
    let wrong = panel(&app, &edit, "same-origin", "name=Ana+Bianchi&email=ana&phone=%2B39+085+000+0012&notes=").await;
    assert_eq!(wrong.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let page = text(wrong).await;
    assert!(page.contains("Escribe un correo") && page.contains("Ana Bianchi"), "conserva lo escrito");
    let right = "name=Ana+Bianchi&email=ana%40ejemplo.com&phone=%2B39+085+000+0012&notes=";
    assert_eq!(panel(&app, &edit, "same-origin", right).await.status(), StatusCode::SEE_OTHER);
    assert!(text(get(&app, url).await).await.contains("Ana Bianchi"));

    let erase = format!("/admin/reservas/{code}/borrar");
    assert_eq!(panel(&app, &erase, "cross-site", "").await.status(), StatusCode::FORBIDDEN);
    assert_eq!(panel(&app, &erase, "same-origin", "").await.status(), StatusCode::SEE_OTHER);
    assert_eq!(get(&app, url).await.status(), StatusCode::NOT_FOUND);
    assert!(see_panel(&app, "/admin/buscar?q=bianchi").await.contains("No hay nadie"));
    assert_eq!(send(&app, booking("otra", &request(&date, 8, "20:00"))).await.status(), StatusCode::CREATED);
}

#[tokio::test]
async fn people_leave_the_waitlist_once_called() {
    let app = app().await;
    let date = open_day(&app, 2, "sette").await;
    let wait = json!({ "party": 4, "date": date, "name": "Luis Peña", "email": "luis@ejemplo.com", "phone": "+505 8888 0000" });
    let join = Request::post("/api/espera")
        .header(header::CONTENT_TYPE, "application/json")
        .header("sec-fetch-site", "same-origin")
        .body(Body::from(wait.to_string()))
        .expect("solicitud");
    send(&app, join).await;
    assert!(see_panel(&app, "/admin/buscar?q=pena").await.contains("Luis Peña"));
    let leave = panel(&app, "/admin/espera/1/quitar", "same-origin", "").await;
    assert_eq!(leave.headers()[header::LOCATION], format!("/admin?fecha={date}"));
    assert!(!see_panel(&app, &format!("/admin?fecha={date}")).await.contains("Luis"));
    assert_eq!(panel(&app, "/admin/espera/1/quitar", "same-origin", "").await.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn unknown_addresses_answer_in_the_right_format() {
    let app = app().await;
    let page = get(&app, "/no-existe").await;
    assert_eq!(page.status(), StatusCode::NOT_FOUND);
    assert!(text(page).await.contains("Esta página no está en la mesa"));
    assert_eq!(get(&app, "/reserva/ZZZZZZZZ").await.status(), StatusCode::NOT_FOUND);
    let api = get(&app, "/api/no-existe").await;
    assert!(body(api).await["error"]["message"].is_string());
}
