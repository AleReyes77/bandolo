//! Un solo tipo de error para la API y otro que lo muestra como página.

use askama::Template;
use axum::{
    Json,
    extract::rejection::{JsonRejection, QueryRejection},
    http::{HeaderMap, StatusCode, header},
    response::{Html, IntoResponse, Response},
};
use serde_json::json;

use crate::{
    domain::{FieldError, Rejection},
    store::StoreError,
};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("No encontramos lo que buscas.")]
    NotFound,
    #[error("{0}")]
    Invalid(&'static str),
    #[error(transparent)]
    Form(#[from] Rejection),
    #[error("Esa hora se acaba de ocupar. Elige otra.")]
    Full,
    #[error("Ese día ya no abrimos. Elige otro.")]
    Closed,
    #[error("Vas muy rápido. Espera unos segundos y vuelve a intentarlo.")]
    TooManyRequests { retry_after: u64 },
    #[error("La solicitud no viene de este sitio.")]
    CrossSite,
    #[error("Algo falló de nuestro lado. Vuelve a intentarlo en un momento.")]
    Internal(#[source] anyhow::Error),
}

impl AppError {
    fn status(&self) -> StatusCode {
        match self {
            Self::NotFound => StatusCode::NOT_FOUND,
            Self::Invalid(_) | Self::Form(_) => StatusCode::UNPROCESSABLE_ENTITY,
            Self::Full | Self::Closed => StatusCode::CONFLICT,
            Self::TooManyRequests { .. } => StatusCode::TOO_MANY_REQUESTS,
            Self::CrossSite => StatusCode::FORBIDDEN,
            Self::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    /// El detalle interno va al registro, nunca a la respuesta.
    fn log(&self) {
        if let Self::Internal(cause) = self {
            tracing::error!(error = format!("{cause:#}"), "error interno");
        }
    }
}

impl From<StoreError> for AppError {
    fn from(error: StoreError) -> Self {
        match error {
            StoreError::NotFound => Self::NotFound,
            StoreError::Full => Self::Full,
            StoreError::Closed => Self::Closed,
            other => Self::Internal(other.into()),
        }
    }
}

impl From<JsonRejection> for AppError {
    fn from(rejection: JsonRejection) -> Self {
        tracing::debug!(%rejection, "cuerpo rechazado");
        Self::Invalid("Los datos enviados no tienen el formato esperado.")
    }
}

impl From<QueryRejection> for AppError {
    fn from(rejection: QueryRejection) -> Self {
        tracing::debug!(%rejection, "consulta rechazada");
        Self::Invalid("Faltan datos en la consulta.")
    }
}

impl From<askama::Error> for AppError {
    fn from(error: askama::Error) -> Self {
        Self::Internal(error.into())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        self.log();
        let fields: &[FieldError] = if let Self::Form(Rejection(fields)) = &self { fields } else { &[] };
        let body = Json(json!({ "error": { "message": self.to_string(), "fields": fields } }));
        let mut response = (self.status(), body).into_response();
        if let Self::TooManyRequests { retry_after } = self {
            response.headers_mut().insert(header::RETRY_AFTER, retry_after.into());
        }
        response
    }
}

#[derive(Template)]
#[template(path = "error.html")]
struct ErrorPage<'a> {
    status: u16,
    message: &'a str,
}

/// El mismo error, presentado como página para quien navega.
pub struct PageError(AppError);

impl<E: Into<AppError>> From<E> for PageError {
    fn from(error: E) -> Self {
        Self(error.into())
    }
}

impl IntoResponse for PageError {
    fn into_response(self) -> Response {
        self.0.log();
        let (status, message) = (self.0.status(), self.0.to_string());
        match (ErrorPage { status: status.as_u16(), message: &message }).render() {
            Ok(html) => (status, Html(html)).into_response(),
            Err(_) => (status, message).into_response(),
        }
    }
}

/// Las rutas de la API responden en JSON; las demás, con una página.
pub fn for_path(path: &str, headers: &HeaderMap, error: AppError) -> Response {
    let wants_page = headers
        .get(header::ACCEPT)
        .and_then(|accept| accept.to_str().ok())
        .is_none_or(|accept| accept.contains("text/html") || accept.contains("*/*"));
    if wants_page && !path.starts_with("/api/") { PageError(error).into_response() } else { error.into_response() }
}
