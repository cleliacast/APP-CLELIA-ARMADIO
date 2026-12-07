// ===== gusti.js: Fase 10, l'IA che impara i MIEI gusti e il MIO freddo =====
//
// Due modelli piccoli che si allenano direttamente nell'app, un esempio alla volta
// ("apprendimento online": niente Python, niente dataset, ogni mio tocco è un esempio).
//
// 1. GUSTI: regressione logistica online.
//    Ogni look diventa un insieme di "feature" (categorie, colori, singoli capi, coppie di colori…).
//    Ogni feature ha un peso: positivo = mi piace, negativo = no.
//    p(👍) = sigmoide(bias + somma dei pesi delle feature del look)
//    Dopo un 👍 (y = 1) o 👎 (y = 0) faccio un passo di discesa del gradiente:
//    peso += velocità × (y − p)   per ogni feature del look
//    (è la stessa formula della regressione logistica di sklearn, ma un esempio alla volta).
//
// 2. FREDDO: regressione lineare online.
//    Calore che mi serve = pendenza × freddo + spostamento   (all'inizio 2 × freddo + 0, come prima)
//    Dopo "avevo freddo / giusto / avevo caldo" con un look di calore T:
//    obiettivo vero ≥ T + 2 (avevo freddo), ≈ T (giusto), ≤ T − 2 (avevo caldo)
//    e sposto pendenza e spostamento per avvicinarmi (discesa del gradiente sull'errore al quadrato).
//
// Tutto è salvato in localStorage (e nel backup).

const CHIAVE_GUSTI = "armadio-gusti";
const VELOCITA_GUSTI = 0.3;  // learning rate dei gusti
const FRENO_GUSTI = 0.01;    // regolarizzazione L2: i pesi senza conferme tornano piano verso 0
const VELOCITA_FREDDO = 0.15;
const PASSO_SENSAZIONE = 2;  // "avevo freddo" = mi serviva circa 2 punti di calore in più
// Il peso della regola "Gusti" nel punteggio cresce con i miei voti: 0 voti → 0, 10 voti o più → 40
const PESO_GUSTI_MAX = 40;
const VOTI_PER_PESO_PIENO = 10;

// Il modello vuoto (quello di partenza)
function gustiNuovi() {
  return {
    pesi: {},     // {feature: peso}, es. {"col:rosso": 0.8, "cat:gonne": -0.5}
    bias: 0,
    voti: 0,      // quanti 👍/👎 ho dato
    pendenza: 2,  // calore che mi serve = pendenza × freddo + spostamento
    spostamento: 0,
    sensazioni: 0, // quante volte ho detto "avevo freddo / giusto / caldo"
  };
}

// Carico il modello salvato (o quello vuoto). {...a, ...b} = {**a, **b} di Python:
// così se in futuro aggiungo un campo, i modelli vecchi lo ricevono col valore di partenza
let gusti = { ...gustiNuovi(), ...JSON.parse(localStorage.getItem(CHIAVE_GUSTI) || "{}") };

function salvaGusti() {
  localStorage.setItem(CHIAVE_GUSTI, JSON.stringify(gusti));
}

// Per il backup: sostituisce il modello con quello importato
function impostaGusti(dati) {
  gusti = { ...gustiNuovi(), ...(dati || {}) };
  salvaGusti();
}

// ---------- 1. Gusti ----------

// Le feature di un look (un Set, come set() di Python: niente doppioni)
function featureLook(capi) {
  const f = new Set();
  const colori = new Set();
  for (const capo of capi) {
    f.add("capo:" + capo.id);            // proprio quel capo
    f.add("cat:" + capo.categoria);      // il tipo di capo
    const [nome, tono] = pulisciColore(capo.colore, capo.tonalita);
    if (nome) {
      f.add("col:" + nome);              // il colore
      if (tono) f.add("tono:" + tono);   // chiaro / medio / scuro
      colori.add(nome);
    }
    if (capo.fantasia && capo.fantasia !== "tinta unita") f.add("fantasia:" + capo.fantasia);
    if (capo.tessuto) f.add("tessuto:" + capo.tessuto.toLowerCase());
  }
  // Coppie di colori del look, in ordine alfabetico ("blu+rosso", mai "rosso+blu")
  const lista = [...colori].sort();
  for (let i = 0; i < lista.length; i++) {
    for (let j = i + 1; j < lista.length; j++) f.add(`coppia:${lista[i]}+${lista[j]}`);
  }
  return [...f];
}

const sigmoide = (x) => 1 / (1 + Math.exp(-x));

// Probabilità che il look mi piaccia, secondo il modello (0..1)
function probPiace(capi) {
  const somma = featureLook(capi).reduce((s, f) => s + (gusti.pesi[f] || 0), gusti.bias);
  return sigmoide(somma);
}

