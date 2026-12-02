const session = IDCA.requireSession(["Dueño"]);
const $ = (id) => document.getElementById(id);
let state = IDCA.load();

const PRESETS = [
  { name: "Rojo", hex: "#ef4444" },
  { name: "Naranja", hex: "#f59e0b" },
  { name: "Amarillo", hex: "#facc15" },
  { name: "Verde", hex: "#84cc16" },
  { name: "Morado", hex: "#a78bfa" },
];
const EMOJIS = [
  ["manzana", "🍎"], ["pera", "🍐"], ["naranja", "🍊"], ["mandarina", "🍊"], ["limon", "🍋"],
  ["platano", "🍌"], ["banano", "🍌"], ["sandia", "🍉"], ["uva", "🍇"], ["fresa", "🍓"],
  ["cereza", "🍒"], ["durazno", "🍑"], ["melocoton", "🍑"], ["pina", "🍍"], ["mango", "🥭"],
  ["kiwi", "🥝"], ["melon", "🍈"], ["coco", "🥥"], ["arandano", "🫐"], ["aguacate", "🥑"],
  ["tomate", "🍅"], ["papaya", "🥭"],
];
const plain = (v) => String(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const emojiFor = (name) => {
  const n = plain(name);
  const hit = EMOJIS.find(([k]) => n.includes(k));
  return hit ? hit[1] : "🧺";
};
const pad = (n) => String(n).padStart(3, "0");

/* ---------- Sesión ---------- */
if (session) {
  $("u-av").textContent = IDCA.initials(session.name);
  $("u-name").textContent = session.name;
  $("u-role").textContent = session.role;
}
$("logout").addEventListener("click", IDCA.logout);

/* ---------- Borrador del formulario ---------- */
const draft = { tam: "Mediano", color: PRESETS[2] };

function renderSwatches() {
  const custom = !PRESETS.some((c) => c.hex === draft.color.hex);
  const list = custom ? [...PRESETS, draft.color] : PRESETS;
  $("swatches").innerHTML =
    list.map((c) => {
      const on = c.hex === draft.color.hex;
      return `<button type="button" class="sw" data-hex="${c.hex}" data-name="${IDCA.esc(c.name)}" style="--c:${c.hex}" aria-pressed="${on}" aria-label="${IDCA.esc(c.name)}">${on ? "✓" : ""}</button>`;
    }).join("") + '<button type="button" class="sw add" id="sw-add" aria-label="Elegir otro color">+</button>';
  $("color-name").textContent = draft.color.name;
}

function renderPreview() {
  const name = $("f-name").value.trim();
  const qty = parseInt($("f-qty").value, 10) || 0;
  $("pv-emoji").textContent = emojiFor(name);
  $("pv-name").textContent = name || "Nombre de la fruta";
  $("pv-meta").textContent = `${draft.tam} · ${draft.color.name} · ${qty} cajas`;
}

function nextNum() {
  return Math.max(0, ...state.products.map((p) => p.num || 0)) + 1;
}

function resetForm() {
  $("fruit-form").reset();
  $("f-qty").value = 12;
  $("f-cap").value = 100;
  draft.tam = "Mediano";
  draft.color = PRESETS[2];
  document.querySelectorAll("#seg-size button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === draft.tam)));
  $("f-num").placeholder = `AutomátIDCA (${pad(nextNum())})`;
  document.querySelectorAll(".invalid").forEach((el) => el.classList.remove("invalid"));
  renderSwatches();
  renderPreview();
}

$("f-name").addEventListener("input", () => { $("f-name").parentElement.classList.remove("invalid"); renderPreview(); });
$("f-qty").addEventListener("input", renderPreview);
$("q-minus").addEventListener("click", () => { $("f-qty").value = Math.max(0, (parseInt($("f-qty").value, 10) || 0) - 1); renderPreview(); });
$("q-plus").addEventListener("click", () => { $("f-qty").value = (parseInt($("f-qty").value, 10) || 0) + 1; renderPreview(); });

$("seg-size").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  draft.tam = b.dataset.v;
  document.querySelectorAll("#seg-size button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  renderPreview();
});

$("swatches").addEventListener("click", (e) => {
  const b = e.target.closest(".sw");
  if (!b) return;
  if (b.id === "sw-add") return $("color-custom").click();
  draft.color = { name: b.dataset.name, hex: b.dataset.hex };
  renderSwatches();
  renderPreview();
});
$("color-custom").addEventListener("input", (e) => {
  draft.color = { name: "Personalizado", hex: e.target.value };
  renderSwatches();
  renderPreview();
});

$("clear").addEventListener("click", resetForm);

$("fruit-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const res = await IDCA.addProduct({
    name: $("f-name").value,
    num: $("f-num").value,
    tam: draft.tam,
    color: draft.color,
    qty: $("f-qty").value,
    cap: $("f-cap").value,
  });
  if (!res.ok) {
    if (/nombre|existe/i.test(res.error)) { $("f-name").parentElement.classList.add("invalid"); $("f-name").focus(); }
    return IDCA.toast(res.error, "error");
  }
  IDCA.toast(`"${res.product.name}" agregada al catálogo.`);
  state = IDCA.load();
  resetForm();
  $("q").value = "";
  $("f-size").value = "";
  $("sort").value = "recent";
  render();
});

