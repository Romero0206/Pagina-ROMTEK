import { AGENTES, SALAS, API_BASE } from "./datos.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const iniciales = (n) => { const p = n.split(" "); return (p[0][0] + (p[1] ? p[1][0] : "")).toUpperCase(); };
const nombreDe = (id) => id === "_jefe" ? "Sebastian" : id === "_recepcion" ? "Recepción" : (AGENTES.find((a) => a.id === id)?.nombre ?? id);
const TONOS = ["#0B2D5B", "#007BFF", "#1c7c54", "#b9791c", "#c2452b", "#13839a", "#5c7c9e", "#a8472f", "#2f6fb5", "#7a6a1e"];
const tono = (id) => TONOS[Math.max(0, AGENTES.findIndex((a) => a.id === id)) % TONOS.length];
const primero = (id) => nombreDe(id).split(" ")[0];
const avatar = (id) => `<span class="av" style="background:${id === "_jefe" ? "#a8872f" : tono(id)}">${esc(iniciales(nombreDe(id)))}</span>`;
/* Markdown básico y seguro: primero se escapa todo, después se da formato */
function md(t) {
  const linea = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  const out = []; let lista = null, tabla = null;
  const cerrar = () => { if (lista) { out.push(`<ul>${lista.join("")}</ul>`); lista = null; } if (tabla) { out.push(`<div class="tb"><table>${tabla.join("")}</table></div>`); tabla = null; } };
  String(t ?? "").split("\n").forEach((l) => {
    const h = l.match(/^#{1,6}\s+(.*)/), li = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/), re = l.match(/^\W*RELEVO\W+(romtek[a-z-]*)[`*\s]*:[*\s]*(.*)/), tr = /^\s*\|.*\|\s*$/.test(l);
    if (tr) { if (lista) cerrar(); tabla ??= []; if (!/^[\s|:-]+$/.test(l)) tabla.push("<tr>" + l.trim().slice(1, -1).split("|").map((c) => (tabla.length ? "<td>" : "<th>") + linea(c.trim())).join("") + "</tr>"); return; }
    if (li && !re) { if (tabla) cerrar(); (lista ??= []).push(`<li>${linea(li[1])}</li>`); return; }
    cerrar();
    if (re) out.push(`<div class="relevo">${avatar(re[1])}<span><b>Relevo para ${esc(primero(re[1]))}.</b> ${linea(re[2])}</span></div>`);
    else if (h) out.push(`<h4>${linea(h[1])}</h4>`); else if (/^\s*-{3,}\s*$/.test(l)) out.push("<hr>"); else if (l.trim()) out.push(`<p>${linea(l)}</p>`);
  });
  cerrar(); return out.join("");
}
const api = async (ruta, cuerpo, metodo) => {
  const r = await fetch(API_BASE + ruta.slice(4), { method: metodo || (cuerpo ? "POST" : "GET"), headers: cuerpo ? { "Content-Type": "application/json" } : {}, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "Error del servidor"); return j;
};

/* ===== Chat con cualquier agente ===== */
let chatCon = "romtek", pendiente = null;
export let alElegir = () => {};
export const setAlElegir = (f) => { alElegir = f; };

export function iniciarChat() {
  const chips = $("#chips");
  AGENTES.forEach((a) => {
    const b = document.createElement("button"); b.className = "chip"; b.dataset.id = a.id; b.title = a.nombre + " · " + a.rol;
    b.style.setProperty("--t", tono(a.id)); b.innerHTML = `<span class="ini">${esc(iniciales(a.nombre))}<i></i></span><span class="no">${esc(a.nombre.split(" ")[0])}</span>`;
    b.addEventListener("click", () => elegirChat(a.id, true)); chips.appendChild(b);
  });
  $("#enviar").addEventListener("click", enviar);
  $("#texto").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } });
  $("#texto").addEventListener("input", (e) => { e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px"; });
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("on", x === t));
    $("#v-chat").style.display = t.dataset.t === "chat" ? "flex" : "none"; $("#feed").style.display = t.dataset.t === "act" ? "flex" : "none";
  }));
  elegirChat("romtek", false);
}

