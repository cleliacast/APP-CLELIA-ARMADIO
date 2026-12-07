"""Fase 8, seconda parte: addestro la MIA CNN che riconosce la categoria di un capo (e le maniche).

La CNN ha due "teste": la stessa rete guarda la foto una volta e dà due risposte,
la categoria (18 classi) e le maniche (senza / corte / tre quarti / lunghe).
Le foto di cui non si sanno le maniche (es. pantaloni, o top senza indicazioni) allenano solo
la testa della categoria: la loss delle maniche le ignora (etichetta -1).

Uso (dalla cartella dell'app, con il venv attivo):
    python addestramento/addestra_cnn.py
    python addestramento/addestra_cnn.py --mie "C:/…/armadio-backup.json"         (+ le mie foto)
    python addestramento/addestra_cnn.py --mie "…json" --fold 0   (validazione incrociata, vedi sotto)

Con --mie aggiungo all'addestramento anche le foto del mio armadio (da un backup dell'app),
ripetute RIPETI_MIE volte con augmentation: sono poche ma sono le più simili a quelle che l'app vedrà.
Per misurare onestamente quanto aiutano: validazione incrociata a 4 fold.
Con --fold k le mie foto con indice % 4 == k NON vengono usate per allenare: alla fine la CNN le
classifica e salvo le probabilità in ~/armadio-dati/fold{k}.json (confronta.py --incrociata le legge).
In questo modo il modello dell'app non viene toccato.

Cosa fa:
 1. legge due dataset (in ~/armadio-dati, fuori da OneDrive perché sono grandi):
    - foto prodotto ashraq/fashion-product-images-small (quasi sempre capi indossati da modelle);
    - clothing dataset di A. Grigorev: foto vere di capi non indossati, come le mie;
    e tiene solo i tipi che corrispondono alle mie categorie (MAPPA_DATASET, MAPPA_CLOTHING in comune.py);
 2. transfer learning: parte da MobileNetV3-Small, una CNN già addestrata su ImageNet
    (1,2 milioni di foto di oggetti qualsiasi), e cambia solo l'ultimo strato
    perché dia le mie 18 categorie; poi allena tutta la rete per qualche epoca;
 3. salva il modello migliore (sul validation set) in ONNX: modelli/cnn-tipo.onnx,
    il formato che onnxruntime-web sa far girare nel browser.
"""
import argparse
import collections
import glob
import io
import json
import sys
import random
import time

import numpy as np
import pandas as pd
import torch
import torch.nn as nn
from PIL import Image
from torch.utils.data import DataLoader, Dataset
from torchvision import models
from torchvision.transforms import v2 as T

from comune import (CARTELLA_CLOTHING, CARTELLA_DATI, CARTELLA_MODELLI, CATEGORIE_CNN, CON_MANICHE, LATO,
                    MANICHE_CLOTHING, MANICHE_CNN, MAPPA_CLOTHING, MAPPA_DATASET, N_FOLD, foto_del_backup,
                    maniche_prodotto, quadrata_su_bianco)

NESSUNA = -1  # etichetta delle maniche quando non si sanno: la loss la ignora (ignore_index)


def indice_maniche(categoria, maniche):
    """Da "lunghe" all'indice 3 di MANICHE_CNN; NESSUNA se non si sa o se il capo non ha maniche."""
    if categoria not in CON_MANICHE or maniche not in MANICHE_CNN:
        return NESSUNA
    return MANICHE_CNN.index(maniche)

# ----- Impostazioni (gli "iperparametri") -----
MAX_PER_CATEGORIA = 1000  # le magliette sono 7000: ne tengo al massimo 1000 per non sbilanciare
QUOTA_VALIDAZIONE = 0.1   # 10% delle foto le tengo da parte per misurare (non ci si allena)
EPOCHE = 6
BATCH = 64
LR = 5e-4                 # learning rate
SEME = 0                  # stesso seme = stessi risultati se rilancio lo script
RIPETI_MIE = 20           # ogni mia foto conta come 20 foto del dataset (con augmentation diverse)

random.seed(SEME)
torch.manual_seed(SEME)


