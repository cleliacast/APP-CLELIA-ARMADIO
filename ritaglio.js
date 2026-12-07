// ===== ritaglio.js: toglie lo sfondo bianco (o chiaro e uniforme) dalle foto dei capi =====
//
// Niente IA: per le foto con lo sfondo bianco (come quelle dei negozi) basta un algoritmo semplice.
//  1. guardo i pixel del BORDO della foto: se sono quasi tutti dello stesso colore chiaro,
//     quello è lo sfondo (altrimenti la foto non si tocca). Misuro anche quanto "varia" lo sfondo
//     (rumore, ombre leggere): su un bianco pulito la soglia è bassa, così anche un capo
//     panna o giallo chiaro resta separato dallo sfondo;
//  2. "riempimento dal bordo" (flood fill, come il secchiello di Paint): partendo dal bordo,
//     segno come sfondo tutti i pixel attaccati che hanno quasi il colore dello sfondo.
//     Il bianco DENTRO il capo (es. una stampa bianca) non tocca lo sfondo e resta;
//  3. quello che resta lo divido in "pezzi" staccati tra loro (componenti connesse) e tengo
//     solo i pezzi grandi: le scritte (marca, prezzo…) sono pezzetti piccoli e spariscono;
//  4. sfondo trasparente, contorno morbido senza alone bianco, e taglio la foto attorno al capo.
// I colori li confronto in Lab (rgbInLab di colore.js, va caricato prima): in Lab la distanza
// tra due colori è vicina a quanto li vede diversi l'occhio, anche tra bianco e panna.
// Il risultato è una PNG (il formato che tiene la trasparenza), come quelle di "Copia soggetto".

const RITAGLIO = {
  minChiaro: 185,      // lo sfondo deve essere chiaro: luminosità media RGB ≥ 185 (su 255)
  maxBordo: 12,        // un pixel del bordo "è sfondo" se dista meno di 12 (in Lab) dal colore dello sfondo…
  minUniforme: 0.85,   // …e almeno l'85% del bordo deve esserlo
  sogliaMin: 4,        // soglia sfondo/capo: tra 4 (sfondo pulitissimo) …
  sogliaMax: 12,       // … e 12 (sfondo con un po' di rumore o ombra)
  quotaPezzo: 0.15,    // tengo i pezzi grandi almeno il 15% del pezzo più grande
  margine: 4,          // pixel lasciati attorno al capo quando taglio
};

