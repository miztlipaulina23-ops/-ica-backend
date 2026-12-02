// idca-login.js - Login IDCA (sin Términos / Aviso de privacidad)

const form = document.getElementById("loginForm");
const submitBtn = document.getElementById("submitBtn");
const submitLabel = document.getElementById("submitLabel");
const card = document.getElementById("card");

const nameInput = document.getElementById("name");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");

const fields = {
  name: document.getElementById("f-name"),
  role: document.getElementById("f-role"),
  email: document.getElementById("f-email"),
  password: document.getElementById("f-password"),
};

const successEls = {
  eyebrow: document.getElementById("successEyebrow"),
  title: document.getElementById("successTitle"),
  lead: document.getElementById("successLead"),
  name: document.getElementById("sumName"),
  role: document.getElementById("sumRole"),
  email: document.getElementById("sumEmail"),
};

const enterBtn = document.getElementById("enterBtn");
const backBtn = document.getElementById("backBtn");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function setLoading(on) {
  submitBtn.disabled = on;
  submitLabel.textContent = on ? "VerifIDCAndo…" : "Continuar";
  submitBtn.classList.toggle("loading", on);
}

function showError(key, msg) {
  const wrap = fields[key];
  if (!wrap) return;
  const err = wrap.querySelector(".error");
  if (err && msg) err.textContent = msg;
  wrap.classList.add("invalid");
}

function clearErrors() {
  Object.values(fields).forEach((f) => f && f.classList.remove("invalid"));
}

function validate() {
  clearErrors();
  let ok = true;

  const name = nameInput.value.trim().replace(/\s+/g, " ");
  const role = form.querySelector('input[name="role"]:checked')?.value;
  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;

  if (!name || name.split(" ").length < 2) { showError("name", "Ingresa tu nombre completo (nombre y apellido)."); ok = false; }
  if (!role) { showError("role", "Selecciona tu rol para continuar."); ok = false; }
  if (!EMAIL_RE.test(email)) { showError("email", "Ingresa un correo electrónico válido."); ok = false; }
  if (!password) { showError("password", "Ingresa tu contraseña."); ok = false; }

  return ok ? { name, role, email, password } : null;
}

[nameInput, emailInput, passwordInput].forEach((input) => {
  if (!input) return;
  input.addEventListener("input", () => {
    const key = input.id;
    if (fields[key]) fields[key].classList.remove("invalid");
  });
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = validate();
  if (!data) return;

  setLoading(true);
  try {
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const out = await res.json().catch(() => ({}));

    if (!res.ok || !out.ok) {
      const msg = out.error || "No se pudo iniciar sesión.";
      if (/contraseña/i.test(msg)) showError("password", msg);
      else if (/correo/i.test(msg)) showError("email", msg);
      else if (/rol/i.test(msg)) showError("role", msg);
      else showError("email", msg);
      return;
    }

    const user = out.user;
  localStorage.setItem("IDCA.session.v1", JSON.stringify(user));
    successEls.eyebrow.textContent = "Acceso concedido";
    successEls.title.textContent = `¡Hola, ${esc(user.name.split(" ")[0])}!`;
    successEls.lead.textContent = user.role === "Dueño"
      ? "Listo. Tienes control total de tu negocio."
      : "Listo. Ya puedes entrar a tu espacio de trabajo.";
    successEls.name.textContent = user.name;
    successEls.role.textContent = user.role;
    successEls.email.textContent = user.email;

    card.classList.add("done");

  } catch (err) {
    showError("email", "No se pudo conectar con el servidor. Revisa que Node esté corriendo.");
  } finally {
    setLoading(false);
  }
});

enterBtn.addEventListener("click", () => {
  window.location.href = "idca-main.html";
});

backBtn.addEventListener("click", () => {
  card.classList.remove("done");
  passwordInput.value = "";
  passwordInput.focus();
});

document.getElementById("year").textContent = new Date().getFullYear();