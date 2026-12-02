/* IDCA · Estado compartido. Ahora los datos viven en el servidor (MySQL).
   localStorage solo guarda una copia para pintar rápido y la sesión visual. */
(function (global) {
  const STATE_KEY = "IDCA.state.v1";
  const SESSION_KEY = "IDCA.session.v1";
  const PAGES = { login: "idca-login.html", ventas: "inventario_idca.html", mercancia: "mercancia_idca.html" };

  /* ---------- Llamadas al servidor ---------- */
  async function api(method, url, body) {
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        credentials: "same-origin",
      });
    } catch (e) {
      return { ok: false, error: "No se pudo conectar con el servidor." };
    }
    if (res.status === 401 && !url.endsWith("/login")) {
      try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
      location.replace(PAGES.login);
      return { ok: false, error: "Sesión expirada." };
    }
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok && data.ok === undefined) data = { ok: false, error: "Error del servidor." };
    return data;
  }

  /* ---------- Copia local del estado ---------- */
  const empty = () => ({ suppliers: [], products: [], movements: [] });
  function save(s) { try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch (e) {} }
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STATE_KEY));
      if (s && s._server) return s; // ignora datos viejos de la versión sin servidor
    } catch (e) {}
    return empty();
  }
  // Avisa a la página de que hay datos nuevos (las páginas ya escuchan este evento)
  const notify = () => window.dispatchEvent(new StorageEvent("storage", { key: STATE_KEY }));

  async function refresh() {
    if (!getSession()) return;
    const r = await api("GET", "/api/estado");
    if (r && r.products) { r._server = true; save(r); notify(); }
  }
  window.addEventListener("load", refresh);
  window.addEventListener("pageshow", (e) => { if (e.persisted) refresh(); });
  setInterval(() => { if (!document.hidden) refresh(); }, 12000);

  /* ---------- Sesión ---------- */
  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; }
  }
  function setSession(data) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ ...data, ts: Date.now() })); } catch (e) {}
  }
  function homeFor(role) { return role === "Dueño" ? PAGES.mercancia : PAGES.ventas; }
  function requireSession(roles) {
    const s = getSession();
    if (!s) { location.replace(PAGES.login); return null; }
    if (roles && !roles.includes(s.role)) { location.replace(homeFor(s.role)); return null; }
    return s;
  }
  async function login(data) {
    const r = await api("POST", "/api/login", data);
    if (r.ok) { try { localStorage.removeItem(STATE_KEY); } catch (e) {} }
    return r;
  }
  async function logout() {
    try { await fetch("/api/logout", { method: "POST", credentials: "same-origin" }); } catch (e) {}
    try { localStorage.removeItem(SESSION_KEY); localStorage.removeItem(STATE_KEY); } catch (e) {}
    location.href = PAGES.login;
  }

  /* ---------- Helpers ---------- */
  const fullName = (p) => [p.name, p.variety].filter(Boolean).join(" ");
  function status(p) {
    if (p.qty <= 0) return "Agotado";
    if (p.qty / p.cap <= 0.25) return "Stock bajo";
    return "Disponible";
  }
  const isToday = (ts) => new Date(ts).toDateString() === new Date().toDateString();
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const money = (n) => "$" + Number(n || 0).toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const initials = (name) => (name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const fmtDate = (ts) => new Date(ts).toLocaleString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });

  function summary(s) {
    const total = s.products.reduce((a, p) => a + p.qty, 0);
    const cap = s.products.reduce((a, p) => a + p.cap, 0);
    const today = s.movements.filter((m) => isToday(m.ts));
    const sold = today.filter((m) => m.type === "venta");
    const recv = today.filter((m) => m.type === "entrada" || m.type === "alta");
    return {
      total,
      critical: s.products.filter((p) => status(p) !== "Disponible").length,
      occupancy: cap ? Math.round((total / cap) * 100) : 0,
      netToday: recv.reduce((a, m) => a + m.cajas, 0) - sold.reduce((a, m) => a + m.cajas, 0),
      ingresosHoy: sold.reduce((a, m) => a + m.monto, 0),
    };
  }

  /* ---------- Operaciones (ahora son async: hablan con el servidor) ---------- */
  async function sell(productId, cajas, monto) {
    const r = await api("POST", "/api/ventas", { productId, cajas, monto });
    if (r.ok) await refresh();
    return r;
  }
  async function receive({ productId, supplier, cajas, costo }) {
    const r = await api("POST", "/api/entradas", { productId, supplier, cajas, costo });
    if (r.ok) await refresh();
    return r;
  }
  async function addProduct(d) {
    const r = await api("POST", "/api/frutas", d);
    if (r.ok) await refresh();
    return r;
  }
  async function removeProduct(id) {
    const r = await api("DELETE", "/api/frutas/" + encodeURIComponent(id));
    if (r.ok) await refresh();
    return r;
  }
  async function updateProduct(id, d) {
  const r = await api("PUT", "/api/frutas/" + encodeURIComponent(id), d);
  if (r.ok) await refresh();
  return r;
}

  /* ---------- Avisos ---------- */
  function toast(msg, type) {
    let wrap = document.querySelector(".idca-toast-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "idca-toast-wrap";
      wrap.setAttribute("role", "status");
      document.body.appendChild(wrap);
    }
    const t = document.createElement("div");
    t.className = "idca-toast" + (type === "error" ? " error" : "");
    t.textContent = msg;
    wrap.appendChild(t);
    setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 250); }, 3200);
  }

  global.IDCA = {
    PAGES, load, save, getSession, setSession, homeFor, requireSession, login, logout, refresh,
    fullName, status, isToday, esc, money, initials, fmtDate, summary, sell, receive, addProduct, removeProduct, updateProduct, toast, 
  };
})(window);
