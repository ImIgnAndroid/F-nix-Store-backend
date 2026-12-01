# Despliegue de FenixStore en Ubuntu y Azure

Guía para llevar el backend FastAPI y el frontend actual a la infraestructura Azure. Ejecuta los pasos en orden. Los nombres de host, usuarios, IP y recursos deben confirmarse en Azure; no uses valores históricos sin verificarlos.

## 1. Qué se va a desplegar

- `GameStore/`: sitio estático publicado en el contenedor `$web` de Azure Blob Storage.
- Azure Front Door: sirve los archivos estáticos y enruta `/api/*` hacia el origen de la VM.
- VM Ubuntu: Nginx recibe las solicitudes y las reenvía a FastAPI en `127.0.0.1:8000`.
- PostgreSQL Flexible Server: almacena `categories` y `products` y solo debe ser accesible por la red privada.

El API implementado es de solo lectura para el catálogo. No hay autenticación administrativa, escritura de productos ni registro de pedidos. El checkout del front todavía no procesa pagos ni persiste órdenes.

## 2. Confirmaciones en Azure antes de conectarte

En Azure Portal verifica:

1. La VM está en ejecución. Anota su IP pública actual, usuario administrador y región.
2. Tienes en tu computadora la clave privada `.pem` que corresponde a esa VM.
3. La VM y PostgreSQL usan la conectividad privada prevista. Anota el hostname completo de PostgreSQL desde su página **Overview**.
4. El servidor PostgreSQL y la base `fenixstore` están disponibles. El usuario de aplicación es `fenixapp`.
5. El NSG permite SSH (TCP 22) solo desde tu IP administrativa. No abras PostgreSQL (5432) ni el puerto 8000 a Internet.
6. Cambia la contraseña que se compartió anteriormente; no la reutilices. Guarda la nueva en un gestor seguro.

No cambies los rangos de VNet/subred para este despliegue. Las notas históricas contienen rangos distintos; usa los valores efectivos que muestra Azure.

## 3. Entrar a Ubuntu por SSH

Desde PowerShell en tu computadora, sustituye la ruta, usuario e IP por los actuales:

```powershell
ssh -i "$env:USERPROFILE\Downloads\<archivo-clave>.pem" <usuario-linux>@<ip-publica-actual>
```

Al entrar, confirma la cuenta y el directorio:

```bash
whoami
pwd
```

Si aparece `Permission denied (publickey)`, verifica que usuario, IP y clave correspondan a esa VM. No compartas ni subas el `.pem`.

## 4. Actualizar el código en la VM

Si el repositorio ya está clonado:

```bash
cd ~/F-nix-Store-backend
git pull --ff-only origin main
```

Si todavía no está clonado:

```bash
cd ~
git clone https://github.com/ImIgnAndroid/F-nix-Store-backend.git
cd ~/F-nix-Store-backend
```

Comprueba que están presentes `backend/`, `GameStore/`, `pyproject.toml` y `uv.lock`.

## 5. Instalar dependencias del servidor

Ubuntu 24.04 incluye una versión de Python adecuada para el proyecto. Instala las herramientas necesarias:

```bash
sudo apt update
sudo apt install -y git python3-venv python3-pip postgresql-client nginx
```

