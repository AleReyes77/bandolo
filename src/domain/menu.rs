//! La carta: la masa se extiende a lo largo de la mesa y cada metro es un plato.

use std::{borrow::Borrow, str::FromStr};

use serde::{Deserialize, Serialize};

/// Cuántos metros pide la mesa. Cada metro es un plato.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Menu {
    Tre,
    Sette,
    Dodici,
}

impl Menu {
    pub const ALL: [Self; 3] = [Self::Tre, Self::Sette, Self::Dodici];

    pub const fn slug(self) -> &'static str {
        match self {
            Self::Tre => "tre",
            Self::Sette => "sette",
            Self::Dodici => "dodici",
        }
    }

    pub const fn metres(self) -> u8 {
        match self {
            Self::Tre => 3,
            Self::Sette => 7,
            Self::Dodici => 12,
        }
    }

    /// Precio por persona, en centavos de euro.
    pub const fn price_cents(self) -> u32 {
        match self {
            Self::Tre => 58_00,
            Self::Sette => 96_00,
            Self::Dodici => 145_00,
        }
    }

    /// Vinos de la casa, uno por cada plato que lo pide. Por persona.
    pub const fn pairing_cents(self) -> u32 {
        match self {
            Self::Tre => 26_00,
            Self::Sette => 48_00,
            Self::Dodici => 75_00,
        }
    }

    /// Medias horas que la mesa queda ocupada.
    pub const fn blocks(self) -> u8 {
        match self {
            Self::Tre => 3,
            Self::Sette => 5,
            Self::Dodici => 7,
        }
    }

    pub fn duration(self) -> String {
        let (hours, half) = (self.blocks() / 2, self.blocks() % 2 == 1);
        let unit = if hours == 1 { "hora" } else { "horas" };
        if half { format!("{hours} {unit} y media") } else { format!("{hours} {unit}") }
    }

    pub const fn pitch(self) -> &'static str {
        match self {
            Self::Tre => "Lo esencial: la burrata, la chitarra y el tiramisú.",
            Self::Sette => "El recorrido que más se pide. Pasa por el mar, el huerto y el horno.",
            Self::Dodici => "La mesa entera. Ven con hambre y sin prisa.",
        }
    }

    pub fn dishes(self) -> impl Iterator<Item = &'static Dish> {
        DISHES.iter().filter(move |dish| dish.is_in(self))
    }
}

impl FromStr for Menu {
    type Err = ();

    fn from_str(slug: &str) -> Result<Self, Self::Err> {
        Self::ALL.into_iter().find(|menu| menu.slug() == slug).ok_or(())
    }
}

#[derive(Debug)]
pub struct Dish {
    /// Metro de la mesa en el que aparece, de 1 a 12.
    pub metre: u8,
    /// Nombre del archivo de la foto y ancla en la carta.
    pub slug: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub wine: &'static str,
    pub allergens: &'static str,
    pub photo_alt: &'static str,
    /// El menú más corto que lo incluye.
    from: Menu,
}

impl Dish {
    /// Acepta el menú por valor o por referencia, que es como lo pasan las plantillas.
    pub fn is_in(&self, menu: impl Borrow<Menu>) -> bool {
        self.from.metres() <= menu.borrow().metres()
    }
}

