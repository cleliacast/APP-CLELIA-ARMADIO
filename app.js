// ===== app.js: la logica dell'app =====
// Fase 2: l'armadio.
//  - aggiungere un capo con foto e scheda
//  - vederli in una galleria (con filtro per categoria)
//  - modificarli ed eliminarli
//  - esportare / importare un backup
// Fase 3: la lavatrice.
//  - ogni capo ha il campo inLavatrice (true / false, cioè True / False di Python)
//  - bottone 🧺 sulle card, filtro "in lavatrice", bottone "Bucato fatto"
// Fase 4: il colore automatico.
//  - quando scelgo la foto, colore.js trova i colori principali con k-means
//  - il primo viene proposto nel menu "Colore", gli altri si vedono come pallini
//  - ogni capo salva la sua "palette": [{nome, hex, quota}, …] (servirà per le regole di stile)
// Fase 5: le regole di stile.
//  - schermata "Prova un look": scelgo i capi, l'app dà il punteggio e spiega perché
// Fase 6: il generatore di outfit.
//  - schermata "Proponimi dei look": domande, look proposti (generaLook in generatore.js),
//    "Altri look" e look preferiti ⭐ (salvati in localStorage e nel backup)
// Fase 7: il manichino.
//  - ogni look si vede indossato da una sagoma (creaManichino in manichino.js)
// Le funzioni del database (tuttiICapi, salvaCapo, …) sono in db.js,
// quelle del colore (analizzaColori) in colore.js, quelle dello stile (valutaLook) in stile.js.

// ---------- 1. Liste fisse (come costanti in Python) ----------
// [ ... ] in JavaScript è un "array", l'equivalente della lista Python
const CATEGORIE = [
  "maglie", "maglie intime", "top", "camicie", "polo", "felpe", "maglioni",
  "pantaloni", "pantaloncini", "gonne", "vestiti", "scarpe", "giacche",
  "cappotti", "borse", "calze/collant", "sciarpe", "cappelli", "guanti",
];
const FANTASIE = ["tinta unita", "righe", "quadri", "fiori", "pois", "animalier", "geometrica", "altro"];
const COLORI = ["nero", "bianco", "grigio", "beige", "marrone", "blu", "azzurro", "celeste", "rosso",
  "rosa", "verde", "verde militare", "giallo", "arancione", "viola", "bordeaux", "jeans", "oro", "argento"];
const TESSUTI = ["cotone", "lana", "lino", "seta", "jeans", "pelle", "ecopelle", "poliestere",
  "viscosa", "cashmere", "velluto", "pile", "maglia"];
const TONALITA = ["chiaro", "medio", "scuro"];
const MANICHE = ["senza maniche", "corte", "tre quarti", "lunghe"];
const TEXTURE = ["liscia", "a coste", "lavorata a maglia", "trapuntata", "pelosa", "lucida", "opaca", "stropicciata"];

// Categorie per cui ha senso la lunghezza delle maniche
const CON_MANICHE = ["maglie", "maglie intime", "top", "camicie", "polo", "felpe", "maglioni", "vestiti"];
// Le categorie senza calore (borse, scarpe) sono nella lista SENZA_CALORE di stile.js

// I nomi dei campi del modulo che finiscono nella scheda del capo
const CAMPI = ["categoria", "colore", "tonalita", "colore2", "tonalita2", "tessuto", "texture", "fantasia", "maniche", "calore", "note"];
// (strato e comePorto non sono qui: vengono dal menu "Come lo metto?", vedi il salvataggio)

// Il secondo colore viene proposto solo se copre almeno questa percentuale del capo
const QUOTA_SECONDO_COLORE = 15;

// Lato massimo delle foto salvate (in pixel): foto più piccole = database più leggero
const LATO_FOTO = 1024;

// ---------- 2. Elementi della pagina ----------
// document.getElementById("x") cerca nella pagina l'elemento con id="x"
const el = (id) => document.getElementById(id); // scorciatoia, come: el = lambda id: ...

const vistaOggi = el("vista-oggi");
const vistaArmadio = el("vista-armadio");
const vistaPreferiti = el("vista-preferiti");
const vistaScheda = el("vista-scheda");
const vistaLook = el("vista-look");
const vistaGenera = el("vista-genera");
const galleria = el("galleria");
const filtro = el("filtro-categoria");
const form = el("form-capo");
const inputFoto = el("input-foto");
const anteprima = el("anteprima");

// ---------- 3. Stato dell'app (variabili che cambiano) ----------
// "let" = variabile che può essere riassegnata (a differenza di "const")
let capoAperto = null;  // il capo che sto modificando (null = sto creando un capo nuovo; null ≈ None)
let fotoScelta = null;  // la foto del capo nella scheda (un "Blob", cioè un file in memoria)
let fotoOriginale = null; // la foto nuova prima che ritaglio.js togliesse lo sfondo
let urlGalleria = [];   // indirizzi temporanei delle foto mostrate (vedi mostraArmadio)
let urlAnteprima = null;
let paletteScelta = [];       // i colori trovati nella foto della scheda aperta
let coloreAutomatico = false; // true = il colore nel menu l'ha messo l'app (posso cambiarlo io)
let tipoAutomatico = false;     // come sopra, per la categoria proposta dall'IA (Fase 8)
let manicheAutomatiche = false; // e per le maniche proposte dall'IA
let modoAutomatico = false;     // "Come lo metto?" proposto dalla categoria (cambia se cambia la categoria)

// ---------- 4. Preparazione della pagina ----------

// Aggiunge le opzioni a un <select>. Se c'è "vuota", la prima opzione è senza valore.
function riempiSelect(select, valori, vuota) {
  if (vuota) select.add(new Option(vuota, ""));
  for (const v of valori) select.add(new Option(v, v)); // Option(testo visibile, valore)
}

// Valore speciale della voce "altro…" dei menu
const ALTRO = "__altro__";

// Se nel menu manca questo valore (es. un colore scritto a mano), lo aggiunge prima di "altro…".
// Python: if valore and valore not in [o.value for o in select.options]: ...
function assicuraOpzione(select, valore) {
  const esiste = [...select.options].some((o) => o.value === valore); // some = any() di Python
  if (valore && !esiste) {
    select.add(new Option(valore, valore), select.options.length - 1); // inserisce prima dell'ultima voce
  }
}

// Menu con la voce finale "altro…": se la scelgo, l'app chiede di scrivere il valore
function menuConAltro(select, valori, cosa) {
  riempiSelect(select, valori, "—");
  select.add(new Option("altro…", ALTRO));

  select.addEventListener("change", () => {
    if (select.value !== ALTRO) return;
    // prompt = una finestra con un campo di testo, come input() di Python.
    // Restituisce il testo scritto, oppure null se premo Annulla.
    const testo = (prompt(`Scrivi ${cosa}:`) || "").trim().toLowerCase();
    assicuraOpzione(select, testo);
    select.value = testo; // se è vuoto torna su "—"
  });
}

riempiSelect(filtro, CATEGORIE, "Tutte le categorie");
// Voce speciale del filtro, aggiunta subito dopo "Tutte le categorie" (posizione 1)
const FILTRO_LAVATRICE = "__lavatrice__";
filtro.add(new Option("🧺 In lavatrice", FILTRO_LAVATRICE), 1);
riempiSelect(form.elements.categoria, CATEGORIE, "— scegli —");
riempiSelect(form.elements.fantasia, FANTASIE, "—");
riempiSelect(form.elements.tonalita, TONALITA, "—");
riempiSelect(form.elements.tonalita2, TONALITA, "—");
riempiSelect(form.elements.maniche, MANICHE, "—");
// "Come lo metto?": testo visibile diverso dal valore salvato (es. "base-sotto").
// Object.entries(d) = d.items() di Python; [codice, testo] spacchetta la coppia come in un for Python
form.elements.modo.add(new Option("—", "")); // vuoto finché non scelgo la categoria
for (const [codice, testo] of Object.entries(MODI_SOPRA)) {
  form.elements.modo.add(new Option(testo, codice));
}
menuConAltro(form.elements.colore, COLORI, "il colore");
menuConAltro(form.elements.colore2, COLORI, "il secondo colore");
menuConAltro(form.elements.tessuto, TESSUTI, "il tessuto");
menuConAltro(form.elements.texture, TEXTURE, "la texture");
// Il menu "Occasione" della schermata Prova un look
riempiSelect(el("input-occasione"), OCCASIONI);

