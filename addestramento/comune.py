"""Cose usate sia da addestra_cnn.py sia da confronta.py.

Tutto ciò che riguarda "come si prepara una foto" deve essere IDENTICO
qui in Python e in JavaScript (cnn.js), altrimenti il modello nel browser
vede immagini diverse da quelle su cui si è allenato e sbaglia.
"""
import base64
import io
import json
from pathlib import Path

from PIL import Image

# Cartelle: i dati grandi stanno FUORI da OneDrive, i modelli finiti dentro l'app
CARTELLA_APP = Path(__file__).resolve().parent.parent
CARTELLA_DATI = Path.home() / "armadio-dati"
CARTELLA_MODELLI = CARTELLA_APP / "modelli"

# Validazione incrociata sulle mie foto: in quanti gruppi le divido
N_FOLD = 4

# Lato (in pixel) delle foto che entrano nella CNN
LATO = 128

# Le categorie che la CNN impara, nell'ordine delle sue uscite.
# Manca "cappotti": nei dataset giacche e cappotti sono insieme ("Outwear"), quindi per la CNN
# sono tutti "giacche"; a distinguere i cappotti ci pensa CLIP.
CATEGORIE_CNN = [
    "maglie", "maglie intime", "top", "camicie", "polo", "felpe", "maglioni",
    "pantaloni", "pantaloncini", "gonne", "vestiti", "scarpe", "giacche",
    "borse", "calze/collant", "sciarpe", "cappelli", "guanti",
]

# Tipo del dataset (articleType, in inglese) -> mia categoria.
# I tipi non elencati (orologi, trucchi, abiti indiani…) vengono ignorati.
MAPPA_DATASET = {
    "Tshirts": "maglie", "Lounge Tshirts": "maglie",
    "Innerwear Vests": "maglie intime",
    "Tops": "top", "Camisoles": "top",
    "Shirts": "camicie",
    "Sweatshirts": "felpe",
    "Sweaters": "maglioni",
    "Jeans": "pantaloni", "Trousers": "pantaloni", "Track Pants": "pantaloni",
    "Leggings": "pantaloni", "Jeggings": "pantaloni", "Capris": "pantaloni", "Lounge Pants": "pantaloni",
    "Shorts": "pantaloncini", "Lounge Shorts": "pantaloncini",
    "Skirts": "gonne",
    "Dresses": "vestiti",
    "Casual Shoes": "scarpe", "Sports Shoes": "scarpe", "Heels": "scarpe", "Flats": "scarpe",
    "Formal Shoes": "scarpe", "Sandals": "scarpe", "Flip Flops": "scarpe", "Booties": "scarpe",
    "Sports Sandals": "scarpe",
    "Jackets": "giacche", "Blazers": "giacche", "Rain Jacket": "giacche", "Waistcoat": "giacche",
    "Nehru Jackets": "giacche",
    "Handbags": "borse", "Backpacks": "borse", "Clutches": "borse", "Duffel Bag": "borse",
    "Laptop Bag": "borse", "Messenger Bag": "borse", "Rucksacks": "borse",
    "Socks": "calze/collant", "Stockings": "calze/collant", "Tights": "calze/collant",
    "Scarves": "sciarpe", "Stoles": "sciarpe", "Mufflers": "sciarpe",
    "Caps": "cappelli", "Hat": "cappelli",
    "Gloves": "guanti",
}


# Secondo dataset: "clothing dataset" di Alexey Grigorev (CC0), ~5000 foto VERE di vestiti
# non indossati, fatte da persone qualsiasi (github.com/alexeygrigorev/clothing-dataset).
# Serve perché nel primo dataset quasi tutti i capi sono indossati da modelle,
# mentre le mie foto mostrano il capo da solo.
CARTELLA_CLOTHING = CARTELLA_DATI / "clothing-dataset"
MAPPA_CLOTHING = {
    "T-Shirt": "maglie", "Longsleeve": "maglie", "Undershirt": "maglie intime", "Top": "top",
    "Shirt": "camicie", "Blouse": "camicie", "Polo": "polo", "Hoodie": "felpe",
    "Pants": "pantaloni", "Shorts": "pantaloncini", "Skirt": "gonne", "Dress": "vestiti",
    "Shoes": "scarpe", "Outwear": "giacche", "Blazer": "giacche", "Hat": "cappelli",
}


