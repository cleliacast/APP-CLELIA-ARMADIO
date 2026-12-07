// ===== colore.js: trova i colori di un capo dalla foto (Fase 4) =====
// Idea:
//  1. rimpicciolisco la foto (64 px) e leggo i suoi pixel: ogni pixel è [rosso, verde, blu]
//  2. foto scontornata con "Copia soggetto": tengo solo i pixel non trasparenti
//  3. raggruppo i pixel simili con k-means (lo stesso algoritmo di sklearn.cluster.KMeans)
//  4. foto con lo sfondo: il gruppo che riempie i bordi della foto (ma non il centro) è lo sfondo,
//     e lo scarto
//  5. ogni gruppo rimasto è un colore: calcolo quanto pesa (%) e gli do un nome ("blu", "beige"…)
// Tutto succede sul telefono, senza internet.

const LATO_ANALISI = 64;   // lato massimo della foto rimpicciolita: 64x64 = 4096 pixel, bastano
const K = 4;               // quanti gruppi (colori) cerca k-means (uno in più se c'è lo sfondo)
const ITERAZIONI = 20;     // numero massimo di giri di k-means
// Versione del metodo di analisi: quando lo miglioro aumento il numero,
// e l'app ricalcola i colori dei capi analizzati con il metodo vecchio.
const VERSIONE_COLORE = 6;
const QUOTA_MINIMA = 8;    // i colori sotto l'8% della foto li ignoro (cuciture, ombre, bottoni…)
// Saturazione (in Lab si chiama "croma": quanto un colore è vivo, 0 = grigio puro).
// Sotto questa soglia il colore è "neutro" (nero / grigio / bianco), sopra è un colore vero.
// Serve perché nelle foto i colori escono più spenti: un marrone scuro o un celeste hanno croma
// bassa ma non zero. Misurati su colori di prova: neutri fino a ~4, celesti e marroni scuri da ~5.6.
const CROMA_NEUTRI = 5;
// Quanto la luminosità deve scostarsi dalla media del colore per dire "chiaro" o "scuro"
const SCARTO_TONO = 12;
const NEUTRI = ["nero", "grigio", "bianco"];

// Colori di riferimento per dare un nome ai gruppi: per alcuni nomi ci sono più sfumature.
// Oro e argento mancano apposta: sono "metallici" e dal solo colore si confondono con giallo e grigio.
const COLORI_RIFERIMENTO = {
  nero: ["#1a1a1a"],
  bianco: ["#f5f5f2"],
  grigio: ["#505050", "#808080", "#b4b4b4"],
  beige: ["#d8c3a5", "#e8dcc4", "#c2a77f", "#efe0b0"], // l'ultimo: beige chiaro con luce calda
  marrone: ["#33281f", "#5c3a21", "#8b5a2b", "#a0785a"],
  // Gli ultimi due: blu scuro molto spento, come esce in foto (senza, finiva in "marrone")
  blu: ["#1c2a4f", "#14206e", "#2346a0", "#2b2c33", "#30323b"],
  azzurro: ["#87b5e0", "#5fa0d8", "#4a90d9"],
  celeste: ["#c8d6e2", "#b0c4d6", "#a7c7e7"],
  jeans: ["#4f6d8f", "#3b5373"],
  rosso: ["#c0262d", "#e03a3a"],
  bordeaux: ["#6d1a2b", "#8a2337"],
  rosa: ["#f2a7bb", "#e06c9f", "#f6d1d9"],
  verde: ["#2e7d32", "#6b7d3a", "#9ccc65", "#1f4d3a"],
  // nome con lo spazio: in JavaScript la chiave va tra virgolette (in Python lo è sempre)
  "verde militare": ["#3f4236", "#4b5320", "#5a5c48", "#6b6b55", "#787a66"],
  giallo: ["#c9a227", "#f2d13a", "#f5e38c", "#f7e8a0"], // dal senape al giallo pastello
  arancione: ["#ee7b30", "#d9652b"],
  viola: ["#6a3d9a", "#b39ddb"],
};

// ---------- Conversioni tra formati di colore ----------

