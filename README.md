# La Casa del Mattarello

Sitio de un restaurante italiano ficticio donde la pasta se extiende a mano y se pide por metros. Se entra bajando por la página y se puede mirar en 360° dentro de cada sala. Tiene carta, reservas reales con control de mesas, lista de espera y un panel para el personal.

**Rust** (Axum, SQLite, Askama) · **TypeScript** (Three.js, GSAP, Lenis)

![La palabra mattarello escrita con un hilo de pasta sobre la fachada del restaurante, con su letrero, sus toldos y las mesas puestas](static/img/compartir.webp)

## Abrirlo

En VS Code: abre esta carpeta y pulsa **F5**. Compila todo, arranca el servidor y abre el navegador.

Desde la terminal:

```sh
npm install   # solo la primera vez
npm start     # http://localhost:5560
```

Hace falta [Rust](https://rustup.rs) y [Node.js](https://nodejs.org) 20 o posterior. La base de datos se crea sola en `data/`.

El panel del restaurante está en `/admin`. En desarrollo, la terminal muestra una clave nueva en cada arranque. Desde ahí se puede:

- ver las reservas de cada día, con los asientos ocupados y el ingreso previsto, y cambiar su estado
- cerrar un día y volver a abrirlo
- atender la lista de espera
- buscar a una persona por nombre, correo, teléfono o código, y corregir o borrar sus datos

### Verlo con Go Live

Go Live solo sirve archivos: no ejecuta Rust. Este comando guarda en `vista/` una copia del sitio, y la configuración de VS Code ya la abre:

```sh
npm run vista   # después, botón Go Live
```

En esa copia se ve todo, pero las reservas no se guardan y no hay panel. Al cambiar el código hay que repetir el comando.

## Dónde está cada cosa

| Carpeta | Contenido |
| --- | --- |
| `src/domain/` | Reglas del restaurante: menús, calendario, mesas y validación. No sabe nada de web ni de base de datos |
| `src/store/` | Consultas a SQLite |
| `migrations/` | Las tablas de la base de datos, en orden |
| `src/http/` | Rutas, API, panel, seguridad y límites |
| `templates/` | HTML de cada página |
| `web/src/scene/` | La escena 3D: recorrido de 360°, hilo, rodillo, harina, fotos y sombreadores |
| `web/src/motion/` | Entrada al restaurante y animaciones de títulos, fotos, cuerdas, textos y cursor |
| `web/src/ui/` | Menú, telón, cambio de página sin recargar, reloj e índice |
| `web/src/booking/` | Formulario de reserva |
| `web/css/` | Estilos |
| `static/` | Fotos en AVIF y WebP, video, música y tipografías |
| `scripts/media/` | De los originales a las fotos, las salas de 360°, el corto y la música |
| `tests/` | Pruebas de extremo a extremo |

Para cambiar platos o precios: `src/domain/menu.rs`. Mesas: `src/domain/room.rs`. Horarios y festivos: `src/domain/calendar.rs`. Los textos están en `templates/`.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm start` | Compila la interfaz y arranca el servidor |
| `npm run vista` | Guarda una copia en `vista/` para Go Live |
| `npm run watch` | Recompila la interfaz al guardar; se usa junto al servidor |
| `npm test` | Pruebas de Rust |
| `npm run lint` | Análisis con Clippy |
| `npm run typecheck` | Revisa los tipos de TypeScript |

## Cómo se evita reservar dos veces la misma mesa

El día se divide en medias horas y cada reserva ocupa las suyas. La base de datos tiene una clave única por mesa, día y media hora: si dos personas piden la última mesa a la vez, solo una entra y la otra recibe las horas que quedan. Un reintento con la misma clave de idempotencia devuelve la reserva ya hecha en lugar de crear otra. Hay una prueba que lanza pedidos simultáneos.

## Publicarlo

```sh
npm run release   # deja el ejecutable en target/release
```

El servidor necesita el ejecutable, `dist/` y `static/`. Con Docker, la imagen ya trae todo:

```sh
docker build -t mattarello .
docker run -p 8080:8080 -v mattarello:/app/data -e BASE_URL=https://tu-dominio.com -e ADMIN_PASSWORD=... mattarello
```

En los dos casos la configuración va en variables de entorno. Sin Docker, copia `.env.example` como `.env`. Hay que definir al menos:

- `APP_ENV=production`
- `BASE_URL`, con la dirección pública
- `ADMIN_PASSWORD`, de 16 caracteres o más
- `TRUST_PROXY=true`, solo si hay un proxy propio delante

SQLite sirve bien para un restaurante en un solo servidor. Para varios servidores a la vez habría que pasar `src/store/` a PostgreSQL; el resto no cambia.

## Más

- [Diseño](docs/diseno.md)
- [Créditos de fotos, video y tipografías](docs/creditos.md)

## Licencia

© 2026 Alejandro Reyes. Todos los derechos reservados; el detalle está en [LICENSE](LICENSE). Las fotos, los clips, las tipografías y las bibliotecas conservan la licencia de sus autores.
