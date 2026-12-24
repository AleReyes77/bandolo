use std::collections::HashSet;

use jiff::civil::Date;
use sqlx::{Row, SqliteConnection};

use super::{Store, StoreError, bookings::read_date, now};

impl Store {
    /// Cierra un día. Repetirlo cambia el motivo.
    pub async fn close_day(&self, date: Date, reason: &str) -> Result<(), StoreError> {
        sqlx::query(
            "INSERT INTO closed_days (service_date, reason, created_at) VALUES (?, ?, ?)
             ON CONFLICT (service_date) DO UPDATE SET reason = excluded.reason",
        )
        .bind(date.to_string())
        .bind(reason)
        .bind(now())
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn open_day(&self, date: Date) -> Result<(), StoreError> {
        sqlx::query("DELETE FROM closed_days WHERE service_date = ?")
            .bind(date.to_string())
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    /// El motivo del cierre, si ese día se cerró desde el panel.
    pub async fn closure_on(&self, date: Date) -> Result<Option<String>, StoreError> {
        let reason = sqlx::query("SELECT reason FROM closed_days WHERE service_date = ?")
            .bind(date.to_string())
            .fetch_optional(&self.pool)
            .await?;
        Ok(reason.map(|row| row.try_get("reason")).transpose()?)
    }

    pub async fn closed_between(&self, from: Date, to: Date) -> Result<HashSet<Date>, StoreError> {
        sqlx::query("SELECT service_date FROM closed_days WHERE service_date BETWEEN ? AND ?")
            .bind(from.to_string())
            .bind(to.to_string())
            .fetch_all(&self.pool)
            .await?
            .iter()
            .map(read_date)
            .collect()
    }
}

/// Dentro de una reserva se mira con su misma transacción: nadie puede cerrar
/// el día entre esta pregunta y el momento de guardar.
pub(super) async fn refuse_if_closed(connection: &mut SqliteConnection, date: Date) -> Result<(), StoreError> {
    let closed = sqlx::query("SELECT 1 FROM closed_days WHERE service_date = ?")
        .bind(date.to_string())
        .fetch_optional(connection)
        .await?;
    if closed.is_some() { Err(StoreError::Closed) } else { Ok(()) }
}
