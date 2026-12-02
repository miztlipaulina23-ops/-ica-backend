require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const pool = require("./db"); 
const bcrypt = require('bcryptjs');

const app = express();
app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-secret-cambiame",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 12 }, // 12 h
  })
);

/* ---------- Utilidades ---------- */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const auth = (roles) => (req, res, next) => {
  const u = req.session.user;
  if (!u) return res.status(401).json({ ok: false, error: "Sesión expirada. Inicia sesión de nuevo." });
  if (roles && !roles.includes(u.role)) return res.status(403).json({ ok: false, error: "No tienes permiso para esta acción." });
  next();
};

const plain = (v) => String(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const fullName = (p) => [p.name, p.variety].filter(Boolean).join(" ");
const num = (v) => (v === null || v === undefined || v === "" ? NaN : Number(v));

async function tx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

// Siguiente número de lote (L-2418...) de forma segura
async function nextLot(conn) {
  await conn.query("UPDATE config SET valor = LAST_INSERT_ID(valor + 1) WHERE clave = 'lot_seq'");
  const [[r]] = await conn.query("SELECT LAST_INSERT_ID() AS n");
  return "L-" + r.n;
}

// Fila de la BD -> formato que esperan las páginas
const toProduct = (r) => ({
  id: String(r.id_tipo_fruta),
  name: r.nombre,
  variety: r.variedad || "",
  pack: r.empaque,
  size: r.calibre,
  tam: r.tamano,
  color: { name: r.color, hex: r.color_hex },
  num: r.numeracion,
  qty: r.cantidad,
  cap: r.capacidad,
  lot: r.lote_actual || "—",
});

/* ---------- Sesión ---------- */
app.post("/api/login", wrap(async (req, res) => {
  const name = String(req.body.name || "").trim().replace(/\s+/g, " ");
  const role = req.body.role;
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (name.split(" ").length < 2) throw new HttpError(400, "Ingresa tu nombre completo");
  if (!["Dueño", "Empleado"].includes(role)) throw new HttpError(400, "Selecciona tu rol");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, "Ingresa un correo válido");
  if (!password) throw new HttpError(400, "Ingresa tu contraseña");

  let [rows] = await pool.query("SELECT * FROM usuarios WHERE email = ?", [email]);
let u = rows[0];
  if (u) {
    if (u.rol !== role) throw new HttpError(403, "Este correo ya está registrado con otro rol");
    if (!u.password_hash) throw new HttpError(400, "Este usuario no tiene contraseña. Pide al dueño que lo vuelva a crear.");
    const ok = await bcrypt.compare(password, u.password_hash));
    if (!ok) throw new HttpError(401, "Contraseña incorrecta");
    if (u.nombre !== name) await pool.query("UPDATE usuarios SET nombre = ? WHERE id_usuario = ?", [name, u.id_usuario]);
  } else {
    const hash = await bcrypt.hash(password, 10);
   const [r] = await pool.query("INSERT INTO usuarios (nombre, `correo electrónico`, rol, password_hash) VALUES (?, ?, ?, ?)", [name, email, role, hash]);
    u = { id_usuario: r.insertId };
  }
  req.session.user = { id: u.id_usuario, name, role, email };
  res.json({ ok: true, user: req.session.user });
}));