// Caselle "Quando lo metto": una per ogni occasione, tutte spuntate di partenza.
// Ognuna è: <label class="spunta"><input type="checkbox" name="occasioni" value="università"> università</label>
for (const occ of OCCASIONI) {
  const etichetta = document.createElement("label");
  etichetta.className = "spunta";
  const casella = document.createElement("input");
  casella.type = "checkbox";
  casella.name = "occasioni";
  casella.value = occ;
  casella.defaultChecked = true; // form.reset() la rimette spuntata
  etichetta.append(casella, " " + occ);
  el("caselle-occasioni").append(etichetta);
}
// Tutte le caselle delle occasioni, come lista (il [... ] trasforma il risultato in un vero array)
const caselleOccasioni = () => [...form.querySelectorAll("input[name=occasioni]")];

// ---------- 5. Galleria ----------

// La scritta sotto la foto di una card: "● maglie · blu scuro + bianco"
// (la uso sia nella galleria sia nella schermata "Prova un look")
function testoCard(capo) {
  const testo = document.createElement("span");
  // [..].filter(Boolean) toglie i valori vuoti, join = " · ".join(...) di Python
  // "medio" non lo scrivo: "polo · blu scuro", ma "polo · blu"
  // Funzione interna: "blu" + "scuro" -> "blu scuro"; "blu" + "medio" -> "blu"
  // (senza colore niente tonalità: "colore ? a : b" = "a if colore else b")
  const conTono = (colore, tono) => (colore ? [colore, tono === "medio" ? "" : tono].filter(Boolean).join(" ") : "");
  // "maglie · blu scuro + bianco" se c'è anche il secondo colore
  const colore = [conTono(capo.colore, capo.tonalita), conTono(capo.colore2, capo.tonalita2)]
    .filter(Boolean).join(" + ");
  testo.textContent = [capo.categoria, colore].filter(Boolean).join(" · ");
  // Pallino col colore principale trovato nella foto (se il capo ha una palette)
  if (capo.palette && capo.palette.length) {
    const pallino = document.createElement("i");
    pallino.className = "pallino";
    pallino.style.background = capo.palette[0].hex;
    testo.prepend(pallino); // prepend = mette all'inizio (append mette in fondo)
  }
  return testo;
}

// Ridisegna la galleria leggendo i capi dal database
async function mostraArmadio() {
  // Le foto sono file in memoria: per mostrarle in un <img> serve un indirizzo temporaneo
  // (URL.createObjectURL). Quelli vecchi li libero, altrimenti occupano memoria.
  urlGalleria.forEach((u) => URL.revokeObjectURL(u));
  urlGalleria = [];

  const capi = await tuttiICapi();
  capi.sort((a, b) => b.id - a.id); // i più recenti prima (id più alto = aggiunto dopo)

  // filter è come una list comprehension: [c for c in capi if c["categoria"] == scelta]
  const scelta = filtro.value;
  let visibili = capi;
  if (scelta === FILTRO_LAVATRICE) visibili = capi.filter((c) => c.inLavatrice);
  else if (scelta) visibili = capi.filter((c) => c.categoria === scelta);

  // `...${x}...` è una "template string", come la f-string f"...{x}..." di Python
  el("conteggio").textContent = `${visibili.length} ${visibili.length === 1 ? "capo" : "capi"}`;
  el("vuoto").hidden = capi.length > 0;

  // Barra della lavatrice: quanti capi ci sono dentro (sum(1 for c in capi if c.inLavatrice))
  const inLavatrice = capi.filter((c) => c.inLavatrice).length;
  el("barra-lavatrice").hidden = inLavatrice === 0;
  el("testo-lavatrice").textContent =
    `🧺 ${inLavatrice} ${inLavatrice === 1 ? "capo" : "capi"} in lavatrice`;

  galleria.innerHTML = ""; // svuoto la galleria
  for (const capo of visibili) {
    // Creo la card:
    // <div class="capo"> <button class="apri"><img><span>testo</span></button> <button class="lava">🧺</button> </div>
    // (sono due bottoni separati perché in HTML un bottone non può stare dentro un altro)
    const card = document.createElement("div");
    card.className = capo.inLavatrice ? "capo sporco" : "capo";

    const apri = document.createElement("button");
    apri.type = "button";
    apri.className = "apri";

    const img = document.createElement("img");
    if (capo.foto) {
      const url = URL.createObjectURL(capo.foto);
      urlGalleria.push(url); // push = append di Python
      img.src = url;
    }
    img.alt = capo.categoria;

    apri.append(img, testoCard(capo));
    apri.addEventListener("click", () => apriScheda(capo)); // tocco sulla card = apri la scheda

    // Bottone 🧺: mette o toglie il capo dalla lavatrice con un tocco
    const lava = document.createElement("button");
    lava.type = "button";
    lava.className = "lava";
    lava.textContent = "🧺";
    lava.setAttribute("aria-label", capo.inLavatrice ? "Togli dalla lavatrice" : "Metti in lavatrice");
    lava.addEventListener("click", () => cambiaLavatrice(capo));

    card.append(apri, lava);
    galleria.append(card);
  }
}

// Inverte lo stato lavatrice di un capo, lo salva e ridisegna la galleria
async function cambiaLavatrice(capo) {
  capo.inLavatrice = !capo.inLavatrice; // ! = not: True diventa False e viceversa
  await salvaCapo(capo);
  await mostraArmadio();
}

// "Bucato fatto": tutti i capi in lavatrice tornano puliti nell'armadio
el("btn-bucato-fatto").addEventListener("click", async () => {
  const capi = await tuttiICapi();
  for (const capo of capi) {
    if (capo.inLavatrice) {
      capo.inLavatrice = false;
      await salvaCapo(capo);
    }
  }
  if (filtro.value === FILTRO_LAVATRICE) filtro.value = ""; // il filtro sarebbe vuoto: torno a "tutte"
  await mostraArmadio();
});

filtro.addEventListener("change", mostraArmadio);

// ---------- 6. Scheda del capo ----------

// Le 4 sezioni della barra in basso (le "radici"). Le altre schermate (scheda del capo,
// prova un look) si aprono SOPRA una sezione e tornano indietro a quella.
const RADICI = [vistaOggi, vistaArmadio, vistaGenera, vistaPreferiti];
// Nome breve di ogni sezione, per il bottone "‹ …" in alto (dizionario id -> nome)
const NOMI_SEZIONI = { "vista-oggi": "Oggi", "vista-armadio": "Armadio", "vista-genera": "Look", "vista-preferiti": "Preferiti" };

let vistaAttuale = vistaOggi; // la schermata che si vede adesso
let vistaRadice = vistaOggi;  // l'ultima sezione aperta dalla barra in basso

// Mostra una delle schermate e nasconde le altre; sistema la barra in alto e quella in basso
function mostraVista(vista) {
  for (const v of [...RADICI, vistaScheda, vistaLook]) { // [...a, b] = a + [b] di Python
    v.hidden = v !== vista; // !== è "!=" di Python
  }
  const radice = RADICI.includes(vista);
  if (radice) vistaRadice = vista;

  // Barra in alto: titolo grande nelle sezioni, "‹ Sezione" + titolo al centro nelle altre schermate.
  // classList.toggle("grande", radice) = aggiunge la classe se radice è true, la toglie se è false
  el("barra").classList.toggle("grande", radice);
  el("btn-indietro").hidden = radice;
  el("testo-indietro").textContent = NOMI_SEZIONI[vistaRadice.id];
  el("btn-salva-barra").hidden = vista !== vistaScheda;
  // Il titolo lo prendo dall'<h2 class="titolo-vista"> della schermata (nascosto dal CSS)
  el("titolo-barra").textContent = vista.querySelector(".titolo-vista").textContent;

  // Barra in basso: si vede solo nelle sezioni, con evidenziata quella aperta
  el("schede").hidden = !radice;
  for (const b of document.querySelectorAll(".scheda")) {
    b.classList.toggle("attiva", b.dataset.vista === vistaRadice.id); // dataset.vista = data-vista="…"
  }

  // Animazione: le schermate sopra entrano da destra, le sezioni compaiono sfumando
  vista.classList.remove("entra-destra", "entra-sinistra");
  void vista.offsetWidth; // trucco: obbliga il browser a ripartire da capo con l'animazione
  vista.classList.add(radice ? "entra-sinistra" : "entra-destra");

  vistaAttuale = vista;
  window.scrollTo(0, 0);
}

// Torna alla sezione da cui ero partita (dopo "Salva", "Annulla", "Fatto"…),
// aggiornandola (es. in "Oggi" il numero dei capi dopo averne aggiunto uno)
function tornaAllaSezione() {
  apriSezione(vistaRadice.id); // (apriSezione è più sotto: in JavaScript le funzioni si possono usare prima)
}

