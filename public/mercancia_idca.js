const session = IDCA.requireSession();
const $ = (id) => document.getElementById(id);
let state = IDCA.load();

const tbody = $("rows");
const search = $("search");
const filterBtns = document.querySelectorAll(".filters button");
const sortBtn = $("sort");
let activeFilter = "Todos";
let sortLow = false;

const chevron = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';

/* ---------- Sesión ---------- */
if (session) {
  $("u-av").textContent = IDCA.initials(session.name);
  $("u-name").textContent = session.name;
  $("u-role").textContent = session.role;
  $("nav-catalogo").hidden = session.role !== "Dueño";
}
$("logout").addEventListener("click", IDCA.logout);

/* ---------- Datos visibles ---------- */
function visibleProducts() {
  const q = search.value.trim().toLowerCase();
  const list = state.products.filter((p) => {
    const matchesFilter = activeFilter === "Todos" || IDCA.status(p) === activeFilter;
    const matchesSearch = !q || [p.name, p.variety, p.lot, IDCA.fullName(p)].some((v) => v.toLowerCase().includes(q));
    return matchesFilter && matchesSearch;
  });
  return sortLow ? list.slice().sort((a, b) => a.qty / a.cap - b.qty / b.cap) : list;
}

function renderStats() {
  const s = IDCA.summary(state);
  $("stat-total").textContent = s.total;
  $("stat-total-note").textContent =
    s.netToday > 0 ? `+${s.netToday} cajas netas hoy` :
    s.netToday < 0 ? `${s.netToday} cajas netas hoy` : "Sin movimientos hoy";
  $("stat-crit").textContent = String(s.critIDCAl).padStart(2, "0");
  $("stat-occ").textContent = s.occupancy + "%";
}

function render() {
  const list = visibleProducts();
  tbody.innerHTML = list.length
    ? list.map((p) => {
        const i = state.products.indexOf(p) + 1;
        const pct = Math.round((p.qty / p.cap) * 100);
        const st = IDCA.status(p);
        const warn = st !== "Disponible" ? " warn" : "";
        return `<tr>
          <td><div class="product"><span class="idx">${String(i).padStart(2, "0")}</span>
            <div><div class="name">${IDCA.esc(p.name)}</div><div class="variety">${IDCA.esc(p.variety || p.tam || "—")}</div></div></div></td>
          <td><div class="qty"><strong>${p.qty}</strong> / ${p.cap} cajas</div>
            <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Ocupación ${IDCA.esc(p.name)}"><span style="width:${pct}%"></span></div></td>
          <td><span class="lot">${IDCA.esc(p.lot)}</span></td>
          <td><span class="badge${warn}">${st.toUpperCase()}</span></td>
          <td><button class="row-btn" data-id="${p.id}" aria-label="Ver detalle de ${IDCA.esc(p.name)}">${chevron}</button></td>
        </tr>`;
      }).join("")
    : '<tr><td colspan="5" class="empty">No se encontraron productos.</td></tr>';
  $("shown").textContent = `Mostrando ${list.length} de ${state.products.length} productos`;
  $("count").textContent = `${state.products.length} PRODUCTOS`;
  renderStats();
}

/* ---------- Filtros ---------- */
filterBtns.forEach((btn) =>
  btn.addEventListener("click", () => {
    activeFilter = btn.dataset.filter;
    filterBtns.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    render();
  })
);
search.addEventListener("input", render);
sortBtn.addEventListener("click", () => {
  sortLow = !sortLow;
  sortBtn.setAttribute("aria-pressed", String(sortLow));
  render();
});

/* ---------- Detalle de producto ---------- */
const dlg = $("detail");
tbody.addEventListener("click", (e) => {
  const btn = e.target.closest(".row-btn");
  if (btn) openDetail(btn.dataset.id);
});