Desde la raíz del repositorio, crea el entorno e instala `uv` y las dependencias bloqueadas:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install uv
.venv/bin/uv sync --no-dev
```

No instales las dependencias globalmente ni copies el entorno `.venv` de Windows a Ubuntu; debe crearse en la VM.

## 6. Configurar las variables privadas de PostgreSQL

Crea un archivo de entorno del sistema, no un `.env` dentro del repositorio:

```bash
sudo nano /etc/fenixstore-api.env
```

Agrega estos valores usando el hostname real copiado de Azure y la contraseña nueva:

```dotenv
DB_HOST=<hostname-privado-de-postgresql>
DB_PORT=5432
DB_NAME=fenixstore
DB_USER=fenixapp
DB_PASSWORD=<secreto-nuevo>
DB_SSLMODE=require
```

Guarda y limita el acceso al archivo. Sustituye `<grupo-linux>` por el grupo principal que muestra `id -gn`:

```bash
sudo chown root:<grupo-linux> /etc/fenixstore-api.env
sudo chmod 640 /etc/fenixstore-api.env
```

No pegues la contraseña en comandos, documentación, GitHub ni mensajes. Si la VM no puede resolver el hostname privado o conectarse al puerto 5432, detente y revisa la VNet, DNS privado, NSG y delegación de subred en Azure.

## 7. Crear las tablas y cargar el catálogo inicial

El API no crea tablas automáticamente. Ejecuta el SQL de esquema y datos iniciales con el usuario `fenixapp`; `-W` solicita la contraseña de forma interactiva:

```bash
psql "host=<hostname-privado-de-postgresql> port=5432 dbname=fenixstore user=fenixapp sslmode=require" -W -v ON_ERROR_STOP=1 -f backend/sql/init.sql
```

El script es repetible para el catálogo de ejemplo y crea las tablas `categories` y `products`. El usuario necesita permiso `CREATE` en el esquema `public` durante esta inicialización. Si el script informa que una tabla existente no coincide con el esquema, no la elimines: revisa la estructura antes de migrar datos.

## 8. Crear el servicio FastAPI

Obtén el usuario y el grupo del paso 3:

```bash
whoami
id -gn
```

Crea el servicio:

```bash
sudo nano /etc/systemd/system/fenixstore-api.service
```

Usa esta plantilla y reemplaza `<usuario-linux>` y `<grupo-linux>` por los valores reales. La ruta supone que el repositorio está en `/home/<usuario-linux>/F-nix-Store-backend`:

```ini
[Unit]
Description=FenixStore FastAPI
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=<usuario-linux>
Group=<grupo-linux>
WorkingDirectory=/home/<usuario-linux>/F-nix-Store-backend
EnvironmentFile=/etc/fenixstore-api.env
ExecStart=/home/<usuario-linux>/F-nix-Store-backend/.venv/bin/uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Activa el servicio y comprueba su estado:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now fenixstore-api
sudo systemctl status fenixstore-api --no-pager
```

Revisa los registros si falla:

```bash
sudo journalctl -u fenixstore-api -n 50 --no-pager
```

Desde la VM, valida salud, conexión a PostgreSQL y catálogo:

```bash
curl -i http://127.0.0.1:8000/api/health
curl -i http://127.0.0.1:8000/api/health/database
curl -i http://127.0.0.1:8000/api/products
curl -i http://127.0.0.1:8000/api/categories
```

Se espera HTTP 200 en esas cuatro rutas. `/api/health` solo comprueba el proceso; `/api/health/database` confirma la conexión al motor.

## 9. Configurar Nginx y proteger el origen

Nginx debe enviar `/api/` a `http://127.0.0.1:8000`, conservar el prefijo `/api` y reenviar los encabezados `Host`, `X-Real-IP`, `X-Forwarded-For` y `X-Forwarded-Proto`. No publiques el puerto 8000.

Antes de crear una configuración HTTPS, confirma un nombre DNS válido para la IP pública de la VM y un certificado cuyo nombre coincida. No uses un certificado autofirmado como solución de producción ni habilites HTTPS en Front Door contra una IP sin certificado válido.

Cuando tengas el hostname y certificado, crea `/etc/nginx/sites-available/fenixstore-api` con una configuración equivalente a esta. Reemplaza `<hostname-con-certificado>`, las rutas del certificado y `<FDID-vigente>` por valores confirmados. El bloque `map` debe estar en el contexto `http` de Nginx; los archivos de `sites-available` de Ubuntu normalmente se incluyen dentro de ese contexto.