// ---------- Tornare indietro: "‹ Sezione" in alto e swipe dal bordo sinistro ----------
// Per ogni schermata, il bottone in fondo che già la chiude (e libera la memoria delle foto).
// Tornare indietro = "premere" quel bottone, così non riscrivo lo stesso codice due volte.
const BOTTONE_CHIUDI = {
  "vista-scheda": "btn-annulla",
  "vista-look": "btn-chiudi-look",
};

function tornaIndietro() {
  const id = BOTTONE_CHIUDI[vistaAttuale.id]; // come dizionario.get(chiave) in Python
  if (id) el(id).click(); // .click() = simula un tocco sul bottone
}

el("btn-indietro").addEventListener("click", tornaIndietro);
// "Salva" in alto fa come il "Salva" in fondo: requestSubmit controlla anche i campi obbligatori
el("btn-salva-barra").addEventListener("click", () => form.requestSubmit());

// Swipe: tocco che parte dal bordo sinistro dello schermo e va verso destra, come nelle app Apple.
// La schermata segue il dito; se lo sposto abbastanza, torno indietro.
let swipe = null; // null (= None) se non sto facendo lo swipe, altrimenti {x, y, dx}

document.addEventListener("touchstart", (e) => {
  const t = e.touches[0]; // il primo dito
  const dalBordo = t.clientX < 25;                                // partito entro 25 px dal bordo
  const suUnCampo = e.target.closest("input, select, textarea");  // es. il cursore del freddo: non è uno swipe
  swipe = !RADICI.includes(vistaAttuale) && dalBordo && !suUnCampo ? { x: t.clientX, y: t.clientY, dx: 0 } : null;
}, { passive: true }); // passive: non blocco lo scorrimento normale della pagina

document.addEventListener("touchmove", (e) => {
  if (!swipe) return;
  const t = e.touches[0];
  swipe.dx = Math.max(0, t.clientX - swipe.x); // quanto mi sono spostata a destra (mai negativo)
  // Se il dito va più in verticale che in orizzontale, sto scorrendo la pagina: annullo lo swipe
  if (Math.abs(t.clientY - swipe.y) > 40 && swipe.dx < 30) {
    vistaAttuale.style.transform = "";
    swipe = null;
    return;
  }
  vistaAttuale.style.transform = `translateX(${swipe.dx}px)`; // la schermata segue il dito
}, { passive: true });

document.addEventListener("touchend", () => {
  if (!swipe) return;
  const vista = vistaAttuale;
  if (swipe.dx > 90) {
    vista.style.transform = "";
    tornaIndietro();
  } else {
    // Spostamento troppo corto: la schermata torna al suo posto con un'animazione
    vista.style.transition = "transform 0.2s ease";
    vista.style.transform = "";
    setTimeout(() => (vista.style.transition = ""), 200); // dopo 200 ms tolgo la transizione
  }
  swipe = null;
});

// Apre la scheda: vuota per un capo nuovo, compilata se gli passo un capo da modificare.
// "capo = null" è un parametro con valore di default, come in Python: def apri_scheda(capo=None)
function apriScheda(capo = null) {
  capoAperto = capo;
  form.reset(); // svuota tutti i campi

  if (capo) {
    // Copio i valori del capo nei campi del modulo.
    // capo[nome] ?? "" = "capo[nome], ma se manca usa una stringa vuota"
    for (const nome of CAMPI) {
      const campo = form.elements[nome];
      // Un valore scritto con "altro…" non è nel menu: lo aggiungo, altrimenti non si vedrebbe
      if (campo.tagName === "SELECT") assicuraOpzione(campo, capo[nome]);
      campo.value = capo[nome] ?? "";
    }
    // "Come lo metto?" si ricava da strato + comePorto (anche per i capi salvati prima di questo menu)
    form.elements.modo.value = CAPI_SOPRA.includes(capo.categoria) ? modoDi(capo) : "";
    // La casella di spunta non usa .value ma .checked (true/false).
    // Nei capi vecchi inLavatrice non esiste (undefined): !! lo trasforma in false
    form.elements.inLavatrice.checked = !!capo.inLavatrice;
    // Occasioni: spunto quelle del capo. I capi vecchi non le hanno: restano tutte spuntate.
    if (capo.occasioni) {
      for (const casella of caselleOccasioni()) casella.checked = capo.occasioni.includes(casella.value);
    }
  }
  fotoScelta = capo ? capo.foto : null; // "condizione ? a : b" = "a if condizione else b"
  el("info-ritaglio").hidden = true;    // la riga "Ho tolto lo sfondo" vale solo per una foto appena scelta
  mostraAnteprima(fotoScelta);
  // capo?.palette = "capo.palette, ma se capo è null dai undefined" (niente errore)
  paletteScelta = capo?.palette ?? [];
  coloreAutomatico = false;
  tipoAutomatico = false;
  manicheAutomatiche = false;
  modoAutomatico = false;
  el("tipo-trovato").hidden = true; // l'IA parte solo quando scelgo una foto nuova
  mostraColoriTrovati();
  // Capo senza colori, o analizzato con un metodo vecchio: li calcolo ora (senza cambiare il colore scelto)
  if (capo && capo.foto && capo.versionePalette !== VERSIONE_COLORE) trovaColori(capo.foto, false);
  aggiornaCalore();
  aggiornaCampiCategoria();
  aggiornaTonalita2();

  el("titolo-scheda").textContent = capo ? "Modifica capo" : "Nuovo capo";
  el("btn-elimina").hidden = !capo; // ! = not
  mostraVista(vistaScheda);
}

function mostraAnteprima(foto) {
  if (urlAnteprima) URL.revokeObjectURL(urlAnteprima);
  urlAnteprima = foto ? URL.createObjectURL(foto) : null;
  anteprima.src = urlAnteprima || "";
  anteprima.hidden = !foto;
  el("testo-foto").hidden = !!foto; // !!x = bool(x)
}

// Mostra o nasconde "Come lo metto?", maniche e calore in base alla categoria scelta.
// includes = "in" di Python:  categoria in CAPI_SOPRA
function aggiornaCampiCategoria() {
  const categoria = form.elements.categoria.value;
  el("campo-modo").hidden = !CAPI_SOPRA.includes(categoria);
  el("campo-maniche").hidden = !CON_MANICHE.includes(categoria);
  el("campo-calore").hidden = SENZA_CALORE.includes(categoria);
}

// Da chiamare quando la categoria cambia (a mano o dall'IA)
function dopoCambioCategoria() {
  // Se "Come lo metto?" è ancora vuoto, propongo quello tipico della categoria
  // (es. maglioni -> "da solo o sopra un altro capo", top -> "a pelle, da solo o sotto")
  const categoria = form.elements.categoria.value;
  // (anche se l'aveva proposto l'app per la categoria di prima, es. l'IA cambia "top" in "maglioni")
  if (CAPI_SOPRA.includes(categoria) && (!form.elements.modo.value || modoAutomatico)) {
    form.elements.modo.value = modoDi({ categoria });
    modoAutomatico = true;
  }
  aggiornaCampiCategoria();
}

form.elements.categoria.addEventListener("change", () => {
  tipoAutomatico = false; // l'ho scelta io: l'IA non la tocca più
  dopoCambioCategoria();
});
form.elements.maniche.addEventListener("change", () => (manicheAutomatiche = false));
form.elements.modo.addEventListener("change", () => (modoAutomatico = false)); // l'ho scelto io

// Il numero accanto allo slider del calore
function aggiornaCalore() {
  el("valore-calore").textContent = form.elements.calore.value;
}
form.elements.calore.addEventListener("input", aggiornaCalore);

// Rimpicciolisce la foto (al massimo LATO_FOTO pixel per lato) prima di salvarla.
// Le PNG restano PNG, così le foto scontornate con "Copia soggetto" non perdono la trasparenza.
async function ridimensionaFoto(file) {
  // 1. carico il file in un'immagine
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.src = url;
  await img.decode(); // aspetta che l'immagine sia caricata
  URL.revokeObjectURL(url);

  // 2. la disegno più piccola su un "canvas" (una tela su cui si può disegnare)
  const scala = Math.min(1, LATO_FOTO / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scala);
  canvas.height = Math.round(img.naturalHeight * scala);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);

  // 3. trasformo il disegno di nuovo in un file (JPEG qualità 85%, oppure PNG)
  const tipo = file.type === "image/png" ? "image/png" : "image/jpeg";
  return new Promise((resolve) => canvas.toBlob(resolve, tipo, 0.85));
}

