"""Fase 9: i dati per insegnare all'app a capire le frasi tipo
"stasera esco con le amiche, sono stanchissima e fa un freddo cane".

Non esiste un dataset già pronto, quindi lo costruisco io:
 - per ogni "domanda" (occasione, umore, copertura, freddo) e ogni risposta possibile
   scrivo tanti PEZZI di frase che la esprimono;
 - genera_frasi() li combina a caso in frasi complete (con pezzi di riempimento ed errori
   di battitura finti), e ogni frase ha l'etichetta giusta per ogni domanda;
 - FRASI_TEST sono frasi scritte a mano, "naturali", che NON vengono dai pezzi:
   servono a misurare se il modello capisce davvero o ha solo imparato a memoria.

Le etichette sono identiche ai testi dei menu dell'app (OCCASIONI, UMORI, COPERTURE in stile.js).
"Nessuna" = la frase non dice niente su quella domanda (il menu resta com'è).
"""
import random

NESSUNA = "nessuna"

PEZZI = {
    "occasione": {
        "tutti i giorni": [
            "una giornata normale", "devo fare commissioni", "vado a fare la spesa", "giro per la città",
            "vado al supermercato", "esco a fare due passi", "vado dal medico", "pranzo da mia nonna",
            "vado in centro a fare un giro", "niente di speciale oggi", "devo andare in posta",
            "prendo un caffè con un'amica", "giornata qualsiasi", "vado in farmacia", "porto fuori il cane",
            "vado a trovare i miei", "faccio un giro al mercato", "giornata in casa e poi due commissioni",
            "solo cose di tutti i giorni", "vado in banca", "devo sbrigare delle faccende",
            "pranzo in famiglia", "vado dal parrucchiere", "una passeggiata al parco",
        ],
        "università": [
            "vado all'università", "ho lezione", "ho lezione alle nove", "devo andare in facoltà",
            "ho un esame", "giornata in biblioteca a studiare", "vado a seguire i corsi",
            "ho ricevimento con il professore", "ho laboratorio", "lezione di machine learning",
            "vado in uni", "devo andare all'uni", "ho l'esame orale", "c'è un seminario in dipartimento",
            "studio in aula studio", "lezioni tutto il giorno", "ho la discussione del progetto",
            "devo consegnare la tesina", "vado al dipartimento", "ho tre ore di statistica",
            "giornata di corsi", "vado a lezione", "ho un appello", "studio con i colleghi di corso",
        ],
        "sabato sera": [
            "stasera esco", "esco con le amiche stasera", "vado a ballare", "serata in discoteca",
            "cena fuori", "aperitivo con le amiche", "ho una festa", "vado a una festa di compleanno",
            "ho un appuntamento stasera", "esco a cena con il mio ragazzo", "serata in un locale",
            "vado a un concerto", "è sabato sera", "usciamo per un drink", "si va a ballare",
            "cena elegante", "serata speciale", "vado in un pub con gli amici", "festa di laurea",
            "esco stasera tardi", "ho una cena importante", "andiamo in disco", "serata al cocktail bar",
            "matrimonio di mia cugina",
        ],
    },
    "umore": {
        "allegra: voglio colori vivaci": [
            "sono felicissima", "sono di buon umore", "mi sento allegra", "oggi sono carica",
            "voglio colori vivaci", "voglio qualcosa di colorato", "ho voglia di colore",
            "mi sento solare", "sono euforica", "voglio sentirmi vivace", "sono contentissima",
            "voglio osare con i colori", "mi sento piena di energia", "sono di ottimo umore",
            "voglio un look allegro", "ho voglia di colori accesi", "sono troppo felice",
            "mi sento frizzante", "voglio qualcosa che metta allegria", "sono gasatissima",
        ],
        "tranquilla: colori calmi": [
            "voglio qualcosa di sobrio", "colori calmi", "mi sento tranquilla", "voglio passare inosservata",
            "niente colori sgargianti", "voglio un look semplice", "sono un po' giù",
            "mi sento malinconica", "colori neutri", "qualcosa di discreto", "oggi sono pensierosa",
            "voglio toni tenui", "sono un po' triste", "niente di vistoso", "voglio stare sul classico",
            "mi sento rilassata", "voglio colori scuri", "qualcosa di minimal", "sono serena",
            "non voglio dare nell'occhio",
        ],
        "stanca: voglio stare comoda": [
            "sono stanchissima", "sono distrutta", "ho dormito poco", "voglio stare comoda",
            "voglio stare comodissima", "niente di scomodo", "ho mal di testa", "sono a pezzi",
            "voglio qualcosa di comodo", "sono stanca morta", "giornata pesante, voglio comodità",
            "non ho voglia di niente", "mi sento fiacca", "sono esausta", "ho sonno",
            "voglio vestirmi comoda", "sono cotta", "zero energie", "ho la schiena a pezzi",
            "sono sfinita",
        ],
    },
    "copertura": {
        "poco (spalle e gambe libere)": [
            "voglio scoprirmi un po'", "voglio stare scoperta", "spalle scoperte",
            "voglio mostrare le gambe", "qualcosa di scollato", "senza maniche", "voglio essere sexy",
            "gambe libere", "voglio qualcosa di corto", "voglio mostrare le spalle",
            "voglio una gonna corta", "qualcosa di leggero e scoperto", "voglio abbronzarmi le braccia",
            "pancia scoperta", "qualcosa di provocante",
        ],
        "a metà": [
            "né troppo coperta né troppo scoperta", "una via di mezzo", "un po' coperta",
            "coperta il giusto", "maniche corte e gonna al ginocchio", "non troppo scoperta",
            "coperta a metà", "un giusto mezzo", "né scollata né accollata", "mezze maniche",
            "con le maniche corte", "scoperta solo un po'",
        ],
        "tanto (maniche lunghe, gambe coperte)": [
            "voglio stare coperta", "voglio coprirmi bene", "maniche lunghe", "niente scollature",
            "gambe coperte", "voglio essere tutta coperta", "non voglio far vedere le gambe",
            "qualcosa di accollato", "vado in chiesa", "voglio coprire le braccia",
            "niente gonne corte", "voglio qualcosa di castigato", "coperta dalla testa ai piedi",
            "pantaloni lunghi e maniche lunghe", "devo vedere i nonni, meglio coperta",
        ],
    },
    "freddo": {
        "caldo": [
            "fa caldissimo", "si muore di caldo", "c'è un caldo pazzesco", "oggi c'è afa",
            "sto sudando", "ci sono 35 gradi", "che caldo", "giornata estiva", "c'è un sole che spacca",
            "fa molto caldo", "c'è lo scirocco", "si soffoca", "è piena estate", "caldo torrido",
            "ci sono quaranta gradi",
        ],
        "tiepido": [
            "fa abbastanza caldo", "giornata tiepida", "c'è un bel sole", "si sta bene fuori",
            "temperatura piacevole", "è primavera", "fa caldino", "c'è un clima mite", "ci sono 22 gradi",
            "né caldo né freddo", "giornata soleggiata e mite", "si sta bene in maniche corte",
            "aria tiepida", "c'è un bel tempo",
        ],
        "fresco": [
            "fa un po' fresco", "c'è un venticello fresco", "fa freschino", "giornata fresca",
            "fa un po' freddo", "è nuvoloso e fresco", "la sera rinfresca", "piove", "ci sono 15 gradi",
            "fa freddino", "c'è vento", "è autunno", "c'è umido", "tempo incerto, un po' fresco",
        ],
        "gelo": [
            "fa freddissimo", "si gela", "fa un freddo cane", "c'è un gelo", "ci sono 3 gradi", "nevica",
            "sto congelando", "freddo polare", "c'è una tramontana gelida", "muoio di freddo",
            "fa molto freddo", "gelo totale", "ci sono zero gradi", "è pieno inverno", "fa un freddo assurdo",
        ],
    },
}

