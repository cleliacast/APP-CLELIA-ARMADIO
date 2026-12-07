"""Fase 9: addestro l'IA che capisce le frasi (TF-IDF + regressione logistica).

Uso:
    python addestramento/addestra_frasi.py

 1. genero le frasi di addestramento (frasi.py);
 2. TF-IDF: ogni frase diventa un vettore di numeri, uno per ogni "pezzo" (feature):
    parole, coppie di parole vicine, e pezzetti di 3-4 lettere (reggono gli errori di battitura:
    "stnaca" ha in comune con "stanca" i pezzetti "<st", "ca>"…);
 3. una regressione logistica per ogni domanda (occasione, umore, copertura, freddo);
 4. misuro su FRASI_TEST (scritte a mano) ed esporto tutto in modelli/frasi.json,
    che frasi.js usa nel browser rifacendo gli stessi calcoli.

IMPORTANTE: analizza() deve restare identica alla funzione analizza() di frasi.js.
"""
import json
import sys
import re
import unicodedata

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

from comune import CARTELLA_MODELLI
from frasi import DOMANDE, FRASI_TEST, NESSUNA, genera_frasi

N_FRASI = 12000
C = 4.0  # quanto poco "frenare" la regressione (C grande = regolarizzazione debole)


def normalizza(testo: str) -> list[str]:
    """minuscole, senza accenti, solo lettere e numeri → lista di parole."""
    testo = unicodedata.normalize("NFD", testo.lower())
    testo = "".join(ch for ch in testo if unicodedata.category(ch) != "Mn")  # toglie gli accenti
    return re.sub(r"[^a-z0-9]+", " ", testo).split()


def fascia_gradi(n: int) -> str:
    """Per il modello "38" è solo una parola: gli dico io se è tanto o poco."""
    if n <= 10:
        return "gelo"
    if n <= 18:
        return "fresco"
    if n <= 26:
        return "mite"
    return "caldo"


def analizza(testo: str) -> list[str]:
    """Le feature di una frase (con ripetizioni: TF-IDF le conta)."""
    parole = normalizza(testo)
    feature = []
    for i, p in enumerate(parole):
        feature.append("w:" + p)
        # "38 gradi" → feature "t:caldo" (numero seguito da una parola che inizia con "grad")
        if p.isdigit() and i + 1 < len(parole) and parole[i + 1].startswith("grad"):
            feature.append("t:" + fascia_gradi(int(p)))
        if i > 0:
            feature.append("b:" + parole[i - 1] + "_" + p)
        segnata = "<" + p + ">"  # < e > segnano inizio e fine parola
        for n in (3, 4):
            for j in range(len(segnata) - n + 1):
                feature.append("c:" + segnata[j:j + n])
    return feature


def main():
    esempi = genera_frasi(N_FRASI)
    testi = [t for t, _ in esempi]
    print("Esempi di frasi generate:")
    for t, e in esempi[:4]:
        print("  ", t, "→", {k: v for k, v in e.items() if v != NESSUNA})

    # min_df=3: ignoro i pezzi che compaiono in meno di 3 frasi (errori rari, rumore)
    tfidf = TfidfVectorizer(analyzer=analizza, sublinear_tf=True, min_df=3, lowercase=False)
    X = tfidf.fit_transform(testi)
    print(f"\n{X.shape[1]} feature")

    test_testi = [f[0] for f in FRASI_TEST]
    X_test = tfidf.transform(test_testi)

    modelli = {}
    for k, domanda in enumerate(DOMANDE):
        y = [e[domanda] for _, e in esempi]
        reg = LogisticRegression(C=C, max_iter=3000)
        reg.fit(X, y)
        vere = [f[1 + k] or NESSUNA for f in FRASI_TEST]
        previste = reg.predict(X_test)
        giuste = sum(v == p for v, p in zip(vere, previste))
        print(f"{domanda:10} test {giuste}/{len(vere)}")
        for testo, v, p in zip(test_testi, vere, previste):
            if v != p:
                print(f"     ✗ «{testo}»: {p} invece di {v}")
        modelli[domanda] = {
            "classi": list(reg.classes_),
            # coef_: (classi × feature); arrotondo a 3 decimali per un file più leggero
            "pesi": np.round(reg.coef_, 3).tolist(),
            "bias": np.round(reg.intercept_, 3).tolist(),
        }

    # Le tengo TUTTE: se ne togliessi qualcuna, nel browser la lunghezza del vettore
    # (la normalizzazione L2 di TF-IDF) verrebbe diversa e i risultati non sarebbero identici.
    export = {
        "feature": list(tfidf.get_feature_names_out()),  # nome della feature i-esima
        "idf": np.round(tfidf.idf_, 4).tolist(),         # il suo idf
        "modelli": modelli,
    }
    CARTELLA_MODELLI.mkdir(exist_ok=True)
    percorso = CARTELLA_MODELLI / "frasi.json"
    percorso.write_text(json.dumps(export, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"\nSalvato {percorso.name}: {len(export["feature"])} feature, {percorso.stat().st_size / 1e3:.0f} KB")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")  # la console di Windows non stampa → e ✗ senza
    main()
