"""L'esame finale: CNN, CLIP e i due insieme sulle MIE foto (da un backup dell'app).

Uso:
    python addestramento/confronta.py "C:/Users/Utente/Downloads/armadio-backup-….json"
    python addestramento/confronta.py "…json" --incrociata
Con --incrociata le probabilità della CNN vengono dai 4 fold di addestra_cnn.py --fold k
(ogni mia foto giudicata da una CNN che non l'ha mai vista in addestramento).

Le mie foto non sono mai state viste in addestramento: sono il vero "test set".
Stampa la percentuale di categorie (e maniche, per i capi che le hanno nel backup) giuste per:
  - la CNN da sola (non conosce i cappotti),
  - CLIP da solo (come in tipo.js),
  - la media delle due probabilità, con vari pesi.
"""
import json
import sys
import urllib.request

import numpy as np
import onnxruntime as ort
from PIL import Image

from comune import CARTELLA_APP, CARTELLA_DATI, CARTELLA_MODELLI, N_FOLD, foto_del_backup, quadrata_su_bianco

URL_CLIP = "https://huggingface.co/Xenova/mobileclip_s0/resolve/main/onnx/vision_model_fp16.onnx"


def softmax(x):
    e = np.exp(x - x.max())
    return e / e.sum()


# ---------- CNN ----------
info = json.loads((CARTELLA_MODELLI / "cnn-tipo.json").read_text(encoding="utf-8"))
sessione_cnn = ort.InferenceSession(str(CARTELLA_MODELLI / "cnn-tipo.onnx"))


def prob_cnn(img):
    """{"categorie": {categoria: probabilità}, "maniche": {maniche: probabilità}} secondo la CNN."""
    x = np.asarray(quadrata_su_bianco(img, info["lato"]), dtype=np.float32) / 255  # (128, 128, 3)
    x = x.transpose(2, 0, 1)[None]  # → (1, 3, 128, 128): PyTorch vuole i canali prima
    uscite = sessione_cnn.run(None, {"foto": x})
    risultato = {"categorie": dict(zip(info["categorie"], softmax(uscite[0][0]))), "maniche": {}}
    if len(uscite) > 1:  # i modelli vecchi non hanno la testa delle maniche
        risultato["maniche"] = dict(zip(info["maniche"], softmax(uscite[1][0])))
    return risultato


# ---------- CLIP (stessi passi di tipo.js + processore di Transformers.js) ----------
file_clip = CARTELLA_DATI / "mobileclip_s0_vision_fp16.onnx"
if not file_clip.exists():
    print("Scarico il modello CLIP…")
    urllib.request.urlretrieve(URL_CLIP, file_clip)
sessione_clip = ort.InferenceSession(str(file_clip))
testi = json.loads((CARTELLA_APP / "clip-testi.json").read_text(encoding="utf-8"))


def prob_clip(img, gruppi):
    # 1. come fotoSuBianco in tipo.js: sfondo bianco, lato massimo 256
    #    (prima il bianco, poi rimpicciolisco: vedi quadrata_su_bianco in comune.py)
    img = img.convert("RGBA")
    bianco = Image.new("RGBA", img.size, "white")
    bianco.alpha_composite(img)
    img = bianco.convert("RGB")
    scala = min(1, 256 / max(img.size))
    img = img.resize((round(img.width * scala), round(img.height * scala)), Image.BILINEAR)
    # 2. come il processore di MobileCLIP: lato corto a 256, ritaglio centrale 256×256, /255
    scala = 256 / min(img.size)
    img = img.resize((round(img.width * scala), round(img.height * scala)), Image.BILINEAR)
    sx, sy = (img.width - 256) // 2, (img.height - 256) // 2
    img = img.crop((sx, sy, sx + 256, sy + 256))
    x = (np.asarray(img, dtype=np.float32) / 255).transpose(2, 0, 1)[None]
    # il tipo di numeri che vuole il modello lo chiedo al modello stesso ("tensor(float)" = 32 bit)
    if sessione_clip.get_inputs()[0].type == "tensor(float16)":
        x = x.astype(np.float16)
    vettore = sessione_clip.run(None, {"pixel_values": x})[0][0].astype(np.float32)
    vettore /= np.linalg.norm(vettore)
    # 3. come classifica() in tipo.js: frase migliore per gruppo, softmax × 100
    nomi = list(gruppi)
    voti = np.array([max(np.array(v) @ vettore) for v in gruppi.values()])
    return dict(zip(nomi, softmax(100 * voti)))


def insieme(p_cnn, p_clip, peso_cnn):
    """Media pesata: per polo e cappotti la CNN dà 0 (non li conosce)."""
    return {c: peso_cnn * p_cnn.get(c, 0) + (1 - peso_cnn) * p_clip[c] for c in p_clip}


def main():
    capi = foto_del_backup(sys.argv[1])
    print(f"{len(capi)} capi nel backup\n")
    incrociata = "--incrociata" in sys.argv
    dai_fold = {}  # {indice della foto: probabilità della CNN che non l'ha vista}
    if incrociata:
        for k in range(N_FOLD):
            dati = json.loads((CARTELLA_DATI / f"fold{k}.json").read_text(encoding="utf-8"))
            dai_fold.update({int(i): p for i, p in dati.items()})
    pesi = [0, 0.25, 0.5, 0.75, 1]
    giuste = {p: 0 for p in pesi}
    giuste_man = {p: 0 for p in pesi}
    contate = contate_man = 0
    for indice, (img, vera, maniche) in enumerate(capi):
        if incrociata and indice not in dai_fold:
            continue  # foto non usata dalla validazione incrociata (es. etichetta sbagliata, cappotti)
        p_cnn = dai_fold[indice] if incrociata else prob_cnn(img)
        p_clip = prob_clip(img, testi["categorie"])
        contate += 1
        riga = []
        for p in pesi:
            prob = insieme(p_cnn["categorie"], p_clip, p)
            scelta = max(prob, key=prob.get)  # argmax del dizionario
            giuste[p] += scelta == vera
            riga.append(f"{scelta}{'' if scelta == vera else '✗'}")
        print(f"{vera:14} → CLIP {riga[0]:16} CNN {riga[-1]:16} metà-metà {riga[2]}")
        if maniche and p_cnn["maniche"]:
            # Maniche: stessa media pesata, tra la testa "maniche" della CNN e le frasi di CLIP
            p_man_clip = prob_clip(img, testi["maniche"])
            contate_man += 1
            riga = []
            for p in pesi:
                prob = insieme(p_cnn["maniche"], p_man_clip, p)
                scelta = max(prob, key=prob.get)
                giuste_man[p] += scelta == maniche
                riga.append(f"{scelta}{'' if scelta == maniche else '✗'}")
            print(f"   maniche {maniche:13} → CLIP {riga[0]:15} CNN {riga[-1]:15} metà-metà {riga[2]}")
    print()
    for p in pesi:
        print(f"peso CNN {p:4}: categorie {giuste[p]}/{contate} ({giuste[p] / contate:.0%})", end="")
        if contate_man:
            print(f"   maniche {giuste_man[p]}/{contate_man} ({giuste_man[p] / contate_man:.0%})", end="")
        print()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")  # la console di Windows non stampa → e ✗ senza
    main()
