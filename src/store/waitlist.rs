use jiff::civil::Date;
use sqlx::{Row, sqlite::SqliteRow};

use super::{Store, StoreError, bookings::read_date, closures::refuse_if_closed, now};
use crate::domain::{
    Search,
    booking::{Contact, Waiting},
};

#[derive(Debug, Clone)]
pub struct WaitingEntry {
    pub id: i64,
    pub date: Date,
    pub party: u8,
    pub contact: Contact,
}

impl Store {
    /// Apunta a alguien en la lista de un día. Repetir el correo actualiza sus datos.
    pub async fn join_waitlist(&self, waiting: &Waiting) -> Result<(), StoreError> {
        let mut connection = self.pool.acquire().await?;
        refuse_if_closed(&mut connection, waiting.date).await?;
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
        .execute(&mut *connection)
        .await?;
        Ok(())
    }

    /// Por orden de llegada.
    pub async fn waitlist_on(&self, date: Date) -> Result<Vec<WaitingEntry>, StoreError> {
        sqlx::query("SELECT * FROM waitlist WHERE service_date = ? ORDER BY created_at, id")
            .bind(date.to_string())
            .fetch_all(&self.pool)
            .await?
            .iter()
            .map(WaitingEntry::try_from)
            .collect()
    }

    pub async fn search_waitlist(&self, search: &Search) -> Result<Vec<WaitingEntry>, StoreError> {
        sqlx::query("SELECT * FROM waitlist ORDER BY service_date DESC, id")
            .fetch_all(&self.pool)
            .await?
            .iter()
            .map(WaitingEntry::try_from)
            .filter(|entry| entry.as_ref().map_or(true, |entry| search.finds(&entry.contact, None)))
            .take(super::MAX_FOUND)
            .collect()
    }

    /// Quita a alguien de la lista y dice de qué día era.
    pub async fn leave_waitlist(&self, id: i64) -> Result<Date, StoreError> {
        let removed = sqlx::query("DELETE FROM waitlist WHERE id = ? RETURNING service_date")
            .bind(id)
            .fetch_optional(&self.pool)
            .await?;
        read_date(removed.as_ref().ok_or(StoreError::NotFound)?)
    }
}

impl TryFrom<&SqliteRow> for WaitingEntry {
    type Error = StoreError;

    fn try_from(row: &SqliteRow) -> Result<Self, Self::Error> {
        Ok(Self {
            id: row.try_get("id")?,
            date: read_date(row)?,
            party: row.try_get("party")?,
            contact: Contact { name: row.try_get("name")?, email: row.try_get("email")?, phone: row.try_get("phone")? },
        })
    }
}