app.post("/api/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));

/* ---------- Estado completo (lo que antes vivía en localStorage) ---------- */
const MOV_SQL = `
  SELECT * FROM (
    SELECT CONCAT('v', v.id_venta) AS id, 'venta' AS type, v.id_tipo_fruta, v.cajas, v.monto,
           NULL AS supplier, NULL AS lote, u.nombre AS by_name, v.fecha
      FROM venta v LEFT JOIN usuarios u ON u.id_usuario = v.id_usuario
    UNION ALL
    SELECT CONCAT('m', m.id_mercancia), m.tipo, m.id_tipo_fruta, m.cantidad, m.costo_total,
           p.nombre, m.lote, u.nombre, m.fecha
      FROM mercancia m
      LEFT JOIN proveedor p ON p.idProveedor = m.idProveedor
      LEFT JOIN usuarios u ON u.id_usuario = m.id_usuario
  ) t ORDER BY fecha DESC LIMIT 300`;

app.get("/api/estado", auth(), wrap(async (req, res) => {
  const [frutas] = await pool.query("SELECT * FROM tipo_fruta WHERE activo = 1 ORDER BY id_tipo_fruta");
  const [provs] = await pool.query("SELECT nombre FROM proveedor WHERE activo = 1 ORDER BY nombre");
  const [movs] = await pool.query(MOV_SQL);
  res.json({
    suppliers: provs.map((p) => p.nombre),
    products: frutas.map(toProduct),
    movements: movs.reverse().map((m) => ({
      id: m.id,
      type: m.type,
      productId: String(m.id_tipo_fruta),
      supplier: m.supplier || "",
      cajas: m.cajas,
      monto: Number(m.monto),
      lot: m.lote || "",
      by: m.by_name || "",
      ts: new Date(m.fecha).getTime(),
    })),
  });
}));

// ---------- Proveedores ----------
app.get("/api/proveedores", auth(), wrap(async (req, res) => {
  const [rows] = await pool.query("SELECT idProveedor AS id, nombre FROM proveedor WHERE activo = 1 ORDER BY nombre");
  res.json(rows);
}));

app.post("/api/proveedores", auth(), wrap(async (req, res) => {
  const { nombre } = req.body;
  if(!nombre) return res.status(400).json({error:"Falta nombre"});
  const [r] = await pool.query("INSERT INTO proveedor (nombre, activo) VALUES (?, 1)", [nombre]);
  res.json({id: r.insertId, nombre});
}));

app.put("/api/proveedores/:id", auth(), wrap(async (req, res) => {
  const { nombre } = req.body;
  await pool.query("UPDATE proveedor SET nombre = ? WHERE idProveedor= ?", [nombre, req.params.id]);
  res.json({ok:true});
}));

app.delete("/api/proveedores/:id", auth(), wrap(async (req, res) => {
  await pool.query("UPDATE proveedor SET activo = 0 WHERE idProveedor = ?", [req.params.id]);
  res.json({ok:true});
}));

/* ---------- Registrar venta ---------- */
app.post("/api/ventas", auth(), wrap(async (req, res) => {
  const id = parseInt(req.body.productId, 10);
  const cajas = num(req.body.cajas);
  const monto = num(req.body.monto);
  if (!id) throw new HttpError(400, "Selecciona un producto válido.");
  if (!Number.isInteger(cajas) || cajas < 1) throw new HttpError(400, "Ingresa una cantidad de cajas válida.");
  if (!(monto >= 0)) throw new HttpError(400, "Ingresa un monto válido.");

  const p = await tx(async (conn) => {
    const [[row]] = await conn.query("SELECT * FROM tipo_fruta WHERE id_tipo_fruta = ? AND activo = 1 FOR UPDATE", [id]);
    if (!row) throw new HttpError(400, "Selecciona un producto válido.");
    if (row.cantidad < cajas)
      throw new HttpError(400, `Stock insuficiente: solo hay ${row.cantidad} cajas de ${fullName({ name: row.nombre, variety: row.variedad })}.`);
    await conn.query("UPDATE tipo_fruta SET cantidad = cantidad - ? WHERE id_tipo_fruta = ?", [cajas, id]);
    await conn.query("INSERT INTO venta (id_tipo_fruta, id_usuario, cajas, monto, fecha) VALUES (?, ?, ?, ?, ?)",
      [id, req.session.user.id, cajas, monto, new Date()]);
    row.cantidad -= cajas;
    return row;
  });
  res.json({ ok: true, product: toProduct(p) });
}));
 /* ---------- CRUD Proveedores - solo nombre ---------- */

app.get("/api/proveedores", auth(), wrap(async (req, res) => {
  const rows = await tx(async (conn) => {
    const [r] = await conn.query("SELECT idProveedor as id, nombre FROM proveedor WHERE activo = 1 ORDER BY nombre");
    return r;
  });
  res.json(rows);
}));

app.post("/api/proveedores", auth(), wrap(async (req, res) => {
  const nombre = String(req.body.nombre || "").trim();
  if (!nombre) throw new HttpError(400, "Escribe el nombre del proveedor.");
  const id = await tx(async (conn) => {
    const [r] = await conn.query("INSERT INTO proveedor (nombre, activo) VALUES (?, 1)", [nombre]);
    return r.insertId;
  });
  res.json({ ok: true, id });
}));

app.put("/api/proveedores/:id", auth(), wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const nombre = String(req.body.nombre || "").trim();
  if (!nombre) throw new HttpError(400, "Escribe el nombre del proveedor.");
  await tx(async (conn) => {
    await conn.query("UPDATE proveedor SET nombre = ? WHERE idProveedor = ?", [nombre, id]);
  });
  res.json({ ok: true });
}));