// foto (Blob) → PNG senza sfondo (Blob), oppure null se lo sfondo non è chiaro e uniforme
// (o se la foto è già scontornata).
async function togliSfondo(foto) {
  const bitmap = await createImageBitmap(foto);
  const w = bitmap.width;
  const h = bitmap.height;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0);
  const immagine = ctx.getImageData(0, 0, w, h);
  const px = immagine.data; // [r, g, b, a, r, g, b, a, …]: il pixel i sta da px[4 * i] a px[4 * i + 3]
  const n = w * h;

  // ---- 1. Il bordo della foto e il colore dello sfondo ----
  const bordo = []; // indici dei pixel del bordo (riga in alto e in basso, colonna a sinistra e a destra)
  for (let x = 0; x < w; x++) bordo.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) bordo.push(y * w, y * w + w - 1);

  // Foto già scontornata (bordo trasparente): non c'è niente da fare
  if (bordo.some((i) => px[4 * i + 3] < 250)) return null;

  // Colore dello sfondo = mediana dei colori del bordo (canale per canale).
  // La mediana non si fa "tirare" dai pochi pixel del capo o delle scritte che toccano il bordo.
  // (v.length >> 1 = v.length // 2 di Python)
  const mediana = (c) => {
    const v = bordo.map((i) => px[4 * i + c]).sort((a, b) => a - b);
    return v[v.length >> 1];
  };
  const sfondoRgb = [mediana(0), mediana(1), mediana(2)];
  if ((sfondoRgb[0] + sfondoRgb[1] + sfondoRgb[2]) / 3 < RITAGLIO.minChiaro) return null; // sfondo scuro

  // Distanza in Lab di ogni pixel dallo sfondo (Float32Array = array di decimali, come np.zeros(n, np.float32)).
  // Tanti pixel hanno lo stesso colore: la conversione in Lab la ricordo in un dizionario (Map) per non rifarla.
  // Ombre: un'ombra è PIÙ SCURA dello sfondo ma ha la sua stessa tinta (grigia), mentre un capo
  // panna o giallo chiaro ha una tinta diversa. Per questo calcolo anche una "distanza ombra" in cui
  // la differenza di luminosità (L) conta meno (× PESO_OMBRA) della differenza di tinta (a, b).
  // Ma anche le pieghe di un colletto bianco sono grigie! La differenza: un'ombra è SFUMATA
  // (la luminosità cambia pianissimo da un pixel all'altro), il contorno di un capo è NETTO.
  // Quindi il riempimento attraversa un'ombra solo a piccoli passi (vedi "prova" più sotto).
  const PESO_OMBRA = 0.4;
  const PASSO_OMBRA = 1.5; // salto massimo di luminosità tra due pixel vicini dentro un'ombra
  const [L0, a0, b0] = rgbInLab(sfondoRgb);
  const giaVisti = new Map();
  const dist = new Float32Array(n);      // distanza dallo sfondo
  const distOmbra = new Float32Array(n); // distanza "ombra" (luminosità più scura pesata meno)
  const lum = new Float32Array(n);       // luminosità L di ogni pixel
  for (let i = 0; i < n; i++) {
    const chiave = (px[4 * i] << 16) | (px[4 * i + 1] << 8) | px[4 * i + 2]; // r, g, b in un numero solo
    let v = giaVisti.get(chiave);
    if (v === undefined) {
      const [L, a, b] = rgbInLab([px[4 * i], px[4 * i + 1], px[4 * i + 2]]);
      const dL = L < L0 ? PESO_OMBRA * (L - L0) : L - L0; // più scuro dello sfondo: forse è ombra
      // Math.hypot(x, y, z) = sqrt(x² + y² + z²)
      v = [Math.hypot(L - L0, a - a0, b - b0), Math.hypot(dL, a - a0, b - b0), L];
      giaVisti.set(chiave, v);
    }
    [dist[i], distOmbra[i], lum[i]] = v; // come dist[i], distOmbra[i], lum[i] = v in Python
  }

  // Lo sfondo è uniforme? E quanto varia (rumore)?
  const distBordo = bordo.map((i) => dist[i]).filter((d) => d < RITAGLIO.maxBordo).sort((a, b) => a - b);
  if (distBordo.length / bordo.length < RITAGLIO.minUniforme) return null; // sfondo non uniforme
  // Soglia: il doppio della variazione "normale" dello sfondo (95° percentile), tra 4 e 12.
  // Sfondo bianco pulito → soglia ~4: un capo panna (distanza ~7 dal bianco) non viene mangiato.
  const p95 = distBordo[Math.floor(distBordo.length * 0.95)];
  const soglia = Math.min(RITAGLIO.sogliaMax, Math.max(RITAGLIO.sogliaMin, 2 * p95 + 1));

  // ---- 2. Riempimento dal bordo (flood fill) ----
  // sfondo[i] = 1 se il pixel i è sfondo. Uint8Array = array di numeri piccoli (come np.zeros(n, np.uint8))
  const sfondo = new Uint8Array(n);
  const coda = new Int32Array(n); // i pixel da cui allargarsi (una lista usata come collections.deque)
  let testa = 0;
  let fine = 0;
  // Arrivando dal pixel i (già sfondo), il vicino j è sfondo se:
  //  - ha quasi il colore dello sfondo, oppure
  //  - sembra ombra (distanza ombra piccola) E la luminosità cambia poco rispetto a i (ombra sfumata,
  //    non il contorno netto di un capo)
  const prova = (j, i) => {
    if (sfondo[j]) return;
    const eSfondo = dist[j] < soglia
      || (distOmbra[j] < soglia && Math.abs(lum[j] - lum[i]) < PASSO_OMBRA);
    if (eSfondo) {
      sfondo[j] = 1;
      coda[fine++] = j; // lo metto in coda: da lui mi allargherò ai suoi vicini
    }
  };
  for (const i of bordo) {
    if (!sfondo[i] && dist[i] < soglia) { sfondo[i] = 1; coda[fine++] = i; }
  }
  while (testa < fine) {
    const i = coda[testa++];
    const x = i % w;
    if (x > 0) prova(i - 1, i);      // vicino a sinistra
    if (x < w - 1) prova(i + 1, i);  // a destra
    if (i >= w) prova(i - w, i);     // sopra
    if (i < n - w) prova(i + w, i);  // sotto
  }

  // ---- 3. Pezzi staccati: tengo solo quelli grandi (via le scritte) ----
  // Etichetto ogni pezzo di "non sfondo" con un numero (1, 2, 3…), allargandomi con un altro
  // riempimento, stavolta anche in diagonale (8 vicini): una lettera diventa un pezzo piccolo.
  const pezzo = new Int32Array(n); // 0 = sfondo o non ancora visto
  const aree = [0];                // aree[k] = quanti pixel ha il pezzo k
  for (let inizio = 0; inizio < n; inizio++) {
    if (sfondo[inizio] || pezzo[inizio]) continue;
    const k = aree.length;
    let area = 0;
    testa = 0;
    fine = 0;
    pezzo[inizio] = k;
    coda[fine++] = inizio;
    while (testa < fine) {
      const i = coda[testa++];
      area++;
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || xx >= w || yy < 0 || yy >= h) continue;
          const j = yy * w + xx;
          if (!sfondo[j] && !pezzo[j]) {
            pezzo[j] = k;
            coda[fine++] = j;
          }
        }
      }
    }
    aree.push(area);
  }
  const piuGrande = Math.max(0, ...aree.slice(1));
  // Controllo di sicurezza: se resta quasi niente o quasi tutto, qualcosa non va
  if (piuGrande < 0.02 * n || piuGrande > 0.97 * n) return null;
  const tieni = aree.map((a) => a >= RITAGLIO.quotaPezzo * piuGrande); // tieni[k] = true se il pezzo k resta
  for (let i = 0; i < n; i++) {
    if (!sfondo[i] && !tieni[pezzo[i]]) sfondo[i] = 1; // pezzo piccolo (scritta, puntino): diventa sfondo
  }

  // ---- 4. Trasparenza, contorno morbido e taglio ----
  const morbido = 2 * soglia; // il contorno sfuma tra "soglia" e "3 × soglia"
  let minX = w, minY = h, maxX = -1, maxY = -1; // il rettangolo che contiene il capo
  for (let i = 0; i < n; i++) {
    if (sfondo[i]) {
      px[4 * i + 3] = 0; // sfondo: trasparente
      continue;
    }
    const x = i % w;
    const y = (i - x) / w;
    // Pixel del capo che toccano lo sfondo: sono un misto tra capo e sfondo (il contorno della foto).
    // Li rendo semi-trasparenti e tolgo dal loro colore la parte di sfondo, così non resta un alone
    // chiaro: colore_capo = (colore_visto - (1 - alfa) × sfondo) / alfa
    const toccaSfondo = (x > 0 && sfondo[i - 1]) || (x < w - 1 && sfondo[i + 1])
      || (y > 0 && sfondo[i - w]) || (y < h - 1 && sfondo[i + w]);
    if (toccaSfondo) {
      const alfa = Math.min(1, Math.max(0, (dist[i] - soglia) / morbido));
      px[4 * i + 3] = Math.round(255 * alfa);
      if (alfa > 0 && alfa < 1) {
        for (let c = 0; c < 3; c++) {
          const puro = (px[4 * i + c] - (1 - alfa) * sfondoRgb[c]) / alfa;
          px[4 * i + c] = Math.min(255, Math.max(0, Math.round(puro)));
        }
      }
    }
    if (px[4 * i + 3] > 0) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }
  if (maxX < 0) return null;
  ctx.putImageData(immagine, 0, 0);

  // Taglio: copio solo il rettangolo del capo (più un piccolo margine) su una tela nuova
  const m = RITAGLIO.margine;
  const x0 = Math.max(0, minX - m);
  const y0 = Math.max(0, minY - m);
  const larghezza = Math.min(w - 1, maxX + m) - x0 + 1;
  const altezza = Math.min(h - 1, maxY + m) - y0 + 1;
  const tagliata = document.createElement("canvas");
  tagliata.width = larghezza;
  tagliata.height = altezza;
  tagliata.getContext("2d").drawImage(canvas, x0, y0, larghezza, altezza, 0, 0, larghezza, altezza);
  return new Promise((resolve) => tagliata.toBlob(resolve, "image/png"));
}
