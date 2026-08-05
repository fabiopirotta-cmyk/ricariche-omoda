/* ===========================================================================
   Lettura dei numeri dal display del caricatore.
   Funziona interamente sul telefono: Tesseract e il dizionario sono file
   locali, scaricati la prima volta e poi tenuti in cache.

   Il display del caricatore è a matrice di punti, chiaro su fondo nero: la
   qualità della lettura dipende quasi tutta dalla preparazione dell'immagine
   (ingrandimento, sfocatura per saldare i puntini, soglia automatica).
   =========================================================================== */
(function (global) {
  'use strict';

  var LIB = 'ocr/tesseract.min.js';
  var worker = null;
  var loading = null;

  /* ------------------------------------------------------ preparazione img */

  /** Sfocatura a box separabile: salda i puntini della matrice in tratti pieni. */
  function boxBlur(src, w, h, r) {
    if (r < 1) return src;
    var tmp = new Float32Array(w * h), out = new Float32Array(w * h), x, y, i, acc, n;
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        acc = 0; n = 0;
        for (i = -r; i <= r; i++) {
          var xx = x + i;
          if (xx >= 0 && xx < w) { acc += src[y * w + xx]; n++; }
        }
        tmp[y * w + x] = acc / n;
      }
    }
    for (x = 0; x < w; x++) {
      for (y = 0; y < h; y++) {
        acc = 0; n = 0;
        for (i = -r; i <= r; i++) {
          var yy = y + i;
          if (yy >= 0 && yy < h) { acc += tmp[yy * w + x]; n++; }
        }
        out[y * w + x] = acc / n;
      }
    }
    return out;
  }

  /**
   * Soglia adattiva locale (media su finestra, via immagine integrale).
   * Serve quando la luce è disuniforme: un riflesso su metà display non
   * brucia più l'altra metà, perché ogni zona usa la propria soglia.
   * Restituisce Uint8Array: 1 = pixel più chiaro dello sfondo locale.
   */
  function adaptive(g, w, h, win, c) {
    var i, x, y;
    var sat = new Float64Array((w + 1) * (h + 1));
    for (y = 0; y < h; y++) {
      var rowSum = 0;
      for (x = 0; x < w; x++) {
        rowSum += g[y * w + x];
        sat[(y + 1) * (w + 1) + (x + 1)] = sat[y * (w + 1) + (x + 1)] + rowSum;
      }
    }
    var r = win >> 1, out = new Uint8Array(w * h);
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
      for (x = 0; x < w; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
        var area = (x1 - x0 + 1) * (y1 - y0 + 1);
        var s = sat[(y1 + 1) * (w + 1) + (x1 + 1)] - sat[y0 * (w + 1) + (x1 + 1)]
              - sat[(y1 + 1) * (w + 1) + x0] + sat[y0 * (w + 1) + x0];
        out[y * w + x] = g[y * w + x] > (s / area + c) ? 1 : 0;
      }
    }
    return out;
  }

  /** Soglia automatica di Otsu su istogramma a 256 livelli. */
  function otsu(hist, total) {
    var sum = 0, i;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    var sumB = 0, wB = 0, best = 0, thr = 127;
    for (i = 0; i < 256; i++) {
      wB += hist[i];
      if (!wB) continue;
      var wF = total - wB;
      if (!wF) break;
      sumB += i * hist[i];
      var mB = sumB / wB, mF = (sum - sumB) / wF;
      var between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = i; }
    }
    return thr;
  }

  /**
   * Ritaglia, ingrandisce e binarizza. `crop` è in pixel dell'immagine
   * originale. Restituisce un canvas con testo nero su fondo bianco, che è
   * ciò che Tesseract legge meglio.
   */
  function preprocess(img, crop, opt) {
    opt = opt || {};
    var scale = Math.min(4, Math.max(1, (opt.target || 300) / crop.h));
    var W = Math.max(16, Math.round(crop.w * scale));
    var H = Math.max(16, Math.round(crop.h * scale));

    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);

    var d = ctx.getImageData(0, 0, W, H);
    var px = d.data, n = W * H, i, p;

    var g = new Float32Array(n);
    for (i = 0, p = 0; p < n; i += 4, p++) {
      g[p] = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    }

    var rad = opt.blur == null ? (Math.round(scale) >= 2 ? 2 : 1) : opt.blur;
    g = boxBlur(g, W, H, rad);

    // allargo il contrasto sui percentili, così riflessi e ombre pesano meno
    var pc = opt.clip == null ? 0.02 : opt.clip;
    var sorted = Float32Array.from(g).sort();
    var lo = sorted[Math.floor(n * pc)], hi = sorted[Math.floor(n * (1 - pc))];
    var span = Math.max(1, hi - lo);
    var hist = new Uint32Array(256);
    var norm = new Uint8Array(n);
    for (p = 0; p < n; p++) {
      var v = Math.max(0, Math.min(255, Math.round((g[p] - lo) / span * 255)));
      norm[p] = v;
      hist[v]++;
    }

    var on;
    if (opt.adaptive) {
      var win = Math.max(15, Math.round(Math.min(W, H) / 6)) | 1;
      on = adaptive(g, W, H, win, opt.c == null ? 8 : opt.c);
    } else {
      var thr = otsu(hist, n);
      on = new Uint8Array(n);
      for (p = 0; p < n; p++) on[p] = norm[p] > thr ? 1 : 0;
    }

    var bright = 0;
    for (p = 0; p < n; p++) if (on[p]) bright++;
    // se le zone chiare sono la maggioranza il testo è scuro su fondo chiaro
    var textIsBright = bright <= n / 2;

    for (i = 0, p = 0; p < n; i += 4, p++) {
      var out = (textIsBright ? on[p] : !on[p]) ? 0 : 255;
      px[i] = px[i + 1] = px[i + 2] = out;
      px[i + 3] = 255;
    }
    ctx.putImageData(d, 0, 0);
    return c;
  }

  /* ------------------------------------------------------------ Tesseract */

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = res;
      s.onerror = function () { rej(new Error('Motore di lettura non disponibile')); };
      document.head.appendChild(s);
    });
  }

  /** Prepara il worker una sola volta; le chiamate successive lo riusano. */
  function ready(onProgress) {
    if (worker) return Promise.resolve(worker);
    if (loading) return loading;

    var base = location.href.replace(/[^/]*$/, '');
    loading = (global.Tesseract ? Promise.resolve() : loadScript(LIB))
      .then(function () {
        return global.Tesseract.createWorker('eng', 1, {
          workerPath: base + 'ocr/worker.min.js',
          corePath: base + 'ocr/',
          langPath: base + 'ocr/',
          gzip: true,
          logger: function (m) {
            if (!onProgress) return;
            if (m.status === 'loading tesseract core') onProgress('Preparo il lettore…', m.progress);
            else if (m.status.indexOf('language') >= 0) onProgress('Scarico il dizionario…', m.progress);
            else if (m.status === 'recognizing text') onProgress('Leggo i numeri…', m.progress);
          }
        });
      })
      .then(function (w) {
        return w.setParameters({
          tessedit_char_whitelist: '0123456789.:KWhAV',
          tessedit_pageseg_mode: '6'
        }).then(function () { worker = w; return w; });
      })
      .catch(function (e) { loading = null; throw e; });

    return loading;
  }

  /* -------------------------------------------------------- interpretazione */

  /**
   * Dal testo grezzo ricava ore e kWh.
   * Sul display del caricatore cerchiamo `05:20:21` e `17.53KWh`.
   */
  function parse(raw) {
    var t = String(raw || '').replace(/[oO]/g, '0').replace(/[lI]/g, '1');
    var res = { hours: null, kwh: null, raw: raw };

    var tm = t.match(/(\d{1,2})\s*[:.]\s*([0-5]\d)\s*[:.]\s*([0-5]\d)/);
    var tStart = -1, tEnd = -1;
    if (tm) {
      res.hours = (+tm[1]) + (+tm[2]) / 60 + (+tm[3]) / 3600;
      tStart = tm.index;
      tEnd = tm.index + tm[0].length;
    }

    // tutti i decimali presenti, con un punteggio per l'unità che li segue
    var cands = [], re = /(\d{1,3})\s*[.,]\s*(\d{1,2})\s*([KW]{0,2}\s*[Hh]?)/g, m;
    while ((m = re.exec(t)) !== null) {
      if (tStart >= 0 && m.index < tEnd && m.index + m[0].length > tStart) continue; // pezzo dell'orario
      var v = parseFloat(m[1] + '.' + m[2]);
      if (!(v > 0.05 && v < 300)) continue;
      var unit = m[3].replace(/\s/g, '').toUpperCase();
      cands.push({ v: v, score: unit.indexOf('H') >= 0 ? 2 : (unit.indexOf('W') >= 0 ? 1 : 0) });
    }
    if (cands.length) {
      cands.sort(function (a, b) { return (b.score - a.score) || (b.v - a.v); });
      res.kwh = cands[0].v;
    }
    return res;
  }

  /* ------------------------------------------------------------- pubblico */

  /* Varianti di elaborazione provate in sequenza: una foto mossa e una con
     riflessi forti hanno bisogno di trattamenti opposti, quindi invece di
     indovinare le proviamo tutte e teniamo il primo risultato valido. */
  var PASSES = [
    { adaptive: true, c: 8, blur: null, target: 340, psm: '6' },
    { adaptive: false, clip: 0.02, blur: null, target: 340, psm: '6' },
    { adaptive: true, c: 3, blur: 2, target: 460, psm: '11' },
    { adaptive: false, clip: 0.10, blur: 0, target: 460, psm: '11' }
  ];

  /**
   * Legge il ritaglio indicato e restituisce {hours, kwh, raw}.
   * `img` è una HTMLImageElement già caricata, `crop` in pixel sorgente.
   * Prova più elaborazioni e si ferma appena ha entrambi i valori.
   */
  /** Voto: restituisce il valore più ricorrente e quante volte è uscito. */
  function vote(list, round) {
    var tally = {}, best = null, bestN = 0;
    list.forEach(function (v) {
      if (v == null) return;
      var k = String(Math.round(v * round));
      tally[k] = (tally[k] || 0) + 1;
      if (tally[k] > bestN) { bestN = tally[k]; best = v; }
    });
    return { value: best, votes: bestN };
  }

  function read(img, crop, onProgress) {
    var hoursSeen = [], kwhSeen = [], raw = '';

    return ready(onProgress).then(function (w) {
      var chain = Promise.resolve();

      PASSES.forEach(function (opt, i) {
        chain = chain.then(function () {
          if (onProgress) {
            onProgress('Leggo i numeri…', (i + 0.5) / PASSES.length);
          }
          var canvas;
          try { canvas = preprocess(img, crop, opt); }
          catch (e) { return; }

          return w.setParameters({ tessedit_pageseg_mode: opt.psm })
            .then(function () { return w.recognize(canvas); })
            .then(function (r) {
              var txt = (r.data && r.data.text) || '';
              raw += (raw ? '\n--\n' : '') + txt;
              var p = parse(txt);
              hoursSeen.push(p.hours);
              kwhSeen.push(p.kwh);
            })
            .catch(function () { /* passo fallito: proviamo il successivo */ });
        });
      });

      return chain.then(function () {
        // Accettiamo un numero solo se almeno due elaborazioni diverse
        // hanno letto lo stesso valore: un errore di lettura raramente si
        // ripete identico, un numero vero sì.
        var h = vote(hoursSeen, 3600), k = vote(kwhSeen, 100);
        var res = {
          hours: h.votes >= 2 ? h.value : null,
          kwh: k.votes >= 2 ? k.value : null,
          hoursMaybe: h.votes === 1 ? h.value : null,
          kwhMaybe: k.votes === 1 ? k.value : null,
          doubt: false,
          raw: raw
        };

        // Controllo di plausibilità: kWh diviso ore è la potenza media della
        // ricarica. Fuori dall'intervallo di una presa domestica i due numeri
        // non possono essere entrambi giusti, quindi li segnaliamo.
        var hh = res.hours != null ? res.hours : res.hoursMaybe;
        var kk = res.kwh != null ? res.kwh : res.kwhMaybe;
        if (hh && kk) {
          var kw = kk / hh;
          if (kw < 0.7 || kw > 25) res.doubt = true;
        }
        return res;
      });
    });
  }

  global.ChargerOCR = { read: read, parse: parse, preprocess: preprocess };
})(window);