# ---------- 1. Dati ----------
def carica_dataset():
    """Restituisce due liste di (immagine 128×128 come array uint8, indice categoria, indice maniche)."""
    file = sorted(glob.glob(str(CARTELLA_DATI / "*.parquet")))
    if not file:
        raise SystemExit(f"Non trovo il dataset in {CARTELLA_DATI}: scaricalo prima (vedi README).")
    tabella = pd.concat([pd.read_parquet(f, columns=["articleType", "productDisplayName", "image"]) for f in file])
    tabella["categoria"] = tabella["articleType"].map(MAPPA_DATASET)  # None se il tipo non mi serve
    tabella = tabella.dropna(subset=["categoria"])

    # per ogni categoria: mescolo, taglio a MAX_PER_CATEGORIA, divido in train / validazione
    train, val = [], []
    for categoria, gruppo in tabella.groupby("categoria"):
        righe = gruppo.sample(frac=1, random_state=SEME).head(MAX_PER_CATEGORIA)
        n_val = max(2, int(len(righe) * QUOTA_VALIDAZIONE))
        indice = CATEGORIE_CNN.index(categoria)
        for i, riga in enumerate(righe.itertuples()):
            img = Image.open(io.BytesIO(riga.image["bytes"]))
            maniche = indice_maniche(categoria, maniche_prodotto(riga.articleType, riga.productDisplayName))
            esempio = (np.asarray(quadrata_su_bianco(img)), indice, maniche)
            (val if i < n_val else train).append(esempio)
        print(f"  {categoria:15} {len(righe) - n_val:5} train  {n_val:4} val")

    # Secondo dataset: foto vere di capi non indossati (le tengo tutte: sono le più simili alle mie)
    print("Secondo dataset (clothing dataset):")
    tabella = pd.read_csv(CARTELLA_CLOTHING / "images.csv")
    tabella = tabella[~tabella["kids"]]  # niente vestiti da bambini
    tabella["categoria"] = tabella["label"].map(MAPPA_CLOTHING)
    tabella = tabella.dropna(subset=["categoria"])
    for categoria, gruppo in tabella.groupby("categoria"):
        righe = gruppo.sample(frac=1, random_state=SEME)
        n_val = max(2, int(len(righe) * QUOTA_VALIDAZIONE))
        indice = CATEGORIE_CNN.index(categoria)
        for i, riga in enumerate(righe.itertuples()):
            img = Image.open(CARTELLA_CLOTHING / "images" / f"{riga.image}.jpg")
            img.draft("RGB", (2 * LATO, 2 * LATO))  # le foto sono grandi: le JPEG si possono leggere già rimpicciolite
            maniche = indice_maniche(categoria, MANICHE_CLOTHING.get(riga.label))
            esempio = (np.asarray(quadrata_su_bianco(img)), indice, maniche)
            (val if i < n_val else train).append(esempio)
        print(f"  {categoria:15} {len(righe) - n_val:5} train  {n_val:4} val")
    return train, val


class FotoCapi(Dataset):
    """Un Dataset di PyTorch: sa dire quanti esempi ha (__len__) e dare l'i-esimo (__getitem__)."""

    def __init__(self, esempi, aumenta):
        self.esempi = esempi
        # Data augmentation: ogni volta la foto è un po' diversa (ritagliata, specchiata,
        # colori cambiati), così la rete impara il capo e non la singola foto
        passi = [T.ToImage()]
        if aumenta:
            passi += [
                # scale da 0.75 (prima 0.6): ritagliando troppo, una manica lunga tagliata sembra corta
                T.RandomResizedCrop(LATO, scale=(0.75, 1.0), ratio=(0.75, 1.33), antialias=True),
                T.RandomHorizontalFlip(),
                T.ColorJitter(0.3, 0.3, 0.3, 0.05),
            ]
        passi += [T.ToDtype(torch.float32, scale=True)]  # da 0..255 a 0..1
        self.trasforma = T.Compose(passi)

    def __len__(self):
        return len(self.esempi)

    def __getitem__(self, i):
        img, categoria, maniche = self.esempi[i]
        return self.trasforma(img), categoria, maniche


