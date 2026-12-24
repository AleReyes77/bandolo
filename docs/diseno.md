# Diseño

## La idea

*Mattarello* es, en italiano, el rodillo de madera con el que se extiende la pasta. El restaurante la abre a mano sobre la mesa y la sirve por metros: 3, 7 o 12. Cada metro es un plato.

El sitio usa las mismas herramientas que la cocina, y cada una tiene un trabajo:

- **El rodillo** separa las secciones, estira los títulos y lleva el telón al cambiar de página.
- **El hilo de pasta** escribe el nombre y se convierte en lo que cada sección necesita.
- **Las cuerdas de la chitarra** son la retícula. Están en toda la página y vibran cuando algo las cruza.

## El recorrido

| Capítulo | Figura del hilo | Qué pasa |
| --- | --- | --- |
| Portada | `palabra`, `paso` | El hilo escribe «mattarello» sobre la puerta. Al bajar se entra al restaurante y el hilo mide lo andado |
| 01 El rodillo | `margen` | El rodillo baja con la página; cada renglón pasa de contorno estrecho a letra ancha y llena |
| 02 La masa | `madeja` | Fotos del amasado |
| Película | `linea` | El hilo se tensa y la pantalla se abre desde ahí |
| 03 La chitarra | `haz` | Las líneas de la retícula se juntan hasta ser cuerdas que se tocan y suenan |
| 04 La carta | `regla` | Une los platos y se acaba después del último |
| 05 La mesa | `nido` | La sala, la cava y el pueblo |
| Reservar | `plato3`, `plato7`, `plato12` | El plato crece con los metros elegidos |
| Reserva hecha | `lazo` | Un lazo «para que no se te olvide» |
| Reserva cancelada | `suelto` | El lazo se deshace |
| Despedida | `ciao` | Con una aceituna de punto |

La figura se pide con `data-hilo` en la plantilla y se dibuja en `web/src/scene/shapes.ts`. El rodillo descansa en las secciones con `data-borde` y recorre las que tienen `data-rueda` (`web/src/motion/rolling.ts`).

## Entrar al restaurante

La portada une dos gestos: bajar hace caminar y arrastrar hace mirar hacia cualquier lado.

- **El plano** (`scene/rooms.ts`): tres fotos de 360° proyectadas sobre paredes medidas en metros. Las puertas unen una sala con otra, así que todo es un solo camino sin cortes. Ahí se cambian los pasos, las direcciones y el momento en que se abre cada puerta.
- **La fachada** es un montaje de fotos reales a color natural, delante de una plaza de Palermo. El letrero lleva pintado el nombre de la casa. Sus medidas están en `scripts/media/medidas.mjs`; si cambian la puerta o la distancia, se cambian también en `rooms.ts`.
- **El dibujo** (`scene/walk.ts`): un sombreador busca, para cada píxel, en qué pared cae la mirada. Las hojas de las puertas giran de verdad y dejan ver la sala siguiente.
- **Los gestos** (`motion/entrance.ts`): ratón, dedo, flechas del teclado o el botón «Dar la vuelta». Al seguir bajando, la mirada vuelve sola al camino. Con el dedo, de lado mira y hacia abajo baja.

**Por qué fotos y no video.** Un video solo enseña lo que grabó: no deja girar la cabeza, y moverlo con la página da tirones. Una secuencia de cientos de fotogramas tampoco gira y pesa más. Con tres panorámicas se ve todo, y el recorrido completo ocupa 2,2 MB en una pantalla grande y 1,1 MB en un teléfono. Primero llega una miniatura borrosa de cada sala y después cada cara a tamaño real, empezando por la que se tiene delante.

## Color

| Nombre | Valor | Uso |
| --- | --- | --- |
| Harina | `#efeeea` | Fondo principal |
| Azul | `#1a3bd1` | Portada, reservar y botones |
| Noche | `#0d1130` | Textos, película, carta y despedida |

El azul es el del papel en que las tiendas italianas envolvían la pasta. El amarillo y la madera no son colores de la interfaz: solo salen del hilo, del rodillo y de las fotos.

Cada sección lleva un tono en `data-tono`. Las de clase `lamina` llegan con su propio fondo, bajo el rodillo; las demás toman el de la página.

Todas las fotos pasan por el mismo revelado en `scripts/media/fotos.mjs`: sombras azules, luces de harina y menos saturación. La fachada de la portada no: conserva sus colores de día.

## Movimiento

- **Títulos** (`motion/dough.ts`): cambian el ancho real de la letra variable, sin deformarla.
- **Fotos con ratón** (`scene/photos.ts`): las dibuja un sombreador. Entran en siete tiras, se comban con la velocidad y hacen ondas bajo el cursor.
- **Fotos con el dedo** (`motion/ribbons.ts`): las mismas tiras en HTML, que siguen el dedo sin retraso.
- **Cuerdas** (`motion/strings.ts`): una vibración amortiguada que nace donde se toca.
- **Cambio de página** (`ui/router.ts`, `ui/curtain.ts`): se pide el HTML y se cambia el contenido sin recargar. Si algo falla, el navegador abre la página como siempre.
- **Carga** (`ui/curtain.ts`): solo la ve quien llega de fuera, y su número sigue la descarga real.
- **Sonido** (`lib/sound.ts`): apagado al llegar. Las cuerdas y la madera se generan al momento.

## En el teléfono

No es la versión de escritorio apilada. La firma va en vertical, los títulos se parten en renglones cortos para que haya sitio donde estirarlos, los platos se deslizan con el dedo y encajan, y la retícula tiene la mitad de columnas. Las cuerdas solo se tocan en su sección, para no estorbar al bajar.

## Lo que se cuidó

- **Rendimiento.** El hilo vive en una textura de 1600 puntos; la tarjeta gráfica arma el tubo, la luz y la sombra. Si un equipo no llega, baja la resolución de la escena, no la fluidez. Three.js se descarga aparte y el texto no lo espera.
- **Sin 3D o sin JavaScript** quedan la foto de la fachada y la firma en SVG; la carta y las fotos se ven igual.
- **Con movimiento reducido** no se camina: se pasa de una sala a la siguiente, y se puede mirar alrededor. Tampoco hay desplazamiento suave, telón ni secciones fijas: todo está a la vista.
- **Teclado y lectores de pantalla.** Todo lo que se elige es un control real, con foco visible y errores ligados a su campo. Al cambiar de página el foco pasa al contenido nuevo.
- **Reservar siempre a mano.** Al bajar, la barra se retira y solo queda ese botón. Si el sonido está encendido, queda también el de apagarlo.