// "#2346a0" -> [35, 70, 160]   (parseInt(x, 16) = int(x, 16) di Python)
function hexInRgb(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

// [35, 70, 160] -> "#2346a0"   (padStart(2, "0") = zfill(2) di Python)
function rgbInHex(rgb) {
  return "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}

// RGB -> Lab. Lab è uno "spazio dei colori" costruito sulla vista umana:
// la distanza tra due colori in Lab corrisponde a quanto ci sembrano diversi.
// In RGB invece due colori "vicini" possono sembrare molto diversi (e viceversa).
// L = luminosità (0 nero … 100 bianco), a = verde↔rosso, b = blu↔giallo.
function rgbInLab([r, g, b]) {
  // 1. da 0–255 a 0–1, togliendo la "correzione gamma" degli schermi
  const lineare = (v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; // ** = potenza, come in Python
  };
  const R = lineare(r), G = lineare(g), B = lineare(b);
  // 2. da RGB a XYZ (formule standard), diviso per il "bianco di riferimento"
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  // 3. da XYZ a Lab
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); // cbrt = radice cubica
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}

// Distanza al quadrato tra due punti (senza radice: per confrontare distanze basta così)
function distanza2(p, q) {
  return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
}

// I colori di riferimento convertiti in Lab una volta sola, all'avvio.
// Object.entries = dict.items() di Python; flatMap = una list comprehension "doppia":
// [(nome, lab(h)) for nome, lista in RIF.items() for h in lista]
const RIFERIMENTI_LAB = Object.entries(COLORI_RIFERIMENTO).flatMap(([nome, lista]) =>
  lista.map((hex) => ({ nome, lab: rgbInLab(hexInRgb(hex)) }))
);

// Dà un nome a un colore Lab: quello del riferimento più vicino (come un 1-nearest-neighbor).
// Prima però guardo la croma: un colore neutro lo confronto solo con nero/grigio/bianco,
// un colore vero solo con gli altri. Così un marrone spento non diventa "grigio".
function nomeColore(lab) {
  const croma = Math.hypot(lab[1], lab[2]); // hypot = math.hypot di Python: √(a² + b²)
  const neutro = croma < CROMA_NEUTRI;
  // filter = [r for r in RIFERIMENTI_LAB if (r.nome in NEUTRI) == neutro]
  const candidati = RIFERIMENTI_LAB.filter((r) => NEUTRI.includes(r.nome) === neutro);

  let migliore = null;
  let distanzaMin = Infinity; // Infinity = float("inf")
  for (const rif of candidati) {
    const d = distanza2(lab, rif.lab);
    if (d < distanzaMin) {
      distanzaMin = d;
      migliore = rif.nome;
    }
  }
  return migliore;
}

// Luminosità "media" (la L di Lab, 0 nero … 100 bianco) di ogni colore: sotto questa di oltre
// SCARTO_TONO il colore è "scuro", sopra è "chiaro". È una tabella scritta a mano, separata dai
// riferimenti, così aggiungere una sfumatura di riferimento non cambia le tonalità.
const L_MEDIA = {
  grigio: 54, beige: 78, marrone: 35, blu: 25, azzurro: 65, celeste: 80, jeans: 40,
  rosso: 45, bordeaux: 28, rosa: 72, verde: 45, "verde militare": 40, giallo: 78,
  arancione: 62, viola: 45,
};

// Tonalità: confronto la luminosità del colore con quella media del suo nome (tabella sopra).
// Un marrone molto più scuro del marrone "medio" è "scuro". Nero e bianco non hanno tonalità.
function tonoColore(nome, lab) {
  if (nome === "nero" || nome === "bianco") return "";
  const scarto = lab[0] - L_MEDIA[nome];
  if (scarto < -SCARTO_TONO) return "scuro";
  if (scarto > SCARTO_TONO) return "chiaro";
  return "medio";
}

// ---------- Lettura dei pixel ----------

// Restituisce:
//  - pixel: la lista dei pixel da analizzare [[r, g, b], [r, g, b], …]
//  - scontornata: true se la foto ha lo sfondo trasparente
//  - bordo / centro: per ogni pixel, true se sta sul bordo della foto / nel rettangolo centrale
//    (servono a riconoscere lo sfondo nelle foto non scontornate)
async function leggiPixel(foto) {
  const img = new Image();
  const url = URL.createObjectURL(foto);
  img.src = url;
  try {
    await img.decode();
  } finally {
    URL.revokeObjectURL(url); // try/finally funziona come in Python
  }

  // Disegno la foto piccola su un canvas e ne leggo i pixel
  const scala = Math.min(1, LATO_ANALISI / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scala));
  const h = Math.max(1, Math.round(img.naturalHeight * scala));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  // getImageData dà una lista "piatta" di numeri: [r, g, b, a, r, g, b, a, …]
  // (a = alfa, cioè opacità: 0 trasparente, 255 pieno)
  const dati = ctx.getImageData(0, 0, w, h).data;

  // La foto è scontornata? Lo è se più del 5% dei pixel è trasparente
  let trasparenti = 0;
  for (let i = 3; i < dati.length; i += 4) if (dati[i] < 128) trasparenti++;
  const scontornata = trasparenti > 0.05 * w * h;

  const pixel = [], bordo = [], centro = [];
  const spessore = Math.max(1, Math.round(Math.min(w, h) * 0.06)); // bordo = il 6% esterno della foto
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; // posizione del pixel (x, y) nella lista piatta
      if (scontornata && dati[i + 3] < 200) continue; // salto lo sfondo trasparente e i bordi sfumati
      pixel.push([dati[i], dati[i + 1], dati[i + 2]]);
      bordo.push(x < spessore || y < spessore || x >= w - spessore || y >= h - spessore);
      centro.push(x >= w * 0.3 && x < w * 0.7 && y >= h * 0.3 && y < h * 0.7);
    }
  }
  return { pixel, scontornata, bordo, centro }; // { pixel } = { pixel: pixel }
}