// Quando scelgo una foto dalla fotocamera o dalla galleria
inputFoto.addEventListener("change", async () => {
  const file = inputFoto.files[0]; // il primo (e unico) file scelto
  if (!file) return;
  try {
    fotoScelta = await ridimensionaFoto(file);
    // Se la foto ha lo sfondo bianco (es. foto di un negozio), lo tolgo da solo (ritaglio.js).
    // Tengo la foto originale, nel caso il ritaglio venga male ("Rimetti lo sfondo").
    fotoOriginale = fotoScelta;
    const ritagliata = await togliSfondo(fotoScelta); // null se non c'è uno sfondo bianco uniforme
    if (ritagliata) fotoScelta = ritagliata;
    el("info-ritaglio").hidden = !ritagliata;
    mostraAnteprima(fotoScelta);
    trovaTipo(fotoScelta); // senza await: l'IA lavora mentre si calcolano i colori
    await trovaColori(fotoScelta, true); // true = proponi anche il nome del colore nel menu
  } catch (errore) {
    console.error(errore);
    alert("Non riesco a leggere questa foto. Prova con un'altra.");
  }
});

// "Rimetti lo sfondo": torno alla foto originale e rifaccio i colori (lo sfondo ora conta come prima)
el("btn-rimetti-sfondo").addEventListener("click", async () => {
  fotoScelta = fotoOriginale;
  el("info-ritaglio").hidden = true;
  mostraAnteprima(fotoScelta);
  await trovaColori(fotoScelta, true);
});

// Analizza la foto con k-means (colore.js) e mostra i colori trovati.
// Se "proponi" è true e il menu Colore è vuoto (o l'aveva riempito l'app), ci mette il colore principale.
async function trovaColori(foto, proponi) {
  try {
    paletteScelta = await analizzaColori(foto);
  } catch (errore) {
    console.error(errore);
    paletteScelta = [];
  }
  mostraColoriTrovati();

  const menu = form.elements.colore;
  if (proponi && paletteScelta.length > 0 && (!menu.value || coloreAutomatico)) {
    scegliColore(paletteScelta[0]);
    // Secondo colore: il secondo della palette, se è abbastanza presente (altrimenti nessuno).
    // paletteScelta[1]?.quota = "la quota del secondo, ma undefined se non c'è" (niente errore)
    const secondo = paletteScelta[1];
    const ceSecondo = secondo?.quota >= QUOTA_SECONDO_COLORE;
    form.elements.colore2.value = ceSecondo ? secondo.nome : "";
    form.elements.tonalita2.value = ceSecondo ? secondo.tono || "" : ""; // anche la sua tonalità
    coloreAutomatico = true;
    aggiornaTonalita2();
  }
}

// ---------- Fase 8: l'IA riconosce categoria e maniche (tipo.js) ----------
// Le proposte con probabilità sotto il 5% non le mostro
const PROB_MINIMA = 0.05;

async function trovaTipo(foto) {
  el("tipo-trovato").hidden = false;
  el("pillole-categoria").innerHTML = "";
  el("pillole-maniche").innerHTML = "";
  el("stato-tipo").textContent = modelloTipoPronto
    ? "🤖 Guardo la foto…"
    : "🤖 Preparo l'IA (la prima volta scarica circa 50 MB)…";

  let risultato;
  try {
    risultato = await riconosciTipo(foto);
  } catch (errore) {
    console.error(errore);
    el("stato-tipo").textContent = "🤖 Non riesco a riconoscere il capo (la prima volta serve internet).";
    return;
  }
  // Mentre l'IA pensava, ho cambiato foto o chiuso la scheda? Allora questo risultato è vecchio.
  if (foto !== fotoScelta) return;
  el("stato-tipo").textContent = "🤖 Sembra:";

  // Categoria: propongo la più probabile, se il menu è vuoto o l'aveva riempito l'IA
  const categorie = risultato.categorie.filter((c) => c.prob >= PROB_MINIMA).slice(0, 3); // [:3]
  if (!form.elements.categoria.value || tipoAutomatico) {
    form.elements.categoria.value = categorie[0].nome;
    tipoAutomatico = true;
    dopoCambioCategoria();
  }
  disegnaPillole(el("pillole-categoria"), categorie, "", (c) => {
    form.elements.categoria.value = c.nome;
    tipoAutomatico = false;
    dopoCambioCategoria();
    mostraPilloleManiche(risultato.maniche); // le maniche contano solo per alcune categorie
  });
  mostraPilloleManiche(risultato.maniche);
}

// Le maniche le propongo solo se la categoria scelta le ha (maglie, vestiti…)
function mostraPilloleManiche(maniche) {
  const contenitore = el("pillole-maniche");
  contenitore.innerHTML = "";
  if (!CON_MANICHE.includes(form.elements.categoria.value)) return;
  const proposte = maniche.filter((m) => m.prob >= PROB_MINIMA).slice(0, 2);
  if (!form.elements.maniche.value || manicheAutomatiche) {
    form.elements.maniche.value = proposte[0].nome;
    manicheAutomatiche = true;
  }
  disegnaPillole(contenitore, proposte, "maniche ", (m) => {
    form.elements.maniche.value = m.nome;
    manicheAutomatiche = false;
  });
}

// Una "pillola" per ogni proposta, es. "felpe 72%"; il tocco chiama alClic(proposta)
function disegnaPillole(contenitore, proposte, prefisso, alClic) {
  for (const p of proposte) {
    const bottone = document.createElement("button");
    bottone.type = "button";
    bottone.className = "colore-trovato"; // stesso aspetto delle pillole dei colori
    bottone.textContent = `${prefisso}${p.nome} ${Math.round(p.prob * 100)}%`;
    bottone.addEventListener("click", () => alClic(p));
    contenitore.append(bottone);
  }
}

// La tonalità del secondo colore si vede solo se c'è un secondo colore
function aggiornaTonalita2() {
  const vuoto = !form.elements.colore2.value || form.elements.colore2.value === ALTRO;
  el("campo-tonalita2").hidden = vuoto;
  if (vuoto) form.elements.tonalita2.value = "";
}

// Mette nei menu Colore e Tonalità un colore trovato, es. {nome: "marrone", tono: "scuro"}
function scegliColore(c) {
  form.elements.colore.value = c.nome;
  form.elements.tonalita.value = c.tono || ""; // nero e bianco non hanno tonalità
}

// Testo di un colore trovato: "marrone scuro", ma solo "marrone" se è medio
function testoColore(c) {
  return c.tono && c.tono !== "medio" ? `${c.nome} ${c.tono}` : c.nome;
}

// Disegna un pallino per ogni colore trovato, con nome e percentuale
function mostraColoriTrovati() {
  const contenitore = el("pallini-colori");
  contenitore.innerHTML = "";
  el("colori-trovati").hidden = paletteScelta.length === 0;

  for (const c of paletteScelta) {
    const bottone = document.createElement("button");
    bottone.type = "button";
    bottone.className = "colore-trovato";
    const pallino = document.createElement("i");
    pallino.className = "pallino";
    pallino.style.background = c.hex;
    bottone.append(pallino, `${testoColore(c)} ${c.quota}%`);
    // Tocco sul pallino = scelgo io quel colore
    bottone.addEventListener("click", () => {
      scegliColore(c);
      coloreAutomatico = false;
    });
    contenitore.append(bottone);
  }
}

// Se cambio colore o tonalità a mano dal menu, l'app non li sovrascrive più
form.elements.colore.addEventListener("change", () => (coloreAutomatico = false));
form.elements.tonalita.addEventListener("change", () => (coloreAutomatico = false));
form.elements.colore2.addEventListener("change", () => {
  coloreAutomatico = false;
  aggiornaTonalita2();
});
form.elements.tonalita2.addEventListener("change", () => (coloreAutomatico = false));

// Salvataggio: "submit" succede quando premo il bottone "Salva" del modulo
form.addEventListener("submit", async (evento) => {
  evento.preventDefault(); // senza questo il browser ricaricherebbe la pagina

  if (!fotoScelta) {
    alert("Aggiungi una foto del capo.");
    return;
  }

  // Costruisco il capo: { chiave: valore } è come un dizionario Python
  const capo = { foto: fotoScelta };
  for (const nome of CAMPI) capo[nome] = form.elements[nome].value.trim();
  capo.calore = Number(capo.calore); // dallo slider arriva il testo "3": lo trasformo in numero, come int("3")
  capo.inLavatrice = form.elements.inLavatrice.checked;
  // Le occasioni spuntate: [c.value for c in caselle if c.checked]
  capo.occasioni = caselleOccasioni().filter((c) => c.checked).map((c) => c.value);
  if (capo.occasioni.length === 0) {
    alert("Spunta almeno un'occasione in \"Quando lo metto\".");
    return;
  }
  capo.palette = paletteScelta;
  capo.versionePalette = VERSIONE_COLORE;
  // Strato e regola: per i capi di sopra dal menu "Come lo metto?"
  // ([a, b] = funzione() spacchetta come una tupla Python: a, b = funzione());
  // per gli altri (vestiti, giacche, cappotti, maglie intime…) lo strato tipico della categoria
  if (CAPI_SOPRA.includes(capo.categoria)) {
    [capo.strato, capo.comePorto] = daModo(form.elements.modo.value || modoDi(capo));
  } else {
    capo.strato = STRATO_DI_SOLITO[capo.categoria] || "";
    capo.comePorto = "";
  }
  // I campi nascosti non contano: niente maniche, e calore 0 (una borsa non scalda)
  if (el("campo-maniche").hidden) capo.maniche = "";
  if (el("campo-calore").hidden) capo.calore = 0;

  if (capoAperto) {
    capo.id = capoAperto.id;           // stesso id = sovrascrivo il capo esistente
    capo.aggiunto = capoAperto.aggiunto;
  } else {
    capo.aggiunto = new Date().toISOString(); // data di inserimento, es. "2026-12-07T10:30:00Z"
  }

  await salvaCapo(capo);
  await mostraArmadio();
  tornaAllaSezione();
});

