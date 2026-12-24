use std::collections::HashMap;

use jiff::civil::Date;
use sqlx::{Row, Sqlite, SqliteConnection, Transaction, sqlite::SqliteRow};

use super::{MAX_FOUND, Store, StoreError, closures::refuse_if_closed, is_unique_violation, now, random_code};
use crate::domain::{
    Block, Booking, Search, Status, TABLES, Table,
    booking::Contact,
    room::{self, Taken},
};

/// Una reserva guardada, con su mesa.
#[derive(Debug, Clone)]
pub struct Reservation {
    pub code: String,
    pub booking: Booking,
    pub table: &'static Table,
    /// El precio del día en que se reservó, aunque la carta cambie después.
    pub total_cents: u32,
    pub status: Status,
}

impl Store {
    /// Medias horas ocupadas en un intervalo de días, agrupadas por día.
    pub async fn taken_between(&self, from: Date, to: Date) -> Result<HashMap<Date, Taken>, StoreError> {
        let rows = sqlx::query(
            "SELECT service_date, table_number, block FROM table_blocks WHERE service_date BETWEEN ? AND ?",
        )
        .bind(from.to_string())
        .bind(to.to_string())
        .fetch_all(&self.pool)
        .await?;
        let mut days = HashMap::<Date, Taken>::new();
        for row in &rows {
            let place = (row.try_get("table_number")?, Block::from_index(row.try_get("block")?));
            days.entry(read_date(row)?).or_default().insert(place);
        }
        Ok(days)
    }

    /// Busca mesa y guarda la reserva en un solo paso. Repetir la misma
    /// `idempotency_key` devuelve la reserva original.
    pub async fn book(&self, booking: &Booking, idempotency_key: &str) -> Result<Reservation, StoreError> {
        // IMMEDIATE toma el turno de escritura antes de leer: entre mirar qué
        // mesas hay y ocupar una, nadie más puede reservar.
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        if let Some(existing) = find(&mut tx, "idempotency_key", idempotency_key).await? {
            return Ok(existing);
        }
        refuse_if_closed(&mut tx, booking.date).await?;
        let taken = taken_on(&mut tx, booking.date).await?;
        let blocks = booking.menu.blocks();
        let table = room::free_tables(&taken, booking.party, booking.start, blocks).next().ok_or(StoreError::Full)?;
        let code = insert(&mut tx, booking, table, idempotency_key).await?;
        hold_table(&mut tx, &code, booking, table).await?;
        tx.commit().await?;
        Ok(Reservation {
            code,
            booking: booking.clone(),
            table,
            total_cents: booking.total_cents(),
            status: Status::Confirmada,
        })
    }

    pub async fn reservation(&self, code: &str) -> Result<Reservation, StoreError> {
        let mut connection = self.pool.acquire().await?;
        find(&mut connection, "code", code).await?.ok_or(StoreError::NotFound)
    }

    pub async fn reservations_on(&self, date: Date) -> Result<Vec<Reservation>, StoreError> {
        sqlx::query("SELECT * FROM bookings WHERE service_date = ? ORDER BY start_block, table_number, created_at")
            .bind(date.to_string())
            .fetch_all(&self.pool)
            .await?
            .iter()
            .map(Reservation::try_from)
            .collect()
    }

    /// Las más recientes primero. Se compara aquí y no en SQL porque `SQLite`
    /// no sabe que «Lucía» y «lucia» son la misma persona.
    pub async fn search(&self, search: &Search) -> Result<Vec<Reservation>, StoreError> {
        sqlx::query("SELECT * FROM bookings ORDER BY service_date DESC, start_block DESC")
            .fetch_all(&self.pool)
            .await?
            .iter()
            .map(Reservation::try_from)
            .filter(|saved| {
                saved.as_ref().map_or(true, |saved| search.finds(&saved.booking.contact, Some(&saved.code)))
            })
            .take(MAX_FOUND)
            .collect()
    }

    pub async fn correct(&self, code: &str, contact: &Contact, notes: &str) -> Result<(), StoreError> {
        let changed = sqlx::query("UPDATE bookings SET name = ?, email = ?, phone = ?, notes = ? WHERE code = ?")
            .bind(&contact.name)
            .bind(&contact.email)
            .bind(&contact.phone)
            .bind(notes)
            .bind(code)
            .execute(&self.pool)
            .await?;
        if changed.rows_affected() == 0 { Err(StoreError::NotFound) } else { Ok(()) }
    }

    /// Borra la reserva sin dejar copia y dice de qué día era. Su mesa se
    /// suelta sola: `table_blocks` se borra en cascada.
    pub async fn erase(&self, code: &str) -> Result<Date, StoreError> {
        let removed = sqlx::query("DELETE FROM bookings WHERE code = ? RETURNING service_date")
            .bind(code)
            .fetch_optional(&self.pool)
            .await?;
        read_date(removed.as_ref().ok_or(StoreError::NotFound)?)
    }