function openDetail(id) {
  state = IDCA.load();
  const p = state.products.find((x) => x.id === id);
  if (!p) return;
  const st = IDCA.status(p);
  $("d-title").textContent = IDCA.fullName(p);
  $("d-sub").textContent = `${st} · ${Math.round((p.qty / p.cap) * 100)}% de su capacidad`;
  $("d-info").innerHTML = [
    ["Existencias", `${p.qty} / ${p.cap} cajas`],
    ["Empaque", p.pack],
    ["Calibre", p.size],
    ["Último lote", p.lot],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${IDCA.esc(v)}</dd></div>`).join("");

  const moves = state.movements.filter((m) => m.productId === id).slice(-5).reverse();
  $("d-moves").innerHTML = moves.length
    ? "<ul>" + moves.map((m) =>
        `<li><span>${m.type === "venta" ? "Venta" : m.type === "alta" ? "Alta" : "Entrada"} · ${m.type === "venta" ? "-" : "+"}${m.cajas} cajas</span><span>${IDCA.fmtDate(m.ts)}</span></li>`
      ).join("") + "</ul>"
    : '<p class="none">Aún no hay movimientos registrados.</p>';

  const sell = $("d-sell");
  sell.href = `inventario_idca.html?producto=${id}`;
  sell.setAttribute("aria-disabled", String(p.qty === 0));
  $("d-recv").href = `inventario_idca.html?vista=entrada&producto=${id}`;
  dlg.showModal();
}
$("d-close").addEventListener("click", () => dlg.close());
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

/* ---------- Exportar CSV ---------- */
function csvCell(value) {
  const s = String(value);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
$("export").addEventListener("click", () => {
  const header = ["#", "Producto", "Variedad", "Empaque", "Calibre", "Disponible (cajas)", "Capacidad (cajas)", "Ocupación (%)", "Lote", "Estado"];
  const rows = visibleProducts().map((p) => [
    state.products.indexOf(p) + 1, p.name, p.variety, p.pack, p.size, p.qty, p.cap,
    Math.round((p.qty / p.cap) * 100), p.lot, IDCA.status(p),
  ]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `reporte-inventario-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  IDCA.toast("Reporte exportado.");
});

/* ---------- Sincronización ---------- */
function stamp() {
  $("updated").textContent = `Actualizado a las ${new Date().toLocaleTimeString("es-MX", { hour12: false })}`;
}
function reload() { state = IDCA.load(); stamp(); render(); }

const refreshBtn = $("refresh");
refreshBtn.addEventListener("click", () => {
  reload();
  refreshBtn.classList.remove("spin");
  void refreshBtn.offsetWidth;
  refreshBtn.classList.add("spin");
});
window.addEventListener("storage", (e) => { if (e.key === "IDCA.state.v1") reload(); });
window.addEventListener("pageshow", reload);
setInterval(reload, 12000);

reload();

// ---------- Proveedores - solo nombre ----------
async function cargarProveedores(){
  const res = await fetch("/api/proveedores");
  const lista = await res.json();
  const tbody = document.getElementById("listaProveedores");
  tbody.innerHTML = "";
  lista.forEach(p => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${p.nombre}</td>
    <td><button class="btn-mod" onclick="modificarProveedor(${p.id}, '${p.nombre}')">Modificar</button>
    <button class="btn-del" onclick="pedirEliminar(${p.id}, '${p.nombre}')">Eliminar</button></td>`;
    tbody.appendChild(tr);
  });
}

let provAEliminar = null;
function pedirEliminar(id, nombre){
  provAEliminar = id;
  document.getElementById('modal-texto').textContent = nombre;
  document.getElementById('modal-eliminar').style.display = 'flex';
}
async function agregarProveedor(){
  const nombre = document.getElementById("nuevoProveedor").value.trim();
  if(!nombre) return alert("Escribe un nombre");
  await fetch("/api/proveedores", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({nombre}) });
  document.getElementById("nuevoProveedor").value = "";
  cargarProveedores();
}

let idAEditar = null;

function modificarProveedor(id, nombre) {
  idAEditar = id;
  document.getElementById('input-editar').value = nombre;
  document.getElementById('modal-editar').style.display = 'flex';
}

document.getElementById('btn-cancelar-editar').onclick = () => {
  document.getElementById('modal-editar').style.display = 'none';
};

document.getElementById('btn-confirmar-editar').onclick = async () => {
  const nuevoNombre = document.getElementById('input-editar').value.trim();
  if (!nuevoNombre) return;
  document.getElementById('modal-editar').style.display = 'none';
  await fetch(`/api/proveedores/${idAEditar}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre: nuevoNombre })
  });
  cargarProveedores();
};
document.getElementById('btn-cancelar-eliminar').onclick = () => {
  document.getElementById('modal-eliminar').style.display = 'none';
};
document.getElementById('btn-confirmar-eliminar').onclick = async () => {
  await fetch(`/api/proveedores/${provAEliminar}`, {method: "DELETE"});
  document.getElementById('modal-eliminar').style.display = 'none';
  cargarProveedores();
};

cargarProveedores();