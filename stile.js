// ===== stile.js: le regole di stile e il punteggio di un look (Fase 5) =====
// Un "look" è una lista di capi (gli stessi oggetti salvati nel database).
// valutaLook(capi, contesto) controlla 4 regole, ognuna con un voto da 0 a 100:
//  1. completezza: c'è tutto (sopra + sotto, oppure un vestito, e le scarpe)? niente doppioni?
//  2. colori: i colori stanno bene insieme?
//  3. fantasie: al massimo una fantasia per look
//  4. calore: la somma del calore dei capi è vicina al calore che serve oggi?
//  5. occasione: ogni capo va bene per l'occasione scelta? (es. niente tacchi all'università)
// Il punteggio finale è la media pesata di colori, fantasie e calore,
// moltiplicata per completezza e occasione (un look senza scarpe, o con i tacchi in uni, vale meno).
// Usa hexInRgb, rgbInLab e COLORI_RIFERIMENTO di colore.js (va caricato prima).

// ---------- Dove si mette ogni categoria ----------
// Dizionario categoria -> zona del corpo (come un dict Python)
const ZONA = {
  maglie: "busto", top: "busto", camicie: "busto", polo: "busto",
  felpe: "busto", maglioni: "busto", giacche: "busto", cappotti: "busto",
  pantaloni: "gambe", pantaloncini: "gambe", gonne: "gambe",
  vestiti: "intero",
  scarpe: "piedi",
  borse: "accessorio", "calze/collant": "accessorio", sciarpe: "accessorio",
  cappelli: "accessorio", guanti: "accessorio",
};

// Categorie senza calore: nella scheda lo slider non c'è e nella somma del calore non contano
const SENZA_CALORE = ["borse", "scarpe"];

// Categorie che bastano da sole come "sopra" del look
const CAPI_SOPRA = ["maglie", "top", "camicie", "polo", "felpe", "maglioni"];

// Strato usato se nella scheda non è scritto (es. maglie salvate senza strato)
const STRATO_DI_SOLITO = {
  maglie: "base", top: "base", camicie: "base", polo: "base", vestiti: "base",
  felpe: "intermedio", maglioni: "intermedio", giacche: "esterno", cappotti: "esterno",
};

// ---------- Regole sui colori ----------
// Colori "neutri": stanno bene con tutto. Il blu scuro conta come neutro (si porta come il nero).
const NEUTRI_STILE = ["nero", "bianco", "grigio", "beige", "marrone", "jeans", "verde militare", "oro", "argento"];

// Coppie che di solito si evitano (l'ordine non conta). Puoi aggiungerne o toglierne.
const COPPIE_DIFFICILI = [
  ["nero", "marrone"],
  ["nero", "blu"],
];

// Le occasioni: le usano sia la domanda "occasione" sia le caselle "Quando lo metto" dei capi.
// Per aggiungerne una basta scriverla qui.
const OCCASIONI = ["tutti i giorni", "università", "sabato sera"];

// Pesi delle regole nella media finale. Per "sabato sera" il calore pesa meno.
const PESI = { colori: 40, fantasie: 20, calore: 40 };
const PESO_CALORE_SERA = 10;

// Freddo proposto per ogni mese (1 = caldissimo, 10 = gelo), da gennaio a dicembre.
// È pensato per la Sicilia: cambialo se serve.
const FREDDO_MESE = [8, 8, 7, 5, 4, 2, 1, 1, 2, 4, 6, 7];

// Freddo proposto per oggi. getMonth() dà 0 per gennaio … 11 per dicembre (come un indice di lista)
function freddoDiOggi() {
  return FREDDO_MESE[new Date().getMonth()];
}

// Calore che il look dovrebbe avere (scarpe escluse):
// freddo 1 -> 2 (top + pantaloncini), freddo 10 -> 20 (maglia, maglione, cappotto, pantaloni, sciarpa…)
function caloreObiettivo(freddo) {
  return 2 * freddo;
}

