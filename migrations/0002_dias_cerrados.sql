-- Días que el personal cierra desde el panel, además de los lunes y los festivos.
CREATE TABLE closed_days (
    service_date TEXT PRIMARY KEY,
    reason       TEXT NOT NULL,
    created_at   INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