// ---------- k-means ----------

// Generatore di numeri casuali "con seme", come random.seed(42) in Python:
// Math.random di JavaScript non si può fissare, così la stessa foto darebbe risultati diversi.
// (È il generatore di Park–Miller: stato = stato * 16807 mod 2^31-1)
function generatoreCasuale(seme) {
  let stato = seme;
  return () => {
    stato = (stato * 16807) % 2147483647;
    return (stato - 1) / 2147483646; // numero tra 0 e 1, come random.random()
  };
}

// k-means: divide i punti in k gruppi. Restituisce i centri e, per ogni punto, il suo gruppo.
function kMeans(punti, k, iterazioni) {
  const caso = generatoreCasuale(42);

  // 1. Scelta dei centri iniziali con "k-means++" (lo stesso default di sklearn):
  //    il primo a caso, i successivi preferendo i punti lontani dai centri già scelti.
  const centri = [punti[Math.floor(caso() * punti.length)].slice()]; // slice() = copia, come list(x)
  while (centri.length < k) {
    // per ogni punto: distanza² dal centro più vicino
    const d2 = punti.map((p) => Math.min(...centri.map((c) => distanza2(p, c))));
    const totale = d2.reduce((a, b) => a + b, 0); // reduce(…) qui = sum(d2)
    if (totale === 0) break; // tutti i pixel uguali: meno gruppi di k
    // scelgo un punto con probabilità proporzionale a d2 (come random.choices(punti, weights=d2))
    let r = caso() * totale;
    let i = 0;
    while (i < punti.length - 1 && r > d2[i]) {
      r -= d2[i];
      i++;
    }
    centri.push(punti[i].slice());
  }

  // 2. Ripeto: assegno ogni punto al centro più vicino, poi sposto ogni centro nella media del suo gruppo
  const etichette = new Array(punti.length).fill(0); // = [0] * len(punti)
  for (let giro = 0; giro < iterazioni; giro++) {
    let cambiati = 0;
    punti.forEach((p, i) => { // forEach((p, i) => …) = for i, p in enumerate(punti)
      let migliore = 0;
      let dMin = Infinity;
      centri.forEach((c, j) => {
        const d = distanza2(p, c);
        if (d < dMin) {
          dMin = d;
          migliore = j;
        }
      });
      if (etichette[i] !== migliore) cambiati++;
      etichette[i] = migliore;
    });
    if (giro > 0 && cambiati === 0) break; // nessun punto ha cambiato gruppo: finito

    const somme = centri.map(() => [0, 0, 0]);
    const quanti = centri.map(() => 0);
    punti.forEach((p, i) => {
      const e = etichette[i];
      for (let d = 0; d < 3; d++) somme[e][d] += p[d];
      quanti[e]++;
    });
    centri.forEach((c, j) => {
      if (quanti[j] > 0) for (let d = 0; d < 3; d++) c[d] = somme[j][d] / quanti[j];
    });
  }
  return { centri, etichette };
}

