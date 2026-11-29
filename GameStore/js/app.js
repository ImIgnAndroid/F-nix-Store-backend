/* ==========================================================================
   Fénix Store · app.js
   - El catálogo se lee del HTML (cada [data-game] es la fuente de datos).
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
  const chips = $$("[data-genre]");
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

  chips.forEach((chip) =>
    chip.addEventListener("click", () => {
      filters.genre = chip.dataset.genre;
      chips.forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      applyFilters();
    })
  );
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
  const thumbs = $$("[data-thumb]");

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

  /* ---------- Arranque ---------- */
  renderCart();
  renderCount(false);
  applyFilters();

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