// Un passo di apprendimento: piace = true (👍) o false (👎)
function imparaGusto(capi, piace) {
  const y = piace ? 1 : 0;
  const errore = y - probPiace(capi); // quanto si è sbagliato il modello (tra −1 e 1)
  for (const f of featureLook(capi)) {
    const w = gusti.pesi[f] || 0;
    // gradiente della log-loss + freno L2
    gusti.pesi[f] = w + VELOCITA_GUSTI * (errore - FRENO_GUSTI * w);
  }
  gusti.bias += VELOCITA_GUSTI * errore;
  gusti.voti += 1;
  salvaGusti();
}

// La regola "Gusti" per valutaLook (stile.js). null finché non ho mai votato.
function regolaGusti(capi) {
  if (gusti.voti === 0) return null;
  const p = probPiace(capi);
  // Le feature di questo look che il modello conosce meglio (peso più lontano da 0)
  const note = featureLook(capi)
    .filter((f) => Math.abs(gusti.pesi[f] || 0) > 0.2)
    .sort((a, b) => Math.abs(gusti.pesi[b]) - Math.abs(gusti.pesi[a]))
    .slice(0, 3)
    .map((f) => `${testoFeature(f)} ${gusti.pesi[f] > 0 ? "👍" : "👎"}`);
  return {
    nome: "Gusti",
    voto: Math.round(100 * p),
    peso: Math.min(PESO_GUSTI_MAX, (PESO_GUSTI_MAX * gusti.voti) / VOTI_PER_PESO_PIENO),
    motivi: [`ti piace al ${Math.round(100 * p)}%` + (note.length ? ` (${note.join(", ")})` : "")],
  };
}

// "col:rosso" → "rosso"; "capo:12" → "quel capo"… per i messaggi
function testoFeature(f) {
  const [tipo, valore] = [f.slice(0, f.indexOf(":")), f.slice(f.indexOf(":") + 1)];
  if (tipo === "capo") return "un capo che hai votato";
  if (tipo === "coppia") return valore.replace("+", " con ");
  return valore;
}

// ---------- 2. Freddo ----------

// Il calore che mi serve con questo freddo (sostituisce il vecchio "2 × freddo")
function obiettivoPersonale(freddo) {
  return Math.max(0, gusti.pendenza * freddo + gusti.spostamento);
}

// sensazione: "freddo", "giusto" o "caldo"; calore = calore totale del look; freddo = 1..10
function imparaFreddo(calore, freddo, sensazione) {
  const attuale = obiettivoPersonale(freddo);
  // Il calore che mi sarebbe servito davvero. Attenzione: "avevo freddo con calore T" vuol dire
  // solo "mi serviva PIÙ di T". Se l'obiettivo è già sopra T + passo, il modello aveva ragione
  // (il look era più leggero del consigliato): non lo abbasso! Lo stesso al contrario per "caldo".
  let voluto;
  if (sensazione === "freddo") voluto = Math.max(attuale, calore + PASSO_SENSAZIONE);
  else if (sensazione === "caldo") voluto = Math.min(attuale, calore - PASSO_SENSAZIONE);
  else voluto = calore; // "giusto": proprio quel calore
  const errore = voluto - attuale;
  gusti.sensazioni += 1;
  if (errore === 0) {
    salvaGusti();
    return;
  }
  // Discesa del gradiente su (errore)²: la pendenza si sposta in proporzione al freddo.
  // Divido il freddo per 10 così i due passi sono della stessa grandezza.
  gusti.pendenza += VELOCITA_FREDDO * errore * (freddo / 10);
  gusti.spostamento += VELOCITA_FREDDO * errore;
  // Limiti di buon senso, per non impazzire con voti strani
  gusti.pendenza = Math.min(4, Math.max(0.5, gusti.pendenza));
  gusti.spostamento = Math.min(8, Math.max(-8, gusti.spostamento));
  salvaGusti();
}

// ---------- Riassunto "cosa ho imparato" ----------
function riassuntoGusti() {
  const righe = [];
  if (gusti.voti) {
    const ordinati = Object.entries(gusti.pesi).sort((a, b) => b[1] - a[1]); // dal peso più alto
    const piace = ordinati.filter(([f, w]) => w > 0.2 && !f.startsWith("capo:")).slice(0, 4);
    const nonPiace = ordinati.filter(([f, w]) => w < -0.2 && !f.startsWith("capo:")).slice(-4).reverse();
    righe.push(`Hai votato ${gusti.voti} look.`);
    if (piace.length) righe.push("Ti piace: " + piace.map(([f]) => testoFeature(f)).join(", ") + ".");
    if (nonPiace.length) righe.push("Ti piace meno: " + nonPiace.map(([f]) => testoFeature(f)).join(", ") + ".");
  } else {
    righe.push("Non hai ancora votato nessun look: usa 👍 e 👎 sotto i look proposti.");
  }
  if (gusti.sensazioni) {
    righe.push(
      `Il tuo freddo (${gusti.sensazioni} risposte): con freddo 5 ti serve calore ` +
      `${obiettivoPersonale(5).toFixed(1)} (all'inizio era 10), con freddo 8 ${obiettivoPersonale(8).toFixed(1)} (era 16).`
    );
  } else {
    righe.push("Dopo aver messo un look, dimmi se avevi freddo, caldo o se era giusto: imparo il tuo freddo.");
  }
  return righe;
}