el("btn-annulla").addEventListener("click", tornaAllaSezione);

el("btn-elimina").addEventListener("click", async () => {
  // confirm mostra una finestra con OK / Annulla e restituisce true / false
  if (!confirm("Eliminare questo capo? Non si può annullare.")) return;
  await eliminaCapo(capoAperto.id);
  await mostraArmadio();
  tornaAllaSezione();
});

el("btn-aggiungi").addEventListener("click", () => apriScheda());

// ---------- 7. Prova un look (Fase 5) ----------
// Scelgo io i capi toccandoli; valutaLook (in stile.js) calcola il punteggio.

let capiLook = [];      // tutti i capi dell'armadio, letti quando apro la schermata
let sceltiLook = new Set(); // gli id dei capi scelti (Set = set() di Python)
let urlLook = [];       // indirizzi temporanei delle foto, da liberare come in mostraArmadio
const urlManichinoLook = []; // quelli delle foto sul manichino (cambiano a ogni tocco)

// Apre "Prova un look a mano" (dalla sezione Oggi o dalla sezione Look)
async function apriProvaLook() {
  capiLook = await tuttiICapi();
  capiLook.sort((a, b) => CATEGORIE.indexOf(a.categoria) - CATEGORIE.indexOf(b.categoria)); // in ordine di categoria
  sceltiLook = new Set();
  el("input-freddo").value = freddoDiOggi(); // freddo proposto in base al mese
  disegnaSceltaCapi();
  aggiornaPunteggio();
  mostraVista(vistaLook);
}
el("btn-prova-look").addEventListener("click", apriProvaLook);

// Libera gli indirizzi temporanei delle foto di una lista e la svuota (lista.length = 0 = lista.clear())
function liberaUrl(lista) {
  lista.forEach((u) => URL.revokeObjectURL(u));
  lista.length = 0;
}

// Indirizzo temporaneo della foto di un capo, ricordato in "lista" per poterlo liberare dopo
function urlFoto(capo, lista) {
  if (!capo.foto) return "";
  const url = URL.createObjectURL(capo.foto);
  lista.push(url);
  return url;
}

// Disegna una griglia di capi da toccare (la usano "Prova un look" e "Hai già in mente un capo?").
//  scelti: Set degli id scelti (il tocco lo modifica)
//  urls: lista dove ricordare gli indirizzi delle foto
//  dopoIlTocco: funzione da chiamare dopo ogni tocco
function disegnaScelta(griglia, capi, scelti, urls, dopoIlTocco) {
  griglia.innerHTML = "";
  for (const capo of capi) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "capo apri";
    // classList.toggle(nome, condizione): mette la classe se la condizione è vera, la toglie se è falsa
    card.classList.toggle("scelto", scelti.has(capo.id));
    const img = document.createElement("img");
    img.src = urlFoto(capo, urls);
    img.alt = capo.categoria;
    card.append(img, testoCard(capo));

    // Tocco = aggiungo o tolgo il capo
    card.addEventListener("click", () => {
      if (scelti.has(capo.id)) scelti.delete(capo.id); // has = "in" di Python
      else scelti.add(capo.id);
      card.classList.toggle("scelto", scelti.has(capo.id));
      dopoIlTocco();
    });
    griglia.append(card);
  }
}

// La griglia dei capi da toccare per "Prova un look"
function disegnaSceltaCapi() {
  liberaUrl(urlLook);
  disegnaScelta(el("scelta-capi"), capiLook, sceltiLook, urlLook, aggiornaPunteggio);
}

// Ricalcola il punteggio e lo mostra
function aggiornaPunteggio() {
  const freddo = Number(el("input-freddo").value);
  el("valore-freddo").textContent = freddo;
  const box = el("risultato-look");
  const scelti = capiLook.filter((c) => sceltiLook.has(c.id));
  liberaUrl(urlManichinoLook); // il manichino lo ridisegno da capo: le foto vecchie non servono più

  if (scelti.length === 0) {
    box.innerHTML = "<p class='aiuto'>Nessun capo scelto.</p>";
    return;
  }

  const esito = valutaLook(scelti, { freddo, occasione: el("input-occasione").value });

  // Costruisco l'HTML del risultato come testo. Per sicurezza i testi passano da "pulisci",
  // che impedisce a una nota o a un colore scritto a mano di diventare codice HTML.
  let html = `<div class="punteggio">${esito.punteggio}%</div>`;
  html += htmlRegole(esito.regole);
  for (const c of esito.consigli) html += `<p class="consiglio">💡 ${pulisci(c)}</p>`;
  for (const a of esito.avvisi) html += `<p class="avviso">🧺 ${pulisci(a)}</p>`;
  box.innerHTML = html;
  // Il manichino con i capi scelti, sotto al punteggio (after = "mettilo subito dopo questo elemento")
  box.querySelector(".punteggio").after(creaManichino(scelti, urlManichinoLook));
}

// L'elenco delle regole con voto e motivi, come HTML (lo uso anche per i look proposti)
function htmlRegole(regole) {
  let html = "<ul class='regole'>";
  for (const r of regole) {
    html += `<li><b>${r.nome}: ${r.voto}/100</b> — ${r.motivi.map(pulisci).join("; ")}</li>`;
  }
  return html + "</ul>";
}

// Trasforma i caratteri speciali dell'HTML (< > &) in testo innocuo, come html.escape() di Python
function pulisci(testo) {
  const div = document.createElement("div");
  div.textContent = testo;
  return div.innerHTML;
}

// "input" = mentre muovo lo slider; "change" = quando cambio la scelta del menu
el("input-freddo").addEventListener("input", aggiornaPunteggio);
el("input-occasione").addEventListener("change", aggiornaPunteggio);

el("btn-svuota-look").addEventListener("click", () => {
  sceltiLook = new Set();
  disegnaSceltaCapi(); // ridisegno, così spariscono i bordi dei capi scelti
  aggiornaPunteggio();
});
el("btn-chiudi-look").addEventListener("click", () => {
  liberaUrl(urlLook);
  liberaUrl(urlManichinoLook);
  tornaAllaSezione();
});

// ---------- 7b. Proponimi dei look (Fase 6) ----------
// Rispondo alle domande; generaLook (in generatore.js) costruisce i look e li ordina per punteggio.

let capiGenera = [];         // tutti i capi, letti quando apro la schermata
let fissiGenera = new Set(); // id dei capi "che ho in mente" (vanno messi per forza)
let propostiGenera = [];     // liste di id dei look già proposti, così "Altri look" non li ripete
const urlFissi = [];         // indirizzi delle foto, da liberare come in mostraArmadio
const urlRisultati = [];
const urlPreferiti = [];

// Menu delle domande. Object.keys(d) = list(d.keys()) di Python
riempiSelect(el("gen-umore"), Object.keys(UMORI));
riempiSelect(el("gen-occasione"), OCCASIONI);
riempiSelect(el("gen-copertura"), Object.keys(COPERTURE));
riempiSelect(el("gen-strati"), Object.keys(STRATI_SOPRA));

let lookIniziato = false; // false finché non apro la sezione Look la prima volta

