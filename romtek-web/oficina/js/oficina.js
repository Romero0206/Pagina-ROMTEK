import { THREE, scene, camara, controles, renderer, lienzo, CENTRO, construirMundo, colocarEtiquetas, actualizarMundo, etiqueta, fundir, ponerLuz, esDeNoche, marcarEtapas, enlazar, actualizarPizarra } from "./escena.js";
import { SALAS, DESPACHO, RECEPCION, JUNTAS, CAFE, API_BASE } from "./datos.js";
import { personas, crearPersonas, actualizarGente, animar, interaccion } from "./gente.js";
import { iniciarChat, elegirChat, setAlElegir, aFeed, estadoVivo, iniciarPipeline, alCambiarTareas } from "./ui.js";

construirMundo(); crearPersonas(); fundir();

/* ===== Nombres de las salas (se ven de lejos; las personas, solo de cerca o cuando hacen algo) ===== */
const salasEtq = [];
const sala = (html, cls, x, y, z) => salasEtq.push(etiqueta(html, "etq-sala " + cls, new THREE.Vector3(x, y, z)));
SALAS.forEach((r) => sala(`${r.etapa && r.etapa !== "Coordina" ? `<span class="n">${r.etapa}</span>` : ""}${r.nombre}`, "", r.x + r.w / 2, 1.3, r.z + 0.7));
sala("Recepción", "", RECEPCION.x + RECEPCION.w / 2, 1.3, 7.6);
sala("Sala de juntas", "", JUNTAS.x + JUNTAS.w / 2, 1.3, JUNTAS.z + 1.2);
sala("Café", "", CAFE.x + CAFE.w / 2, 1.3, CAFE.z + 3.6);
sala("Despacho del jefe", "oro", DESPACHO.x + DESPACHO.w / 2, 1.8, 9.2);
sala("Parqueadero", "", 41.1, 1.8, -9.6);

const MODOS = ["auto", "todos", "ocultos"], TEXTO_MODO = { auto: "Nombres: auto", todos: "Nombres: todos", ocultos: "Nombres: ocultos" };
let modo = "auto"; try { modo = localStorage.getItem("oficina-nombres") || "auto"; } catch (e) { /* sin almacenamiento */ }
function cambiarModo() { modo = MODOS[(MODOS.indexOf(modo) + 1) % MODOS.length]; try { localStorage.setItem("oficina-nombres", modo); } catch (e) { /* ok */ } document.getElementById("b-nombres").textContent = TEXTO_MODO[modo]; }
document.getElementById("b-nombres").textContent = TEXTO_MODO[modo];
document.getElementById("b-nombres").addEventListener("click", cambiarModo);
/* ----- Luz: con la hora de Bogotá, o siempre de día o de noche ----- */
const LUCES = ["auto", "dia", "noche"], TEXTO_LUZ = { auto: "Luz: auto", dia: "Luz: día", noche: "Luz: noche" };
let luz = "auto"; try { luz = localStorage.getItem("oficina-luz") || "auto"; } catch (e) { /* sin almacenamiento */ }
const verLuz = (ya) => { document.getElementById("b-luz").textContent = TEXTO_LUZ[luz]; ponerLuz(luz === "noche" || (luz === "auto" && esDeNoche()), ya); };
function cambiarLuz() { luz = LUCES[(LUCES.indexOf(luz) + 1) % 3]; try { localStorage.setItem("oficina-luz", luz); } catch (e) { /* ok */ } verLuz(); }
document.getElementById("b-luz").addEventListener("click", cambiarLuz); verLuz(true); setInterval(() => verLuz(), 60000);
function visibilidadEtiquetas(ahora) {
  const z = camara.zoom;
  personas.forEach((p, id) => {
    if (!p.etq) return;
    const activo = (p.trabajando && !p.espera) || (p.habla && ahora < p.habla.hasta) || interaccion.seleccionado === id || interaccion.hover === id;
    p.etq.style.opacity = modo === "todos" || activo || (modo === "auto" && z >= 1.5) ? 1 : 0;
  });
  const verSalas = modo !== "ocultos" && z <= 2.3 ? 1 : 0, lejos = esCelular() && modo === "auto" && z < 1.3;    // en celular, de lejos solo los números de las etapas
  salasEtq.forEach((e) => { const clave = !!e.querySelector(".n") || e.classList.contains("oro"); e.classList.toggle("compacto", lejos && !!e.querySelector(".n")); e.style.opacity = verSalas && (!lejos || clave) ? 1 : 0; });
}

/* ===== Cámara con foco ===== */
let objetivo = { t: CENTRO.clone(), zoom: 1, hasta: 0 };
function enfocar(id) {
  interaccion.seleccionado = id;
  personas.forEach((p, k) => p.etq && p.etq.classList.toggle("sel", k === id));
  if (id) { const p = personas.get(id); objetivo = { t: new THREE.Vector3(p.grupo.position.x, 1, p.grupo.position.z), zoom: 2.2, hasta: performance.now() + 1800 }; }
  else objetivo = { t: CENTRO.clone(), zoom: 1, hasta: performance.now() + 1800 };
}
iniciarChat(); iniciarPipeline();
setAlElegir((id) => enfocar(id));