// Nome breve di un capo per i messaggi: "maglie blu"
function nomeCapo(capo) {
  return [capo.categoria, capo.colore].filter(Boolean).join(" ");
}

// ---------- Regola 1: completezza ----------
function regolaCompletezza(capi) {
  const motivi = [];
  let voto = 100;

  // Conto i capi per zona: { busto: 2, gambe: 1, … }  (come collections.Counter)
  const quanti = {};
  for (const c of capi) {
    const z = ZONA[c.categoria] || "accessorio";
    quanti[z] = (quanti[z] || 0) + 1; // || 0: se la chiave manca parto da 0, come dict.get(z, 0)
  }
  // Strati dei capi del busto (e del vestito, che fa da strato base)
  const strati = capi
    .filter((c) => ZONA[c.categoria] === "busto" || ZONA[c.categoria] === "intero")
    .map((c) => c.strato || STRATO_DI_SOLITO[c.categoria] || "base");

  const vestito = quanti.intero > 0;
  // Il "sopra" c'è se nel look c'è un capo che si può portare da solo sul busto
  // (maglia, top, camicia, polo, felpa, maglione), qualunque strato abbia nella scheda.
  // Giacche e cappotti da soli non bastano.
  const haSopra = capi.some((c) => CAPI_SOPRA.includes(c.categoria)); // some = any() di Python
  if (!vestito && !haSopra) {
    voto -= 40;
    motivi.push("manca qualcosa sopra (maglia, camicia, top… o un vestito)");
  }
  if (!vestito && !quanti.gambe) {
    voto -= 40;
    motivi.push("mancano pantaloni, gonna o pantaloncini");
  }
  if (!quanti.piedi) {
    voto -= 40;
    motivi.push("mancano le scarpe");
  }
  // Doppioni: due capi che occupano lo stesso posto
  if (quanti.gambe > 1) { voto -= 30; motivi.push("due capi per le gambe"); }
  if (quanti.intero > 1) { voto -= 30; motivi.push("due vestiti"); }
  if (vestito && quanti.gambe) { voto -= 30; motivi.push("vestito insieme a pantaloni o gonna"); }
  if (quanti.piedi > 1) { voto -= 30; motivi.push("due paia di scarpe"); }
  for (const s of ["intermedio", "esterno"]) {
    // filter(...).length = quanti elementi rispettano la condizione, come sum(1 for x in strati if x == s)
    if (strati.filter((x) => x === s).length > 1) {
      voto -= 30;
      motivi.push(`due capi di strato ${s}`);
    }
  }

  if (motivi.length === 0) motivi.push("look completo");
  return { nome: "Completezza", voto: Math.max(0, voto), motivi };
}

// ---------- Regola 2: colori ----------

// Tutti i colori del look: [{nome, tono, hex}, …] (colore principale e secondo colore di ogni capo)
function coloriDelLook(capi) {
  const colori = [];
  for (const c of capi) {
    for (const [nome, tono] of [[c.colore, c.tonalita], [c.colore2, c.tonalita2]]) {
      if (!nome) continue;
      // La sfumatura vera viene dalla palette della foto; se non c'è, uso quella di riferimento
      const daFoto = (c.palette || []).find((p) => p.nome === nome); // find = next((p for p in ...), None)
      const hex = daFoto?.hex ?? COLORI_RIFERIMENTO[nome]?.[0] ?? null;
      colori.push({ nome, tono, hex });
    }
  }
  return colori;
}

function eNeutro(colore) {
  return NEUTRI_STILE.includes(colore.nome) || (colore.nome === "blu" && colore.tono === "scuro");
}

// Tinta di un colore come angolo da 0 a 360° sul "cerchio dei colori" (calcolato in Lab).
// atan2 è la stessa funzione di Python (math.atan2)
function tinta(hex) {
  const [, a, b] = rgbInLab(hexInRgb(hex)); // la virgola iniziale salta L, come _, a, b = ...
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}