// Ricomincia da capo: rilegge i capi, rimette le risposte di partenza e torna alla prima domanda
async function iniziaLook() {
  capiGenera = await tuttiICapi();
  capiGenera.sort((a, b) => CATEGORIE.indexOf(a.categoria) - CATEGORIE.indexOf(b.categoria));
  fissiGenera = new Set();
  for (const id of ["gen-umore", "gen-occasione", "gen-copertura", "gen-strati"]) {
    el(id).selectedIndex = 0; // la prima risposta di ogni menu ("come sempre", "tutti i giorni"…)
  }
  el("gen-freddo").value = freddoDiOggi(); // freddo proposto in base al mese
  aggiornaFreddoGenera();
  el("gen-frase").value = "";
  el("gen-capito").hidden = true;
  el("btn-proponi-subito").hidden = true;
  liberaUrl(urlFissi);
  disegnaScelta(el("gen-scelta-fissi"), capiGenera, fissiGenera, urlFissi, aggiornaQuantiFissi);
  aggiornaQuantiFissi();
  svuotaRisultati();
  el("wizard").hidden = false;
  el("sezione-risultati").hidden = true;
  vaiAlPasso(0);
  lookIniziato = true;
}

// ---------- Le domande, una alla volta ----------
// Ogni "passo" è una domanda. tipo = quale parte della pagina mostrare:
//   racconto (scrivo la giornata), scelta (bottoni da un menu), freddo (cursore), fissi (capi in mente)
const PASSI = [
  { tipo: "racconto", domanda: "Raccontami la tua giornata", nota: "Facoltativo: scrivi come va oggi e compilo io le risposte." },
  { tipo: "scelta", domanda: "Come ti senti oggi?", menu: "gen-umore" },
  { tipo: "scelta", domanda: "Per quale occasione?", menu: "gen-occasione" },
  { tipo: "scelta", domanda: "Quanto vuoi essere coperta?", menu: "gen-copertura" },
  { tipo: "scelta", domanda: "Vuoi più strati sopra?", menu: "gen-strati", nota: "La giacca va sempre bene." },
  { tipo: "freddo", domanda: "Quanto freddo senti oggi?", nota: "Te l'ho proposto in base al mese: spostalo se serve." },
  { tipo: "fissi", domanda: "Hai già in mente un capo?" },
];
let passo = 0; // il numero della domanda che si vede (0 = la prima)

function vaiAlPasso(numero) {
  passo = numero;
  const p = PASSI[passo];
  el("wiz-numero").textContent = `${passo + 1} di ${PASSI.length}`;
  el("wiz-progresso").style.width = `${((passo + 1) / PASSI.length) * 100}%`; // barra di avanzamento
  el("wiz-indietro").hidden = passo === 0;
  el("wiz-domanda").textContent = p.domanda;
  el("wiz-nota").textContent = p.nota || ""; // || "" = se non c'è la nota, testo vuoto
  el("wiz-nota").hidden = !p.nota;
  // Mostro solo la parte di pagina di questo tipo di domanda
  el("wiz-racconto").hidden = p.tipo !== "racconto";
  el("wiz-scelte").hidden = p.tipo !== "scelta";
  el("wiz-freddo").hidden = p.tipo !== "freddo";
  el("wiz-fissi").hidden = p.tipo !== "fissi";
  if (p.tipo === "scelta") disegnaScelte(el(p.menu));
  // Piccola animazione: la domanda nuova entra da destra
  const corpo = el("wiz-corpo");
  corpo.classList.remove("entra-destra");
  void corpo.offsetWidth;
  corpo.classList.add("entra-destra");
  window.scrollTo(0, 0);
}

// Un bottone grande per ogni risposta del menu; quella già scelta è evidenziata.
// Toccandone uno, la risposta va nel menu (nascosto) e passo alla domanda dopo.
function disegnaScelte(menu) {
  const box = el("wiz-scelte");
  box.innerHTML = "";
  for (const opzione of menu.options) { // le <option> del menu, come una lista
    const b = document.createElement("button");
    b.type = "button";
    b.className = "scelta";
    if (opzione.value === menu.value) b.classList.add("scelta-attiva");
    b.textContent = opzione.text;
    b.addEventListener("click", () => {
      menu.value = opzione.value;
      vaiAlPasso(passo + 1);
    });
    box.append(b);
  }
}

el("wiz-indietro").addEventListener("click", () => vaiAlPasso(passo - 1));
el("btn-wiz-salta").addEventListener("click", () => vaiAlPasso(1));
el("btn-wiz-freddo").addEventListener("click", () => vaiAlPasso(passo + 1));

// Una parola per ogni livello di freddo, sotto il numero (indice 0 non usato: il cursore va da 1 a 10)
const PAROLE_FREDDO = ["", "caldissimo", "molto caldo", "caldo", "tiepido", "fresco",
  "un po' freddo", "freddo", "molto freddo", "gelido", "gelo!"];
function aggiornaFreddoGenera() {
  const f = Number(el("gen-freddo").value);
  el("gen-valore-freddo").textContent = f;
  el("gen-parola-freddo").textContent = PAROLE_FREDDO[f];
}
el("gen-freddo").addEventListener("input", aggiornaFreddoGenera);

// Fine delle domande: nascondo le domande e mostro i look
function mostraRisultati() {
  const c = contestoGenera();
  el("riepilogo-risposte").textContent = [c.umore, c.occasione, `freddo ${c.freddo}/10`].join(" · ");
  el("wizard").hidden = true;
  el("sezione-risultati").hidden = false;
  svuotaRisultati();
  proponiLook();
  mostraRiassuntoGusti();
  window.scrollTo(0, 0);
}

// "Cambia risposte": torno alla prima domanda vera, con le risposte di prima già evidenziate
el("btn-cambia-risposte").addEventListener("click", () => {
  el("sezione-risultati").hidden = true;
  el("wizard").hidden = false;
  vaiAlPasso(1);
});
el("btn-ricomincia").addEventListener("click", iniziaLook);
el("btn-proponi-subito").addEventListener("click", mostraRisultati);

// ---------- Fase 9: "Raccontami la tua giornata" (frasi.js) ----------
// Il modello sul freddo dà una fascia: la trasformo nel valore dello slider (1–10)
const FREDDO_DA_FASCIA = { caldo: 2, tiepido: 4, fresco: 6, gelo: 9 };
// Sotto questa probabilità l'IA non è abbastanza sicura: il menu resta com'è
const PROB_FRASE = 0.4;

el("btn-capisci").addEventListener("click", async () => {
  const testo = el("gen-frase").value.trim();
  const capito = el("gen-capito");
  capito.hidden = false;
  if (!testo) {
    capito.textContent = "Scrivi prima qualcosa sulla tua giornata.";
    return;
  }
  let risposte;
  try {
    risposte = await capisciFrase(testo);
  } catch (errore) {
    console.error(errore);
    capito.textContent = "Non riesco a caricare l'IA delle frasi.";
    return;
  }
  const fatto = []; // cosa ho cambiato, per spiegarlo
  // Per ogni domanda: se l'IA è abbastanza sicura e la frase ne parla, cambio il menu
  const applica = (domanda, menu, etichetta) => {
    const r = risposte[domanda];
    if (r.classe === "nessuna" || r.prob < PROB_FRASE) return;
    menu.value = r.classe;
    fatto.push(`${etichetta}: ${r.classe} (${Math.round(r.prob * 100)}%)`);
  };
  applica("occasione", el("gen-occasione"), "occasione");
  applica("umore", el("gen-umore"), "umore");
  applica("copertura", el("gen-copertura"), "copertura");
  const f = risposte.freddo;
  if (f.classe !== "nessuna" && f.prob >= PROB_FRASE) {
    el("gen-freddo").value = FREDDO_DA_FASCIA[f.classe];
    aggiornaFreddoGenera();
    fatto.push(`freddo: ${f.classe} → ${FREDDO_DA_FASCIA[f.classe]}/10 (${Math.round(f.prob * 100)}%)`);
  }
  capito.textContent = fatto.length
    ? "🧠 Ho capito → " + fatto.join(" · ") + ". Puoi vedere subito i look, o controllare le risposte una per una."
    : "🧠 Non ho capito niente di utile: rispondi tu alle domande.";
  el("btn-proponi-subito").hidden = fatto.length === 0;
  el("btn-wiz-salta").textContent = fatto.length ? "Controlla le risposte →" : "Rispondo io alle domande →";
});

// Accanto a "Hai già in mente un capo?" scrivo quanti ne ho scelti
function aggiornaQuantiFissi() {
  const n = fissiGenera.size; // size = len() di un Set
  el("gen-quanti-fissi").textContent = n ? `${n} ${n === 1 ? "scelto" : "scelti"}.` : "";
}

// Le risposte alle domande, nel formato che vuole valutaLook
function contestoGenera() {
  return {
    freddo: Number(el("gen-freddo").value),
    occasione: el("gen-occasione").value,
    umore: el("gen-umore").value,
    copertura: el("gen-copertura").value,
    // dal testo scelto nel menu a true/false, come STRATI_SOPRA[testo] in Python
    strati: STRATI_SOPRA[el("gen-strati").value],
  };
}