/* ===== Teclado, como en un juego: W A S D mover · Q E girar · Mayús rápido · R centrar · N nombres ===== */
const teclas = new Set();
function reiniciarVista() { camara.position.copy(CENTRO).add(new THREE.Vector3(46, 40, 46)); controles.target.copy(CENTRO); camara.zoom = 1; camara.updateProjectionMatrix(); enfocar(null); }
const escribiendo = () => ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) || document.getElementById("pipeline").classList.contains("on");
addEventListener("keydown", (e) => {
  if (escribiendo() || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === "KeyN") return cambiarModo();
  if (e.code === "KeyR") return reiniciarVista();
  if (e.code === "KeyL") return cambiarLuz();
  if (["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) { teclas.add(e.code); e.preventDefault(); }
});
addEventListener("keyup", (e) => setTimeout(() => teclas.delete(e.code), 90));   // un toque corto también cuenta
addEventListener("blur", () => teclas.clear());
const f = new THREE.Vector3(), r = new THREE.Vector3(), delta = new THREE.Vector3();
const lim = (v, a, b) => Math.min(b, Math.max(a, v));
function moverCamara(dt, shift) {
  const k = (...c) => c.some((x) => teclas.has(x));
  const ax = (k("KeyD", "ArrowRight") ? 1 : 0) - (k("KeyA", "ArrowLeft") ? 1 : 0), az = (k("KeyW", "ArrowUp") ? 1 : 0) - (k("KeyS", "ArrowDown") ? 1 : 0), giro = (k("KeyE") ? 1 : 0) - (k("KeyQ") ? 1 : 0);
  if (ax || az) {
    objetivo.hasta = 0;
    f.subVectors(controles.target, camara.position); f.y = 0; f.normalize(); r.set(-f.z, 0, f.x);
    delta.set(0, 0, 0).addScaledVector(r, ax).addScaledVector(f, az).normalize().multiplyScalar((shift ? 2.4 : 1) * 24 / camara.zoom * dt);
    const nuevo = controles.target.clone().add(delta); nuevo.x = lim(nuevo.x, -6, 54); nuevo.z = lim(nuevo.z, -18, 38);
    delta.subVectors(nuevo, controles.target); controles.target.add(delta); camara.position.add(delta);
  }
  if (giro) {
    objetivo.hasta = 0; const o = camara.position.clone().sub(controles.target), a = -giro * dt * 1.5 * (shift ? 1.8 : 1), c = Math.cos(a), s = Math.sin(a);
    camara.position.set(controles.target.x + o.x * c - o.z * s, camara.position.y, controles.target.z + o.x * s + o.z * c);
  }
}

/* ===== Celular, iPad y Mac: panel plegable, botones de cámara táctiles y ayuda según el dispositivo ===== */
const panel = document.getElementById("panel"), movil = matchMedia("(max-width:759px), (max-width:1023px) and (orientation:portrait)");   // celular, o iPad vertical: el chat va abajo
const esCelular = () => movil.matches;
function fijarPanel(abierto) { panel.classList.toggle("cerrado", !abierto); document.getElementById("asa-t").textContent = abierto ? "▼ OCULTAR" : "▲ CHAT Y EQUIPO"; }
if (esCelular()) fijarPanel(false); else document.getElementById("asa-t").textContent = "";
document.getElementById("asa").addEventListener("click", () => fijarPanel(panel.classList.contains("cerrado")));
document.getElementById("texto").addEventListener("focus", () => { if (esCelular()) fijarPanel(true); });
panel.addEventListener("click", (e) => { if (esCelular() && panel.classList.contains("cerrado") && e.target.closest(".chip, .tab")) fijarPanel(true); });
movil.addEventListener("change", () => fijarPanel(!movil.matches));
if (matchMedia("(pointer:coarse)").matches) document.querySelector(".ayuda").textContent = "Un dedo gira · dos dedos mueven y acercan · toca una persona para hablarle";
document.querySelectorAll("#mandos button").forEach((b) => {
  const k = b.dataset.m;
  if (k === "izq" || k === "der") {
    const code = k === "izq" ? "KeyQ" : "KeyE", off = () => teclas.delete(code);
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); objetivo.hasta = 0; teclas.add(code); });
    ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => b.addEventListener(ev, off));
  } else b.addEventListener("click", () => {
    objetivo.hasta = 0;
    if (k === "mas") camara.zoom = Math.min(controles.maxZoom, camara.zoom * 1.3); else if (k === "menos") camara.zoom = Math.max(controles.minZoom, camara.zoom / 1.3); else return reiniciarVista();
    camara.updateProjectionMatrix();
  });
});

