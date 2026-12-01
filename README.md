# F-nix-Store-backend

FenixStore separa el sitio estático de la API:

- `GameStore/` contiene el frontend estático (HTML, CSS, JavaScript e imágenes).
- Azure Blob Storage (`$web`) aloja el frontend y Azure Front Door lo distribuye.
- La API prevista usa FastAPI detrás de Nginx y consulta Azure Database for PostgreSQL.
- El navegador consume la API por HTTPS bajo `/api/*`; no se conecta directamente a PostgreSQL.

La API FastAPI vive en `backend/`; su despliegue en Azure todavía está pendiente. No se versionan credenciales ni datos privados. La guía de despliegue está en [`docs/despliegue-ubuntu.md`](docs/despliegue-ubuntu.md).

## GameStore (estáticos de Fénix Store)

Frontend estático en `GameStore/` (`index.html`, `404.html`, `css/styles.css`, `js/app.js`, `images/*.webp`).

- Publicar el contenido en el contenedor `$web`; `404.html` usa rutas absolutas (`/css`, `/js`, `/images`).
- El catálogo se carga desde `GET /api/products`; las tarjetas HTML con atributos `data-*` sirven como respaldo temporal si la API no está disponible. El carrito se guarda en `localStorage` (`fenix-store:cart`).
- Para pruebas, `window.FenixStore` expone `games()`, `getCart()`, `addToCart(id)`, `setQty(id, n)`, `removeFromCart(id)`, `clearCart()`, `count()` y `total()`. Los eventos `fenix:cart-change` y `fenix:checkout` son útiles para la integración; validar el contrato antes de conectar el checkout a la API.

## Integración prevista

- Mantener las rutas de archivos estáticos en Blob Storage/Front Door.
- Enrutar `/api/*` a Nginx en la VM y desde Nginx a FastAPI.
- Desactivar la caché de Front Door para `/api/*`.
- Guardar secretos en variables de entorno fuera del repositorio; nunca incluir `.env`, claves SSH o contraseñas en commits.

## Backend local

Requiere Python 3.11 o posterior. El entorno local se gestiona con `uv` y `.venv`.

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install uv
.\.venv\Scripts\uv.exe sync
.\.venv\Scripts\uv.exe run pytest
.\.venv\Scripts\uv.exe run uvicorn backend.app.main:app --reload
```

La API expone `GET /api/health`, `GET /api/health/database`, `GET /api/categories`, `GET /api/products` y `GET /api/products/{id}`. FastAPI genera la documentación interactiva en `/docs` cuando se accede directamente al backend.

Para consultar productos y categorías, copia `.env.example` a `.env` y define `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` y `DB_SSLMODE`. `.env` está ignorado por Git. Sin configuración de base de datos, la API responde `503` en las rutas de datos; `/api/health` solo comprueba que el proceso está activo. Los tests usan SQLite temporal y no necesitan secretos ni acceso a Azure.

### Inicializar PostgreSQL

La API no crea ni modifica tablas automáticamente. Desde un entorno con conectividad privada a PostgreSQL, ejecuta el SQL de esquema y catálogo inicial en `backend/sql/init.sql` una sola vez (es idempotente). Por ejemplo, desde `psql` conectado a la base `fenixstore`:

```text
\i backend/sql/init.sql
```

El usuario de aplicación necesita permisos para crear tablas en el esquema `public` la primera vez. Para los despliegues posteriores, conserva el esquema y aplica cambios mediante migraciones revisadas.

### Despliegue en la VM

La VM necesita conectividad privada a PostgreSQL. Clona/actualiza este repositorio allí, crea el venv e instala `uv` dentro de él, ejecuta `uv sync --no-dev`, configura las variables como un archivo de entorno protegido para el servicio, aplica `backend/sql/init.sql` y ejecuta FastAPI bajo `systemd` escuchando en `127.0.0.1:8000`. Nginx debe actuar como proxy; no expongas el puerto 8000 ni PostgreSQL a Internet. Front Door debe enrutar `/api/*` al origen de la VM sin caché. El frontend actualizado debe publicarse nuevamente en `$web`.
