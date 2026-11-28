const session = ICA.requireSession();
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let state = ICA.load();

/* ---------- Vistas ---------- */
function showView(name) {
  $("view-ventas").classList.toggle("active", name === "ventas");
  $("view-recepcion").classList.toggle("active", name === "recepcion");
  window.scrollTo(0, 0);
}
$("nav-recibir-btn").addEventListener("click", (e) => { e.preventDefault(); showView("recepcion"); });
$("header-recibir-btn").addEventListener("click", () => showView("recepcion"));
$("btn-volver-ventas").addEventListener("click", () => showView("ventas"));
$("nav-ventas-btn").addEventListener("click", (e) => { e.preventDefault(); showView("ventas"); });

/* ---------- Sesión ---------- */
if (session) {
  $("user-avatar").textContent = ICA.initials(session.name);
  $("user-name").textContent = session.name;
  $("user-role").textContent = session.role + " · sesión activa";
  $("admin-link").hidden = session.role !== "Dueño";
  $("nav-catalogo").hidden = session.role !== "Dueño";
  $("link-catalogo").hidden = session.role !== "Dueño";
}
$("logout-btn").addEventListener("click", ICA.logout);

/* ---------- Render ---------- */
function fillProductSelect(sel, forSale) {
  const cur = sel.value;
  sel.innerHTML =
    '<option value="" disabled selected>Seleccionar producto</option>' +
    state.products.map((p) => {
      const out = forSale && p.qty === 0;
      return `<option value="${p.id}"${out ? " disabled" : ""}>${ICA.esc(ICA.fullName(p))}${out ? " (agotado)" : ""}</option>`;
    }).join("");
  if (cur && state.products.some((p) => p.id === cur)) sel.value = cur;
}

function renderStock() {
  $("productos-count").textContent = `${state.products.length} PRODUCTOS`;
  $("tabla-stock").innerHTML = state.products.map((p) => {
    const st = ICA.status(p);
    const cls = st === "Agotado" ? "out" : st === "Stock bajo" ? "low" : "";
    return `<tr>
      <td><div class="product-cell"><div class="product-icon">📦</div>
        <div><div class="product-name">${ICA.esc(ICA.fullName(p))}</div>
        <div class="product-status ${cls}">${st === "Disponible" ? "Producto activo" : st}</div></div></div></td>
      <td>${ICA.esc(p.pack)}</td><td>${ICA.esc(p.size)}</td>
      <td class="qty-cell">${p.qty} <span class="qty-unit">cajas</span></td></tr>`;
  }).join("");
}

function renderHints() {
  const pv = state.products.find((p) => p.id === $("select-producto").value);
  $("hint-venta").innerHTML = pv ? `Disponible: <strong>${pv.qty} cajas</strong>` : "Selecciona un producto para ver su stock.";
  $("input-cajas").max = pv ? pv.qty : "";

  const pe = state.products.find((p) => p.id === $("select-producto-entrada").value);
  $("hint-entrada").innerHTML = pe ? `Espacio libre en bodega: <strong>${Math.max(pe.cap - pe.qty, 0)} cajas</strong>` : "Selecciona un producto para ver el espacio disponible.";
  $("input-cant-entrada").max = pe ? Math.max(pe.cap - pe.qty, 0) : "";
  $("entrada-empaque").value = pe ? pe.pack : "--";
  $("entrada-calibre").value = pe ? pe.size : "--";
}

function renderHistory() {
  const entries = state.movements.filter((m) => m.type === "entrada").slice().reverse();
  $("entradas-count").textContent = `${entries.length} ENTRADA${entries.length === 1 ? "" : "S"}`;
  $("empty-state-box").style.display = entries.length ? "none" : "";
  $("historial-list").innerHTML = entries.slice(0, 10).map((m) => {
    const p = state.products.find((x) => x.id === m.productId);
    return `<li class="hist-item">
      <div><b>${ICA.esc(p ? ICA.fullName(p) : m.productId)}</b>
        <small>${ICA.esc(m.supplier)} · Lote ${ICA.esc(m.lot || "—")} · ${ICA.fmtDate(m.ts)}</small></div>
      <div class="right"><div class="plus">+${m.cajas} cajas</div>
        <small>${m.monto ? ICA.money(m.monto) : "Sin costo"}</small><br><span class="tag">RECIBIDA</span></div></li>`;
  }).join("");
}

function renderAll() {
  fillProductSelect($("select-producto"), true);
  fillProductSelect($("select-producto-entrada"), false);
  const sp = $("select-proveedor");
  const cur = sp.value;
  sp.innerHTML = '<option value="" disabled selected>Seleccionar proveedor</option>' +
    state.suppliers.map((s) => `<option>${ICA.esc(s)}</option>`).join("");
  if (cur) sp.value = cur;
  renderStock();
  renderHints();
  renderHistory();
  $("ingresos-hoy").textContent = ICA.money(ICA.summary(state).ingresosHoy);
}

function refresh() { state = ICA.load(); renderAll(); }

/* ---------- Formularios ---------- */
$("select-producto").addEventListener("change", renderHints);
$("select-producto-entrada").addEventListener("change", renderHints);

$("form-salida").addEventListener("submit", async function (e) {
  e.preventDefault();
  const res = await ICA.sell(
    $("select-producto").value,
    parseInt($("input-cajas").value, 10),
    parseFloat($("input-monto").value)
  );
  if (!res.ok) return ICA.toast(res.error, "error");
  ICA.toast(`Venta registrada: ${ICA.fullName(res.product)}.`);
  this.reset();
  refresh();
});

$("form-entrada").addEventListener("submit", async function (e) {
  e.preventDefault();
  const cajas = $("input-cant-entrada").value;
  const res = await ICA.receive({
    productId: $("select-producto-entrada").value,
    supplier: $("select-proveedor").value,
    cajas: parseInt(cajas, 10),
    costo: parseFloat(String($("input-costo").value).replace(/[^\d.]/g, "")) || 0,
  });
  if (!res.ok) return ICA.toast(res.error, "error");
  ICA.toast(`Entrada registrada: +${cajas} cajas de ${ICA.fullName(res.product)}.`);
  this.reset();
  refresh();
});

/* ---------- Sincronización entre pestañas / páginas ---------- */
window.addEventListener("storage", (e) => { if (e.key === "ica.state.v1") refresh(); });
window.addEventListener("pageshow", refresh);

/* ---------- Arranque (admite ?vista=entrada&producto=id) ---------- */
renderAll();
const pid = params.get("producto");
if (params.get("vista") === "entrada") {
  showView("recepcion");
  if (pid) { $("select-producto-entrada").value = pid; renderHints(); }
} else if (pid) {
  const p = state.products.find((x) => x.id === pid);
  if (p && p.qty > 0) { $("select-producto").value = pid; renderHints(); }
}
