// ===== manichino.js: il look indossato da una sagoma (Fase 7) =====
// Idea: una sagoma disegnata (SVG) e, sopra, le foto dei capi, ognuna nella sua zona del corpo.
// Le foto scontornate (PNG trasparenti, fatte con "Copia soggetto" dell'iPhone) si appoggiano
// sulla sagoma come se fossero indossate; le foto con lo sfondo si vedono come riquadri.
// Toccando un capo sul manichino diventa trasparente: così vedo cosa c'è sotto (es. sotto la giacca).
// Usa ZONA (stile.js) e stratoDi (generatore.js): va caricato dopo di loro.

// ---------- Le zone del corpo ----------
// Il manichino è un rettangolo largo 100 e alto 200 "unità" (lo stesso sistema dell'SVG qui sotto).
// Ogni posto è un riquadro: x, y = angolo in alto a sinistra; l, a = larghezza e altezza.
// z = chi sta sopra chi (più alto = più in primo piano), come i livelli di un disegno.
// pos = dove si appoggia la foto nel riquadro: "top" = appesa in alto (una maglia parte dalle spalle),
//       "bottom" = appoggiata in basso (le scarpe stanno a terra).
const POSTI = {
  calze:      { x: 33, y: 100, l: 34, a: 90, z: 1, pos: "bottom" },
  gambe:      { x: 29, y: 88,  l: 42, a: 98, z: 2, pos: "top" },
  scarpe:     { x: 30, y: 178, l: 40, a: 22, z: 3, pos: "bottom" },
  vestito:    { x: 23, y: 24,  l: 54, a: 128, z: 4, pos: "top" },
  intima:     { x: 27, y: 24,  l: 46, a: 74, z: 5, pos: "top" },  // maglia intima: sotto a tutto
  base:       { x: 25, y: 24,  l: 50, a: 76, z: 6, pos: "top" },
  intermedio: { x: 23, y: 24,  l: 54, a: 80, z: 7, pos: "top" },
  esterno:    { x: 17, y: 23,  l: 66, a: 92, z: 8, pos: "top" },
  sciarpa:    { x: 35, y: 18,  l: 30, a: 26, z: 9, pos: "top" },
  guanti:     { x: 12, y: 94,  l: 22, a: 20, z: 9, pos: "center" },
  cappello:   { x: 34, y: 0,   l: 32, a: 10, z: 10, pos: "bottom" },
  borsa:      { x: 72, y: 80,  l: 28, a: 44, z: 11, pos: "center" },
};

// In quale posto va un capo. Per il busto conta lo strato: la giacca va sopra la maglia.
// (è come una serie di if/elif in Python)
function postoDi(capo) {
  const cat = capo.categoria;
  if (cat === "vestiti") return "vestito";
  if (cat === "maglie intime") return "intima";
  if (ZONA[cat] === "busto") return stratoDi(capo); // "base", "intermedio" o "esterno"
  if (ZONA[cat] === "gambe") return "gambe";
  if (cat === "scarpe") return "scarpe";
  if (cat === "borse") return "borsa";
  if (cat === "calze/collant") return "calze";
  if (cat === "sciarpe") return "sciarpa";
  if (cat === "cappelli") return "cappello";
  if (cat === "guanti") return "guanti";
  return null; // categoria sconosciuta: non la disegno
}

// ---------- La sagoma ----------
// SVG = un disegno fatto di forme descritte a parole (cerchi, percorsi…), che resta nitido a ogni misura.
// viewBox "0 0 100 200" = le coordinate vanno da 0 a 100 in larghezza e da 0 a 200 in altezza.
// Nei "path": M = sposta la penna, L = linea fino a, Q = curva, Z = chiudi la forma.
const SAGOMA_SVG = `
<svg class="sagoma" viewBox="0 0 100 200" aria-hidden="true">
  <circle cx="50" cy="11" r="8.5"/>
  <rect x="46" y="18" width="8" height="8" rx="2"/>
  <path d="M30,27 Q50,22 70,27 L66,68 L68,95 L61,184 L53,184 L51,104 L49,104 L47,184 L39,184 L32,95 L34,68 Z"/>
  <path d="M30,27 L21,100 L27,101 L35,42 Z"/>
  <path d="M70,27 L79,100 L73,101 L65,42 Z"/>
  <circle cx="24" cy="104" r="4"/>
  <circle cx="76" cy="104" r="4"/>
  <ellipse cx="43" cy="188" rx="6" ry="3"/>
  <ellipse cx="57" cy="188" rx="6" ry="3"/>
</svg>`;

// Crea il manichino con i capi del look e lo restituisce (un elemento <div> da mettere nella pagina).
//  capi: lista dei capi del look
//  urls: lista dove ricordare gli indirizzi temporanei delle foto (per liberarli dopo, come in app.js)
function creaManichino(capi, urls) {
  const box = document.createElement("div");
  box.className = "manichino";
  box.innerHTML = SAGOMA_SVG;

  for (const capo of capi) {
    const nome = postoDi(capo);
    if (!nome || !capo.foto) continue; // continue = salta al prossimo capo, come in Python
    const p = POSTI[nome];

    const img = document.createElement("img");
    const url = URL.createObjectURL(capo.foto);
    urls.push(url);
    img.src = url;
    img.alt = capo.categoria;
    img.className = "pezzo";
    // Foto con lo sfondo (JPEG): bordi arrotondati, così sembra una figurina e non un errore
    if (capo.foto.type !== "image/png") img.classList.add("con-sfondo");
    if (capo.inLavatrice) img.classList.add("sporco");

    // Posizione in percentuale del manichino: x su 100 unità, y su 200 (per questo divido per 2).
    // img.style.left = "25%" è come scrivere nel CSS: left: 25%
    img.style.left = `${p.x}%`;
    img.style.width = `${p.l}%`;
    img.style.top = `${p.y / 2}%`;
    img.style.height = `${p.a / 2}%`;
    img.style.zIndex = p.z;
    img.style.objectPosition = `center ${p.pos}`;

    // Tocco = il capo diventa trasparente (e ritocco = torna normale)
    img.addEventListener("click", () => img.classList.toggle("trasparente"));
    box.append(img);
  }
  return box;
}