app.delete("/api/proveedores/:id", auth(), wrap(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  await tx(async (conn) => {
    await conn.query("UPDATE proveedor SET activo = 0 WHERE idProveedor = ?", [id]);
  });
  res.json({ ok: true });
}));
/* ---------- Recibir mercancía ---------- */
app.post("/api/entradas", auth(), wrap(async (req, res) => {
  const id = parseInt(req.body.productId, 10);
  const supplier = String(req.body.supplier || "");
  const cajas = num(req.body.cajas);
  const costo = Number(req.body.costo) || 0;
  if (!id) throw new HttpError(400, "Selecciona un producto válido.");
  if (!supplier) throw new HttpError(400, "Selecciona un proveedor.");
  if (!Number.isInteger(cajas) || cajas < 1) throw new HttpError(400, "Ingresa una cantidad recibida válida.");

  const p = await tx(async (conn) => {
    const [[prov]] = await conn.query("SELECT idProveedor FROM proveedor WHERE nombre = ? AND activo = 1", [supplier]);
    if (!prov) throw new HttpError(400, "Selecciona un proveedor.");
    const [[row]] = await conn.query("SELECT * FROM tipo_fruta WHERE id_tipo_fruta = ? AND activo = 1 FOR UPDATE", [id]);
    if (!row) throw new HttpError(400, "Selecciona un producto válido.");
    const free = row.capacidad - row.cantidad;
    if (cajas > free)
      throw new HttpError(400, `La bodega solo tiene espacio para ${Math.max(free, 0)} cajas más de ${fullName({ name: row.nombre, variety: row.variedad })}.`);
    const lote = await nextLot(conn);
    await conn.query("UPDATE tipo_fruta SET cantidad = cantidad + ?, lote_actual = ? WHERE id_tipo_fruta = ?", [cajas, lote, id]);
    await conn.query(
      "INSERT INTO mercancia (tipo, idProveedor, id_tipo_fruta, id_usuario, cantidad, costo_total, lote, fecha) VALUES ('entrada', ?, ?, ?, ?, ?, ?, ?)",
      [prov.idProveedor, id, req.session.user.id, cajas, costo, lote, new Date()]);
    row.cantidad += cajas;
    row.lote_actual = lote;
    return row;
  });
  res.json({ ok: true, product: toProduct(p) });
}));

/* ---------- Catálogo (solo Dueño) ---------- */
const TAMS = ["Pequeño", "Mediano", "Grande"];

