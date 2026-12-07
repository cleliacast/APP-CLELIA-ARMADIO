// ===== ritaglio.js: toglie lo sfondo bianco (o chiaro e uniforme) dalle foto dei capi =====
//
// Niente IA: per le foto con lo sfondo bianco (come quelle dei negozi) basta un algoritmo semplice.
//  1. guardo i pixel del BORDO della foto: se sono quasi tutti dello stesso colore chiaro,
//     quello è lo sfondo (altrimenti la foto non si tocca);
//  2. "riempimento dal bordo" (flood fill, come il secchiello di Paint): partendo dal bordo,
//     segno come sfondo tutti i pixel attaccati che hanno quasi il colore dello sfondo.
//     Il bianco DENTRO il capo (es. una stampa bianca) non tocca lo sfondo e resta;
//  3. lo sfondo diventa trasparente, i pixel del contorno semi-trasparenti (bordo morbido)
//     e taglio la foto attorno al capo, così sul manichino c'è solo il capo.
// Il risultato è una PNG (il formato che tiene la trasparenza), come quelle di "Copia soggetto".

const RITAGLIO = {
  sogliaSfondo: 30,  // distanza di colore (in RGB) sotto la quale un pixel "è sfondo"
  sogliaBordo: 70,   // tra 30 e 70: pixel del contorno, semi-trasparenti
  minChiaro: 185,    // lo sfondo deve essere chiaro: luminosità media ≥ 185 (su 255)
  minUniforme: 0.85, // almeno l'85% dei pixel del bordo della foto deve essere sfondo
  margine: 4,        // pixel lasciati attorno al capo quando taglio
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

  // ---- 1. Il bordo della foto ----
  const bordo = []; // indici dei pixel del bordo (riga in alto e in basso, colonna a sinistra e a destra)
  for (let x = 0; x < w; x++) bordo.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) bordo.push(y * w, y * w + w - 1);

  // Foto già scontornata (bordo trasparente): non c'è niente da fare
  if (bordo.some((i) => px[4 * i + 3] < 250)) return null;

  // Colore dello sfondo = mediana dei colori del bordo (canale per canale).
  // La mediana non si fa "tirare" dai pochi pixel del capo che toccano il bordo.
  // (v.length >> 1 = v.length // 2 di Python)
  const mediana = (c) => {
    const v = bordo.map((i) => px[4 * i + c]).sort((a, b) => a - b);
    return v[v.length >> 1];
  };
  const [r0, g0, b0] = [mediana(0), mediana(1), mediana(2)];
  if ((r0 + g0 + b0) / 3 < RITAGLIO.minChiaro) return null; // sfondo scuro: non è una foto "da negozio"

  // Distanza di colore di un pixel dallo sfondo (Math.hypot(a, b, c) = sqrt(a² + b² + c²))
  const distanza = (i) => Math.hypot(px[4 * i] - r0, px[4 * i + 1] - g0, px[4 * i + 2] - b0);

  const sfondoSulBordo = bordo.filter((i) => distanza(i) < RITAGLIO.sogliaSfondo).length;
  if (sfondoSulBordo / bordo.length < RITAGLIO.minUniforme) return null; // sfondo non uniforme

  // ---- 2. Riempimento dal bordo (flood fill) ----
  // sfondo[i] = 1 se il pixel i è sfondo. Uint8Array = array di numeri piccoli (come np.zeros(n, np.uint8))
  const sfondo = new Uint8Array(n);
  // La "coda" dei pixel da cui allargarsi (una lista usata come collections.deque)
  const coda = new Int32Array(n);
  let testa = 0;
  let fine = 0;
  const prova = (j) => { // se j è sfondo e non l'ho ancora visto, lo segno e lo metto in coda
    if (!sfondo[j] && distanza(j) < RITAGLIO.sogliaSfondo) {
      sfondo[j] = 1;
      coda[fine++] = j;
    }
  };
  for (const i of bordo) prova(i);
  while (testa < fine) {
    const i = coda[testa++];
    const x = i % w;
    if (x > 0) prova(i - 1);      // vicino a sinistra
    if (x < w - 1) prova(i + 1);  // a destra
    if (i >= w) prova(i - w);     // sopra
    if (i < n - w) prova(i + w);  // sotto
  }

  // Controllo di sicurezza: se ho tolto quasi niente o quasi tutto, qualcosa non va
  const quotaTolta = fine / n;
  if (quotaTolta < 0.03 || quotaTolta > 0.97) return null;

  // ---- 3. Trasparenza, bordo morbido e taglio ----
  let minX = w, minY = h, maxX = -1, maxY = -1; // il rettangolo che contiene il capo
  for (let i = 0; i < n; i++) {
    if (sfondo[i]) {
      px[4 * i + 3] = 0; // sfondo: trasparente
      continue;
    }
    const x = i % w;
    const y = (i - x) / w;
    // Pixel del capo che toccano lo sfondo: se sono ancora chiarissimi (contorno sfumato
    // della foto), li rendo semi-trasparenti, così non resta un alone bianco attorno al capo
    const toccaSfondo = (x > 0 && sfondo[i - 1]) || (x < w - 1 && sfondo[i + 1])
      || (y > 0 && sfondo[i - w]) || (y < h - 1 && sfondo[i + w]);
    if (toccaSfondo) {
      const quanto = (distanza(i) - RITAGLIO.sogliaSfondo) / (RITAGLIO.sogliaBordo - RITAGLIO.sogliaSfondo);
      px[4 * i + 3] = Math.round(255 * Math.min(1, Math.max(0, quanto)));
    }
    if (px[4 * i + 3] > 0) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }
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
