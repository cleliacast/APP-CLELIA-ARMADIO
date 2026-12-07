// ===== generatore.js: propone look completi (Fase 6) =====
// Idea: "prova tante combinazioni a caso e tieni le migliori" (metodo Monte Carlo).
//  1. costruisco a caso tanti look che rispettano la struttura:
//     (sopra + sotto, oppure vestito) + scarpe + borsa, e a volte strati e accessori.
//     Sul busto UN solo capo "di sopra" (niente maglia sopra maglia): col freddo si aggiungono
//     una maglia intima sotto e una giacca o un cappotto sopra.
//     Due capi di sopra solo se li ho scelti io in "Hai già in mente un capo?",
//     oppure se rispondo "sì" a "Vuoi più strati sopra?" (base + intermedio, es. top + cardigan).
//  2. ognuno riceve il punteggio di valutaLook (stile.js)
//  3. tengo i migliori, saltando quelli quasi uguali tra loro o a quelli già proposti
// Provare TUTTE le combinazioni sarebbe troppo lento (10 maglie × 8 pantaloni × 6 scarpe × …),
// mentre qualche migliaio di look a caso si valuta in una frazione di secondo.
// Usa le liste e le funzioni di stile.js (va caricato prima).

const TENTATIVI = 3000;      // quanti look a caso costruisco ogni volta
const LOOK_PER_VOLTA = 3;    // quanti look propongo a ogni tocco
const DIFFERENZA_MINIMA = 2; // due look devono differire per almeno 2 capi

// Lo strato di un capo (se nella scheda manca uso quello tipico della categoria)
function stratoDi(capo) {
  return capo.strato || STRATO_DI_SOLITO[capo.categoria] || "base";
}

// random.choice(lista) di Python. Math.random() dà un numero tra 0 e 1, come random.random()
const aCaso = (lista) => lista[Math.floor(Math.random() * lista.length)];
// true con probabilità p (es. p = 0.3 -> 30% delle volte)
const conProbabilita = (p) => Math.random() < p;

// Divide i capi in "gruppi", uno per ogni posto del look (come un dict di liste)
function gruppiDiCapi(capi) {
  const di = (categorie) => capi.filter((c) => categorie.includes(c.categoria));
  return {
    vestiti: di(["vestiti"]),
    sopra: di(CAPI_SOPRA),
    gambe: capi.filter((c) => ZONA[c.categoria] === "gambe"),
    intime: di(["maglie intime"]),
    // Esterno: giacche, cappotti (o altro con strato "esterno"), ma non i capi di sopra:
    // una felpa segnata "esterno" resta un capo di sopra, non va sopra un'altra maglia
    esterno: capi.filter((c) => ZONA[c.categoria] === "busto" && stratoDi(c) === "esterno"
      && !CAPI_SOPRA.includes(c.categoria)),
    scarpe: di(["scarpe"]),
    borse: di(["borse"]),
    calze: di(["calze/collant"]),
    sciarpe: di(["sciarpe"]),
    cappelli: di(["cappelli"]),
    guanti: di(["guanti"]),
  };
}

