# App armadio

App personale per cellulare che cataloga i miei vestiti dalle foto e propone outfit completi con una percentuale di qualità.
Sono una studentessa di IA alla prima app: spiegami in breve cosa fai e perché, in italiano, con codice semplice e commentato.
Conosco Python ma non JavaScript: quando scrivi JavaScript, spiegalo confrontandolo con l'equivalente in Python.

## Decisione importante: è una PWA, non un'app Streamlit
Ho un iPhone ma non un Mac, e voglio un'icona nella schermata Home che apra un'app a schermo intero, che non sembri un sito.
Per questo l'app è una **PWA (Progressive Web App)** in HTML, CSS e JavaScript, installabile da Safari con "Aggiungi alla schermata Home" (e su Android da Chrome con "Installa app").
Streamlit non si usa più. Python resta per addestrare i modelli di IA sul computer (vedi sotto).

## Strumenti
- Windows, VS Code
- App: HTML + CSS + JavaScript semplice, senza framework e senza fase di build (niente React, niente npm se non serve davvero)
- PWA: `manifest.json` (nome, icona, schermo intero `display: standalone`) + service worker per funzionare offline
- Dati e foto salvati **sul telefono** con IndexedDB (niente server, niente database online)
- Pulsante "esporta / importa backup" (file JSON con dati e foto), perché i dati vivono solo sul dispositivo
- Prova sul computer: estensione Live Server di VS Code
- Prova sull'iPhone: l'app deve essere online in HTTPS, pubblicata gratis con GitHub Pages
- Python (ambiente virtuale in `venv/`, attivazione: `venv\Scripts\activate`) solo per addestrare i modelli, che poi vengono esportati e usati dall'app nel browser
- Niente API a pagamento (niente Claude o altre IA esterne dentro l'app): le parti intelligenti saranno modelli addestrati da me

## Cosa fa l'app
- Scheda di ogni capo: foto (dalla fotocamera o dalla galleria), categoria, colo .re, tessuto, texture, fantasia, note libere, calore (0–5), strato (base, intermedio, esterno)
- Categorie: maglie, top, camicie, polo, felpe, maglioni, pantaloni, pantaloncini, gonne, vestiti, scarpe, giacche, cappotti, borse, calze/collant, sciarpe, cappelli, guanti
- Altri campi: tonalità (chiaro/medio/scuro, proposta dal colore automatico), maniche (senza/corte/tre quarti/lunghe, per ora a mano: da riconoscere con l'IA della Fase 8)
- Stato "in lavatrice": il capo può comparire nei look, con l'avviso "attenta, lava quel capo in tempo"
- Domande prima dei look: come ti senti, occasione, outfit in mente, quanto vuoi essere coperta, quanto freddo senti oggi (1–10, valore proposto in base al periodo dell'anno)
- Punteggio dei look a regole: abbinamenti di colore, al massimo una fantasia per look, look completo, calore del look (somma degli strati) vicino al calore obiettivo; per "sabato sera" il calore pesa meno
- Consigli pratici ("ricordati la giacca"), bottone "altri look" che tiene visibili quelli già proposti, look preferiti
- Manichino: una sagoma su cui compaiono le foto scontornate dei capi del look (busto, gambe, piedi, borsa). Le foto senza sfondo le preparo io con "Copia soggetto" dell'iPhone. Niente 3D realistico.

## Fasi
0. Preparare il computer (fatto)
1. Base PWA: pagina, `manifest.json`, icona, service worker; installarla sull'iPhone tramite GitHub Pages
2. Armadio: aggiungere un capo con foto e scheda, salvataggio in IndexedDB, galleria, modifica ed eliminazione, backup esporta/importa
3. Lavatrice
4. Colore automatico (k-means sui pixel della foto, scritto in JavaScript)
5. Regole di stile e punteggio
6. Generatore di outfit
7. Manichino
8. IA tipo di capo (CLIP nel browser, poi una mia CNN addestrata in Python ed esportata, per esempio in ONNX)
9. IA che capisce le frasi (TF-IDF + regressione logistica addestrate in Python, pesi esportati in JSON e usati in JavaScript)
10. IA che impara i miei gusti e il mio freddo da 👍/👎 e "avevo freddo / giusto / avevo caldo" (modello semplice aggiornato direttamente nell'app)

Lavora una fase alla volta e fermati alla fine di ogni fase perché io possa provare l'app.

## Stato attuale
Fase 0 completata. Il vecchio `app.py` (Streamlit) non serve più come app: tienilo solo come riferimento.
Fase 1: file creati (`index.html`, `style.css`, `app.js`, `manifest.json`, `sw.js`, `icons/`). Pubblicata su GitHub Pages: httpEEs://cleliacast.github.io/APP-CLELIA-ARMADIO/ (repo: github.com/cleliacast/APP-CLELIA-ARMADIO, branch `main`, cartella root). Da fare: installazione sull'iPhone.
Fase 2: scritta (`db.js` per IndexedDB, galleria + scheda capo in `index.html`/`app.js`, backup JSON con foto in base64, menu a tendina con "altro…" per colore/tessuto/texture, strato e calore mostrati solo per le categorie dove servono). Completata e provata sull'iPhone (anche backup telefono → computer). Cache attuale: `armadio-v4`.
Fase 3: scritta (campo `inLavatrice` sui capi, bottone 🧺 sulle card, filtro "In lavatrice", barra con "Bucato fatto ✓", casella nella scheda). Provata e funzionante sul computer (Live Server: si avvia con clic destro su index.html → "Open with Live Server"). L'avviso "lava quel capo in tempo" si farà nella Fase 6.
Fase 4: scritta, da provare (`colore.js`: k-means in spazio Lab sui pixel della foto rimpicciolita a 64 px; usa i pixel non trasparenti se la foto è scontornata, altrimenti scarta il gruppo che riempie i bordi ma non il centro (sfondo); nome = riferimento più vicino, ma prima separa neutri (croma < 7: nero/grigio/bianco) dai colori veri). Ogni capo ha ora `palette: [{nome, hex, quota}]`; il primo colore viene proposto nel menu Colore, i capi vecchi ricevono la palette all'avvio. Pallino del colore principale sulle card. Campo `versionePalette` (= `VERSIONE_COLORE` in colore.js, ora 6: aggiunti i riferimenti blu scuro molto spento #2b2c33 e #30323b, prima finivano in "marrone"): se cambio il metodo, aumentarlo e i capi vengono rianalizzati. Soglia croma neutri = 5 (misurata: neutri ≤ ~4, celesti/marroni scuri ≥ ~5.6); tonalità = luminosità ±12 rispetto alla tabella `L_MEDIA` (scritta a mano, separata dai riferimenti). "verde militare" è un colore a sé. Campo `colore2` (secondo colore, proposto se il secondo della palette copre ≥ 15%). Beige chiaro / giallo chiaro: stessa tinta, li separa solo la croma (confine ~32). Cache: `armadio-v11`.
Fase 5: scritta, da provare (`stile.js`: `valutaLook(capi, {freddo, occasione})` → punteggio 0–100 = media pesata di colori 40 / fantasie 20 / calore 40 (calore 10 per "sabato sera"), moltiplicata per la completezza; più consigli e avvisi lavatrice. Colori: neutri (`NEUTRI_STILE` + blu scuro) vanno con tutto; coppie di colori vivaci giudicate dalla distanza di tinta in Lab (≤45° analoghi, ≥140° complementari, pastelli insieme ok); tabella `COPPIE_DIFFICILI`. Calore obiettivo = 2 × freddo; freddo proposto da `FREDDO_MESE`. Schermata "✨ Prova un look" per scegliere i capi a mano e vedere il punteggio). Regola "Occasione": ogni capo ha `occasioni` (caselle "Quando lo metto", lista `OCCASIONI` in stile.js; capi vecchi senza campo = tutte); ogni capo non adatto dimezza il punteggio. Il "sopra" del look = qualunque capo in `CAPI_SOPRA`, a prescindere dallo strato. Campo `tonalita2` (tonalità del secondo colore, proposta dalla palette, visibile solo se c'è `colore2`). Scarpe e borse senza calore (`SENZA_CALORE` in stile.js, ignorate nella somma).
Fase 6: scritta, da provare (`generatore.js`: `generaLook(capi, contesto, giaProposti, fissi)` costruisce 3000 look a caso (Monte Carlo: vestito o sopra+sotto, strati con probabilità freddo/10, scarpe e borsa sempre, accessori col freddo), li valuta con `valutaLook` e tiene i 3 migliori che differiscono per ≥ 2 capi da quelli già proposti; usa solo capi adatti all'occasione. Schermata "👗 Proponimi dei look" con domande: come ti senti (`UMORI`), occasione, copertura (`COPERTURE`), freddo, "hai già in mente un capo?" (capi fissi). Nuove regole in stile.js, contano solo se richieste: Umore (peso 20; colore/calmi/comoda con `CAPI_SCOMODI`) e Copertura (peso 30; braccia 0–3 da maniche + gambe 0–3, +1 con collant). "Altri look" aggiunge sotto; preferiti ⭐ in localStorage (`armadio-preferiti`, solo id + contesto) e nel backup (versione 2). Provata in Edge headless con capi finti.
Fase 7: scritta, da provare (`manichino.js`: `creaManichino(capi, urls)` = sagoma SVG 100×200 + foto dei capi posizionate in % secondo la tabella `POSTI` (x, y, larghezza, altezza, z = livello, pos = foto appesa in alto o appoggiata in basso); il busto usa lo strato (base < intermedio < esterno). Foto non PNG = riquadro arrotondato; capo in lavatrice = bordo tratteggiato; tocco su un capo = trasparente. Compare nelle card dei look proposti/preferiti e in "Prova un look").
Correzioni dopo la prova: nuova categoria "maglie intime" (busto, strato base, non basta da sola come "sopra", posto `intima` sul manichino sotto a tutto). Il generatore mette UN solo capo di sopra (niente maglia sopra maglia, niente strato intermedio aggiunto a caso): col freddo aggiunge maglia intima (probabilità (freddo−4)/6) e giacca/cappotto; due capi di sopra solo se li scelgo io tra i capi in mente. Umore "allegra: voglio colori vivaci" = `umoreVivace`: voto dalla croma Lab del colore più acceso (15 → 0, 50 → 100; tono scuro × 0.7); peso umore alzato a 50. `pulisciColore(nome, tono)` in stile.js sistema i colori scritti "storti" dai capi vecchi ("Nero" → "nero", "Grigio scuro" → "grigio" + "scuro"): usata da `coloriDelLook` e da `sistemaColori()` all'avvio (corregge i capi salvati). Prima "Nero" contava come colore vivace e gli umori davano gli stessi look. Cache: `armadio-v19`.
Ricorda: a ogni modifica dei file dell'app, aumentare la versione della cache in `sw.js` (`armadio-v1` → `armadio-v2`…).