# Temperature (minimo, massimo) per ogni risposta sul freddo, per le frasi "ci sono N gradi"
GRADI = {"caldo": (28, 42), "tiepido": (19, 27), "fresco": (12, 18), "gelo": (0, 10)}

# Pezzi che non dicono niente (rendono le frasi più realistiche)
RIEMPITIVI = [
    "ciao", "allora", "boh", "non so cosa mettermi", "aiutami tu", "cosa mi metto?", "help",
    "oggi", "domani", "uffa", "dimmi tu", "consigliami", "vediamo", "mmm", "che mi metto",
    "dai", "per favore", "ho l'armadio pieno e niente da mettere",
]
CONGIUNZIONI = [", ", " e ", ". ", " ma ", ", però ", " poi ", " - ", " e poi ", " quindi "]


def errore_di_battitura(parola: str) -> str:
    """Un errore a caso: lettera saltata, doppia o scambiata con la vicina."""
    if len(parola) < 4:
        return parola
    i = random.randrange(1, len(parola) - 1)
    tipo = random.choice(["salta", "doppia", "scambia"])
    if tipo == "salta":
        return parola[:i] + parola[i + 1:]
    if tipo == "doppia":
        return parola[:i] + parola[i] + parola[i:]
    return parola[:i - 1] + parola[i] + parola[i - 1] + parola[i + 1:]