    /// Cambia el estado y, con él, suelta o vuelve a ocupar la mesa.
    pub async fn set_status(&self, code: &str, status: Status) -> Result<Reservation, StoreError> {
        let mut tx = self.pool.begin_with("BEGIN IMMEDIATE").await?;
        let mut reservation = find(&mut tx, "code", code).await?.ok_or(StoreError::NotFound)?;
        match (reservation.status.holds_table(), status.holds_table()) {
            (true, false) => {
                sqlx::query("DELETE FROM table_blocks WHERE booking_code = ?").bind(code).execute(&mut *tx).await?;
            }
            (false, true) => hold_table(&mut tx, code, &reservation.booking, reservation.table).await?,
            _ => {}
        }
        sqlx::query("UPDATE bookings SET status = ? WHERE code = ?")
            .bind(status.as_str())
            .bind(code)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        reservation.status = status;
        Ok(reservation)
    }
}

/// `column` es siempre un nombre fijo del código, nunca un dato de fuera.
async fn find(
    connection: &mut SqliteConnection,
    column: &'static str,
    value: &str,
) -> Result<Option<Reservation>, StoreError> {
    sqlx::query(&format!("SELECT * FROM bookings WHERE {column} = ?"))
        .bind(value)
        .fetch_optional(connection)
        .await?
        .as_ref()
        .map(Reservation::try_from)
        .transpose()
}

async fn taken_on(connection: &mut SqliteConnection, date: Date) -> Result<Taken, StoreError> {
    sqlx::query("SELECT table_number, block FROM table_blocks WHERE service_date = ?")
        .bind(date.to_string())
        .fetch_all(connection)
        .await?
        .iter()
        .map(|row| Ok((row.try_get("table_number")?, Block::from_index(row.try_get("block")?))))
        .collect()
}

async fn insert(
    tx: &mut Transaction<'_, Sqlite>,
    booking: &Booking,
    table: &Table,
    idempotency_key: &str,
) -> Result<String, StoreError> {
    for _ in 0..4 {
        let code = random_code();
        let inserted = sqlx::query(
            "INSERT INTO bookings (code, service_date, start_block, table_number, party, menu, pairing,
                total_cents, name, email, phone, notes, idempotency_key, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(&code)
        .bind(booking.date.to_string())
        .bind(booking.start.index())
        .bind(table.number)
        .bind(booking.party)
        .bind(booking.menu.slug())
        .bind(booking.pairing)
        .bind(booking.total_cents())
        .bind(&booking.contact.name)
        .bind(&booking.contact.email)
        .bind(&booking.contact.phone)
        .bind(&booking.notes)
        .bind(idempotency_key)
        .bind(now())
        .execute(&mut **tx)
        .await;
        match inserted {
            Ok(_) => return Ok(code),
            Err(error) if is_unique_violation(&error) => {} // código repetido: otro intento
            Err(error) => return Err(error.into()),
        }
    }
    Err(StoreError::Corrupt("no se encontró un código de reserva libre".into()))
}

async fn hold_table(
    tx: &mut Transaction<'_, Sqlite>,
    code: &str,
    booking: &Booking,
    table: &Table,
) -> Result<(), StoreError> {
    for block in booking.start.span(booking.menu.blocks()) {
        sqlx::query("INSERT INTO table_blocks (service_date, table_number, block, booking_code) VALUES (?, ?, ?, ?)")
            .bind(booking.date.to_string())
            .bind(table.number)
            .bind(block.index())
            .bind(code)
            .execute(&mut **tx)
            .await
            .map_err(|error| if is_unique_violation(&error) { StoreError::Full } else { error.into() })?;
    }
    Ok(())
}

pub(super) fn read_date(row: &SqliteRow) -> Result<Date, StoreError> {
    let text: &str = row.try_get("service_date")?;
    text.parse().map_err(|_| StoreError::Corrupt(format!("fecha «{text}»")))
}

impl TryFrom<&SqliteRow> for Reservation {
    type Error = StoreError;

    fn try_from(row: &SqliteRow) -> Result<Self, Self::Error> {
        let code: String = row.try_get("code")?;
        let corrupt = |what: &str| StoreError::Corrupt(format!("{what} de la reserva {code}"));
        let number: u8 = row.try_get("table_number")?;
        Ok(Self {
            table: TABLES.iter().find(|table| table.number == number).ok_or_else(|| corrupt("la mesa"))?,
            status: row.try_get::<&str, _>("status")?.parse().map_err(|()| corrupt("el estado"))?,
            total_cents: row.try_get("total_cents")?,
            booking: Booking {
                party: row.try_get("party")?,
                menu: row.try_get::<&str, _>("menu")?.parse().map_err(|()| corrupt("el menú"))?,
                pairing: row.try_get("pairing")?,
                date: read_date(row)?,
                start: Block::from_index(row.try_get("start_block")?),
                contact: Contact {
                    name: row.try_get("name")?,
                    email: row.try_get("email")?,
                    phone: row.try_get("phone")?,
                },
                notes: row.try_get("notes")?,
            },
            code,
        })
    }
}
