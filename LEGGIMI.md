# Ricariche Omoda 7

App per registrare le ricariche notturne dell'auto elettrica e generare un report PDF
da condividere con i vicini di casa.

È una **PWA**: si installa sul telefono Android dal browser, appare fra le app con la
sua icona e **funziona completamente offline** (nessun dato esce dal telefono).

---

## Cosa fa

- **Ricariche** — data, ore di ricarica e kWh caricati. Le ore si possono scrivere sia
  come `7,5` sia come `7:30`. Tocca una riga per modificarla o eliminarla.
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
| `sw.js` | service worker, gestisce il funzionamento offline |
| `manifest.webmanifest` | nome, icone e colori dell'app installata |
| `icons/` | icone 192/512 px + versione maskable per Android |