def sporca(frase: str) -> str:
    """Come scrivo io al telefono: niente accenti, maiuscole a caso, qualche errore."""
    if random.random() < 0.3:
        frase = frase.replace("à", "a'").replace("è", "e'").replace("ù", "u'").replace("ò", "o'")
    if random.random() < 0.2:
        frase = frase.upper() if random.random() < 0.2 else frase.capitalize()
    parole = [errore_di_battitura(p) if random.random() < 0.08 else p for p in frase.split(" ")]
    return " ".join(parole)


def genera_frasi(n: int, seme: int = 0):
    """n frasi a caso: [(testo, {domanda: etichetta})]."""
    random.seed(seme)
    esempi = []
    for _ in range(n):
        etichette, pezzi = {}, []
        for domanda, risposte in PEZZI.items():
            # ogni domanda compare nella frase con probabilità 0.55, altrimenti "nessuna"
            if random.random() < 0.55:
                risposta = random.choice(list(risposte))
                etichette[domanda] = risposta
                if domanda == "freddo" and random.random() < 0.25:
                    # a volte la temperatura in numeri: "ci sono 31 gradi"
                    n = random.randint(*GRADI[risposta])
                    pezzi.append(random.choice(["ci sono {} gradi", "{} gradi", "fuori ci sono {} gradi"]).format(n))
                else:
                    pezzi.append(random.choice(risposte[risposta]))
            else:
                etichette[domanda] = NESSUNA
        for _ in range(random.choice([0, 0, 1, 1, 2])):
            pezzi.append(random.choice(RIEMPITIVI))
        if not pezzi:
            pezzi.append(random.choice(RIEMPITIVI))
        random.shuffle(pezzi)
        testo = pezzi[0]
        for p in pezzi[1:]:
            testo += random.choice(CONGIUNZIONI) + p
        esempi.append((sporca(testo), etichette))
    return esempi