// Distanza tra due tinte sul cerchio (0–180°): 350° e 10° distano 20°, non 340°
function distanzaTinte(t1, t2) {
  const d = Math.abs(t1 - t2) % 360;
  return d > 180 ? 360 - d : d;
}

// Voto di una coppia di colori vivaci, con il motivo
function votoCoppia(c1, c2) {
  if (c1.nome === c2.nome) return { voto: 100, motivo: `${c1.nome} tono su tono` };
  if (c1.tono === "chiaro" && c2.tono === "chiaro") return { voto: 90, motivo: `${c1.nome} e ${c2.nome}: pastelli insieme` };
  if (!c1.hex || !c2.hex) return { voto: 70, motivo: `${c1.nome} e ${c2.nome}: non so dire` };
  const d = distanzaTinte(tinta(c1.hex), tinta(c2.hex));
  if (d <= 45) return { voto: 95, motivo: `${c1.nome} e ${c2.nome}: colori vicini (analoghi)` };
  if (d >= 140) return { voto: 80, motivo: `${c1.nome} e ${c2.nome}: complementari, abbinamento deciso` };
  return { voto: 45, motivo: `${c1.nome} e ${c2.nome} stonano un po'` };
}

function regolaColori(capi) {
  const colori = coloriDelLook(capi);
  const motivi = [];
  let voto = 100;

  // Tolgo i doppioni per nome (due capi neri contano come un solo "nero")
  const nomi = [...new Set(colori.map((c) => c.nome))]; // new Set = set() di Python
  const unici = nomi.map((n) => colori.find((c) => c.nome === n));
  const vivaci = unici.filter((c) => !eNeutro(c));

  if (vivaci.length === 0) motivi.push("solo colori neutri: vanno sempre bene");
  if (vivaci.length === 1) motivi.push(`un solo colore vivace (${vivaci[0].nome}) con i neutri`);

  // Ogni coppia di colori vivaci: tolgo dal voto quanto la coppia "perde"
  for (let i = 0; i < vivaci.length; i++) {
    for (let j = i + 1; j < vivaci.length; j++) {
      const coppia = votoCoppia(vivaci[i], vivaci[j]);
      voto -= 100 - coppia.voto;
      motivi.push(coppia.motivo);
    }
  }
  // Più di 3 colori vivaci diversi: look troppo carico
  if (vivaci.length > 3) {
    voto -= 15 * (vivaci.length - 3);
    motivi.push(`troppi colori vivaci (${vivaci.length})`);
  }
  // Coppie difficili: tolgo 10 punti se ci sono tutti e due i colori
  for (const [x, y] of COPPIE_DIFFICILI) {
    if (nomi.includes(x) && nomi.includes(y)) {
      voto -= 10;
      motivi.push(`${x} e ${y} insieme sono difficili`);
    }
  }
  if (colori.length === 0) motivi.push("nessun colore indicato nelle schede");

  return { nome: "Colori", voto: Math.max(0, voto), motivi };
}

// ---------- Regola 3: fantasie ----------
function regolaFantasie(capi) {
  // Capi con una fantasia (righe, fiori…): "tinta unita" e vuoto non contano
  const fantasie = capi.filter((c) => c.fantasia && c.fantasia !== "tinta unita");
  if (fantasie.length <= 1) {
    const motivo = fantasie.length ? `una sola fantasia (${fantasie[0].fantasia})` : "tutto in tinta unita";
    return { nome: "Fantasie", voto: 100, motivi: [motivo] };
  }
  const elenco = fantasie.map((c) => c.fantasia).join(" + ");
  return {
    nome: "Fantasie",
    voto: fantasie.length === 2 ? 40 : 0,
    motivi: [`troppe fantasie insieme: ${elenco}`],
  };
}