/// En el orden en que llegan a la mesa.
pub const DISHES: [Dish; 12] = [
    Dish {
        metre: 1,
        slug: "burrata",
        name: "Burrata",
        description: "Burrata del día, aceite de Loreto Aprutino y sal. No necesita más.",
        wine: "Trebbiano d’Abruzzo",
        allergens: "Lácteos",
        photo_alt: "Una burrata entera sobre un plato blanco, con fondo rosa",
        from: Menu::Tre,
    },
    Dish {
        metre: 2,
        slug: "tartar",
        name: "Tartara di manzo",
        description: "Ternera cortada a cuchillo, crema de parmesano y alcaparra frita.",
        wine: "Cerasuolo d’Abruzzo",
        allergens: "Lácteos, huevo, mostaza",
        photo_alt: "Tartar de ternera con crema y alcaparras en un plato claro",
        from: Menu::Sette,
    },
    Dish {
        metre: 3,
        slug: "curado",
        name: "Pesce curato",
        description: "Pescado azul curado en cítricos con hojas amargas del huerto.",
        wine: "Pecorino",
        allergens: "Pescado",
        photo_alt: "Láminas de pescado curado con hojas verdes",
        from: Menu::Dodici,
    },
    Dish {
        metre: 4,
        slug: "ravioli",
        name: "Ravioli in brodo",
        description: "Raviolis de requesón en caldo de mantequilla tostada y salvia.",
        wine: "Pecorino",
        allergens: "Gluten, huevo, lácteos",
        photo_alt: "Raviolis en un caldo dorado con hojas de salvia",
        from: Menu::Sette,
    },
    Dish {
        metre: 5,
        slug: "chitarra",
        name: "Spaghetti alla chitarra",
        description: "El plato de la casa: pasta al huevo abierta con el mattarello, cortada en la chitarra esa tarde y servida con tomate.",
        wine: "Montepulciano d’Abruzzo",
        allergens: "Gluten, huevo, lácteos",
        photo_alt: "Un nido de espaguetis con tomate y queso rallado en un plato blanco, sobre fondo oscuro",
        from: Menu::Tre,
    },
    Dish {
        metre: 6,
        slug: "risotto",
        name: "Risotto allo zafferano",
        description: "Arroz con azafrán de Navelli y un langostino apenas marcado.",
        wine: "Trebbiano d’Abruzzo",
        allergens: "Crustáceos, lácteos",
        photo_alt: "Risotto de azafrán con un langostino encima",
        from: Menu::Dodici,
    },
    Dish {
        metre: 7,
        slug: "trufa",
        name: "Tagliatelle al tartufo",
        description: "Trufa negra rallada en la mesa. Tú dices cuándo parar.",
        wine: "Montepulciano d’Abruzzo",
        allergens: "Gluten, huevo, lácteos",
        photo_alt: "Trufa negra rallada sobre tagliatelle",
        from: Menu::Sette,
    },
    Dish {
        metre: 8,
        slug: "lubina",
        name: "Branzino",
        description: "Lubina con la piel crujiente sobre salsa de hierbas y mejillones.",
        wine: "Pecorino",
        allergens: "Pescado, moluscos",
        photo_alt: "Lubina con la piel tostada sobre una salsa verde",
        from: Menu::Dodici,
    },
    Dish {
        metre: 9,
        slug: "cordero",
        name: "Agnello",
        description: "Cordero de los Apeninos, crema de berenjena y su propio jugo.",
        wine: "Montepulciano d’Abruzzo riserva",
        allergens: "Apio",
        photo_alt: "Costillar de cordero con verduras y salsa",
        from: Menu::Sette,
    },
    Dish {
        metre: 10,
        slug: "fresa",
        name: "Fragola",
        description: "Fresas maceradas, helado de cacao amargo y tierra de avellana.",
        wine: "Cerasuolo d’Abruzzo",
        allergens: "Lácteos, frutos secos",
        photo_alt: "Fresas con helado de cacao en un cuenco oscuro",
        from: Menu::Dodici,
    },
    Dish {
        metre: 11,
        slug: "limon",
        name: "Limone",
        description: "Sorbete de limón y frutos rojos, para volver a tener sed.",
        wine: "Vino cotto",
        allergens: "Ninguno de declaración obligatoria",
        photo_alt: "Sorbete amarillo de limón con frutos rojos y flores",
        from: Menu::Dodici,
    },
    Dish {
        metre: 12,
        slug: "tiramisu",
        name: "Tiramisù",
        description: "El de siempre, servido en copa. Aquí se acaba la mesa.",
        wine: "Vino cotto",
        allergens: "Gluten, huevo, lácteos",
        photo_alt: "Tiramisú servido en una copa de cristal",
        from: Menu::Tre,
    },
];

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_menu_serves_one_dish_per_metre() {
        for menu in Menu::ALL {
            assert_eq!(menu.dishes().count(), usize::from(menu.metres()), "{menu:?}");
        }
    }

    #[test]
    fn dishes_follow_the_table_in_order() {
        assert!(DISHES.iter().zip(1..).all(|(dish, metre)| dish.metre == metre));
    }

    #[test]
    fn longer_menus_cost_more_but_less_per_metre() {
        let per_metre = |menu: Menu| menu.price_cents() / u32::from(menu.metres());
        assert!(Menu::ALL.windows(2).all(|pair| pair[0].price_cents() < pair[1].price_cents()));
        assert!(Menu::ALL.windows(2).all(|pair| per_metre(pair[0]) > per_metre(pair[1])));
    }

    #[test]
    fn slugs_and_durations_are_readable() {
        assert!(Menu::ALL.into_iter().all(|menu| menu.slug().parse() == Ok(menu)));
        assert_eq!(Menu::Tre.duration(), "1 hora y media");
        assert_eq!(Menu::Dodici.duration(), "3 horas y media");
        assert_eq!("quattro".parse::<Menu>(), Err(()));
    }
}
