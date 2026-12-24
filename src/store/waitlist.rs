use jiff::civil::Date;
use sqlx::Row;

use super::{Store, StoreError, now};
use crate::domain::booking::{Contact, Waiting};

#[derive(Debug, Clone)]
pub struct WaitingEntry {
    pub party: u8,
    pub contact: Contact,
}

impl Store {
    /// Apunta a alguien en la lista de un día. Repetir el correo actualiza sus datos.
    pub async fn join_waitlist(&self, waiting: &Waiting) -> Result<(), StoreError> {
        sqlx::query(
            "INSERT INTO waitlist (service_date, party, name, email, phone, created_at) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT (service_date, email)
             DO UPDATE SET party = excluded.party, name = excluded.name, phone = excluded.phone",
        )
        .bind(waiting.date.to_string())
        .bind(waiting.party)
        .bind(&waiting.contact.name)
        .bind(&waiting.contact.email)
        .bind(&waiting.contact.phone)
        .bind(now())
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    /// Por orden de llegada.
    pub async fn waitlist_on(&self, date: Date) -> Result<Vec<WaitingEntry>, StoreError> {
        sqlx::query("SELECT party, name, email, phone FROM waitlist WHERE service_date = ? ORDER BY created_at, id")
            .bind(date.to_string())
            .fetch_all(&self.pool)
            .await?
            .iter()
            .map(|row| {
                Ok(WaitingEntry {
                    party: row.try_get("party")?,
                    contact: Contact {
                        name: row.try_get("name")?,
                        email: row.try_get("email")?,
                        phone: row.try_get("phone")?,
                    },
                })
            })
            .collect()
    }
}