// ---------- Regola 4: calore ----------
function regolaCalore(capi, freddo) {
  // reduce = somma: sum(c.calore or 0 for c in capi if c.categoria not in SENZA_CALORE)
  // (le scarpe salvate prima di questa regola potrebbero avere un calore: lo ignoro)
  const totale = capi
    .filter((c) => !SENZA_CALORE.includes(c.categoria))
    .reduce((somma, c) => somma + (Number(c.calore) || 0), 0);
  const obiettivo = caloreObiettivo(freddo);
  const scarto = totale - obiettivo;
  // 1 punto di differenza è tollerato; poi ogni punto in più o in meno toglie 10
  // (scarto 2 -> 90, scarto 5 -> 60, scarto 11 o più -> 0)
  const voto = Math.max(0, 100 - 10 * Math.max(0, Math.abs(scarto) - 1));

  let motivo = `calore ${totale}, ne serve circa ${obiettivo}`;
  if (scarto < -2) motivo += ": rischi di avere freddo";
  else if (scarto > 2) motivo += ": rischi di avere caldo";
  else motivo += ": giusto";
  return { nome: "Calore", voto, motivi: [motivo], totale, obiettivo };
}

// ---------- Regola 5: occasione ----------
// Ogni capo ha la lista delle occasioni in cui lo metto (es. tacchi: solo "sabato sera").
// I capi salvati prima di questa regola non hanno la lista: valgono per tutte le occasioni.
function adattoA(capo, occasione) {
  return !capo.occasioni || capo.occasioni.includes(occasione);
}

function regolaOccasione(capi, occasione) {
  const fuoriPosto = capi.filter((c) => !adattoA(c, occasione));
  if (fuoriPosto.length === 0) return { nome: "Occasione", voto: 100, motivi: [`tutto adatto a: ${occasione}`] };
  return {
    nome: "Occasione",
    // ogni capo fuori posto dimezza: 1 capo -> 50, 2 capi -> 25 (0.5 ** n = 0.5 alla n, come in Python)
    voto: Math.round(100 * 0.5 ** fuoriPosto.length),
    motivi: fuoriPosto.map((c) => `${nomeCapo(c)}: non lo metti per ${occasione}`),
  };
}

// ---------- Il punteggio finale ----------
// contesto = { freddo: 1–10, occasione: "sabato sera" | … }
// Restituisce { punteggio, regole: [{nome, voto, motivi}], consigli: [...], avvisi: [...] }
function valutaLook(capi, contesto) {
  const completezza = regolaCompletezza(capi);
  const colori = regolaColori(capi);
  const fantasie = regolaFantasie(capi);
  const calore = regolaCalore(capi, contesto.freddo);
  const occasione = regolaOccasione(capi, contesto.occasione);

  // Media pesata: (40*colori + 20*fantasie + 40*calore) / 100
  const pesoCalore = contesto.occasione === "sabato sera" ? PESO_CALORE_SERA : PESI.calore;
  const media =
    (PESI.colori * colori.voto + PESI.fantasie * fantasie.voto + pesoCalore * calore.voto) /
    (PESI.colori + PESI.fantasie + pesoCalore);
  // Completezza e occasione non sono nella media: moltiplicano.
  // Un look bellissimo ma con i tacchi all'università deve scendere molto.
  const punteggio = Math.round((media * completezza.voto * occasione.voto) / 10000);

  // Consigli pratici
  const consigli = [];
  const haEsterno = capi.some((c) => (c.strato || STRATO_DI_SOLITO[c.categoria]) === "esterno");
  const scarto = calore.totale - calore.obiettivo;
  if (scarto < -2) consigli.push(haEsterno ? "Aggiungi uno strato sotto, o una sciarpa" : "Ricordati la giacca!");
  if (scarto > 2) consigli.push("Togli uno strato: potresti avere caldo");
  if (contesto.freddo >= 7 && !capi.some((c) => c.categoria === "sciarpe")) consigli.push("Fa freddo: una sciarpa?");

  // Avvisi: capi in lavatrice (il look si può fare, ma vanno lavati in tempo)
  const avvisi = capi.filter((c) => c.inLavatrice).map((c) => `Attenta, lava in tempo: ${nomeCapo(c)}`);

  return { punteggio, regole: [completezza, occasione, colori, fantasie, calore], consigli, avvisi };
}