export async function elegirChat(id, avisar = true) {
  if (!AGENTES.some((a) => a.id === id)) return;
  chatCon = id; pendiente = null;
  const a = AGENTES.find((x) => x.id === id);
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("on", c.dataset.id === id));
  $("#q-nombre").textContent = a.nombre; $("#q-rol").textContent = id === "romtek" ? "Director de la oficina · delega en el equipo y te entrega el informe" : a.rol + " · conversación directa";
  $("#texto").placeholder = id === "romtek" ? "Escríbele a Harvey…" : "Escríbele a " + a.nombre.split(" ")[0] + "…";
  if (avisar) alElegir(id);
  await pintarMensajes();
}

const SUGERENCIAS = { "romtek": ["¿Qué tenemos pendiente y qué sigue?", "Resume lo último que entregó el equipo", "Prepara la agenda de trabajo de esta semana"], "romtek-rachel": ["Escribe tres anuncios cortos para Meta Ads"], "romtek-louis": ["Explícame el punto de equilibrio en palabras simples"], "romtek-alex": ["¿Qué le falta a la página web?"], "romtek-jessica": ["¿Qué trámite legal sigue?"], "romtek-mike": ["¿Qué hay de nuevo en la competencia?"] };
async function pintarMensajes() {
  const caja = $("#mensajes"), id = chatCon;
  let lista = []; try { lista = (await api("/api/chat/" + id)).mensajes; } catch (e) { /* sin servidor */ }
  if (id !== chatCon) return;
  caja.replaceChildren();
  if (!lista.length) { const v = document.createElement("div"); v.className = "vacio"; v.innerHTML = `<p>${id === "romtek" ? "Escríbele a Harvey. Él decide quién del equipo lo hace y te entrega el informe." : "Aún no han hablado. Escribe tu primer mensaje."}</p>` + (SUGERENCIAS[id] || []).map((s) => `<button type="button" class="sug">${esc(s)}</button>`).join("");
    v.querySelectorAll(".sug").forEach((b) => b.addEventListener("click", () => { $("#texto").value = b.textContent; $("#texto").focus(); })); caja.appendChild(v); }
  lista.forEach((m) => globo(m.rol === "yo" ? "yo" : "ag", m.texto));
  if (pendiente && pendiente.agente === id) globoVivo();
  caja.scrollTop = caja.scrollHeight; $("#enviar").disabled = !!(pendiente && pendiente.agente === id);
}
function globo(cls, texto) { const d = document.createElement("div"); d.className = "m " + cls; if (cls === "ag") d.innerHTML = md(texto); else d.textContent = texto; $("#mensajes").appendChild(d); $("#mensajes").scrollTop = 1e9; return d; }

/* Mientras trabajan: quién está en qué, paso a paso, dentro del mismo chat */
const pasoHtml = (t) => `<div class="paso ${t.estado}${t.error ? " err" : ""}">${avatar(t.agente)}<div><b>${esc(primero(t.agente))}</b> ${esc(t.titulo)}<small>${t.error ? "No terminó" : t.estado === "entregado" ? "Entregó su informe" : esc(t.paso || "Empezando")}</small></div></div>`;
function globoVivo(equipo = []) {
  let d = $("#pensando"); if (!d) { d = globo("vivo", ""); d.id = "pensando"; }
  const quien = pendiente ? primero(pendiente.agente) : "El equipo", yo = agentesVivos[pendiente?.agente];
  const html = `<div class="vivo-cab"><span class="ondas"><i></i><i></i><i></i></span><span>${esc(quien)} ${equipo.length ? "coordina el encargo" : "está trabajando"}${yo?.paso && !equipo.length ? `<small>${esc(yo.paso)}</small>` : ""}</span>${pendiente?.tarea ? '<button type="button" class="parar">Detener</button>' : ""}</div>${equipo.map(pasoHtml).join("")}`;
  if (d.dataset.h !== html) { const abajo = $("#mensajes").scrollHeight - $("#mensajes").scrollTop - $("#mensajes").clientHeight < 60; d.innerHTML = html; d.dataset.h = html; if (abajo) $("#mensajes").scrollTop = 1e9; }
}
let agentesVivos = {};
document.addEventListener("click", async (e) => { if (e.target.closest(".parar") && pendiente?.tarea) { e.target.disabled = true; try { await api(`/api/tareas/${pendiente.tarea}/detener`, {}); } catch (er) { avisar(er.message); } } });
function avisar(t) { const a = $("#nota"); a.textContent = t; a.classList.add("on"); clearTimeout(avisar.t); avisar.t = setTimeout(() => a.classList.remove("on"), 4500); }