# ----- Maniche (la seconda "testa" della CNN) -----
# Stesso ordine e stessi nomi del menu "Maniche" dell'app (MANICHE in app.js)
MANICHE_CNN = ["senza maniche", "corte", "tre quarti", "lunghe"]
# Le categorie che hanno le maniche (come CON_MANICHE in app.js): per le altre la testa non impara niente
CON_MANICHE = ["maglie", "maglie intime", "top", "camicie", "polo", "felpe", "maglioni", "vestiti"]

# Clothing dataset: alcune etichette dicono anche le maniche.
# T-Shirt e Longsleeve sono entrambe "maglie": per distinguerle la rete DEVE guardare le maniche.
MANICHE_CLOTHING = {"T-Shirt": "corte", "Longsleeve": "lunghe", "Polo": "corte", "Hoodie": "lunghe"}

# Dataset prodotto: le maniche le capisco dal nome ("… Sleeveless Top") o, se non lo dice, dal tipo
PAROLE_MANICHE = [
    (("sleeveless", "tank", "strappy", "spaghetti", "halter"), "senza maniche"),
    (("short sleeve", "half sleeve", "cap sleeve"), "corte"),
    (("3/4 sleeve", "three quarter", "three-quarter"), "tre quarti"),
    (("full sleeve", "long sleeve"), "lunghe"),
]
MANICHE_TIPO = {
    "Tshirts": "corte", "Lounge Tshirts": "corte", "Camisoles": "senza maniche",
    "Innerwear Vests": "senza maniche", "Sweatshirts": "lunghe", "Sweaters": "lunghe",
}


def maniche_prodotto(tipo: str, nome: str) -> str | None:
    """Maniche di un capo del dataset prodotto, o None se non si sa (quella foto non insegna le maniche)."""
    nome = (nome or "").lower()
    for parole, maniche in PAROLE_MANICHE:
        if any(p in nome for p in parole):  # any(...) come in JavaScript .some(...)
            return maniche
    return MANICHE_TIPO.get(tipo)


def quadrata_su_bianco(img: Image.Image, lato: int = LATO) -> Image.Image:
    """Mette la foto al centro di un quadrato bianco (senza deformarla) e la porta a lato×lato.

    Le parti trasparenti (foto scontornate con "Copia soggetto") diventano bianche,
    come lo sfondo delle foto del dataset.
    Ordine importante (uguale a fotoPerCnn in cnn.js): PRIMA lo sfondo bianco, POI rimpicciolisco.
    Al contrario, i pixel trasparenti (che dentro sono neri) "sbavano" sui bordi del capo.
    """
    img = img.convert("RGBA")
    bianco = Image.new("RGBA", img.size, (255, 255, 255, 255))
    bianco.alpha_composite(img)  # la foto sopra al foglio bianco
    img = bianco.convert("RGB")
    scala = lato / max(img.size)
    nuova = (max(1, round(img.width * scala)), max(1, round(img.height * scala)))
    img = img.resize(nuova, Image.BILINEAR)
    quadrato = Image.new("RGB", (lato, lato), (255, 255, 255))
    quadrato.paste(img, ((lato - img.width) // 2, (lato - img.height) // 2))  # al centro
    return quadrato


def foto_del_backup(percorso: Path):
    """Legge un backup dell'app e restituisce [(immagine PIL, categoria, maniche)]."""
    dati = json.loads(Path(percorso).read_text(encoding="utf-8"))
    capi = []
    for capo in dati["capi"]:
        # la foto è scritta come "data:image/png;base64,AAAA…": tengo la parte dopo la virgola
        b64 = capo["foto"].split(",", 1)[1]
        img = Image.open(io.BytesIO(base64.b64decode(b64)))
        img.load()
        capi.append((img, capo["categoria"], capo.get("maniche", "")))
    return capi