/* ===== Clic y paso del ratón sobre las personas ===== */
const rayo = new THREE.Raycaster(), ptr = new THREE.Vector2(); let abajo = null;
function bajo(ev) {
  const rc = lienzo.getBoundingClientRect(); ptr.set(((ev.clientX - rc.left) / rc.width) * 2 - 1, -((ev.clientY - rc.top) / rc.height) * 2 + 1);
  rayo.setFromCamera(ptr, camara);
  const hit = rayo.intersectObjects([...personas.values()].filter((p) => p.zona.userData.id).map((p) => p.zona))[0];
  return hit ? hit.object.userData.id : null;
}
lienzo.addEventListener("pointerdown", (e) => { abajo = { x: e.clientX, y: e.clientY }; lienzo.focus(); });
lienzo.addEventListener("pointerup", (e) => {
  if (abajo && Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) < 5) {
    const id = bajo(e);
    if (id && id !== "_jefe") { elegirChat(id, false); enfocar(id); if (esCelular()) fijarPanel(true); } else enfocar(id === interaccion.seleccionado ? null : id);
  }
  abajo = null;
});
lienzo.addEventListener("pointermove", (e) => { interaccion.hover = bajo(e); lienzo.style.cursor = interaccion.hover ? "pointer" : "grab"; });

/* ===== Sincronía con el servidor ===== */
let cursor = 0, primera = true, activosAhora = {};
const cima = (id) => { const p = personas.get(id); return new THREE.Vector3(p.escritorio.x, 1.9, p.escritorio.z); };
function reflejar(agentes) {                                              // lo que pasa en el servidor, dibujado en el edificio
  activosAhora = agentes;
  personas.forEach((p, id) => { const a = agentes[id]; p.trabajando = !!a; if (a) { p.tarea = a.tarea; p.paso = a.paso || ""; } });
  marcarEtapas([1, 2, 3, 4, 5].map((n) => SALAS.some((s) => s.etapa === String(n) && s.agentes.some((a) => agentes[a.id]))));
  const h = agentes.romtek; enlazar(h ? Object.keys(agentes).filter((id) => id !== "romtek" && personas.has(id) && agentes[id].job === h.job).map((id) => [id, cima("romtek"), cima(id)]) : []);
  estadoVivo(agentes);
  actualizarPizarra({ activos: Object.keys(agentes).filter((id) => personas.has(id)).map((id) => personas.get(id).datos.nombre.split(" ")[0] + ": " + (agentes[id].paso || agentes[id].tarea)) });
}
alCambiarTareas((n) => actualizarPizarra(n));
const avisoCaja = document.getElementById("aviso");
async function sondear() {
  try {
    const r = await fetch(API_BASE + "/estado?desde=" + cursor), j = await r.json();
    if (!r.ok) throw new Error(j.error || "Sin conexión con la oficina");
    if (j.ultimo < cursor) { cursor = 0; primera = true; }                 // el servidor se reinició: la numeración empieza de nuevo
    reflejar(j.agentes);
    if (primera) { primera = false; j.eventos.slice(-40).forEach((ev) => aFeed(ev)); } else j.eventos.filter((ev) => ev.i > cursor).forEach((ev) => { aFeed(ev); animar(ev); });
    cursor = j.ultimo; avisoCaja.hidden = !j.aviso; avisoCaja.textContent = j.aviso || "";
  } catch (e) { avisoCaja.hidden = false; avisoCaja.textContent = "La oficina está sin conexión. Revisa que el Mac esté encendido y el servidor abierto."; if (Object.keys(activosAhora).length) reflejar({}); }
  setTimeout(sondear, document.hidden ? 5000 : 1000);
}

/* ===== Animación ===== */
const reloj = new THREE.Clock();
function bucle() {
  const dt = Math.min(reloj.getDelta(), .05), t = reloj.elapsedTime, ahora = performance.now();
  actualizarGente(t, dt, ahora); actualizarMundo(t, dt, ahora);
  moverCamara(dt, teclas.has("ShiftLeft") || teclas.has("ShiftRight") || shiftAbajo);
  if (ahora < objetivo.hasta) { controles.target.lerp(objetivo.t, .07); camara.zoom += (objetivo.zoom - camara.zoom) * .07; camara.updateProjectionMatrix(); }
  controles.update(); renderer.render(scene, camara); visibilidadEtiquetas(ahora); colocarEtiquetas();
  requestAnimationFrame(bucle);
}
let shiftAbajo = false;
addEventListener("keydown", (e) => { if (e.key === "Shift") shiftAbajo = true; }); addEventListener("keyup", (e) => { if (e.key === "Shift") shiftAbajo = false; });
window.oficina = { controles, camara, teclas, personas, renderer };   // para revisar la vista desde la consola del navegador
sondear(); bucle();