async function enviar() {
  const ta = $("#texto"), texto = ta.value.trim(); if (!texto || pendiente) return;
  ta.value = ""; ta.style.height = "auto"; $("#mensajes .vacio")?.remove();
  globo("yo", texto); const agente = chatCon;
  try {
    const j = await api("/api/chat", { agente, mensaje: texto });
    pendiente = { agente, job: j.id }; globoVivo(); $("#enviar").disabled = true; seguir(j.id, agente);
  } catch (e) { globo("ag err", "No se pudo enviar: " + e.message); ta.value = texto; }
}
function seguir(job, agente) {
  let fallos = 0;
  const paso = async () => {
    try {
      const j = await api("/api/encargo/" + job); fallos = 0;
      if (pendiente && pendiente.job === job) pendiente.tarea = j.tarea;
      if (j.estado === "en_cola" || j.estado === "trabajando") { if (chatCon === agente && pendiente?.job === job) globoVivo(j.equipo || []); return setTimeout(paso, 1500); }
      cerrar(j.estado === "listo" ? "ag" : "ag err", j.resultado || "(sin respuesta)");
    } catch (e) {
      if (/no encontrado/i.test(e.message) || ++fallos > 40) return cerrar("ag err", "Se perdió el contacto con este encargo. Revisa el Pipeline: si quedó en «Por hacer», puedes iniciarlo de nuevo.");
      setTimeout(paso, 3000);
    }
  };
  const cerrar = (cls, txt) => { if (pendiente && pendiente.job === job) pendiente = null; if (chatCon === agente) { $("#pensando")?.remove(); globo(cls, txt); $("#enviar").disabled = false; } refrescarTareas(); };
  paso();
}

/* ===== Estado en vivo: avatares y barra del proceso ===== */
export function estadoVivo(agentes) {
  agentesVivos = agentes;
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("t", !!agentes[c.dataset.id]));
  SALAS.forEach((s, i) => {
    const el = $(`#etapa-${i}`); if (!el) return; const act = s.agentes.filter((a) => agentes[a.id]);
    el.classList.toggle("on", act.length > 0); el.querySelector("small").textContent = act.length ? act.map((a) => a.nombre.split(" ")[0] + ": " + (agentes[a.id].paso || agentes[a.id].tarea)).join(" · ") : s.agentes.map((a) => a.nombre.split(" ")[0]).join(" y ");
  });
  const n = Object.keys(agentes).length; $("#conteo").textContent = n ? `${n} trabajando` : "Equipo disponible"; $("#conteo").classList.toggle("on", n > 0);
}
export function iniciarProceso() {
  $("#proceso").innerHTML = SALAS.map((s, i) => `<button type="button" class="etapa" id="etapa-${i}" data-ag="${s.agentes[0].id}"><span class="num">${s.etapa === "Coordina" ? "H" : s.etapa}</span><span class="tx"><b>${esc(s.nombre)}</b><small></small></span></button>`).join("");
  $("#proceso").addEventListener("click", (e) => { const b = e.target.closest(".etapa"); if (b) elegirChat(b.dataset.ag, true); });
}

/* ===== Actividad: quién le pasó qué a quién, con el informe completo al abrirlo ===== */
export function aFeed(ev) {
  const de = ev.de ? nombreDe(ev.de).split(" ")[0] : "Telegram", a = ev.a ? nombreDe(ev.a).split(" ")[0] : "";
  const v = { entrada: ["f-encargo", "le encarga a"], delega: ["f-encargo", "le pasa a"], relevo: ["f-relevo", "le deja un relevo a"], reporta: ["f-informe", "le entrega su informe a"], entrega: ["f-entrega", "te entrega el resultado"], chat: ["f-encargo", "le escribe a"], chatfin: ["f-entrega", "te responde"] }[ev.tipo];
  if (!v) return;
  const ul = $("#feed"); ul.querySelector(".vacio")?.remove();
  const texto = ev.tipo === "reporta" ? (ev.texto || "").replace(/^\W*RELEVO\W.*$/gm, "").trim() : ev.texto || "";     // el relevo ya sale en su propia línea
  const li = document.createElement("li"), largo = texto.length > 130; li.className = v[0];
  li.innerHTML = `${ev.de ? avatar(ev.de) : '<span class="av" style="background:#13839a">TG</span>'}<div><div class="qn"><b>${esc(de)}</b> ${v[1]} ${["entrega", "chatfin"].includes(ev.tipo) ? "" : `<b>${esc(a)}</b>`}<time>${ev.t ? new Date(ev.t * 1000).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" }) : ""}</time></div>${texto ? `<div class="tx${largo ? " corto" : ""}">${md(texto)}</div>` : ""}${largo ? '<button type="button" class="mas">Ver completo</button>' : ""}</div>`;
  li.querySelector(".mas")?.addEventListener("click", (e) => { const c = li.querySelector(".tx").classList.toggle("corto"); e.target.textContent = c ? "Ver completo" : "Ver menos"; });
  ul.prepend(li); while (ul.children.length > 60) ul.lastChild.remove();
}