// ---------- Funzione principale ----------

// Analizza la foto e restituisce i colori principali, dal più presente:
// [{ nome: "blu", tono: "scuro", hex: "#25355e", quota: 62 }, { nome: "bianco", tono: "", hex: "#f0efe9", quota: 21 }]
// (quota = percentuale del capo coperta da quel colore)
async function analizzaColori(foto) {
  // "Spacchettamento" come in Python: pixel, scontornata, bordo, centro = ...
  const { pixel, scontornata, bordo, centro } = await leggiPixel(foto);
  if (pixel.length === 0) return [];

  // k-means lavora in Lab, così raggruppa i colori come li vede l'occhio.
  // Se c'è lo sfondo cerco un gruppo in più, perché uno sarà lo sfondo.
  const lab = pixel.map(rgbInLab);
  const { centri, etichette } = kMeans(lab, scontornata ? K : K + 1, ITERAZIONI);

  // Per ogni gruppo: quanti pixel, quanti sul bordo e al centro, e la media dei RGB
  const quanti = centri.map(() => 0);
  const sulBordo = centri.map(() => 0);
  const alCentro = centri.map(() => 0);
  const somme = centri.map(() => [0, 0, 0]);
  etichette.forEach((e, i) => {
    quanti[e]++;
    if (bordo[i]) sulBordo[e]++;
    if (centro[i]) alCentro[e]++;
    for (let d = 0; d < 3; d++) somme[e][d] += pixel[i][d];
  });

  // Riconosco lo sfondo: il gruppo che occupa più della metà del bordo
  // ma meno del 30% del centro (dove di solito c'è il capo).
  // Se il capo riempie tutta la foto, il gruppo del bordo è anche al centro: non lo scarto.
  let sfondo = -1; // -1 = nessuno sfondo
  if (!scontornata) {
    const totBordo = bordo.filter(Boolean).length;  // quanti True, come sum(bordo)
    const totCentro = centro.filter(Boolean).length;
    const g = sulBordo.indexOf(Math.max(...sulBordo)); // il gruppo più presente sul bordo (argmax)
    if (sulBordo[g] > 0.5 * totBordo && alCentro[g] < 0.3 * totCentro) sfondo = g;
  }
  // I pixel del capo = tutti tranne quelli dello sfondo
  const pixelCapo = pixel.length - (sfondo >= 0 ? quanti[sfondo] : 0);

  // Unisco i gruppi con lo stesso nome (es. due sfumature di "nero" per le ombre).
  // perNome è un dizionario: { "nero": {nome, tono, hex, quota, pixel}, … }
  const perNome = {};
  centri.forEach((centroLab, g) => {
    if (quanti[g] === 0 || g === sfondo) return; // return dentro forEach = continue
    const nome = nomeColore(centroLab);
    const quota = (100 * quanti[g]) / pixelCapo;
    const hex = rgbInHex(somme[g].map((s) => s / quanti[g]));
    const tono = tonoColore(nome, centroLab);
    const gia = perNome[nome];
    if (!gia) perNome[nome] = { nome, tono, hex, quota, pixel: quanti[g] };
    else {
      gia.quota += quota;
      if (quanti[g] > gia.pixel) { // tengo la sfumatura più presente
        gia.hex = hex;
        gia.tono = tono;
        gia.pixel = quanti[g];
      }
    }
  });

  // Object.values = dict.values(); ordino dal più presente e tolgo i colori troppo piccoli
  return Object.values(perNome)
    .sort((a, b) => b.quota - a.quota)
    .filter((c) => c.quota >= QUOTA_MINIMA)
    .map((c) => ({ nome: c.nome, tono: c.tono, hex: c.hex, quota: Math.round(c.quota) }));
}