# ---------- 2. Modello ----------
class CnnTipo(nn.Module):
    """MobileNetV3-Small con due teste (categoria e maniche) + normalizzazione dentro il modello.

    Così il JavaScript deve solo passare i pixel divisi per 255 (0..1),
    senza ricordarsi le medie e deviazioni di ImageNet.
    """

    def __init__(self, n_categorie, n_maniche):
        super().__init__()
        self.rete = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.IMAGENET1K_V1)
        # L'ultimo strato diceva 1000 classi di ImageNet: lo tolgo (Identity = "lascia passare"),
        # così la rete dà le sue 1024 "caratteristiche" della foto, e ci metto sopra due teste
        ultimo = self.rete.classifier[-1]
        self.rete.classifier[-1] = nn.Identity()
        self.testa_categoria = nn.Linear(ultimo.in_features, n_categorie)
        self.testa_maniche = nn.Linear(ultimo.in_features, n_maniche)
        # register_buffer: numeri salvati nel modello ma che l'addestramento non cambia
        self.register_buffer("media", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1))
        self.register_buffer("dev", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1))

    def forward(self, x):  # x: (batch, 3, 128, 128) con valori 0..1
        caratteristiche = self.rete((x - self.media) / self.dev)
        return self.testa_categoria(caratteristiche), self.testa_maniche(caratteristiche)


def accuratezza(modello, caricatore):
    """Percentuale giusta al primo posto: (categorie, maniche). Le maniche solo dove si sanno."""
    modello.eval()  # modalità "esame": niente dropout
    giuste_c = totale_c = giuste_m = totale_m = 0
    with torch.no_grad():  # niente gradienti: più veloce
        for x, y_cat, y_man in caricatore:
            voti_cat, voti_man = modello(x)
            giuste_c += (voti_cat.argmax(1) == y_cat).sum().item()
            totale_c += len(y_cat)
            note = y_man != NESSUNA  # solo le foto con le maniche note
            giuste_m += (voti_man.argmax(1)[note] == y_man[note]).sum().item()
            totale_m += note.sum().item()
    return giuste_c / totale_c, giuste_m / max(1, totale_m)