function svuotaRisultati() {
  liberaUrl(urlRisultati);
  propostiGenera = [];
  el("gen-risultati").innerHTML = "";
  el("btn-altri-look").hidden = true;
}

// Chiede altri look al generatore e li aggiunge sotto quelli già mostrati
function proponiLook() {
  const box = el("gen-risultati");
  if (capiGenera.length === 0) {
    box.append(paragrafo("aiuto", "L'armadio è vuoto: aggiungi prima qualche capo."));
    return;
  }
  const contesto = contestoGenera();
  const nuovi = generaLook(capiGenera, contesto, propostiGenera, fissiGenera);
  if (nuovi.length === 0) {
    box.append(paragrafo("aiuto", "Non trovo altri look abbastanza diversi da quelli già proposti."));
    el("btn-altri-look").hidden = true;
    return;
  }
  for (const look of nuovi) {
    propostiGenera.push(look.capi.map((c) => c.id));
    box.append(cardLook({ capi: look.capi, esito: look.esito, contesto, urls: urlRisultati }));
  }
  el("btn-altri-look").hidden = false;
}

// "Proponi i look" (ultima domanda) mostra i look; "Altri look" aggiunge senza togliere quelli già visti
el("btn-proponi").addEventListener("click", mostraRisultati);
el("btn-altri-look").addEventListener("click", proponiLook);

// Un paragrafo <p class="..."> con del testo (textContent: il testo resta testo, mai codice HTML)
function paragrafo(classe, testo) {
  const p = document.createElement("p");
  p.className = classe;
  p.textContent = testo;
  return p;
}

// La card di un look: punteggio, stella dei preferiti, manichino, foto dei capi, consigli, avvisi e "perché".
// Riceve un oggetto con i parametri, come una funzione Python chiamata con parametri per nome:
//   cardLook({capi, esito, contesto, urls, sottotitolo, ids})
// ids = gli id da salvare nei preferiti (di solito quelli dei capi; per i preferiti, quelli salvati)
function cardLook({ capi, esito, contesto, urls, sottotitolo = "", ids = capi.map((c) => c.id) }) {
  const card = document.createElement("article");
  card.className = "look";

  // Riga in alto: punteggio (+ sottotitolo) e stella
  const testa = document.createElement("div");
  testa.className = "look-testa";
  const punti = document.createElement("span");
  punti.className = "punteggio";
  punti.textContent = `${esito.punteggio}%`;
  testa.append(punti);
  if (sottotitolo) testa.append(paragrafo("aiuto", sottotitolo));
  const stella = document.createElement("button");
  stella.type = "button";
  stella.className = "stella";
  stella.dataset.chiave = chiaveLook(ids); // dataset = attributo data-chiave="3-7-12" dell'elemento
  stella.addEventListener("click", () => {
    cambiaPreferito(ids, contesto);
    mostraPreferiti();
  });
  testa.append(stella);

  // Il look indossato dal manichino (Fase 7)
  const manichino = creaManichino(capi, urls);

  // Sotto, le foto dei capi una accanto all'altra (utili per le foto con lo sfondo)
  const foto = document.createElement("div");
  foto.className = "look-foto";
  for (const capo of capi) {
    const img = document.createElement("img");
    img.src = urlFoto(capo, urls);
    img.alt = nomeCapo(capo);
    if (capo.inLavatrice) img.className = "sporco";
    foto.append(img);
  }
  card.append(testa, manichino, foto);

  for (const c of esito.consigli) card.append(paragrafo("consiglio", "💡 " + c));
  for (const a of esito.avvisi) card.append(paragrafo("avviso", "🧺 " + a));

  // Fase 10: i miei voti, da cui l'app impara (gusti.js)
  card.append(rigaVoti(capi, esito, contesto));

  // Il "perché" del punteggio, chiuso di partenza
  const dettagli = document.createElement("details");
  dettagli.innerHTML = "<summary>Perché questo punteggio</summary>" + htmlRegole(esito.regole);
  card.append(dettagli);

  aggiornaStella(stella);
  return card;
}

// ---------- Fase 10: voti 👍/👎 e "avevo freddo / giusto / caldo" (gusti.js) ----------
// Una riga di bottoni; dopo il tocco i bottoni di quel gruppo si spengono (un voto per look)
function gruppoBottoni(scelte, alTocco) {
  const gruppo = document.createElement("span");
  gruppo.className = "gruppo-voti";
  for (const [testo, valore, aiuto] of scelte) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "voto";
    b.textContent = testo;
    b.title = aiuto;
    b.setAttribute("aria-label", aiuto);
    b.addEventListener("click", () => {
      alTocco(valore);
      gruppo.querySelectorAll("button").forEach((x) => (x.disabled = true));
      b.classList.add("scelto");
      mostraRiassuntoGusti();
    });
    gruppo.append(b);
  }
  return gruppo;
}

function rigaVoti(capi, esito, contesto) {
  const riga = document.createElement("div");
  riga.className = "voti";
  // Il calore del look lo prendo dalla regola "Calore" (find = il primo elemento che rispetta la condizione)
  const calore = esito.regole.find((r) => r.nome === "Calore")?.totale ?? 0;
  riga.append(
    "Ti piace? ",
    gruppoBottoni([["👍", true, "Mi piace"], ["👎", false, "Non mi piace"]], (piace) => imparaGusto(capi, piace)),
    document.createElement("br"),
    "L'ho messo: ",
    gruppoBottoni(
      [["🥶", "freddo", "Avevo freddo"], ["👌", "giusto", "Era giusto"], ["🥵", "caldo", "Avevo caldo"]],
      (sensazione) => imparaFreddo(calore, contesto.freddo, sensazione)
    )
  );
  return riga;
}

// Il riquadro "Cosa ho imparato" in fondo alla schermata dei look
function mostraRiassuntoGusti() {
  const box = el("riassunto-gusti");
  box.innerHTML = "";
  for (const riga of riassuntoGusti()) box.append(paragrafo("", riga));
}

el("btn-dimentica-gusti").addEventListener("click", () => {
  if (!confirm("Dimentico tutto quello che ho imparato sui tuoi gusti e sul tuo freddo?")) return;
  impostaGusti(null);
  mostraRiassuntoGusti();
});

// ---------- Look preferiti ----------
// Li salvo in localStorage: un piccolo "dizionario" del browser che resta sul telefono.
// Contiene solo testo, quindi la lista diventa JSON (come json.dumps / json.loads di Python).
// Ogni preferito è { ids: [3, 7, 12], contesto: {freddo, occasione, …}, data }.
// Salvo solo gli id dei capi, non le foto: le foto restano nel database.
const CHIAVE_PREFERITI = "armadio-preferiti";

function leggiPreferiti() {
  return JSON.parse(localStorage.getItem(CHIAVE_PREFERITI) || "[]");
}
function scriviPreferiti(lista) {
  localStorage.setItem(CHIAVE_PREFERITI, JSON.stringify(lista));
}

// Se il look è tra i preferiti lo tolgo, altrimenti lo aggiungo
function cambiaPreferito(ids, contesto) {
  const chiave = chiaveLook(ids);
  const preferiti = leggiPreferiti();
  const posizione = preferiti.findIndex((p) => chiaveLook(p.ids) === chiave); // -1 se non c'è
  if (posizione >= 0) preferiti.splice(posizione, 1); // splice(i, 1) = del lista[i]
  else preferiti.push({ ids, contesto, data: new Date().toISOString() });
  scriviPreferiti(preferiti);
}

// ★ piena se il look è tra i preferiti, ☆ vuota se no
function aggiornaStella(stella) {
  const chiavi = leggiPreferiti().map((p) => chiaveLook(p.ids));
  const preferito = chiavi.includes(stella.dataset.chiave);
  stella.textContent = preferito ? "★" : "☆";
  stella.setAttribute("aria-label", preferito ? "Togli dai preferiti" : "Aggiungi ai preferiti");
}

// Ridisegna la sezione Preferiti (e aggiorna le stelle dei look proposti)
async function mostraPreferiti() {
  const tutti = await tuttiICapi(); // rileggo i capi: magari ne ho aggiunti o eliminati
  liberaUrl(urlPreferiti);
  const box = el("lista-preferiti");
  box.innerHTML = "";
  const preferiti = leggiPreferiti();
  if (preferiti.length === 0) {
    box.append(paragrafo("aiuto centrato", "Ancora nessun look preferito: nella sezione Look tocca ☆ su un look per salvarlo qui."));
  }
  // [...lista].reverse() = lista[::-1]: i più recenti in alto
  for (const p of [...preferiti].reverse()) {
    // I capi del look (un capo eliminato dall'armadio non si trova più: lo salto)
    const capi = p.ids.map((id) => tutti.find((c) => c.id === id)).filter(Boolean);
    // Il punteggio lo ricalcolo con le risposte di quando l'ho salvato
    const esito = valutaLook(capi, p.contesto);
    let sottotitolo = `${p.contesto.occasione}, freddo ${p.contesto.freddo}`;
    if (capi.length < p.ids.length) sottotitolo += " · alcuni capi non ci sono più";
    box.append(cardLook({ capi, esito, contesto: p.contesto, urls: urlPreferiti, sottotitolo, ids: p.ids }));
  }
  // Le stelle dei look proposti: un look appena tolto dai preferiti torna ☆
  document.querySelectorAll("#gen-risultati .stella").forEach(aggiornaStella);
}