/* ===== Pipeline ===== */
let tareas = [], filtro = "todos";
const hace = (t) => { const s = (Date.now() / 1000 - t) | 0; return s < 60 ? "ahora" : s < 3600 ? Math.floor(s / 60) + " min" : s < 86400 ? Math.floor(s / 3600) + " h" : Math.floor(s / 86400) + " d"; };
/* ----- Historial: todo lo que se pidió, venga de Claude Code, Telegram o la oficina ----- */
let hist = [], filtroOrigen = "todos", textoBuscar = "";
const ORIGEN = (o) => /claude code/i.test(o) ? ["Claude Code", "cc"] : /telegram/i.test(o) ? ["Telegram", "tg"] : /pipeline/i.test(o) ? ["Pipeline", "pl"] : /^romtek/.test(o) ? ["Delegado por Harvey", "de"] : ["Oficina", "of"];
const fecha = (t) => new Date(t * 1000).toLocaleString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
async function refrescarHistorial() { try { hist = (await api("/api/historial")).historial; pintarHistorial(); } catch (e) { /* sin servidor */ } }
function pintarHistorial() {
  const lista = $("#hi-lista"); if (!lista) return;
  const q = textoBuscar.toLowerCase();
  const vis = hist.filter((t) => (filtroOrigen === "todos" || ORIGEN(t.origen)[1] === filtroOrigen) && (!q || (t.titulo + " " + (t.resultado || "")).toLowerCase().includes(q)));
  lista.innerHTML = vis.length ? vis.map((t, i) => { const [nom, cls] = ORIGEN(t.origen);
    return `<div class="hi" data-i="${i}" style="border-left-color:${tono(t.agente)}"><div class="cab"><span class="or ${cls}">${esc(nom)}</span><span>${esc(nombreDe(t.agente).split(" ")[0])}</span><span>· ${fecha(t.actualizada)}</span><span>· ${t.estado === "entregado" ? "entregado" : t.estado === "en_proceso" ? "en proceso" : "por hacer"}${t.error ? " (falló)" : ""}</span></div>
    <div class="ti">${esc(t.titulo)}</div><div class="re">${t.resultado ? md(t.resultado) : '<span class="sr">Sin respuesta guardada.</span>'}</div></div>`; }).join("") : '<div class="vacio">Aún no hay nada en el historial.</div>';
  lista.querySelectorAll(".hi").forEach((el) => el.addEventListener("click", (e) => { if (!e.target.closest(".re")) el.classList.toggle("abierto"); }));
}
function iniciarHistorial() {
  const f = $("#hi-origen"); const orig = [["todos", "Todos"], ["cc", "Claude Code"], ["tg", "Telegram"], ["of", "Oficina"], ["pl", "Pipeline"], ["de", "Delegados"]];
  f.innerHTML = orig.map(([k, n], i) => `<button class="f${i ? "" : " on"}" data-o="${k}" type="button">${n}</button>`).join("");
  f.addEventListener("click", (e) => { const b = e.target.closest(".f"); if (!b) return; filtroOrigen = b.dataset.o; f.querySelectorAll(".f").forEach((x) => x.classList.toggle("on", x === b)); pintarHistorial(); });
  $("#hi-buscar").addEventListener("input", (e) => { textoBuscar = e.target.value; pintarHistorial(); });
  const ver = (h) => { $("#historial").hidden = !h; $("#tablero").hidden = h; $("#pl-nueva").hidden = h; $("#pl-filtros").hidden = h; $("#v-historial").classList.toggle("on", h); $("#v-tablero").classList.toggle("on", !h); if (h) refrescarHistorial(); };
  $("#v-historial").addEventListener("click", () => ver(true)); $("#v-tablero").addEventListener("click", () => ver(false));
  setInterval(() => { if (!$("#historial").hidden && $("#pipeline").classList.contains("on")) refrescarHistorial(); }, 8000);
}