// Costruisce UN look a caso. "fissi" = Set degli id dei capi che ho in mente (vanno messi per forza).
// aStrati = true se ho risposto "sì" a "Vuoi più strati sopra?"
function lookACaso(gruppi, fissi, freddo, aStrati) {
  const look = [];
  // Funzioni interne (come def dentro una def in Python):
  const haFisso = (lista) => lista.some((c) => fissi.has(c.id));
  // sceglie un capo del gruppo: quello in mente se c'è, altrimenti uno a caso
  const scegli = (lista) => lista.find((c) => fissi.has(c.id)) || aCaso(lista);
  const metti = (lista) => {
    const capo = scegli(lista);
    if (!look.includes(capo)) look.push(capo); // lo stesso capo non due volte
  };
  // Capo facoltativo: lo metto con probabilità p (sempre, se tra questi c'è un capo in mente)
  const forse = (lista, p) => {
    if (lista.length > 0 && (haFisso(lista) || conProbabilita(p))) metti(lista);
  };

  // 1. Vestito oppure sopra + sotto
  const puoSopraSotto = gruppi.sopra.length > 0 && gruppi.gambe.length > 0;
  let vestito;
  if (gruppi.vestiti.length === 0) vestito = false;
  else if (haFisso(gruppi.vestiti) || !puoSopraSotto) vestito = true;
  else if (haFisso(gruppi.sopra) || haFisso(gruppi.gambe)) vestito = false;
  else vestito = conProbabilita(0.3);

  if (vestito) metti(gruppi.vestiti);
  else {
    // Il capo di sopra: uno solo, a caso. Se ne ho in mente più di uno, li metto tutti
    // (look.push(...lista) = look.extend(lista) di Python)
    const sopraInMente = gruppi.sopra.filter((c) => fissi.has(c.id));
    // "Come lo metto?": i capi "solo sotto" (es. maglietta calda) e "solo sopra" (es. cardigan)
    // non possono stare da soli; quelli "solo da solo" (troppo belli) non vanno sotto un altro capo
    const daSoli = gruppi.sopra.filter((c) => c.comePorto !== "sotto" && c.comePorto !== "sopra");
    if (sopraInMente.length) look.push(...sopraInMente);
    // Con "sì" provo gli strati nel 70% dei look; nel restante 30% un capo qualunque da solo
    // (anche un maglione intermedio senza niente sotto), così il punteggio sceglie tra le due cose.
    else if (aStrati && conProbabilita(0.7)) {
      // A strati: sotto un capo di strato base (se non ne ho, uno qualunque) che si può coprire;
      // sopra uno di strato intermedio: sempre se quello sotto è "solo sotto", altrimenti nel 60%
      // dei look. Le regole poi premiano il calore giusto: col caldo vincono i look con un capo solo.
      const base = gruppi.sopra.filter((c) => stratoDi(c) === "base" && c.comePorto !== "solo");
      metti(base.length ? base : gruppi.sopra);
      const sotto = look[look.length - 1]; // l'ultimo capo messo (look[-1] di Python)
      const intermedi = gruppi.sopra.filter((c) => stratoDi(c) === "intermedio"
        && c.comePorto !== "sotto" && !look.includes(c));
      forse(intermedi, sotto && sotto.comePorto === "sotto" ? 1 : 0.6);
    } else if (gruppi.sopra.length) metti(daSoli.length ? daSoli : gruppi.sopra);
    if (gruppi.gambe.length) metti(gruppi.gambe);
  }

  // 2. Strati: la maglia intima sotto solo quando fa freddo (freddo 4 -> mai, freddo 10 -> sempre);
  //    giacca o cappotto più spesso quanto più fa freddo (freddo 2 -> 20%, freddo 8 -> 80%)
  forse(gruppi.intime, Math.max(0, (freddo - 4) / 6));
  forse(gruppi.esterno, freddo / 10);

  // 3. Scarpe e borsa: sempre (se ce ne sono)
  forse(gruppi.scarpe, 1);
  forse(gruppi.borse, 1);

  // 4. Accessori: calze con gonna o vestito quando fa un po' freddo; il resto solo col freddo vero
  const gambeScoperte = look.some((c) => c.categoria === "gonne" || c.categoria === "vestiti");
  forse(gruppi.calze, gambeScoperte && freddo >= 4 ? 0.6 : 0.05);
  const pFreddo = Math.max(0, (freddo - 5) / 5); // freddo 5 -> 0, freddo 10 -> 1
  forse(gruppi.sciarpe, pFreddo);
  forse(gruppi.cappelli, pFreddo / 2);
  forse(gruppi.guanti, pFreddo / 2);

  return look;
}

// Chiave che identifica un look: gli id in ordine, es. "3-7-12" (due look uguali hanno la stessa chiave)
function chiaveLook(ids) {
  return [...ids].sort((a, b) => a - b).join("-");
}

// Quanti capi cambiano tra due look (liste di id): quelli solo nel primo + quelli solo nel secondo
function differenza(ids1, ids2) {
  const solo1 = ids1.filter((id) => !ids2.includes(id)).length;
  const solo2 = ids2.filter((id) => !ids1.includes(id)).length;
  return solo1 + solo2;
}

// La funzione principale.
//  capi: tutti i capi dell'armadio
//  contesto: { freddo, occasione, umore, copertura } (le risposte alle domande)
//  giaProposti: liste di id dei look già mostrati (per "altri look")
//  fissi: Set degli id dei capi che ho in mente
// Restituisce al massimo LOOK_PER_VOLTA look: [{ capi, esito }, …] dal migliore al peggiore.
function generaLook(capi, contesto, giaProposti = [], fissi = new Set()) {
  // Uso solo i capi adatti all'occasione (più quelli che ho in mente, anche se non adatti)
  const disponibili = capi.filter((c) => adattoA(c, contesto.occasione) || fissi.has(c.id));
  const gruppi = gruppiDiCapi(disponibili);

  // Costruisco e valuto i look a caso. Map = dizionario chiave -> look (i doppioni li valuto una volta)
  const candidati = new Map();
  for (let i = 0; i < TENTATIVI; i++) {
    const look = lookACaso(gruppi, fissi, contesto.freddo, contesto.strati);
    if (look.length === 0) continue;
    const chiave = chiaveLook(look.map((c) => c.id));
    if (candidati.has(chiave)) continue;
    candidati.set(chiave, { capi: look, esito: valutaLook(look, contesto) });
  }

  // Ordino dal punteggio più alto. A parità, prima i look con meno capi in lavatrice.
  const inLavatrice = (cand) => cand.capi.filter((c) => c.inLavatrice).length;
  const ordinati = [...candidati.values()].sort(
    (a, b) => b.esito.punteggio - a.esito.punteggio || inLavatrice(a) - inLavatrice(b)
  );

  // Prendo i migliori, saltando quelli troppo simili ai già proposti o ai già presi
  const scelti = [];
  for (const cand of ordinati) {
    if (scelti.length === LOOK_PER_VOLTA) break;
    const ids = cand.capi.map((c) => c.id);
    const confronti = [...giaProposti, ...scelti.map((s) => s.capi.map((c) => c.id))];
    if (confronti.every((altro) => differenza(ids, altro) >= DIFFERENZA_MINIMA)) scelti.push(cand);
  }
  return scelti;
}
