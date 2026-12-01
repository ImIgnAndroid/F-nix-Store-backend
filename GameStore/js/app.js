/* ==========================================================================
   Fénix Store · app.js
   - El catálogo inicial viene del HTML y se actualiza desde /api/products.
   - Carrito persistido en localStorage ("fenix-store:cart").
   - Filtros, búsqueda y orden del catálogo.
   - Destacado del hero elegible por miniaturas (sin rotación automática).
   - Momento "cursor-spotlight" del hero y entrada única al cargar.
   - API pública en window.FenixStore para las pruebas.
   ========================================================================== */
(() => {
  "use strict";

  const STORAGE_KEY = "fenix-store:cart";
  const MAX_QTY = 10;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  const money = new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: 2,
  });
  const formatPrice = (n) => money.format(n).replace(/\u00a0/g, " ");

  /* ---------- Catálogo (desde el DOM) ---------- */
  const catalog = new Map(
    $$("[data-game]").map((el) => [
      el.dataset.id,
      {
        id: el.dataset.id,
        title: el.dataset.title,
        short: el.dataset.short || el.dataset.title,
        price: Number.parseFloat(el.dataset.price),
        genres: (el.dataset.genres || "").split(/\s+/).filter(Boolean),
        order: Number.parseInt(el.dataset.order, 10) || 0,
        meta: el.dataset.meta || "",
        image: el.dataset.image,
        alt: el.dataset.alt || "",
        el,
      },
    ])
  );

  function buildGameCard(game) {
    const card = document.createElement("li");
    card.className = "card game";
    card.dataset.game = "";
    card.dataset.id = game.id;
    card.dataset.title = game.title;
    card.dataset.short = game.short;
    card.dataset.price = String(game.price);
    card.dataset.genres = game.genres.join(" ");
    card.dataset.order = String(game.order);
    card.dataset.meta = game.meta;
    card.dataset.image = game.image;
    card.dataset.alt = game.alt;

    const mediaLink = document.createElement("a");
    mediaLink.className = "game__media m-zoom";
    mediaLink.href = "#destacado";
    mediaLink.dataset.show = game.id;
    mediaLink.setAttribute("aria-label", `Destacar ${game.title}`);
    mediaLink.addEventListener("click", () => showFeatured(game.id));
    const image = document.createElement("img");
    image.src = game.image;
    image.width = 1280;
    image.height = 720;
    image.alt = game.alt;
    image.loading = "lazy";
    mediaLink.append(image);

    const body = document.createElement("div");
    body.className = "game__body";
    const meta = document.createElement("p");
    meta.className = "game__meta";
    meta.textContent = game.meta;
    const title = document.createElement("h3");
    title.className = "game__title";
    title.textContent = game.title;
    const description = document.createElement("p");
    description.className = "game__text";
    description.textContent = game.description;
    const platforms = document.createElement("ul");
    platforms.className = "tags";
    platforms.setAttribute("aria-label", "Plataformas");
    game.platforms.forEach((platform) => {
      const item = document.createElement("li");
      item.textContent = platform;
      platforms.append(item);
    });
    body.append(meta, title, description, platforms);

    const footer = document.createElement("div");
    footer.className = "game__foot";
    const price = document.createElement("span");
    price.className = "price";
    price.dataset.assumed = "";
    price.textContent = formatPrice(Number(game.price));
    const addButton = document.createElement("button");
    addButton.className = "btn btn--primary btn--sm";
    addButton.type = "button";
    addButton.dataset.add = "";
    addButton.dataset.id = game.id;
    addButton.textContent = "Añadir al carrito";
    footer.append(price, addButton);

    card.append(mediaLink, body, footer);
    return card;
  }

  function normalizeApiProduct(product) {
    if (
      !product ||
      typeof product.id !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(product.id) ||
      typeof product.title !== "string" ||
      typeof product.short !== "string" ||
      typeof product.description !== "string" ||
      !Number.isFinite(Number(product.price)) ||
      !Array.isArray(product.genres) ||
      !product.genres.every((genre) => typeof genre === "string") ||
      !Array.isArray(product.platforms) ||
      !product.platforms.every((platform) => typeof platform === "string") ||
      typeof product.order !== "number" ||
      typeof product.meta !== "string" ||
      typeof product.image !== "string" ||
      !/^images\/[a-z0-9._/-]+$/i.test(product.image) ||
      product.image.includes("..") ||
      typeof product.alt !== "string"
    ) {
      throw new Error("La API devolvió un producto con formato no válido.");
    }

    return {
      id: product.id,
      title: product.title,
      short: product.short,
      price: Number(product.price),
      genres: product.genres,
      order: product.order,
      meta: product.meta,
      image: product.image,
      alt: product.alt,
      description: product.description,
      platforms: product.platforms,
    };
  }

  /* ---------- Carrito ---------- */
  const readCart = () => {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((it) => it && catalog.has(it.id))
        .map((it) => ({ id: it.id, qty: Math.min(MAX_QTY, Math.max(1, Number.parseInt(it.qty, 10) || 1)) }));
    } catch {
      return [];
    }
  };

  let cart = readCart();

  const saveCart = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      /* almacenamiento no disponible (modo privado): el carrito vive en memoria */
    }
  };

  const cartCount = () => cart.reduce((sum, it) => sum + it.qty, 0);
  const cartTotal = () =>
    Math.round(cart.reduce((sum, it) => sum + catalog.get(it.id).price * it.qty, 0) * 100) / 100;

  function addToCart(id, qty = 1) {
    if (!catalog.has(id)) return false;
    const line = cart.find((it) => it.id === id);
    if (line) line.qty = Math.min(MAX_QTY, line.qty + qty);
    else cart.push({ id, qty: Math.min(MAX_QTY, qty) });
    commit({ bump: true });
    return true;
  }

  function setQty(id, qty) {
    const line = cart.find((it) => it.id === id);
    if (!line) return;
    if (qty <= 0) cart = cart.filter((it) => it.id !== id);
    else line.qty = Math.min(MAX_QTY, qty);
    commit();
  }

  function removeFromCart(id) {
    cart = cart.filter((it) => it.id !== id);
    commit();
  }

  function clearCart() {
    cart = [];
    commit();
  }

  function commit({ bump = false } = {}) {
    saveCart();
    renderCart();
    renderCount(bump);
    document.dispatchEvent(
      new CustomEvent("fenix:cart-change", { detail: { items: getCart(), count: cartCount(), total: cartTotal() } })
    );
  }

  const getCart = () =>
    cart.map((it) => {
      const g = catalog.get(it.id);
      return { id: it.id, title: g.title, price: g.price, qty: it.qty, subtotal: Math.round(g.price * it.qty * 100) / 100 };
    });

  /* ---------- Render: contador ---------- */
  const countEls = $$("[data-cart-count]");
  function renderCount(bump) {
    const n = cartCount();
    countEls.forEach((el) => {
      el.textContent = String(n);
      el.setAttribute("aria-label", `${n} ${n === 1 ? "juego" : "juegos"} en el carrito`);
      if (bump && !reducedMotion.matches) {
        el.classList.remove("is-bump");
        void el.offsetWidth; // reinicia la animación
        el.classList.add("is-bump");
      }
    });
  }

  /* ---------- Render: carrito ---------- */
  const dialog = $("#cart");
  const listEl = $("[data-cart-list]");
  const emptyEl = $("[data-cart-empty]");
  const footEl = $("[data-cart-foot]");
  const totalEl = $("[data-cart-total]");
  const statusEl = $("[data-cart-status]");

  function renderCart() {
    if (!listEl) return;
    listEl.replaceChildren(
      ...cart.map((it) => {
        const g = catalog.get(it.id);
        const li = document.createElement("li");
        li.className = "cart-item";
        li.dataset.id = it.id;
        li.innerHTML = `
          <img src="${g.image}" width="1280" height="720" alt="">
          <div class="cart-item__info">
            <div class="cart-item__top">
              <span class="cart-item__title"></span>
              <span class="cart-item__price">${formatPrice(g.price * it.qty)}</span>
            </div>
            <div class="cart-item__row">
              <div class="qty" role="group" aria-label="Cantidad">
                <button type="button" data-qty="-1" aria-label="Quitar una unidad">−</button>
                <output aria-live="polite">${it.qty}</output>
                <button type="button" data-qty="1" aria-label="Añadir una unidad" ${it.qty >= MAX_QTY ? "disabled" : ""}>+</button>
              </div>
              <button class="link cart-item__remove" type="button" data-remove>Quitar</button>
            </div>
          </div>`;
        $(".cart-item__title", li).textContent = g.title;
        return li;
      })
    );

    const empty = cart.length === 0;
    emptyEl.hidden = !empty;
    footEl.hidden = empty;
    totalEl.textContent = formatPrice(cartTotal());
    if (empty && statusEl) statusEl.textContent = "";
  }

  listEl?.addEventListener("click", (e) => {
    const item = e.target.closest(".cart-item");
    if (!item) return;
    const id = item.dataset.id;
    const line = cart.find((it) => it.id === id);
    const qtyBtn = e.target.closest("[data-qty]");
    if (qtyBtn && line) {
      setQty(id, line.qty + Number(qtyBtn.dataset.qty));
      const again = $(`.cart-item[data-id="${id}"] [data-qty="${qtyBtn.dataset.qty}"]`, listEl);
      (again && !again.disabled ? again : $("[data-cart-close]", dialog))?.focus();
      return;
    }
    if (e.target.closest("[data-remove]")) {
      removeFromCart(id);
      ($(".cart-item [data-remove]", listEl) || $("[data-cart-close]", dialog))?.focus();
    }
  });

  /* ---------- Abrir / cerrar carrito ---------- */
  function openCart() {
    if (!dialog) return;
    closeMenu();
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    document.documentElement.style.overflow = "hidden";
  }
  function closeCart() {
    if (!dialog) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }
  dialog?.addEventListener("close", () => {
    document.documentElement.style.overflow = "";
  });
  // clic en el fondo (fuera del panel) cierra
  dialog?.addEventListener("click", (e) => {
    if (e.target === dialog) closeCart();
  });

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-cart-open]")) {
      openCart();
      return;
    }
    if (e.target.closest("[data-cart-close]")) {
      closeCart();
      return;
    }
    const add = e.target.closest("[data-add]");
    if (add) {
      const id = add.dataset.id;
      if (addToCart(id)) toast(`${catalog.get(id).short} añadido al carrito`);
    }
  });

  $("[data-cart-clear]")?.addEventListener("click", () => {
    clearCart();
    $("[data-cart-close]", dialog)?.focus();
  });

  $("[data-checkout]")?.addEventListener("click", () => {
    if (!cart.length) return;
    const order = { items: getCart(), count: cartCount(), total: cartTotal(), createdAt: new Date().toISOString() };
    // Punto de integración con el backend: escuchar "fenix:checkout" o reemplazar este bloque por un fetch.
    document.dispatchEvent(new CustomEvent("fenix:checkout", { detail: order }));
    statusEl.textContent = `Pedido listo: ${order.count} ${order.count === 1 ? "juego" : "juegos"} por ${formatPrice(order.total)}. El pago se conectará con el backend.`;
  });

  /* ---------- Toast ---------- */
  const toastEl = $("[data-toast]");
  let toastTimer;
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    requestAnimationFrame(() => toastEl.classList.add("is-on"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("is-on");
      setTimeout(() => {
        if (!toastEl.classList.contains("is-on")) toastEl.textContent = "";
      }, 220);
    }, 2400);
  }

  /* ---------- Filtros del catálogo ---------- */
  const grid = $("[data-grid]");
  const searchEl = $("[data-search]");
  const sortEl = $("[data-sort]");
  let chips = $$("[data-genre]");
  const resultsEl = $("[data-results]");
  const emptyGridEl = $("[data-empty]");
  const filters = { q: "", genre: "todos", sort: "destacados" };

  const normalize = (s) =>
    (s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();

  function applyFilters() {
    if (!grid) return;
    const q = normalize(filters.q);
    const games = Array.from(catalog.values());

    games.sort((a, b) => {
      switch (filters.sort) {
        case "precio-asc": return a.price - b.price;
        case "precio-desc": return b.price - a.price;
        case "nombre": return a.title.localeCompare(b.title, "es");
        default: return a.order - b.order;
      }
    });

    let visible = 0;
    games.forEach((g) => {
      const matchGenre = filters.genre === "todos" || g.genres.includes(filters.genre);
      const matchText = !q || normalize(`${g.title} ${g.short} ${g.meta}`).includes(q);
      const show = matchGenre && matchText;
      g.el.hidden = !show;
      if (show) visible += 1;
      grid.appendChild(g.el); // reordena sin recrear nodos
    });

    resultsEl.textContent = visible === 1 ? "1 juego" : `${visible} juegos`;
    emptyGridEl.hidden = visible !== 0;
  }

  function bindGenreChips() {
    chips.forEach((chip) =>
      chip.addEventListener("click", () => {
        filters.genre = chip.dataset.genre;
        chips.forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
        applyFilters();
      })
    );
  }
  bindGenreChips();

  function renderGenreFilters(categories) {
    const fieldset = $(".chips");
    if (!fieldset) return;
    const legend = $("legend", fieldset);
    const allChip = document.createElement("button");
    allChip.className = "chip";
    allChip.type = "button";
    allChip.dataset.genre = "todos";
    allChip.setAttribute("aria-pressed", "true");
    allChip.textContent = "Todos";

    const categoryChips = categories.map((category) => {
      if (typeof category.slug !== "string" || typeof category.name !== "string") {
        throw new Error("La API devolvió una categoría con formato no válido.");
      }
      const chip = document.createElement("button");
      chip.className = "chip";
      chip.type = "button";
      chip.dataset.genre = category.slug;
      chip.setAttribute("aria-pressed", "false");
      chip.textContent = category.name;
      return chip;
    });

    fieldset.replaceChildren(...[legend, allChip, ...categoryChips].filter(Boolean));
    chips = $$("[data-genre]", fieldset);
    if (!categories.some((category) => category.slug === filters.genre)) filters.genre = "todos";
    bindGenreChips();
  }
  searchEl?.addEventListener("input", () => {
    filters.q = searchEl.value;
    applyFilters();
  });
  sortEl?.addEventListener("change", () => {
    filters.sort = sortEl.value;
    applyFilters();
  });
  $("[data-reset]")?.addEventListener("click", () => {
    filters.q = "";
    filters.genre = "todos";
    filters.sort = "destacados";
    if (searchEl) searchEl.value = "";
    if (sortEl) sortEl.value = "destacados";
    chips.forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.genre === "todos")));
    applyFilters();
    searchEl?.focus();
  });

  /* ---------- Destacado del hero ---------- */
  const feature = {
    img: $("[data-feature-img]"),
    title: $("[data-feature-title]"),
    meta: $("[data-feature-meta]"),
    price: $("[data-feature-price]"),
    add: $("[data-feature-add]"),
  };
  let thumbs = $$("[data-thumb]");

  function showFeatured(id) {
    const g = catalog.get(id);
    if (!g || !feature.img) return;
    thumbs.forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.thumb === id)));
    const swap = () => {
      feature.img.src = g.image;
      feature.img.alt = g.alt;
      feature.title.textContent = g.title;
      feature.meta.textContent = g.meta;
      feature.price.textContent = formatPrice(g.price);
      feature.add.dataset.id = g.id;
    };
    if (reducedMotion.matches) return swap();
    feature.img.classList.add("is-swapping");
    setTimeout(() => {
      swap();
      const done = () => feature.img.classList.remove("is-swapping");
      if (feature.img.complete) requestAnimationFrame(done);
      else feature.img.addEventListener("load", done, { once: true });
    }, 180);
  }

  thumbs.forEach((t) => t.addEventListener("click", () => showFeatured(t.dataset.thumb)));
  $$("[data-show]").forEach((a) =>
    a.addEventListener("click", () => showFeatured(a.dataset.show))
  );

  function renderFeaturedThumbs(games) {
    const container = $(".thumbs");
    if (!container) return;
    const buttons = games.map((game) => {
      const button = document.createElement("button");
      button.className = "thumb";
      button.type = "button";
      button.dataset.thumb = game.id;
      button.setAttribute("aria-pressed", "false");
      const image = document.createElement("img");
      image.src = game.image;
      image.width = 1280;
      image.height = 720;
      image.alt = "";
      image.loading = "lazy";
      const name = document.createElement("span");
      name.className = "thumb__name";
      name.textContent = game.short;
      button.append(image, name);
      button.addEventListener("click", () => showFeatured(game.id));
      return button;
    });
    container.replaceChildren(...buttons);
    thumbs = $$("[data-thumb]", container);
  }

  /* ---------- Menú móvil ---------- */
  const menuBtn = $(".menu-toggle");
  const menu = $("#nav-links");
  function closeMenu() {
    if (!menu || !menuBtn) return;
    menu.classList.remove("is-open");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.setAttribute("aria-label", "Abrir menú");
  }
  menuBtn?.addEventListener("click", () => {
    const open = !menu.classList.contains("is-open");
    menu.classList.toggle("is-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    menuBtn.setAttribute("aria-label", open ? "Cerrar menú" : "Abrir menú");
  });
  menu?.addEventListener("click", (e) => {
    if (e.target.closest("a")) closeMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menu?.classList.contains("is-open")) {
      closeMenu();
      menuBtn.focus();
    }
  });
  window.matchMedia("(min-width: 1024px)").addEventListener("change", (e) => {
    if (e.matches) closeMenu();
  });

  /* ---------- Entrada del hero (una vez) ---------- */
  $$("[data-enter] [data-enter-item]").forEach((el, i) => el.style.setProperty("--i", String(i)));

  /* ---------- Momento: cursor-spotlight ---------- */
  $$("[data-spotlight]").forEach((hero) => {
    const rest = { x: 78, y: 30 };
    let target = { ...rest };
    let pos = { ...rest };
    let raf = 0;
    const tick = () => {
      pos.x += (target.x - pos.x) * 0.12;
      pos.y += (target.y - pos.y) * 0.12;
      hero.style.setProperty("--mx", `${pos.x.toFixed(2)}%`);
      hero.style.setProperty("--my", `${pos.y.toFixed(2)}%`);
      if (Math.abs(target.x - pos.x) > 0.05 || Math.abs(target.y - pos.y) > 0.05) raf = requestAnimationFrame(tick);
      else raf = 0;
    };
    const run = () => { if (!raf) raf = requestAnimationFrame(tick); };
    hero.addEventListener("pointermove", (e) => {
      if (!finePointer.matches || reducedMotion.matches) return;
      const r = hero.getBoundingClientRect();
      target = { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
      run();
    });
    hero.addEventListener("pointerleave", () => {
      target = { ...rest };
      run();
    });
  });

  /* ---------- Pulso del diagrama de pasos ---------- */
  const flowWrap = $("[data-flow]");
  if (flowWrap) {
    const line = $(".flow", flowWrap);
    const measure = () => line && flowWrap.style.setProperty("--flow-w", `${line.offsetWidth + 120}px`);
    measure();
    window.addEventListener("resize", measure, { passive: true });
    const restart = () => {
      if (reducedMotion.matches) return;
      flowWrap.classList.remove("is-live");
      void flowWrap.offsetWidth;
      flowWrap.classList.add("is-live");
    };
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting) {
            restart();
            io.disconnect();
          }
        });
      }, { threshold: 0.5 });
      io.observe(flowWrap);
    }
    flowWrap.addEventListener("mouseenter", restart);
  }

  /* ---------- Año del footer ---------- */
  $$("[data-year]").forEach((el) => (el.textContent = String(new Date().getFullYear())));

  /* ---------- Sincronizar entre pestañas ---------- */
  window.addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    cart = readCart();
    renderCart();
    renderCount(false);
  });

  async function loadCatalogFromApi() {
    if (!grid) return;
    const status = $("[data-catalog-status]");
    try {
      const [productsResponse, categoriesResponse] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/categories"),
      ]);
      if (!productsResponse.ok || !categoriesResponse.ok) {
        throw new Error(`API respondió ${productsResponse.status}/${categoriesResponse.status}.`);
      }

      const [apiProducts, apiCategories] = await Promise.all([
        productsResponse.json(),
        categoriesResponse.json(),
      ]);
      if (!Array.isArray(apiProducts) || !Array.isArray(apiCategories)) {
        throw new Error("La API devolvió una respuesta de catálogo no válida.");
      }
      if (apiCategories.some((category) => typeof category.slug !== "string" || typeof category.name !== "string")) {
        throw new Error("La API devolvió una categoría con formato no válido.");
      }

      const games = apiProducts.map(normalizeApiProduct);
      if (!games.length) throw new Error("La API devolvió un catálogo vacío.");
      if (new Set(games.map((game) => game.id)).size !== games.length) {
        throw new Error("La API devolvió identificadores de producto duplicados.");
      }

      const cards = games.map((game) => {
        const el = buildGameCard(game);
        return [game.id, { ...game, el }];
      });
      grid.replaceChildren(...cards.map(([, game]) => game.el));
      catalog.clear();
      cards.forEach(([id, game]) => catalog.set(id, game));
      cart = readCart();
      saveCart();
      renderCart();
      renderCount(false);
      renderGenreFilters(apiCategories);
      renderFeaturedThumbs(games);
      const featuredId = catalog.has(feature.add.dataset.id) ? feature.add.dataset.id : games[0].id;
      showFeatured(featuredId);
      const catalogCount = $("[data-catalog-count]");
      if (catalogCount) {
        catalogCount.textContent = `${games.length} ${games.length === 1 ? "juego" : "juegos"} en catálogo · clave digital al confirmar`;
      }
      applyFilters();
      if (status) status.hidden = true;
    } catch (error) {
      console.error("No se pudo cargar el catálogo desde la API.", error);
      if (status) {
        status.textContent = "No se pudo cargar el catálogo desde la API. Se muestran los datos publicados temporalmente.";
        status.hidden = false;
      }
    }
  }

  /* ---------- Arranque ---------- */
  renderCart();
  renderCount(false);
  applyFilters();
  loadCatalogFromApi();

  /* ---------- API pública para pruebas ---------- */
  window.FenixStore = Object.freeze({
    games: () => Array.from(catalog.values()).map(({ el, ...g }) => ({ ...g })),
    getCart,
    addToCart,
    setQty,
    removeFromCart,
    clearCart,
    count: cartCount,
    total: cartTotal,
    openCart,
    closeCart,
    showFeatured,
    formatPrice,
  });
})();