app.post("/api/frutas", auth(["Dueño"]), wrap(async (req, res) => {
  const b = req.body;
  const name = String(b.name || "").trim().replace(/\s+/g, " ");
  if (!name) throw new HttpError(400, "Escribe el nombre de la fruta.");
  if (name.length > 40) throw new HttpError(400, "El nombre es demasiado largo (máx. 40).");

  const tam = TAMS.includes(b.tam) ? b.tam : "Mediano";
  const color = b.color && typeof b.color === "object"
    ? { name: String(b.color.name || "Personalizado").slice(0, 50), hex: String(b.color.hex || "") }
    : { name: "Verde", hex: "#84cc16" };
  if (!/^#[0-9a-f]{6}$/i.test(color.hex)) color.hex = "#84cc16";

  const qty = parseInt(b.qty, 10) || 0;
  const cap = parseInt(b.cap, 10);
  if (qty < 0) throw new HttpError(400, "La cantidad no puede ser negativa.");
  if (!(cap >= 1)) throw new HttpError(400, "IndIDCA la capacidad de bodega.");
  if (qty > cap) throw new HttpError(400, "La cantidad inicial supera la capacidad de bodega.");

  const nuevo = await tx(async (conn) => {
    const [existing] = await conn.query("SELECT nombre, variedad, numeracion FROM tipo_fruta WHERE activo = 1 FOR UPDATE");
    if (existing.some((r) => plain(fullName({ name: r.nombre, variety: r.variedad })) === plain(name)))
      throw new HttpError(400, `"${name}" ya existe en el catálogo.`);

    const n = b.num === "" || b.num == null
      ? Math.max(0, ...existing.map((r) => r.numeracion)) + 1
      : parseInt(b.num, 10);
    if (!Number.isInteger(n) || n < 1) throw new HttpError(400, "La numeración debe ser un número mayor a 0.");
    if (existing.some((r) => r.numeracion === n))
      throw new HttpError(400, `El número #${String(n).padStart(3, "0")} ya está en uso.`);

    const lote = qty > 0 ? await nextLot(conn) : "—";
    const [r] = await conn.query(
      `INSERT INTO tipo_fruta (nombre, numeracion, tamano, color, color_hex, empaque, calibre, cantidad, capacidad, lote_actual)
       VALUES (?, ?, ?, ?, ?, 'Caja', ?, ?, ?, ?)`,
      [name, n, tam, color.name, color.hex, tam, qty, cap, lote]);
    if (qty > 0) {
      await conn.query(
        "INSERT INTO mercancia (tipo, id_tipo_fruta, id_usuario, cantidad, lote, fecha) VALUES ('alta', ?, ?, ?, ?, ?)",
        [r.insertId, req.session.user.id, qty, lote, new Date()]);
    }
    const [[row]] = await conn.query("SELECT * FROM tipo_fruta WHERE id_tipo_fruta = ?", [r.insertId]);
    return row;
  });
  res.json({ ok: true, product: toProduct(nuevo) });
}));

// "Eliminar" = ocultar del catálogo (se conserva el historial de ventas y entradas)
app.delete("/api/frutas/:id", auth(["Dueño"]), wrap(async (req, res) => {
  const [r] = await pool.query("UPDATE tipo_fruta SET activo = 0 WHERE id_tipo_fruta = ? AND activo = 1", [parseInt(req.params.id, 10)]);
  if (!r.affectedRows) throw new HttpError(404, "Producto no encontrado.");
  res.json({ ok: true });
}));

/* ---------- Frontend estático + errores ---------- */
app.use(express.static(path.join(__dirname, "public")));
app.get("/", (req, res) => res.redirect("/idca-login.html"));

app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ ok: false, error: err.message });
  console.error(err);
  res.status(500).json({ ok: false, error: "Error del servidor. Revisa la consola de Node." });
});

const PORT = process.env.PORT || 3000;
pool.query("SELECT 1")
  .then(() => app.listen(PORT, () => console.log(`✅ IDCA listo en http://localhost:${PORT}`)))
  .catch((err) => {
    console.error("❌ No pude conectar con MySQL:", err.message);
    console.error("   Revisa tu archivo .env (usuario, contraseña, nombre de la BD) y que MySQL esté encendido.");
    process.exit(1);
  });
