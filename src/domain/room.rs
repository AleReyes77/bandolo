//! El comedor y cómo se reparten las mesas.

use std::collections::HashSet;

use super::calendar::Block;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Table {
    pub number: u8,
    pub seats: u8,
    pub spot: &'static str,
}

const fn table(number: u8, seats: u8, spot: &'static str) -> Table {
    Table { number, seats, spot }
}

/// De menor a mayor: el orden decide qué mesa se ofrece primero.
pub const TABLES: [Table; 12] = [
    table(1, 2, "Ventana"),
    table(2, 2, "Ventana"),
    table(3, 2, "Sala roja"),
    table(4, 2, "Sala roja"),
    table(5, 2, "Barra"),
    table(6, 4, "Ventana"),
    table(7, 4, "Sala roja"),
    table(8, 4, "Sala roja"),
    table(9, 4, "Cava"),
    table(10, 6, "Sala roja"),
    table(11, 6, "Cava"),
    table(12, 8, "Cava"),
];

pub const MAX_PARTY: u8 = 8;

pub fn seats() -> u32 {
    TABLES.iter().map(|table| u32::from(table.seats)).sum()
}

/// Medias horas ya ocupadas en un día: `(mesa, bloque)`.
pub type Taken = HashSet<(u8, Block)>;

/// Mesas libres durante toda la visita, de la más ajustada a la más grande.
pub fn free_tables(taken: &Taken, party: u8, start: Block, blocks: u8) -> impl Iterator<Item = &'static Table> {
    TABLES
        .iter()
        .filter(move |table| table.seats >= party)
        .filter(move |table| start.span(blocks).all(|block| !taken.contains(&(table.number, block))))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn block(text: &str) -> Block {
        text.parse().expect("hora válida")
    }

    #[test]
    fn the_smallest_table_that_fits_goes_first() {
        let taken = Taken::new();
        let first = |party| free_tables(&taken, party, block("20:00"), 3).next().map(|table| table.seats);
        assert_eq!(first(1), Some(2));
        assert_eq!(first(3), Some(4));
        assert_eq!(first(5), Some(6));
        assert_eq!(first(8), Some(8));
        assert_eq!(first(9), None);
    }

    #[test]
    fn a_visit_needs_every_half_hour_free() {
        // La mesa 12 se ocupa a las 21:00 y es la única para ocho personas.
        let taken = Taken::from([(12, block("21:00"))]);
        assert!(free_tables(&taken, 8, block("19:00"), 4).next().is_some());
        assert!(free_tables(&taken, 8, block("19:00"), 5).next().is_none());
        assert!(free_tables(&taken, 8, block("21:30"), 3).next().is_some());
    }

    #[test]
    fn tables_are_sorted_and_cover_the_largest_party() {
        assert!(TABLES.is_sorted_by_key(|table| table.seats));
        assert_eq!(TABLES.last().map(|table| table.seats), Some(MAX_PARTY));
        assert_eq!(seats(), 46);
    }
}
