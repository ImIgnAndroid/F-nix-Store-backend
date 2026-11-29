# F-nix-Store-backend
Proyecto de gestión de procesos en la nube, Azure Front Door, Azure SQL, Azure Blob Storage y Nginx.

## GameStore (estáticos de Fénix Store)

Front estático de la tienda en `GameStore/` (`index.html`, `404.html`, `css/styles.css`, `js/app.js`, `images/*.webp`), diseñado con la skill [taste-skill](https://github.com/Leonxlnx/taste-skill).

- Servir la carpeta `GameStore/` como raíz (Nginx: `root .../GameStore; error_page 404 /404.html;`). `404.html` usa rutas absolutas (`/css`, `/js`, `/images`).
- El catálogo se lee de los atributos `data-*` de cada tarjeta `[data-game]`; el carrito se guarda en `localStorage` (`fenix-store:cart`).
- Para pruebas: `window.FenixStore` expone `games()`, `getCart()`, `addToCart(id)`, `setQty(id, n)`, `removeFromCart(id)`, `clearCart()`, `count()`, `total()`. Eventos: `fenix:cart-change` y `fenix:checkout` (punto de integración con el backend).