// ---------- Sezione "Oggi" e barra delle sezioni in basso ----------

// Saluto in base all'ora, data di oggi e un piccolo riepilogo dell'armadio
async function aggiornaOggi() {
  const ora = new Date().getHours(); // 0–23
  const saluto = ora < 13 ? "Buongiorno" : ora < 18 ? "Buon pomeriggio" : "Buonasera";
  vistaOggi.querySelector(".titolo-vista").textContent = saluto;
  if (vistaAttuale === vistaOggi) el("titolo-barra").textContent = saluto;
  // toLocaleDateString scrive la data in italiano, es. "lunedì 7 dicembre"
  el("oggi-data").textContent = new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
  const capi = await tuttiICapi();
  const sporchi = capi.filter((c) => c.inLavatrice).length;
  let info = capi.length === 1 ? "Nel tuo armadio c'è 1 capo." : `Nel tuo armadio ci sono ${capi.length} capi.`;
  if (sporchi) info += ` 🧺 ${sporchi} in lavatrice.`;
  el("oggi-info").textContent = info;
}

// Apre una sezione della barra in basso
async function apriSezione(id) {
  if (id === "vista-oggi") await aggiornaOggi();
  if (id === "vista-genera" && !lookIniziato) await iniziaLook(); // la prima volta parto dalle domande
  if (id === "vista-preferiti") await mostraPreferiti();
  mostraVista(el(id));
}
for (const b of document.querySelectorAll(".scheda")) {
  b.addEventListener("click", () => apriSezione(b.dataset.vista));
}

// I tre bottoni grandi di "Oggi"
el("btn-oggi-outfit").addEventListener("click", async () => {
  await iniziaLook(); // sempre dalla prima domanda
  mostraVista(vistaGenera);
});
el("btn-oggi-capo").addEventListener("click", () => apriScheda());
el("btn-oggi-prova").addEventListener("click", apriProvaLook);

// ---------- 8. Backup ----------
// Il backup è un file JSON con tutti i capi. Le foto dentro un JSON devono diventare testo:
// uso il formato "data URL" (data:image/jpeg;base64,....), cioè la foto scritta in base64.

// Foto (Blob) -> testo base64
function fotoInTesto(blob) {
  return new Promise((resolve, reject) => {
    const lettore = new FileReader();
    lettore.onload = () => resolve(lettore.result);
    lettore.onerror = () => reject(lettore.error);
    lettore.readAsDataURL(blob);
  });
}

// Testo base64 -> foto (Blob)
async function testoInFoto(testo) {
  const risposta = await fetch(testo);
  return risposta.blob();
}

el("btn-esporta").addEventListener("click", async () => {
  const capi = await tuttiICapi();
  if (capi.length === 0) {
    alert("L'armadio è vuoto: non c'è niente da esportare.");
    return;
  }

  const capiTesto = [];
  for (const capo of capi) {
    // { ...capo, foto: x } = copia del capo con la foto sostituita.
    // In Python: {**capo, "foto": x}
    capiTesto.push({ ...capo, foto: capo.foto ? await fotoInTesto(capo.foto) : null });
  }
  // versione 2: c'è anche la lista dei look preferiti (Fase 6)
  // versione 3: c'è anche quello che l'app ha imparato sui miei gusti e sul mio freddo (Fase 10)
  const backup = {
    app: "armadio", versione: 3, data: new Date().toISOString(),
    capi: capiTesto, preferiti: leggiPreferiti(), gusti,
  };

  const giorno = new Date().toISOString().slice(0, 10); // "2026-12-07" (slice = [0:10] di Python)
  const file = new File([JSON.stringify(backup)], `armadio-backup-${giorno}.json`, { type: "application/json" });

  // Sul telefono uso il menu "Condividi" (da lì: "Salva su File", invia a te stessa…).
  // Sul computer scarico il file normalmente.
  const suTelefono = navigator.maxTouchPoints > 0;
  if (suTelefono && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (errore) {
      // Se chiudo il menu senza scegliere, arriva un errore "AbortError": lo ignoro
      if (errore.name !== "AbortError") alert("Esportazione non riuscita: " + errore.message);
    }
  } else {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
});

// "Importa backup" apre la scelta del file (l'input nascosto)
el("btn-importa").addEventListener("click", () => el("input-backup").click());

el("input-backup").addEventListener("change", async (evento) => {
  const file = evento.target.files[0];
  evento.target.value = ""; // così posso riscegliere lo stesso file in futuro
  if (!file) return;

  try {
    const backup = JSON.parse(await file.text()); // JSON.parse = json.loads di Python
    if (backup.app !== "armadio" || !Array.isArray(backup.capi)) {
      alert("Questo file non è un backup dell'Armadio.");
      return;
    }
    const conferma = confirm(
      `Il backup contiene ${backup.capi.length} capi.\n` +
      "L'armadio attuale verrà SOSTITUITO. Continuare?"
    );
    if (!conferma) return;

    const capi = [];
    for (const capo of backup.capi) {
      capi.push({ ...capo, foto: capo.foto ? await testoInFoto(capo.foto) : null });
    }
    await sostituisciTuttiICapi(capi);
    // I preferiti (i backup vecchi, versione 1, non li hanno: lascio quelli che ci sono)
    if (Array.isArray(backup.preferiti)) scriviPreferiti(backup.preferiti);
    // I gusti imparati (solo dai backup versione 3 in poi)
    if (backup.gusti) impostaGusti(backup.gusti);
    filtro.value = "";
    await mostraArmadio();
    alert("Backup importato ✓");
  } catch (errore) {
    console.error(errore);
    alert("Importazione non riuscita: il file sembra danneggiato.");
  }
});

// ---------- 9. Avvio ----------

// Chiedo al browser di non cancellare mai i dati dell'app per fare spazio
// (se non lo permette, pazienza: per questo c'è il backup)
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

// Registro il service worker (il file che fa funzionare l'app offline, vedi sw.js)
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch((errore) => console.error(errore));
}

// I capi senza palette (salvati prima della Fase 4) o analizzati con un metodo vecchio:
// calcolo i colori una volta sola, in silenzio.
// Il nome del colore scelto da me non viene toccato.
async function completaPalette() {
  const capi = await tuttiICapi();
  let aggiornati = 0;
  for (const capo of capi) {
    if (capo.versionePalette === VERSIONE_COLORE || !capo.foto) continue;
    try {
      capo.palette = await analizzaColori(capo.foto);
      capo.versionePalette = VERSIONE_COLORE;
      await salvaCapo(capo);
      aggiornati++;
    } catch (errore) {
      console.error(errore);
    }
  }
  if (aggiornati > 0) await mostraArmadio(); // ridisegno per far comparire i pallini
}

// I capi con il colore scritto in modo "storto" ("Nero", "Grigio scuro"…): li sistemo una volta
// con pulisciColore (stile.js), così menu e regole li riconoscono.
async function sistemaColori() {
  const capi = await tuttiICapi();
  let aggiornati = 0;
  for (const capo of capi) {
    const [colore, tonalita] = pulisciColore(capo.colore, capo.tonalita);
    const [colore2, tonalita2] = pulisciColore(capo.colore2, capo.tonalita2);
    // Salvo solo se è cambiato qualcosa ((x || "") tratta null e undefined come stringa vuota)
    if (colore !== (capo.colore || "") || tonalita !== (capo.tonalita || "") ||
        colore2 !== (capo.colore2 || "") || tonalita2 !== (capo.tonalita2 || "")) {
      Object.assign(capo, { colore, tonalita, colore2, tonalita2 }); // = capo.update({...}) di Python
      await salvaCapo(capo);
      aggiornati++;
    }
  }
  if (aggiornati > 0) await mostraArmadio();
}

// All'apertura si vede la sezione "Oggi"
apriSezione("vista-oggi");
// .then(f) = "quando hai finito, chiama f": prima la galleria, poi le sistemazioni in silenzio
mostraArmadio().then(sistemaColori).then(completaPalette);