export function iniciarPipeline() {
  iniciarHistorial(); iniciarProceso();
  $("#pl-agente").innerHTML = AGENTES.map((a) => `<option value="${a.id}">${esc(a.nombre)}</option>`).join("");
  const f = $("#pl-filtros"); f.innerHTML = '<button class="f on" data-f="todos" type="button">Todos</button>' + AGENTES.map((a) => `<button class="f" data-f="${a.id}" type="button">${esc(a.nombre.split(" ")[0])}</button>`).join("");
  f.addEventListener("click", (e) => { const b = e.target.closest(".f"); if (!b) return; filtro = b.dataset.f; f.querySelectorAll(".f").forEach((x) => x.classList.toggle("on", x === b)); pintarTareas(); });
  $("#b-pipeline").addEventListener("click", () => abrirPipeline(true)); $("#b-oficina").addEventListener("click", () => abrirPipeline(false));
  $("#pl-cerrar").addEventListener("click", () => abrirPipeline(false));
  addEventListener("keydown", (e) => { if (e.key === "Escape") { if (!$("#detalle").hidden) $("#detalle").hidden = true; else abrirPipeline(false); } });
  $("#detalle").addEventListener("click", clicDetalle); $("#detalle").addEventListener("submit", pedirAjuste);
  $("#pl-nueva").addEventListener("submit", async (e) => {
    e.preventDefault(); const titulo = $("#pl-titulo").value.trim(); if (!titulo) return;
    try { await api("/api/tareas", { titulo, agente: $("#pl-agente").value }); $("#pl-titulo").value = ""; refrescarTareas(); } catch (er) { avisar(er.message); }
  });
  $("#pipeline").addEventListener("click", async (e) => {
    if (e.target.id === "pipeline") return abrirPipeline(false);
    const b = e.target.closest("button[data-a]"); if (!b) { const c = e.target.closest(".card[data-id]"); if (c) abrirDetalle(c.dataset.id); return; }
    try {
      if (b.dataset.a === "detener") { b.disabled = true; await api(`/api/tareas/${b.dataset.id}/detener`, {}); }
      if (b.dataset.a === "iniciar") { const j = await api(`/api/tareas/${b.dataset.id}/iniciar`, {}); const t = tareas.find((x) => x.id === b.dataset.id); if (t && !pendiente) { pendiente = { agente: t.agente, job: j.id }; seguir(j.id, t.agente); } }
      if (b.dataset.a === "borrar") { if (!b.classList.contains("seguro")) { b.classList.add("seguro"); b.textContent = "¿Borrar?"; return; } await api("/api/tareas/" + b.dataset.id, null, "DELETE"); }
      refrescarTareas();
    } catch (er) { avisar(er.message); }
  });
  refrescarTareas(); setInterval(() => { if (!document.hidden) refrescarTareas(); }, 3000);
}
/* ----- Detalle: qué se pidió, quién lo hizo, con qué pasos y qué entregó. Desde aquí se pide un ajuste ----- */
let detalleId = null;
async function abrirDetalle(id) {
  try {
    const t = await api("/api/tareas/" + id), d = $("#detalle"); detalleId = id;
    const bloque = (x, abierto) => `<details${abierto ? " open" : ""}><summary>${avatar(x.agente)}<span><b>${esc(primero(x.agente))}</b> ${esc(x.titulo)}</span><em class="${x.error ? "err" : x.estado}">${x.error ? "falló" : { por_hacer: "por hacer", en_proceso: "en proceso", entregado: "entregado" }[x.estado]}</em></summary>${x.pasos?.length ? `<ol class="pasos">${x.pasos.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>` : ""}${x.resultado ? `<div class="informe">${md(x.resultado)}</div>` : ""}</details>`;
    d.innerHTML = `<div class="de-cab"><button type="button" data-d="volver" class="f">← Tablero</button><span>${fecha(t.creada)}${t.origen ? " · " + esc(/^romtek/.test(t.origen) ? "delegado por Harvey" : t.origen) : ""}</span></div>
      <div class="de-cuerpo"><h3>${esc(t.completo || t.titulo)}</h3>${t.contexto ? `<p class="ctx">${esc(t.contexto)}</p>` : ""}
      ${t.equipo?.length ? `<h4>Trabajo del equipo</h4>${t.equipo.map((x) => bloque(x, false)).join("")}<h4>Resultado</h4>` : ""}${bloque({ ...t, titulo: "" }, true)}</div>
      ${t.estado === "entregado" ? `<form class="de-ajuste"><input id="de-texto" maxlength="600" placeholder="Pídele un ajuste a ${esc(primero(t.agente))}: ya sabe qué entregó" required><button class="btn">Pedir ajuste</button></form>` : ""}`;
    d.hidden = false; d.scrollTop = 0;
  } catch (e) { avisar(e.message); }
}
function clicDetalle(e) { if (e.target.closest("[data-d=volver]")) $("#detalle").hidden = true; }
async function pedirAjuste(e) {
  e.preventDefault(); const texto = $("#de-texto").value.trim(); if (!texto) return; const btn = e.target.querySelector("button"); btn.disabled = true;
  try { const base = await api("/api/tareas/" + detalleId), n = await api("/api/tareas", { titulo: texto, agente: base.agente, sobre: detalleId });
    try { const j = await api(`/api/tareas/${n.id}/iniciar`, {}); if (!pendiente) { pendiente = { agente: base.agente, job: j.id }; seguir(j.id, base.agente); } avisar(primero(base.agente) + " ya está con el ajuste."); } catch (er) { avisar(er.message + ". El ajuste quedó en «Por hacer»."); }
    $("#detalle").hidden = true; refrescarTareas();
  } catch (er) { avisar(er.message); btn.disabled = false; }
}
let avisarTareas = () => {}; export const alCambiarTareas = (f) => { avisarTareas = f; };
function abrirPipeline(on) { $("#pipeline").classList.toggle("on", on); $("#b-pipeline").classList.toggle("on", on); $("#b-oficina").classList.toggle("on", !on); if (on) { $("#detalle").hidden = true; pintarTareas(); refrescarTareas(); } }
export async function refrescarTareas() { try { tareas = (await api("/api/tareas")).tareas; const n = (e) => tareas.filter((t) => t.estado === e).length; avisarTareas({ por_hacer: n("por_hacer"), en_proceso: n("en_proceso"), entregado: n("entregado") }); $("#b-pipeline").dataset.n = n("por_hacer") || ""; if ($("#pipeline").classList.contains("on") && !$("#pipeline .seguro")) pintarTareas(); } catch (e) { /* sin servidor */ } }
function pintarTareas() {
  const vis = tareas.filter((t) => filtro === "todos" || t.agente === filtro).sort((a, b) => b.actualizada - a.actualizada);
  ["por_hacer", "en_proceso", "entregado"].forEach((est) => {
    const lista = vis.filter((t) => t.estado === est).slice(0, est === "entregado" ? 40 : 100);
    $("#n-" + est).textContent = vis.filter((t) => t.estado === est).length;
    $("#l-" + est).innerHTML = lista.length ? lista.map((t) => {
      const acc = est === "por_hacer" ? `<span class="acc"><button data-a="iniciar" data-id="${t.id}">Iniciar</button><button class="x" data-a="borrar" data-id="${t.id}" aria-label="Borrar">×</button></span>`
        : est === "entregado" ? `<span class="acc"><button class="x" data-a="borrar" data-id="${t.id}" aria-label="Borrar">×</button></span>` : `<span class="acc"><button class="x" data-a="detener" data-id="${t.id}">Detener</button></span>`;
      const hijos = tareas.filter((x) => x.padre === t.id), listos = hijos.filter((x) => x.estado === "entregado").length, og = /^romtek/.test(t.origen) ? "de Harvey" : t.origen;
      return `<div class="card ${t.error ? "err" : est === "en_proceso" ? "en" : est === "entregado" ? "ok" : ""}" data-id="${t.id}" style="--t:${tono(t.agente)}"><div class="t">${esc(t.titulo)}</div>${t.paso ? `<div class="pa">${esc(t.paso)}</div>` : ""}
        ${hijos.length ? `<div class="av-eq">${hijos.slice(0, 6).map((x) => avatar(x.agente)).join("")}<span class="ba"><i style="width:${listos / hijos.length * 100}%"></i></span><small>${listos} de ${hijos.length}</small></div>` : ""}
        <div class="p">${avatar(t.agente)}<span>${esc(primero(t.agente))} · ${hace(t.actualizada)}${og ? " · " + esc(og) : ""}</span>${t.error ? '<span class="tag">falló</span>' : ""}${acc}</div></div>`;
    }).join("") : '<div class="vacio">Sin tareas</div>';
  });
}
