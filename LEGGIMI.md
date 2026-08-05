# Ricariche Omoda 7

App per registrare le ricariche notturne dell'auto elettrica e generare un report PDF
da condividere con i vicini di casa.

È una **PWA**: si installa sul telefono Android dal browser, appare fra le app con la
sua icona e **funziona completamente offline** (nessun dato esce dal telefono).

---

## Cosa fa

- **Ricariche** — data, ore di ricarica e kWh caricati. Le ore si possono scrivere sia
  come `7,5` sia come `7:30`. Tocca una riga per modificarla o eliminarla.
- **Lettura dal display** — invece di digitare, si fotografa il pannello del caricatore:
  l'app ritaglia, pulisce l'immagine e ricava durata e kWh. I valori vanno sempre
  confermati a mano prima del salvataggio. Funziona offline (vedi sotto).
- **Report** — scegli un periodo (o usa i preset: mese corrente, mese scorso, ultimi
  3 mesi, anno, tutto) e genera un PDF con riepilogo, dettaglio giornaliero e totali.
  Su Android si apre direttamente il menu di condivisione (WhatsApp, email, ecc.).
- **Impostazioni** — nome del veicolo, intestatario/interno da stampare sul report e
  prezzo €/kWh. Se il prezzo è impostato, il report calcola anche l'importo da
  rimborsare; se lo lasci vuoto, il report mostra solo l'energia.
- **Backup** — esporta/importa un file JSON con tutte le ricariche.

---

## Come metterla sul telefono

L'app deve essere servita via **HTTPS** (o da `localhost`) perché Android la consideri
installabile. Ecco le due strade, dalla più comoda.

### Opzione A — GitHub Pages (consigliata, gratuita e definitiva)

1. Crea un repository su GitHub, anche privato → poi rendilo pubblico solo se vuoi.
2. Carica il contenuto di questa cartella (`index.html`, `app.css`, `app.js`, `pdf.js`,
   `sw.js`, `manifest.webmanifest`, cartella `icons/`).
3. Nel repository: **Settings → Pages → Source: Deploy from a branch → main / (root)**.
4. Dopo un minuto avrai un indirizzo tipo `https://tuonome.github.io/ricariche/`.
5. Aprilo con **Chrome su Android** → menu ⋮ → **Installa app** (oppure
   *Aggiungi a schermata Home*).

Da quel momento funziona anche in aereo: i file restano nella cache del telefono.

### Opzione B — prova rapida dal PC, sulla stessa rete Wi-Fi

Dalla cartella che contiene `omoda-ricariche`:

```bash
python -m http.server 8765 --directory omoda-ricariche
```

Poi trova l'IP del PC (`ipconfig`, voce *Indirizzo IPv4*, es. `192.168.1.42`) e apri dal
telefono `http://192.168.1.42:8765`.

L'app funziona e si possono creare i PDF, ma su `http://` Android **non** offre
l'installazione come app: per quella serve l'opzione A.

---

## Aggiornare l'app

Quando modifichi un file, cambia anche il numero di versione in `sw.js`:

```js
const CACHE = 'omoda7-v2';   // era omoda7-v1
```

Senza questo, i telefoni che hanno già l'app installata continuerebbero a usare la
versione vecchia in cache.

---

## Come funziona la lettura della foto

Tutto sul telefono, nessun servizio esterno. La catena è in `ocr.js`:

1. **Ritaglio** — l'utente trascina un riquadro sui soli numeri. È il singolo fattore
   che incide di più sulla precisione.
2. **Pulizia** — ingrandimento, sfocatura leggera (salda i puntini della matrice del
   display in tratti pieni), poi binarizzazione. Due strategie di soglia: **Otsu**
   globale e **adattiva locale**, quest'ultima indispensabile quando un riflesso
   illumina solo metà display.
