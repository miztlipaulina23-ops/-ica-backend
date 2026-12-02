const session = IDCA.requireSession();
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let state = IDCA.load();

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
  $("user-avatar").textContent = IDCA.initials(session.name);
  $("user-name").textContent = session.name;
  $("user-role").textContent = session.role + " · sesión activa";
  $("admin-link").hidden = session.role !== "Dueño";
  $("nav-catalogo").hidden = session.role !== "Dueño";
  $("link-catalogo").hidden = session.role !== "Dueño";
}
$("logout-btn").addEventListener("click", IDCA.logout);

/* ---------- Render ---------- */
function fillProductSelect(sel, forSale) {
  const list = document.getElementById("lista-productos");
  if (!list) return;
  list.innerHTML = state.products.map(p => `<option value="${IDCA.esc(IDCA.fullName(p))}">`).join("");
}

function renderStock() {
  $("productos-count").textContent = `${state.products.length} PRODUCTOS`;
  $("tabla-stock").innerHTML = state.products.map((p) => {
    const st = IDCA.status(p);
    const cls = st === "Agotado" ? "out" : st === "Stock bajo" ? "low" : "";
    return `<tr>
      <td><div class="product-cell"><div class="product-icon">📦</div>
        <div><div class="product-name">${IDCA.esc(IDCA.fullName(p))}</div>
        <div class="product-status ${cls}">${st === "Disponible" ? "Producto activo" : st}</div></div></div></td>
      <td>${IDCA.esc(p.pack)}</td><td>${IDCA.esc(p.size)}</td>
      <td class="qty-cell">${p.qty} <span class="qty-unit">cajas</span></td><td><button type="button" class="btn-edit" data-edit="${p.id}">✏️ Modificar</button></td></tr>`;
  }).join("");
}

function renderHints() {
  const pv = state.products.find((p) => p.id === $("select-producto").value);
  $("hint-venta").innerHTML = pv ? `Disponible: <strong>${pv.qty} cajas</strong>` : "Selecciona un producto para ver su stock.";
  $("input-cajas").max = pv ? pv.qty : "";

  const pe = state.products.find(p => IDCA.fullName(p) == $("select-producto-entrada").value || p.name == $("select-producto-entrada").value);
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
      <div><b>${IDCA.esc(p ? IDCA.fullName(p) : m.productId)}</b>
        <small>${IDCA.esc(m.supplier)} · Lote ${IDCA.esc(m.lot || "—")} · ${IDCA.fmtDate(m.ts)}</small></div>
      <div class="right"><div class="plus">+${m.cajas} cajas</div>
        <small>${m.monto ? IDCA.money(m.monto) : "Sin costo"}</small><br><span class="tag">RECIBIDA</span></div></li>`;
  }).join("");
}

function renderAll() {
  fillProductSelect($("select-producto"), true);
  fillProductSelect($("select-producto-entrada"), false);
  const sp = $("select-proveedor");
  const cur = sp.value;
  sp.innerHTML = '<option value="" disabled selected>Seleccionar proveedor</option>' +
    state.suppliers.map((s) => `<option>${IDCA.esc(s)}</option>`).join("");
  if (cur) sp.value = cur;
  const dlProv = $("lista-proveedores");
if (dlProv) dlProv.innerHTML = state.suppliers.map(s => `<option value="${IDCA.esc(s)}"></option>`).join(""); 
  renderStock();
  renderHints();
  renderHistory();
  $("ingresos-hoy").textContent = IDCA.money(IDCA.summary(state).ingresosHoy);
}

function refresh() { state = IDCA.load(); renderAll(); }

/* ---------- Formularios ---------- */
$("select-producto").addEventListener("change", renderHints);
$("select-producto-entrada").addEventListener("change", renderHints);

$("form-salida").addEventListener("submit", async function (e) {
  e.preventDefault();
  const res = await IDCA.sell(
    $("select-producto").value,
    parseInt($("input-cajas").value, 10),
    parseFloat($("input-monto").value)
  );
  if (!res.ok) return IDCA.toast(res.error, "error");
  IDCA.toast(`Venta registrada: ${IDCA.fullName(res.product)}.`);
  this.reset();
  refresh();
});

$("form-entrada").addEventListener("submit", async function (e) {
  e.preventDefault();
  const cajas = $("input-cant-entrada").value;
  const prodEntrada = state.products.find(p => IDCA.fullName(p) === $("select-producto-entrada").value.trim());
const res = await IDCA.receive({
    productId: prodEntrada ? prodEntrada.id : $("select-producto-entrada").value,
    supplier: $("select-proveedor").value,
    cajas: parseInt(cajas, 10),
    costo: parseFloat($("input-costo").value).replace
  });
  if (!res.ok) return IDCA.toast(res.error, "error");
  IDCA.toast(`Entrada registrada: +${cajas} cajas de ${IDCA.fullName(res.product)}.`);
  this.reset();
  refresh();
});

/* ---------- Sincronización entre pestañas / páginas ---------- */
window.addEventListener("storage", (e) => { if (e.key === "IDCA.state.v1") refresh(); });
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
// Botón Modificar
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-edit]');
  if (!btn) return;
  const id = btn.dataset.edit;
  const p = state.products.find(x => x.id == id);
  if (!p) return;

  // Abrir la cajita bonita
  document.getElementById('edit-nombre').textContent = p.name;
  document.getElementById('edit-cajas').value = p.qty;
  document.getElementById('edit-precio').value = p.price || 0;
  document.getElementById('modal-editar').style.display = 'flex';
  document.getElementById('modal-editar').dataset.id = id;
});

function cerrarEditar(){
  document.getElementById('modal-editar').style.display = 'none';
}

function guardarEditar(){
  const id = document.getElementById('modal-editar').dataset.id;
  const qty = parseInt(document.getElementById('edit-cajas').value, 10);
  const precio = parseFloat(document.getElementById('edit-precio').value);

  const p = state.products.find(x => String(x.id) === String(id));
  if(p){
    p.qty = qty;
    p.price = precio;
  }

  IDCA.save(state);
  cerrarEditar();
  state = IDCA.load();
  renderAll();
}