//! Buscar a quien llama por teléfono, aunque su nombre se escriba sin tildes.

use super::booking::Contact;

/// Lo que se busca, ya simplificado.
pub struct Search {
    text: String,
    /// Solo si parece un teléfono: así «085-000» encuentra «+39 085 000 0012».
    digits: Option<String>,
}

impl Search {
    /// Con menos de dos letras saldría casi todo.
    pub fn new(query: &str) -> Option<Self> {
        let text = plain(query.trim());
        let numeric = query.chars().all(|c| c.is_ascii_digit() || "+-() .".contains(c));
        let digits = Some(digits(query)).filter(|digits| numeric && digits.len() >= 4);
        (text.chars().count() >= 2).then_some(Self { text, digits })
    }

    pub fn finds(&self, contact: &Contact, code: Option<&str>) -> bool {
        [Some(contact.name.as_str()), Some(&contact.email), code]
            .into_iter()
            .flatten()
            .any(|field| plain(field).contains(&self.text))
            || self.digits.as_ref().is_some_and(|wanted| digits(&contact.phone).contains(wanted))
    }
}

fn digits(text: &str) -> String {
    text.chars().filter(char::is_ascii_digit).collect()
}

/// Minúsculas y sin tildes: «Lucía» y «LUCIA» son lo mismo.
fn plain(text: &str) -> String {
    text.chars()
        .flat_map(char::to_lowercase)
        .map(|letter| match letter {
            'á' | 'à' | 'â' | 'ä' | 'ã' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'ö' | 'õ' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ñ' => 'n',
            'ç' => 'c',
            other => other,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn finds(query: &str) -> bool {
        let contact =
            Contact { name: "Lucía Núñez".into(), email: "lu@ejemplo.com".into(), phone: "+39 085 000 0012".into() };
        Search::new(query).is_some_and(|search| search.finds(&contact, Some("ABCD2345")))
    }

    #[test]
    fn people_are_found_by_name_email_phone_or_code() {
        assert!(
            ["lucia", "NUÑEZ", "nunez", " lu@ejemplo ", "abcd2345", "085-000", "0850000012"].into_iter().all(finds)
        );
        assert!(!["", "l", "marco", "9999", "12"].into_iter().any(finds));
    }
}
