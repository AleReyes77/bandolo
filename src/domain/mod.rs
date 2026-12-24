//! Reglas del restaurante. Nada aquí conoce HTTP ni la base de datos.

pub mod booking;
pub mod calendar;
pub mod menu;
pub mod room;
pub mod search;

pub use booking::{Booking, BookingRequest, FieldError, Rejection, Status};
pub use calendar::{Block, Service};
pub use menu::{DISHES, Dish, Menu};
pub use room::{TABLES, Table};
pub use search::Search;