/* ---------- Catálogo ---------- */
const grid = $("grid");

function visible() {
  const q = plain($("q").value.trim());
  const size = $("f-size").value;
  let list = state.products.filter((p) => {
    const okSize = !size || p.tam === size;
    const okQ = !q || plain(IDCA.fullName(p)).includes(q) || pad(p.num).includes(q) || String(p.num) === q.replace(/^#/, "");
    return okSize && okQ;
  });
  const sort = $("sort").value;
  if (sort === "recent") list = list.slice().reverse();
  else if (sort === "name") list = list.slice().sort((a, b) => IDCA.fullName(a).localeCompare(IDCA.fullName(b), "es"));
  else if (sort === "qty") list = list.slice().sort((a, b) => a.qty - b.qty);
  return list;
}

function render() {
  const total = state.products.length;
  const list = visible();
  grid.innerHTML = list.length
    ? list.map((p) => {
        const st = IDCA.status(p);
        const cls = st === "Agotado" ? "out" : st === "Stock bajo" ? "low" : "";
        return `<article class="fcard">
          <div class="fimg" style="--tint:${p.color.hex}">
            <span class="fnum">#${pad(p.num)}</span>
            <div class="fmenu">
              <button type="button" class="menu-btn" aria-label="Opciones de ${IDCA.esc(IDCA.fullName(p))}" aria-haspopup="true">•••</button>
              <div class="pop">
                <a href="inventario_idca.html?producto=${p.id}"${p.qty === 0 ? ' aria-disabled="true" style="opacity:.4;pointer-events:none"' : ""}>Registrar venta</a>
                <a href="inventario_idca.html?vista=entrada&producto=${p.id}">Recibir mercancía</a>
                <button type="button" class="danger" data-del="${p.id}">Eliminar del catálogo</button>
              </div>
            </div>
            <span class="emoji" aria-hidden="true">${emojiFor(IDCA.fullName(p))}</span>
          </div>
          <div class="fbody">
            <h3>${IDCA.esc(IDCA.fullName(p))}</h3>
            <p class="meta">${IDCA.esc(p.tam)} <i class="dot" style="background:${p.color.hex}"></i> ${IDCA.esc(p.color.name)}</p>
            <div class="fqty"><span>Cantidad</span><b class="${cls}">${p.qty} cajas</b></div>
          </div></article>`;
      }).join("")
    : '<p class="empty">No se encontraron frutas con ese criterio.</p>';

  $("count").textContent = total;
  $("nav-count").textContent = total;
  $("shown").textContent = `Mostrando ${list.length} de ${total} frutas`;
  $("st-count").textContent = total;
  $("st-qty").textContent = state.products.reduce((a, p) => a + p.qty, 0);
  $("st-colors").textContent = new Set(state.products.map((p) => p.color.hex)).size;
}

["input", "change"].forEach((ev) => {
  $("q").addEventListener(ev, render);
  $("f-size").addEventListener(ev, render);
  $("sort").addEventListener(ev, render);
});

$("v-grid").addEventListener("click", () => setView(false));
$("v-list").addEventListener("click", () => setView(true));
function setView(list) {
  grid.classList.toggle("list", list);
  $("v-grid").setAttribute("aria-pressed", String(!list));
  $("v-list").setAttribute("aria-pressed", String(list));
}

/* Menú ⋯ y eliminar */
grid.addEventListener("click", async (e) => {
  const mb = e.target.closest(".menu-btn");
  if (mb) {
    const menu = mb.parentElement;
    const wasOpen = menu.classList.contains("open");
    document.querySelectorAll(".fmenu.open").forEach((m) => m.classList.remove("open"));
    menu.classList.toggle("open", !wasOpen);
    return;
  }
  const del = e.target.closest("[data-del]");
  if (del) {
    const p = state.products.find((x) => x.id === del.dataset.del);
    if (p && confirm(`¿Eliminar "${IDCA.fullName(p)}" del catálogo? Se perderán sus ${p.qty} cajas en inventario.`)) {
      const rm = await IDCA.removeProduct(p.id);
      if (!rm.ok) return IDCA.toast(rm.error, "error");
      IDCA.toast(`"${IDCA.fullName(p)}" eliminada.`);
      state = IDCA.load();
      resetForm();
      render();
    }
  }
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".fmenu")) document.querySelectorAll(".fmenu.open").forEach((m) => m.classList.remove("open"));
});

/* ---------- Exportar ---------- */
const csvCell = (v) => { const s = String(v); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
$("export").addEventListener("click", () => {
  const header = ["Número", "Fruta", "Tamaño", "Color", "Cantidad (cajas)", "Capacidad (cajas)", "Lote", "Estado"];
  const rows = visible().map((p) => [pad(p.num), IDCA.fullName(p), p.tam, p.color.name, p.qty, p.cap, p.lot, IDCA.status(p)]);
  const csv = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `catalogo-frutas-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  IDCA.toast("Catálogo exportado.");
});

/* ---------- Sincronización ---------- */
window.addEventListener("storage", (e) => { if (e.key === "IDCA.state.v1") { state = IDCA.load(); render(); } });
window.addEventListener("pageshow", () => { state = IDCA.load(); render(); });

resetForm();
render();
