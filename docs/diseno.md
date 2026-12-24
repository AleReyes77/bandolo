# Diseño

## La idea

*Bandolo* es, en italiano, la punta de la madeja: el cabo que hay que encontrar para empezar. El restaurante sirve la pasta en un solo hilo y se pide por metros: 3, 7 o 12. Cada metro es un plato.

El sitio hace lo mismo que la mesa. Un hilo de pasta en 3D escribe el nombre en la portada y, sin cortarse nunca, se convierte en lo que cada sección necesita.

| Sección | Figura del hilo | Qué cuenta |
| --- | --- | --- |
| Portada | `palabra` | Escribe «bandolo» |
| Qué quiere decir | `marco` | Rodea la definición |
| De dónde viene | `madeja` | Enmarca las fotos |
| Película | `linea` | Se tensa y la pantalla se abre desde ahí |
| Por metros | `regla` | Une los platos y se acaba después del último |
| La sala | `nido` | Un nido de pasta en la esquina |
| Reservar | `plato3`, `plato7`, `plato12` | Tinta de calamar; crece con los metros elegidos |
| Reserva hecha | `lazo` | Un nudo «para que no se te olvide» |
| Reserva cancelada | `suelto` | El nudo se deshace |
| Despedida | `ciao` | Con una aceituna de punto |

La figura se pide con `data-hilo` en la plantilla y se dibuja en `web/src/scene/shapes.ts`.

## Color

| Nombre | Valor | Uso |
| --- | --- | --- |
| Amarone | `#3b0918` | Portada, película y despedida |
| Mortadela | `#f2c4bd` | El origen y la sala |
| Yema | `#f5a81c` | Reservar y botones |
| Albahaca | `#17331f` | Los platos |
| Burrata | `#f7f5f2` | Campos y textos sobre video |

Cada sección lleva un tono en `data-tono` y el fondo de toda la página cambia con ella.

## Movimiento

- **Fotos** (`motion/ribbons.ts`): entran y salen cortadas en siete tiras, como masa en el cortador de tagliatelle.
- **Títulos** (`motion/dough.ts`): cada línea se estira hasta llenar el renglón cambiando el ancho real de la letra variable, sin deformarla.
- **Textos** (`motion/reveal.ts`): línea por línea, y se van igual de rápido.
- **Cursor y botones** (`motion/pointer.ts`): una yema sigue el cursor, los botones atraen y el hilo se aparta.
- **Entre páginas**: transiciones de vista del navegador, sin recargar una aplicación entera.

## Lo que se cuidó

- **Rendimiento.** El hilo vive en una textura de 1600 puntos; la tarjeta gráfica arma el tubo, la luz y la sombra. Si un equipo no llega, baja la resolución del hilo, no la fluidez. Three.js se descarga aparte y el texto no lo espera.
- **Sin 3D o sin JavaScript** queda la firma en SVG, y la carta y las fotos se ven igual.
- **Con movimiento reducido** no hay desplazamiento suave ni secciones fijas: todo está a la vista.
- **Teclado y lectores de pantalla.** Todo lo que se elige es un control real, con foco visible y errores ligados a su campo.
- **Reservar siempre a mano.** Al bajar, la barra se retira y solo queda ese botón.
