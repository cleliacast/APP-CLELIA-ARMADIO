// ===== stile.js: le regole di stile e il punteggio di un look (Fase 5) =====
// Un "look" è una lista di capi (gli stessi oggetti salvati nel database).
// valutaLook(capi, contesto) controlla 4 regole, ognuna con un voto da 0 a 100:
//  1. completezza: c'è tutto (sopra + sotto, oppure un vestito, e le scarpe)? niente doppioni?
//  2. colori: i colori stanno bene insieme?
//  3. fantasie: al massimo una fantasia per look
//  4. calore: la somma del calore dei capi è vicina al calore che serve oggi?
//  5. occasione: ogni capo va bene per l'occasione scelta? (es. niente tacchi all'università)
//  6. umore e 7. copertura (Fase 6): contano solo se nelle domande ho chiesto qualcosa
// Il punteggio finale è la media pesata di colori, fantasie e calore,
// moltiplicata per completezza e occasione (un look senza scarpe, o con i tacchi in uni, vale meno).
// Usa hexInRgb, rgbInLab e COLORI_RIFERIMENTO di colore.js (va caricato prima).

// ---------- Dove si mette ogni categoria ----------
// Dizionario categoria -> zona del corpo (come un dict Python)
const ZONA = {
  maglie: "busto", "maglie intime": "busto", top: "busto", camicie: "busto", polo: "busto",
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
  maglie: "base", "maglie intime": "base", top: "base", camicie: "base", polo: "base", vestiti: "base",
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

// "Come ti senti" (Fase 6): dizionario testo del menu -> cosa vuol dire per le regole.
// null = nessuna richiesta particolare (la regola non conta).
const UMORI = {
  "come sempre": null,
  "allegra: voglio colori vivaci": "colore",
  "tranquilla: colori calmi": "calmi",
  "stanca: voglio stare comoda": "comoda",
};
// Capi poco comodi per le giornate "stanca" (cambiala come preferisci)
const CAPI_SCOMODI = ["camicie", "gonne", "vestiti"];

// "Quanto vuoi essere coperta" (Fase 6): testo del menu -> copertura accettata [minimo, massimo].
// La copertura va da 0 (top + pantaloncini) a 6 (maniche lunghe + pantaloni), vedi regolaCopertura.
const COPERTURE = {
  "come capita": null,
  "poco (spalle e gambe libere)": [0, 2],
  "a metà": [2, 4],
  "tanto (maniche lunghe, gambe coperte)": [5, 6],
};

// "Come lo metto?" (solo per i capi di sopra): UN menu che decide sia lo strato sia la regola.
// valore del menu -> testo. Il valore è "strato" oppure "strato-regola":
//   regola "sotto" = solo sotto un altro capo; "solo" = niente sopra e niente sotto;
//   "sopra" = solo sopra un altro capo. Senza regola = va bene sia da solo sia con altri capi.
// Giacca e cappotto si possono aggiungere sempre: per queste regole non contano.
// Nel capo salvo due campi: strato ("base"/"intermedio") e comePorto ("", "sotto", "solo", "sopra").
const MODI_SOPRA = {
  "base-sotto": "a pelle, solo sotto un altro capo (es. maglietta calda)",
  "base": "a pelle, da solo o sotto un altro capo",
  "base-solo": "solo da solo: niente sopra e niente sotto (es. top bello)",
  "intermedio": "da solo o sopra un altro capo (es. maglione)",
  "intermedio-sopra": "solo sopra un altro capo (es. cardigan, camicia aperta)",
};

// Dal capo al valore del menu (i capi vecchi possono non avere strato o comePorto)
function modoDi(capo) {
  let strato = capo.strato || STRATO_DI_SOLITO[capo.categoria] || "base";
  if (strato === "esterno") strato = "intermedio"; // es. una felpa segnata "esterno" nei capi vecchi
  const valore = capo.comePorto ? `${strato}-${capo.comePorto}` : strato;
  // "x in oggetto" = chiave in dizionario, come in Python. Combinazioni non previste: solo lo strato
  return valore in MODI_SOPRA ? valore : strato;
}

// Dal valore del menu a [strato, regola]: "base-sotto" -> ["base", "sotto"], "base" -> ["base", ""]
// (split("-") = split("-") di Python; "= ''" è il valore se il pezzo manca)
function daModo(valore) {
  const [strato, regola = ""] = valore.split("-");
  return [strato, regola];
}

// Livello di un capo sul busto: 0 base, 1 intermedio, 2 esterno (per sapere chi sta sopra a chi)
const LIVELLO_STRATO = { base: 0, intermedio: 1, esterno: 2 };
function livelloStrato(capo) {
  return LIVELLO_STRATO[capo.strato || STRATO_DI_SOLITO[capo.categoria] || "base"];
}

// "Vuoi più strati sopra?": testo del menu -> true/false (lo usa generatore.js).
// No = un solo capo di sopra (+ giacca o cappotto col freddo).
// Sì = sopra un capo di strato base ne può andare uno di strato intermedio (es. top + cardigan).
const STRATI_SOPRA = {
  "no, un capo solo (+ giacca)": false,
  "sì, anche a strati (es. top + cardigan)": true,
};

// Pesi delle regole nella media finale. Per "sabato sera" il calore pesa meno.
// umore e copertura contano solo se nelle domande ho chiesto qualcosa.
// L'umore pesa tanto: se chiedo colori vivaci, un look tutto neutro deve scendere davvero.
const PESI = { colori: 40, fantasie: 20, calore: 40, umore: 50, copertura: 30 };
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
// Dalla Fase 10 il calore obiettivo lo impara gusti.js dalle mie risposte "avevo freddo / caldo"
// (all'inizio è ancora 2 × freddo). typeof … === "function": controllo che gusti.js sia caricato.
function caloreObiettivo(freddo) {
  if (typeof obiettivoPersonale === "function") return obiettivoPersonale(freddo);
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

  // "Come lo metto?": un capo è coperto se sopra c'è un capo di sopra (maglia, maglione…)
  // di strato più alto. La giacca non conta: quella me la tolgo quando entro.
  // Ha qualcosa sotto se c'è un capo di sopra (o una maglia intima) di strato più basso.
  const coperto = (c) => capi.some((x) => x !== c && CAPI_SOPRA.includes(x.categoria)
    && livelloStrato(x) > livelloStrato(c));
  const haSotto = (c) => capi.some((x) => x !== c
    && (CAPI_SOPRA.includes(x.categoria) || x.categoria === "maglie intime")
    && livelloStrato(x) < livelloStrato(c));
  for (const c of capi) {
    if (c.comePorto === "sopra" && !haSotto(c)) {
      voto -= 40;
      motivi.push(`${nomeCapo(c)}: si porta solo sopra un altro capo`);
    }
    if (c.comePorto === "sotto" && !coperto(c)) {
      voto -= 40;
      motivi.push(`${nomeCapo(c)}: si porta solo sotto un altro capo`);
    }
    if (c.comePorto === "solo" && coperto(c)) {
      voto -= 30;
      motivi.push(`${nomeCapo(c)}: si porta da solo, non coperto`);
    }
  }

  if (motivi.length === 0) motivi.push("look completo");
  return { nome: "Completezza", voto: Math.max(0, voto), motivi };
}

// ---------- Regola 2: colori ----------

// Sistema il nome di un colore scritto in modo "storto", così le regole lo riconoscono:
//   "Nero" -> "nero";  "Grigio scuro" (tonalità dentro il nome) -> "grigio" + tonalità "scuro";
//   " " (solo spazi) -> "" (nessun colore).
// Restituisce [nome, tono], come una tupla Python. Il tono già scelto nella scheda ha la precedenza.
const TONI = ["chiaro", "medio", "scuro"];
function pulisciColore(nome, tono) {
  let n = (nome || "").trim().toLowerCase(); // trim = strip() di Python
  let t = (tono || "").trim().toLowerCase();
  const parole = n.split(" "); // split = split() di Python
  const ultima = parole[parole.length - 1]; // in JavaScript niente parole[-1]
  if (parole.length > 1 && TONI.includes(ultima)) {
    n = parole.slice(0, -1).join(" "); // " ".join(parole[:-1])
    if (!t) t = ultima;
  }
  return [n, t];
}

// Tutti i colori del look: [{nome, tono, hex}, …] (colore principale e secondo colore di ogni capo)
function coloriDelLook(capi) {
  const colori = [];
  for (const c of capi) {
    for (const coppia of [[c.colore, c.tonalita], [c.colore2, c.tonalita2]]) {
      const [nome, tono] = pulisciColore(...coppia); // ...coppia = *coppia di Python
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

  let motivo = `calore ${totale}, ne serve circa ${Math.round(obiettivo)}`;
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

// ---------- Regola 6: umore ("come ti senti", Fase 6) ----------
// Restituisce null se non ho chiesto niente di particolare (la regola non entra nella media)
function regolaUmore(capi, umore) {
  const richiesta = UMORI[umore]; // undefined se umore manca (es. dalla schermata Prova un look)
  if (!richiesta) return null;

  if (richiesta === "comoda") {
    const scomodi = capi.filter((c) => CAPI_SCOMODI.includes(c.categoria));
    return {
      nome: "Umore",
      voto: Math.max(0, 100 - 35 * scomodi.length),
      motivi: [scomodi.length ? `poco comodi: ${scomodi.map(nomeCapo).join(", ")}` : "look comodo"],
    };
  }
  if (richiesta === "colore") return umoreVivace(capi);
  // "calmi": conto i colori vivaci diversi del look (come nella regola dei colori)
  const vivaci = new Set(coloriDelLook(capi).filter((c) => !eNeutro(c)).map((c) => c.nome)).size;
  // [a, b, c][Math.min(vivaci, 2)] = prendo il voto per 0, 1, 2 o più colori vivaci
  const voto = [100, 70, 30][Math.min(vivaci, 2)];
  return { nome: "Umore", voto, motivi: [`${vivaci} colori vivaci, volevi: ${umore}`] };
}

// Quanto è acceso un colore: la "croma" in Lab, cioè la distanza dal grigio (√(a² + b²)).
// Esempi: rosso ~70, giallo ~70, bordeaux ~40, celeste ~15, nero/grigio ~0.
function croma(hex) {
  const [, a, b] = rgbInLab(hexInRgb(hex));
  return Math.hypot(a, b);
}
// Croma sotto cui un colore non è "vivace" (voto 0) e sopra cui lo è del tutto (voto 100)
const CROMA_SPENTO = 15;
const CROMA_ACCESO = 50;

// "Allegra: voglio colori vivaci": il voto dipende dal colore più acceso del look.
// I colori scuri (es. bordeaux, verde scuro) contano un po' meno: sono accesi ma non allegri.
function umoreVivace(capi) {
  let migliore = null; // il colore più acceso trovato
  let accensione = 0;
  for (const c of coloriDelLook(capi)) {
    if (eNeutro(c)) continue;
    let valore = c.hex ? croma(c.hex) : 35; // senza sfumatura: un valore a metà
    if (c.tono === "scuro") valore *= 0.7;
    if (valore > accensione) {
      accensione = valore;
      migliore = c;
    }
  }
  // Da CROMA_SPENTO (0) a CROMA_ACCESO (100), in linea retta; fuori dai limiti resta 0 o 100
  const voto = Math.round(Math.min(100, Math.max(0, (100 * (accensione - CROMA_SPENTO)) / (CROMA_ACCESO - CROMA_SPENTO))));
  const motivo = migliore
    ? `colore più acceso: ${migliore.nome} (${voto >= 70 ? "vivace" : voto >= 30 ? "così così" : "spento"})`
    : "nessun colore vivace, solo neutri";
  return { nome: "Umore", voto, motivi: [motivo] };
}

// ---------- Regola 7: copertura ("quanto vuoi essere coperta", Fase 6) ----------
// Braccia: 0 senza maniche … 3 maniche lunghe. Gambe: 0 pantaloncini, 1 gonna/vestito, 3 pantaloni
// (+1 con calze/collant). Le gonne lunghe per ora contano come le altre.
const COPRE_MANICHE = { "senza maniche": 0, corte: 1, "tre quarti": 2, lunghe: 3 };
// Maniche usate se nella scheda non sono scritte
const MANICHE_DI_SOLITO = { top: 0, maglie: 1, "maglie intime": 1, polo: 1, vestiti: 1, camicie: 3, felpe: 3, maglioni: 3, giacche: 3, cappotti: 3 };
const COPRE_GAMBE = { pantaloncini: 0, gonne: 1, vestiti: 1, pantaloni: 3 };

function regolaCopertura(capi, scelta) {
  const intervallo = COPERTURE[scelta];
  if (!intervallo) return null;
  const [minimo, massimo] = intervallo; // come minimo, massimo = intervallo in Python

  // "x in dizionario" funziona come in Python. Math.max(0, ...lista) = max([0] + lista)
  const braccia = Math.max(0, ...capi
    .filter((c) => c.categoria in MANICHE_DI_SOLITO)
    .map((c) => COPRE_MANICHE[c.maniche] ?? MANICHE_DI_SOLITO[c.categoria]));
  let gambe = Math.max(0, ...capi.filter((c) => c.categoria in COPRE_GAMBE).map((c) => COPRE_GAMBE[c.categoria]));
  if (capi.some((c) => c.categoria === "calze/collant")) gambe = Math.min(3, gambe + 1);

  const totale = braccia + gambe;
  // Quanto sono fuori dall'intervallo voluto (0 = dentro)
  const fuori = totale < minimo ? minimo - totale : totale > massimo ? totale - massimo : 0;
  let motivo = `copertura ${totale}/6 (braccia ${braccia}/3, gambe ${gambe}/3)`;
  if (totale < minimo) motivo += ": più scoperta di come volevi";
  else if (totale > massimo) motivo += ": più coperta di come volevi";
  else motivo += ": come volevi";
  return { nome: "Copertura", voto: Math.max(0, 100 - 30 * fuori), motivi: [motivo] };
}

// ---------- Il punteggio finale ----------
// contesto = { freddo: 1–10, occasione: "sabato sera" | …, umore (facoltativo), copertura (facoltativo) }
// Restituisce { punteggio, regole: [{nome, voto, motivi}], consigli: [...], avvisi: [...] }
function valutaLook(capi, contesto) {
  const completezza = regolaCompletezza(capi);
  const colori = regolaColori(capi);
  const fantasie = regolaFantasie(capi);
  const calore = regolaCalore(capi, contesto.freddo);
  const occasione = regolaOccasione(capi, contesto.occasione);
  const umore = regolaUmore(capi, contesto.umore);             // null se non richiesto
  const copertura = regolaCopertura(capi, contesto.copertura); // null se non richiesto

  // Media pesata: coppie [regola, peso]; es. (40*colori + 20*fantasie + 40*calore) / 100
  const pesoCalore = contesto.occasione === "sabato sera" ? PESO_CALORE_SERA : PESI.calore;
  const pesate = [[colori, PESI.colori], [fantasie, PESI.fantasie], [calore, pesoCalore]];
  if (umore) pesate.push([umore, PESI.umore]);
  if (copertura) pesate.push([copertura, PESI.copertura]);
  // Fase 10: i miei gusti (gusti.js). Il peso cresce con quanti look ho votato.
  const gustiMiei = typeof regolaGusti === "function" ? regolaGusti(capi) : null;
  if (gustiMiei) pesate.push([gustiMiei, gustiMiei.peso]);
  // reduce come sum(): sum(r.voto * p for r, p in pesate) / sum(p for r, p in pesate)
  const media =
    pesate.reduce((s, [r, p]) => s + r.voto * p, 0) / pesate.reduce((s, [, p]) => s + p, 0);
  // Completezza e occasione non sono nella media: moltiplicano.
  // Un look bellissimo ma con i tacchi all'università deve scendere molto.
  const punteggio = Math.round((media * completezza.voto * occasione.voto) / 10000);

  // Consigli pratici
  const consigli = [];
  const haEsterno = capi.some((c) => (c.strato || STRATO_DI_SOLITO[c.categoria]) === "esterno");
  const scarto = calore.totale - calore.obiettivo;
  const haSciarpa = capi.some((c) => c.categoria === "sciarpe");
  if (scarto < -2) {
    if (!haEsterno) consigli.push("Ricordati la giacca!");
    else consigli.push(haSciarpa ? "Aggiungi uno strato sotto" : "Aggiungi uno strato sotto, o una sciarpa");
  }
  if (scarto > 2) consigli.push("Togli uno strato: potresti avere caldo");
  if (contesto.freddo >= 7 && !haSciarpa && scarto >= -2) consigli.push("Fa freddo: una sciarpa?");

  // Avvisi: capi in lavatrice (il look si può fare, ma vanno lavati in tempo)
  const avvisi = capi.filter((c) => c.inLavatrice).map((c) => `Attenta, lava in tempo: ${nomeCapo(c)}`);

  // filter(Boolean) toglie le regole null (umore e copertura non richiesti)
  const regole = [completezza, occasione, colori, fantasie, calore, umore, copertura, gustiMiei].filter(Boolean);
  return { punteggio, regole, consigli, avvisi };
}
