CREATE TABLE bookings (
    code            TEXT PRIMARY KEY,
    service_date    TEXT NOT NULL,
    start_block     INTEGER NOT NULL CHECK (start_block BETWEEN 0 AND 47),
    table_number    INTEGER NOT NULL,
    party           INTEGER NOT NULL CHECK (party BETWEEN 1 AND 8),
    menu            TEXT NOT NULL,
    pairing         INTEGER NOT NULL CHECK (pairing IN (0, 1)),
    total_cents     INTEGER NOT NULL CHECK (total_cents > 0),
    name            TEXT NOT NULL,
    email           TEXT NOT NULL,
    phone           TEXT NOT NULL,
    notes           TEXT NOT NULL,
    status          TEXT NOT NULL DEFAULT 'confirmada'
                    CHECK (status IN ('confirmada', 'sentada', 'ausente', 'cancelada')),
    idempotency_key TEXT NOT NULL UNIQUE,
    created_at      INTEGER NOT NULL
) STRICT;

CREATE INDEX bookings_by_day ON bookings (service_date, start_block);

-- Una fila por mesa y media hora ocupada. La clave primaria impide que dos
-- reservas compartan mesa, aunque el código tuviera un error.
CREATE TABLE table_blocks (
    service_date TEXT NOT NULL,
    table_number INTEGER NOT NULL,
    block        INTEGER NOT NULL,
    booking_code TEXT NOT NULL REFERENCES bookings (code) ON DELETE CASCADE,
    PRIMARY KEY (service_date, table_number, block)
) STRICT, WITHOUT ROWID;

CREATE INDEX table_blocks_by_booking ON table_blocks (booking_code);

CREATE TABLE waitlist (
    id           INTEGER PRIMARY KEY,
    service_date TEXT NOT NULL,
    party        INTEGER NOT NULL CHECK (party BETWEEN 1 AND 8),
    name         TEXT NOT NULL,
    email        TEXT NOT NULL,
    phone        TEXT NOT NULL,
    created_at   INTEGER NOT NULL,
    UNIQUE (service_date, email)
) STRICT;
