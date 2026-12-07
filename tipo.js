// ===== tipo.js: Fase 8, l'IA che riconosce il tipo di capo dalla foto =====
//
// Usa MobileCLIP, una versione piccola di CLIP (OpenAI/Apple). CLIP ha due "metà":
//  - una che trasforma una FOTO in un vettore di 512 numeri (embedding);
//  - una che trasforma una FRASE ("a photo of a hoodie") in un vettore di 512 numeri.
// Le due metà sono state addestrate insieme perché foto e frase che si descrivono a vicenda
// abbiano vettori vicini. Quindi per classificare basta trovare la frase più vicina alla foto:
// è la classificazione "zero-shot" (zero esempi: nessun addestramento da parte mia).
//
// Trucco per il telefono: i vettori delle frasi non cambiano mai, quindi li calcolo una volta
// sul computer (strumenti/testi-clip.html) e li salvo in clip-testi.json.
// Il telefono scarica solo la metà "foto" del modello (23 MB, una volta sola).
//
// La libreria è Transformers.js (Hugging Face): esegue modelli ONNX nel browser.
// La carico dal CDN jsdelivr solo quando serve, così l'app si apre veloce come prima.

const URL_TRANSFORMERS = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2";
const MODELLO_CLIP = "Xenova/mobileclip_s0";

// Le frasi (in inglese: CLIP ha imparato dall'inglese) per ogni categoria.
// Più frasi per la stessa categoria = più modi di essere riconosciuta (es. felpa con o senza cappuccio).
// Se le cambi, rigenera clip-testi.json con strumenti/testi-clip.html.
const FRASI_CATEGORIE = {
  "maglie": ["a t-shirt", "a long-sleeved t-shirt", "a plain knit top"],
  "maglie intime": ["a thermal undershirt", "a white cotton undershirt vest"],
  "top": ["a tank top", "a camisole", "a crop top", "a strappy top"],
  "camicie": ["a button-up shirt", "a blouse", "a shirt with a collar and buttons"],
  "polo": ["a polo shirt"],
  "felpe": ["a sweatshirt", "a hoodie", "a zip-up hoodie"],
  "maglioni": ["a knitted sweater", "a wool jumper", "a cardigan", "a turtleneck sweater"],
  "pantaloni": ["a pair of trousers", "a pair of jeans", "a pair of leggings"],
  "pantaloncini": ["a pair of shorts", "a pair of denim shorts"],
  "gonne": ["a skirt", "a mini skirt", "a long skirt"],
  "vestiti": ["a dress", "a long dress", "a summer dress"],
  "scarpe": ["a pair of shoes", "a pair of sneakers", "a pair of boots", "a pair of high heels", "a pair of sandals"],
  "giacche": ["a jacket", "a blazer", "a denim jacket", "a leather jacket"],
  "cappotti": ["a coat", "a long winter coat", "a puffer jacket", "a trench coat"],
  "borse": ["a handbag", "a bag", "a backpack", "a purse"],
  "calze/collant": ["a pair of socks", "a pair of tights", "a pair of stockings"],
  "sciarpe": ["a scarf", "a knitted scarf"],
  "cappelli": ["a hat", "a beanie", "a baseball cap"],
  "guanti": ["a pair of gloves", "a pair of mittens"],
};

// Le frasi per le maniche (le uso solo per i capi del busto e i vestiti)
const FRASI_MANICHE = {
  "senza maniche": ["a sleeveless top", "a sleeveless garment with bare arms"],
  "corte": ["a short-sleeved top", "a garment with short sleeves"],
  "tre quarti": ["a top with three-quarter sleeves", "a garment with elbow-length sleeves"],
  "lunghe": ["a long-sleeved top", "a garment with long sleeves down to the wrists"],
};

// Ogni frase diventa "a photo of a hoodie, a piece of clothing." (aiuta CLIP a capire il contesto)
function fraseCompleta(frase) {
  return `a photo of ${frase}, a piece of clothing.`;
}

// CLIP moltiplica le somiglianze per 100 prima della softmax: rende le probabilità più "decise"
const SCALA_CLIP = 100;

// Qui tengo le cose già caricate, così la seconda foto non riscarica niente.
// let = variabile che può cambiare; null ≈ None di Python
let promessaModello = null;
let modelloTipoPronto = false; // diventa true quando il modello è caricato (per i messaggi dell'app)

// Carica libreria, modello e vettori delle frasi (solo la prima volta).
// "Promise" = un valore che arriverà più tardi (come un Future/asyncio.Task in Python).
// Salvo la promessa, non il risultato: se chiamo due volte di fila, la seconda aspetta la prima.
function caricaModelloTipo() {
  if (!promessaModello) {
    promessaModello = (async () => {
      // import(url) carica un modulo JavaScript da internet (come "import" di Python, ma a runtime)
      const T = await import(URL_TRANSFORMERS);
      // dtype = come sono scritti i pesi. "fp16" (numeri a 16 bit, 23 MB) dà gli stessi risultati
      // di "fp32" (45 MB). Ho misurato che "q8" (8 bit, 12 MB) invece sbaglia quasi tutto.
      // I browser vecchi non conoscono i numeri a 16 bit (Float16Array): lì uso fp32.
      const dtype = typeof Float16Array !== "undefined" ? "fp16" : "fp32";
      const [processore, modello, testi] = await Promise.all([ // Promise.all ≈ asyncio.gather
        T.AutoProcessor.from_pretrained(MODELLO_CLIP),
        T.CLIPVisionModelWithProjection.from_pretrained(MODELLO_CLIP, { dtype }),
        fetch("clip-testi.json").then((r) => r.json()),
      ]);
      modelloTipoPronto = true;
      return { T, processore, modello, testi };
    })();
    // Se qualcosa va storto (es. niente internet la prima volta) dimentico la promessa: si riproverà
    promessaModello.catch(() => (promessaModello = null));
  }
  return promessaModello;
}