def main():
    argomenti = argparse.ArgumentParser()
    argomenti.add_argument("--mie", help="backup dell'app con le mie foto")
    argomenti.add_argument("--fold", type=int, default=-1, help="0..3: escludi questo gruppo delle mie foto")
    argomenti.add_argument("--salta", default="", help="indici di mie foto da non usare (es. etichetta sbagliata): 3,25")
    arg = argomenti.parse_args()

    print("Carico il dataset…")
    train, val = carica_dataset()

    tenute = []  # (indice, immagine, categoria) delle mie foto escluse dall'addestramento in questo fold
    if arg.mie:
        salta = {int(x) for x in arg.salta.split(",") if x}
        usate = 0
        for i, (img, categoria, maniche) in enumerate(foto_del_backup(arg.mie)):
            if i in salta or categoria not in CATEGORIE_CNN:  # es. cappotti: la CNN non li conosce
                continue
            if i % N_FOLD == arg.fold:
                tenute.append((i, img, categoria))
                continue
            esempio = (np.asarray(quadrata_su_bianco(img)), CATEGORIE_CNN.index(categoria),
                       indice_maniche(categoria, maniche))
            train += [esempio] * RIPETI_MIE
            usate += 1
        print(f"Le mie foto: {usate} usate per allenare (×{RIPETI_MIE}), {len(tenute)} tenute da parte")

    # Quante foto insegnano le maniche, per tipo (Counter = conta quante volte compare ogni valore)
    conta_man = collections.Counter(m for _, _, m in train if m != NESSUNA)
    print("Maniche note nel train:", {MANICHE_CNN[m]: n for m, n in sorted(conta_man.items())})

    # Pesi delle classi: le categorie con poche foto (guanti: 18) contano di più nella loss,
    # altrimenti la rete imparerebbe a non dire mai "guanti"
    def pesi_classi(conta, n_classi):
        totale = sum(conta.values())
        # una classe senza foto (es. "tre quarti") ha peso 0: tanto non compare mai nella loss
        return torch.tensor([(totale / (n_classi * conta[i])) ** 0.5 if conta[i] else 0.0 for i in range(n_classi)])

    conta = collections.Counter(c for _, c, _ in train)
    pesi = pesi_classi(conta, len(CATEGORIE_CNN))
    pesi_man = pesi_classi(conta_man, len(MANICHE_CNN))

    carica_train = DataLoader(FotoCapi(train, aumenta=True), batch_size=BATCH, shuffle=True)
    carica_val = DataLoader(FotoCapi(val, aumenta=False), batch_size=256)

    modello = CnnTipo(len(CATEGORIE_CNN), len(MANICHE_CNN))
    perdita = nn.CrossEntropyLoss(weight=pesi, label_smoothing=0.1)
    # ignore_index: le foto con maniche NESSUNA (-1) non contano in questa loss
    perdita_man = nn.CrossEntropyLoss(weight=pesi_man, label_smoothing=0.1, ignore_index=NESSUNA)
    ottimizzatore = torch.optim.AdamW(modello.parameters(), lr=LR, weight_decay=1e-4)
    # cosine: il learning rate parte da LR e scende piano piano fino a ~0 all'ultima epoca
    pianifica = torch.optim.lr_scheduler.CosineAnnealingLR(ottimizzatore, T_max=EPOCHE * len(carica_train))

    migliore = -1.0
    CARTELLA_MODELLI.mkdir(exist_ok=True)
    for epoca in range(1, EPOCHE + 1):
        modello.train()
        inizio, somma = time.time(), 0.0
        for x, y_cat, y_man in carica_train:
            ottimizzatore.zero_grad()       # azzero i gradienti del passo prima
            voti_cat, voti_man = modello(x)
            loss = perdita(voti_cat, y_cat)  # quanto sbaglia la categoria
            # + quanto sbaglia le maniche (solo se nel batch c'è almeno una foto con le maniche note:
            #   altrimenti la media su zero foto darebbe "nan")
            if (y_man != NESSUNA).any():
                loss = loss + perdita_man(voti_man, y_man)
            loss.backward()                 # backpropagation: calcola i gradienti
            ottimizzatore.step()            # aggiorna i pesi
            pianifica.step()
            somma += loss.item() * len(y_cat)
        acc_cat, acc_man = accuratezza(modello, carica_val)
        print(f"epoca {epoca}: loss {somma / len(train):.3f}  validazione categorie {acc_cat:.1%}"
              f"  maniche {acc_man:.1%}  ({time.time() - inizio:.0f} s)")
        if acc_cat + acc_man > migliore:  # tengo solo il modello migliore visto finora (le due insieme)
            migliore = acc_cat + acc_man
            migliori = (acc_cat, acc_man)
            torch.save(modello.state_dict(), CARTELLA_DATI / "cnn-tipo.pt")

    modello.load_state_dict(torch.load(CARTELLA_DATI / "cnn-tipo.pt"))
    modello.eval()
    if arg.fold >= 0:
        # Validazione incrociata: classifico le mie foto tenute da parte e mi fermo qui
        risultati = {}
        with torch.no_grad():
            for i, img, categoria in tenute:
                x = torch.from_numpy(np.asarray(quadrata_su_bianco(img), dtype=np.float32) / 255).permute(2, 0, 1)[None]
                voti_cat, voti_man = modello(x)
                risultati[i] = {
                    "categorie": dict(zip(CATEGORIE_CNN, torch.softmax(voti_cat, 1)[0].tolist())),
                    "maniche": dict(zip(MANICHE_CNN, torch.softmax(voti_man, 1)[0].tolist())),
                }
        giuste = sum(max(risultati[i]["categorie"], key=risultati[i]["categorie"].get) == c for i, _, c in tenute)
        print(f"fold {arg.fold}: la CNN indovina {giuste}/{len(tenute)} delle mie foto mai viste")
        (CARTELLA_DATI / f"fold{arg.fold}.json").write_text(json.dumps(risultati), encoding="utf-8")
        return

    # ---------- 3. Esporto in ONNX ----------
    esempio = torch.rand(1, 3, LATO, LATO)
    torch.onnx.export(
        modello, (esempio,), CARTELLA_MODELLI / "cnn-tipo.onnx",
        input_names=["foto"], output_names=["voti", "voti_maniche"], dynamo=False, opset_version=17,
    )
    # Le informazioni che servono al JavaScript: ordine delle categorie e delle maniche, lato della foto
    info = {"categorie": CATEGORIE_CNN, "maniche": MANICHE_CNN, "lato": LATO,
            "validazione": round(migliori[0], 4), "validazione_maniche": round(migliori[1], 4)}
    (CARTELLA_MODELLI / "cnn-tipo.json").write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Salvato modelli/cnn-tipo.onnx (validazione categorie {migliori[0]:.1%}, maniche {migliori[1]:.1%})")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")  # la console di Windows non stampa → e ✗ senza
    main()
