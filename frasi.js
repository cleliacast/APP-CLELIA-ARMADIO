// ===== frasi.js: Fase 9, l'IA che capisce le frasi =====
//
// Esempio: "stasera esco con le amiche, sono stanchissima e fa un freddo cane"
//   → occasione "sabato sera", umore "stanca", freddo "gelo".
// Il modello (TF-IDF + regressione logistica) l'ho addestrato in Python con
// addestramento/addestra_frasi.py, che ha salvato i pesi in modelli/frasi.json.
// Qui rifaccio a mano gli stessi calcoli: niente librerie, solo moltiplicazioni e somme.

let promessaFrasi = null;

// Carica modelli/frasi.json (solo la prima volta) e prepara il dizionario feature → posizione
function caricaFrasi() {
  if (!promessaFrasi) {
    promessaFrasi = fetch("modelli/frasi.json")
      .then((r) => r.json())
      .then((dati) => {
        // Map = dizionario. Come {f: i for i, f in enumerate(dati["feature"])} in Python
        dati.indice = new Map(dati.feature.map((f, i) => [f, i]));
        return dati;
      });
    promessaFrasi.catch(() => (promessaFrasi = null));
  }
  return promessaFrasi;
}

// ----- Le stesse funzioni di addestra_frasi.py (DEVONO restare identiche) -----

// minuscole, senza accenti, solo lettere e numeri → lista di parole
function normalizza(testo) {
  return testo
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // toglie gli accenti (come la categoria "Mn")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean); // toglie le stringhe vuote, come fa split() senza argomenti in Python
}

function fasciaGradi(n) {
  if (n <= 10) return "gelo";
  if (n <= 18) return "fresco";
  if (n <= 26) return "mite";
  return "caldo";
}

// Le feature di una frase: parole, coppie di parole, pezzetti di 3 e 4 lettere
function analizza(testo) {
  const parole = normalizza(testo);
  const feature = [];
  parole.forEach((p, i) => {
    feature.push("w:" + p);
    // /^\d+$/.test(p) = p.isdigit() di Python
    if (/^\d+$/.test(p) && i + 1 < parole.length && parole[i + 1].startsWith("grad")) {
      feature.push("t:" + fasciaGradi(Number(p)));
    }
    if (i > 0) feature.push("b:" + parole[i - 1] + "_" + p);
    const segnata = "<" + p + ">";
    for (const n of [3, 4]) {
      for (let j = 0; j + n <= segnata.length; j++) feature.push("c:" + segnata.slice(j, j + n));
    }
  });
  return feature;
}

// TF-IDF come TfidfVectorizer(sublinear_tf=True): {posizione: valore}, con lunghezza 1
function vettoreTfidf(testo, dati) {
  const conta = new Map(); // quante volte compare ogni feature (come collections.Counter)
  for (const f of analizza(testo)) {
    const i = dati.indice.get(f);
    if (i !== undefined) conta.set(i, (conta.get(i) || 0) + 1); // le feature sconosciute le salto
  }
  const vettore = new Map();
  let somma2 = 0;
  for (const [i, n] of conta) {
    const valore = (1 + Math.log(n)) * dati.idf[i]; // tf "sublineare" × idf
    vettore.set(i, valore);
    somma2 += valore * valore;
  }
  const lunghezza = Math.sqrt(somma2) || 1;
  for (const [i, v] of vettore) vettore.set(i, v / lunghezza);
  return vettore;
}

// Regressione logistica: voto di ogni classe = bias + somma(peso × valore), poi softmax
function prevedi(modello, vettore) {
  const voti = modello.classi.map((_, k) => {
    let voto = modello.bias[k];
    for (const [i, v] of vettore) voto += modello.pesi[k][i] * v;
    return voto;
  });
  const massimo = Math.max(...voti);
  const esp = voti.map((v) => Math.exp(v - massimo));
  const totale = esp.reduce((s, x) => s + x, 0);
  return modello.classi
    .map((classe, k) => ({ classe, prob: esp[k] / totale }))
    .sort((a, b) => b.prob - a.prob);
}

// La funzione usata dall'app: testo → {occasione: {classe, prob}, umore: …, copertura: …, freddo: …}
// (per ogni domanda la risposta più probabile; "nessuna" = la frase non ne parla)
async function capisciFrase(testo) {
  const dati = await caricaFrasi();
  const vettore = vettoreTfidf(testo, dati);
  const risposte = {};
  for (const [domanda, modello] of Object.entries(dati.modelli)) {
    risposte[domanda] = prevedi(modello, vettore)[0];
  }
  return risposte;
}