3. **Lettura** — Tesseract con lista di caratteri ristretta a cifre, `.`, `:` e `KWhAV`.
4. **Voto di maggioranza** — la lettura viene ripetuta con 4 elaborazioni diverse e un
   numero è accettato **solo se almeno due concordano**. Un errore di lettura raramente
   si ripete identico, un numero vero sì.
5. **Controllo di plausibilità** — kWh diviso ore dà la potenza media: fuori
   dall'intervallo di una presa domestica (0,7–25 kW) i valori vengono marcati incerti.

Misurato su display sintetici in 8 condizioni (riflessi, inclinazione, sfocatura,
compressione): **8/8 corretti con ritaglio stretto, 0 valori errati**. Sulla foto intera
senza ritaglio la resa cala e possono comparire errori — per questo il riquadro è
obbligatorio e la conferma manuale non è mai saltabile.

Il motore (`ocr/`, circa 9,6 MB) **non** viene scaricato all'installazione: arriva alla
prima foto e da lì resta in cache per sempre, quindi le letture successive funzionano
anche senza campo.

## Impostazione grafica

Ispirata alla campagna **"Everything is Essential"** (Uncommon Creative Studio) e alla
filosofia **"Art in Motion"** del marchio: non fantascienza fredda ma **massimalismo
sensoriale** — accumulo invece di riduzione, colore stratificato invece di un accento
solo, movimento lento e ripetibile in stile ASMR.

- **Luce ambientale** — tre aloni colorati che derivano lentamente sullo sfondo,
  rimando alle 256 modalità di luce dell'abitacolo. Si fermano con
  `prefers-reduced-motion`.
- **Sequenza cromatica** viola → magenta → ciano → verde, usata sui numeri grandi,
  sui bordi e sulle barre.
- **Barra di accumulo** — ogni riga della lista ha una barretta la cui altezza e
  intensità crescono con i kWh: scorrendo si legge il ritmo dei consumi senza leggere
  le cifre.
- **Vetro stratificato** — superfici traslucide con sfocatura, invece di riquadri pieni.

### Il colore non passa mai davanti alla leggibilità

L'app si usa di notte, in garage. Ogni accostamento è stato misurato, non scelto a occhio:

| | Rapporto | Soglia |
|---|---|---|
| Testo principale su fondo | 17,9:1 | 7:1 |
| Testo secondario su fondo | 7,2:1 | 4,5:1 |

Il gradiente chiaro **non** può reggere testo bianco: sul ciano e sul verde scende a
1,7:1. Per questo esiste `--iris-deep` (`#7150F2 → #CF3E7F`), verificato punto per punto
lungo tutto il percorso, usato su pulsanti pieni, chip attivi e FAB. Il gradiente chiaro
resta per usi decorativi e per il testo ritagliato, dove il fondo è scuro.

## Note tecniche

- **Nessuna dipendenza esterna.** Il PDF è generato da `pdf.js`, un generatore
  minimale scritto per questa app (PDF 1.4, font Helvetica, codifica WinAnsi). Serve
  proprio a far funzionare il report senza rete.
- **Dati.** Tutto in `localStorage`, chiave `omoda7.charges.v1`. Se disinstalli l'app o
  cancelli i dati del browser, le ricariche spariscono → usa **Esporta backup**.
- **Condivisione.** Usa la Web Share API con allegato file; dove non è disponibile
  (es. desktop) il PDF viene semplicemente scaricato.

## File

| File | Ruolo |
|---|---|
| `index.html` | struttura dell'interfaccia |
| `app.css` | stile (tema chiaro e scuro automatici) |
| `app.js` | logica: dati, schermate, costruzione del report |
| `pdf.js` | generatore PDF senza dipendenze |
| `ocr.js` | preparazione immagine, lettura e voto di maggioranza |
| `ocr/` | motore Tesseract e dizionario, scaricati alla prima foto |
| `sw.js` | service worker, gestisce il funzionamento offline |
| `manifest.webmanifest` | nome, icone e colori dell'app installata |
| `icons/` | icone 192/512 px + versione maskable per Android |