```nginx
map $http_x_azure_fdid $fenixstore_front_door_ok {
    default 0;
    "<FDID-vigente>" 1;
}

server {
    listen 443 ssl;
    server_name <hostname-con-certificado>;

    ssl_certificate /etc/letsencrypt/live/<hostname-con-certificado>/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/<hostname-con-certificado>/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    location = /api/health {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /api/ {
        if ($fenixstore_front_door_ok = 0) {
            return 403;
        }

        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

La excepción exacta de `/api/health` permite que una sonda de Front Door compruebe el origen. Por eso el NSG debe aceptar el puerto 443 únicamente desde `AzureFrontDoor.Backend`. Si el certificado se obtiene con un reto HTTP, abre el puerto 80 solo durante ese reto y vuelve a restringirlo al terminar.

Activa el sitio. Si ya existe el enlace, no lo vuelvas a crear:

```bash
sudo ln -s /etc/nginx/sites-available/fenixstore-api /etc/nginx/sites-enabled/fenixstore-api
```

En Nginx y en el NSG, limita el origen a lo necesario:

- SSH (22): solo tu IP administrativa.
- HTTPS (443): tráfico del servicio `AzureFrontDoor.Backend`, una vez que el origen tenga certificado válido.
- HTTP (80): solo durante una validación controlada o el reto del certificado; ciérralo o restrínjelo después.
- PostgreSQL (5432): privado desde la VM; nunca como puerto público.
- FastAPI (8000): solo `127.0.0.1`.

Valida además el encabezado `X-Azure-FDID` en el origen usando el identificador vigente del perfil de Front Door. Si configuras una sonda de salud en Front Door, permite específicamente `GET /api/health` y comprueba que la validación del encabezado no marque la sonda como no saludable.

Después de configurar Nginx:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Prueba el proxy desde la VM antes de continuar:

```bash
curl --resolve <hostname-con-certificado>:443:127.0.0.1 -i https://<hostname-con-certificado>/api/health
```

## 10. Enrutar `/api/*` con Azure Front Door

En el perfil de Front Door:

1. Crea un grupo de origen para la API y agrega la VM usando el hostname que coincide con su certificado.
2. Configura el protocolo del origen como **HTTPS** y el encabezado del host de origen con ese mismo hostname.
3. Añade una sonda `GET /api/health`.
4. Crea una ruta con el patrón `/api/*` hacia ese grupo de origen.
5. Desactiva el almacenamiento en caché para esta ruta.
6. Comprueba que `/api/*` se asocie al origen de la API y no termine en el origen estático `/*`.
7. Conserva la ruta estática hacia Blob Storage para HTML, CSS, JavaScript e imágenes.

Comprueba desde el endpoint HTTPS de Front Door:

```text
https://<endpoint-front-door>/api/health
https://<endpoint-front-door>/api/health/database
https://<endpoint-front-door>/api/products
https://<endpoint-front-door>/api/categories
```

No copies la IP de la VM al código JavaScript: el front usa rutas relativas `/api/...` en el mismo dominio.

## 11. Publicar el front y probar la tienda

Sube el contenido de `GameStore/` —incluidos `index.html`, `404.html`, `css/`, `js/` e `images/`— al contenedor `$web`. No subas el backend ni archivos `.env`.

Abre el dominio HTTPS de Front Door y verifica:

1. Que aparezcan los productos de PostgreSQL y los filtros de categorías.
2. Que cambien el destacado y el contador del catálogo según la respuesta del API.
3. Que el carrito siga funcionando y conservando su estado local.
4. Que no aparezca el aviso de respaldo por API no disponible.
5. Que en las herramientas de red del navegador las solicitudes `/api/products` y `/api/categories` devuelvan HTTP 200 y no tengan caché.

El aviso de respaldo indica que se está mostrando el catálogo estático publicado en el HTML; sirve para continuidad visual, pero no confirma que la integración con la base de datos funcione.

## 12. Actualizaciones posteriores

Cuando publiques cambios nuevos:

```bash
cd ~/F-nix-Store-backend
git pull --ff-only origin main
.venv/bin/uv sync --no-dev
sudo systemctl restart fenixstore-api
sudo systemctl status fenixstore-api --no-pager
```

Si cambió el frontend, vuelve a publicar `GameStore/` en `$web`. Si cambia el esquema de base de datos, prepara y revisa una migración antes de aplicarla; no elimines tablas para “reiniciar” la base.