// Prepara la foto per CLIP: le foto scontornate (PNG trasparenti) le metto su sfondo bianco,
// altrimenti la parte trasparente diventerebbe nera e confonderebbe il modello.
async function fotoSuBianco(foto, T) {
  const bitmap = await createImageBitmap(foto);
  const lato = 256; // CLIP lavora a 256 px: inutile passargli la foto intera
  const scala = Math.min(1, lato / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scala);
  canvas.height = Math.round(bitmap.height * scala);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const pixel = ctx.getImageData(0, 0, canvas.width, canvas.height);
  // RawImage è il formato immagine di Transformers.js; .rgb() toglie il canale alfa (trasparenza)
  return new T.RawImage(pixel.data, canvas.width, canvas.height, 4).rgb();
}

// Prodotto scalare tra due vettori: sum(a[i] * b[i]) in Python.
// Con vettori di lunghezza 1 è la "somiglianza coseno": 1 = identici, 0 = non c'entrano.
function prodottoScalare(a, b) {
  let somma = 0;
  for (let i = 0; i < a.length; i++) somma += a[i] * b[i];
  return somma;
}

// Dato {nome: [vettori delle sue frasi]} e il vettore della foto,
// restituisce [{nome, prob}] ordinata dalla più probabile.
function classifica(gruppi, vettoreFoto) {
  // Object.entries(d) = d.items() di Python
  const punteggi = Object.entries(gruppi).map(([nome, vettori]) => ({
    nome,
    // il voto della categoria è quello della sua frase più somigliante (max di Python)
    voto: Math.max(...vettori.map((v) => prodottoScalare(v, vettoreFoto))),
  }));
  // softmax: trasforma i voti in probabilità che sommano a 1
  const massimo = Math.max(...punteggi.map((p) => p.voto));
  const esponenziali = punteggi.map((p) => Math.exp(SCALA_CLIP * (p.voto - massimo)));
  const totale = esponenziali.reduce((s, x) => s + x, 0); // reduce ≈ sum() di Python
  return punteggi
    .map((p, i) => ({ nome: p.nome, prob: esponenziali[i] / totale }))
    .sort((a, b) => b.prob - a.prob); // ordina dal più probabile
}

// Quanto conta la mia CNN (cnn.js) rispetto a CLIP nella categoria finale:
// 0 = solo CLIP, 1 = solo CNN. Scelto con addestramento/confronta.py sulle mie foto.
const PESO_CNN = 0.5;
// Lo stesso per le maniche (la seconda "testa" della CNN), scelto allo stesso modo.
// Validazione incrociata su 19 mie foto: CLIP 16/19, CNN 15/19, insieme con peso 0.6–0.8 → 19/19.
const PESO_CNN_MANICHE = 0.7;

// Media pesata delle probabilità di CLIP e della CNN.
// La CNN non conosce i cappotti (per lei sono giacche): valgono 0 (?? 0 = "se manca, 0").
function unisciProbabilita(listaClip, probCnn, peso) {
  return listaClip
    .map((c) => ({ nome: c.nome, prob: peso * (probCnn[c.nome] ?? 0) + (1 - peso) * c.prob }))
    .sort((a, b) => b.prob - a.prob);
}

// La funzione usata dall'app: foto (Blob) → { categorie: [{nome, prob}], maniche: [{nome, prob}] }
async function riconosciTipo(foto) {
  // Faccio partire subito anche la CNN: lavora mentre CLIP pensa
  const promessaCnn = probCnn(foto);
  promessaCnn.catch(() => {}); // l'eventuale errore lo gestisco sotto, nel try
  const { T, processore, modello, testi } = await caricaModelloTipo();
  const immagine = await fotoSuBianco(foto, T);
  const ingressi = await processore(immagine);           // ridimensiona, ritaglia, normalizza
  const { image_embeds } = await modello(ingressi);      // il vettore della foto
  const vettore = image_embeds.normalize(2, -1).data;    // lunghezza 1 (come np.linalg.norm)
  let categorie = classifica(testi.categorie, vettore);
  let maniche = classifica(testi.maniche, vettore);
  try {
    const cnn = await promessaCnn;
    categorie = unisciProbabilita(categorie, cnn.categorie, PESO_CNN);
    if (cnn.maniche) maniche = unisciProbabilita(maniche, cnn.maniche, PESO_CNN_MANICHE);
  } catch (errore) {
    console.error("CNN non disponibile, uso solo CLIP", errore); // l'app funziona lo stesso
  }
  return { categorie, maniche };
}