# Frasi di prova scritte a mano, con parole diverse dai pezzi qui sopra.
# (occasione, umore, copertura, freddo); None = "nessuna"
O_GG, O_UNI, O_SERA = "tutti i giorni", "università", "sabato sera"
U_ALL, U_CALMA, U_STANCA = "allegra: voglio colori vivaci", "tranquilla: colori calmi", "stanca: voglio stare comoda"
C_POCO, C_META, C_TANTO = "poco (spalle e gambe libere)", "a metà", "tanto (maniche lunghe, gambe coperte)"
FRASI_TEST = [
    ("stasera vado a ballare con le ragazze e sono super felice", O_SERA, U_ALL, None, None),
    ("domani ho l'esame di analisi, sono stanca morta e fuori si gela", O_UNI, U_STANCA, None, "gelo"),
    ("devo solo fare la spesa, voglio stare comoda", O_GG, U_STANCA, None, None),
    ("cena con il mio ragazzo, voglio essere sexy", O_SERA, None, C_POCO, None),
    ("fa un caldo boia e ho lezione", O_UNI, None, None, "caldo"),
    ("aperitivo in spiaggia, c'è un sole bellissimo", O_SERA, None, None, "tiepido"),
    ("oggi piove e devo andare in biblioteca", O_UNI, None, None, "fresco"),
    ("mi sento giù, voglio qualcosa di semplice", None, U_CALMA, None, None),
    ("sono felicissima!! voglio un sacco di colore", None, U_ALL, None, None),
    ("vado a messa con mia nonna, meglio stare coperta", None, None, C_TANTO, None),
    ("che freddo oggi, giro in centro", O_GG, None, None, "gelo"),
    ("lezione alle 8, ho dormito tre ore", O_UNI, U_STANCA, None, None),
    ("festa a casa di marta stasera", O_SERA, None, None, None),
    ("fa freschino e sono di buon umore", None, U_ALL, None, "fresco"),
    ("voglio mostrare le gambe stasera in disco", O_SERA, None, C_POCO, None),
    ("esame scritto stamattina, voglio passare inosservata", O_UNI, U_CALMA, None, None),
    ("giornata normale, si sta bene fuori", O_GG, None, None, "tiepido"),
    ("ci sono 38 gradi e devo andare in posta", O_GG, None, None, "caldo"),
    ("nevica!! e ho lezione", O_UNI, None, None, "gelo"),
    ("voglio coprirmi tutta, maniche lunghe", None, None, C_TANTO, None),
    ("non troppo scollata e non troppo coperta, una via di mezzo", None, None, C_META, None),
    ("sono distrutta, oggi solo commissioni", O_GG, U_STANCA, None, None),
    ("serata elegante a teatro", O_SERA, None, None, None),
    ("sono tranquilla, colori neutri per l'università", O_UNI, U_CALMA, None, None),
    ("c'e un vento freddo e vado dal dottore", O_GG, None, None, "fresco"),
    ("sono carichissima, stasera si esce!", O_SERA, U_ALL, None, None),
    ("ho sonno e fa freddissimo", None, U_STANCA, None, "gelo"),
    ("primavera piena, aperitivo con le amiche", O_SERA, None, None, "tiepido"),
    ("vado a studiare in aula studio, voglio stare comoda", O_UNI, U_STANCA, None, None),
    ("voglio qualcosa senza maniche, fa caldissimo", None, None, C_POCO, "caldo"),
    ("cosa mi metto?", None, None, None, None),
    ("oggi niente di che, passeggiata col cane", O_GG, None, None, None),
    ("stasera concerto, voglio colori accesi", O_SERA, U_ALL, None, None),
    ("ricevimento col prof, meglio sobria", O_UNI, U_CALMA, None, None),
    ("fa un frddo cane e sono stnaca", None, U_STANCA, None, "gelo"),
    ("vado in uni, c'e afa", O_UNI, None, None, "caldo"),
    ("mezze maniche e un po' fresco", None, None, C_META, "fresco"),
    ("compleanno di giulia stasera, sono contenta", O_SERA, U_ALL, None, None),
    ("devo andare in banca e in farmacia", O_GG, None, None, None),
    ("voglio stare coperta che fa freddo", None, None, C_TANTO, "gelo"),
]
DOMANDE = ["occasione", "umore", "copertura", "freddo"]
