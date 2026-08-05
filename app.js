/* ===========================================================================
   Ricariche Omoda 7 — logica applicativa
   Tutti i dati restano su questo dispositivo (localStorage).
   =========================================================================== */
(function () {
  'use strict';

  var KEY = 'omoda7.charges.v1';
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------------------------------------------------------- stato */

  var state = { entries: [], settings: { vehicle: 'Omoda 7', owner: '', price: null } };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (Array.isArray(d.entries)) state.entries = d.entries;
        if (d.settings) Object.assign(state.settings, d.settings);
      }
    } catch (e) { console.warn('Dati non leggibili', e); }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      toast('Spazio esaurito: impossibile salvare');
    }
  }

  /* ------------------------------------------------------------- utility */

  var MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
    'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  var MESI_AB = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

  function pad(v) { return String(v).padStart(2, '0'); }

  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function parseIso(s) {
    var p = String(s).split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  /** "7,5" · "7.5" · "7:30" · "7h30" → numero decimale. */
  function parseNum(v, allowClock) {
    if (v == null) return NaN;
    var s = String(v).trim().replace(/\s+/g, '');
    if (!s) return NaN;
    if (allowClock) {
      var m = s.match(/^(\d+)\s*[:hH]\s*(\d{1,2})$/);
      if (m) {
        var mins = +m[2];
        if (mins > 59) return NaN;
        return +m[1] + mins / 60;
      }
    }
    s = s.replace(/,/g, '.').replace(/[^\d.]/g, '');
    if (!s || (s.match(/\./g) || []).length > 1) return NaN;
    var n = parseFloat(s);
    return isFinite(n) ? n : NaN;
  }

  /** Numero → stringa italiana con `dec` decimali (zeri finali rimossi). */
  function fmt(n, dec) {
    if (!isFinite(n)) return '—';
    if (dec === undefined) dec = 2;
    var s = n.toFixed(dec);
    if (dec > 0) s = s.replace(/\.?0+$/, '');
    return s.replace('.', ',');
  }

  function fmtEuro(n) {
    if (!isFinite(n)) return '—';
    return n.toFixed(2).replace('.', ',') + ' €';
  }

  /** Ore decimali → "7 h 30 min". */
  function fmtHours(h) {
    var tot = Math.round(h * 60);
    var hh = Math.floor(tot / 60), mm = tot % 60;
    return mm ? hh + ' h ' + mm + ' min' : hh + ' h';
  }

  function fmtDate(isoStr) {
    var d = parseIso(isoStr);
    return d.getDate() + ' ' + MESI_AB[d.getMonth()] + ' ' + d.getFullYear();
  }

  function totals(list) {
    return list.reduce(function (a, e) {
      a.kwh += e.kwh; a.hours += e.hours; a.n++;
      return a;
    }, { kwh: 0, hours: 0, n: 0 });
  }

  function sorted() {
    return state.entries.slice().sort(function (a, b) {
      return a.date === b.date ? (b.created || 0) - (a.created || 0) : (a.date < b.date ? 1 : -1);
    });
  }

  function price() {
    var p = state.settings.price;
    return (typeof p === 'number' && isFinite(p) && p > 0) ? p : null;
  }

  var toastTimer;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2600);
  }

  /* ------------------------------------------------------ navigazione tab */

  function showView(name) {
    ['log', 'report', 'settings'].forEach(function (v) {
      $('view-' + v).hidden = (v !== name);
    });
    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.view === name);
    });
    $('fab').hidden = (name !== 'log');
    window.scrollTo(0, 0);
    if (name === 'report') renderPreview();
  }

  document.querySelectorAll('.tab').forEach(function (b) {
    b.addEventListener('click', function () { showView(b.dataset.view); });
  });

  /* ---------------------------------------------------- lista + riepiloghi */

  function renderLog() {
    var list = sorted();
    var box = $('logList');
    box.innerHTML = '';
    $('logEmpty').hidden = list.length > 0;

    var now = new Date();
    var mKey = now.getFullYear() + '-' + pad(now.getMonth() + 1);
    var tot = totals(list);
    var mTot = totals(list.filter(function (e) { return e.date.slice(0, 7) === mKey; }));

    $('mKwh').textContent = fmt(mTot.kwh, 1) + ' kWh';
    $('mSub').textContent = mTot.n + (mTot.n === 1 ? ' ricarica' : ' ricariche') + ' · ' + fmtHours(mTot.hours);
    $('tKwh').textContent = fmt(tot.kwh, 1) + ' kWh';
    $('tSub').textContent = tot.n + (tot.n === 1 ? ' ricarica' : ' ricariche') + ' · ' + fmtHours(tot.hours);

    // la barra colorata di ogni riga cresce con l'energia della ricarica:
    // scorrendo la lista si legge il ritmo dei consumi senza leggere i numeri
    var maxKwh = list.reduce(function (m, e) { return Math.max(m, e.kwh); }, 0) || 1;

    var curMonth = null;
    list.forEach(function (e) {
      var key = e.date.slice(0, 7);
      if (key !== curMonth) {
        curMonth = key;
        var mm = list.filter(function (x) { return x.date.slice(0, 7) === key; });
        var t = totals(mm);
        var head = document.createElement('div');
        head.className = 'month';
        var d = parseIso(e.date);
        head.innerHTML = '<b>' + MESI[d.getMonth()] + ' ' + d.getFullYear() + '</b>' +
          '<span>' + fmt(t.kwh, 1) + ' kWh</span>';
        box.appendChild(head);
      }

      var d2 = parseIso(e.date);
      var row = document.createElement('button');
      row.className = 'item';
      row.type = 'button';
      row.style.setProperty('--lv', (e.kwh / maxKwh).toFixed(3));
      row.innerHTML =
        '<span class="day"><b>' + d2.getDate() + '</b><span>' + MESI_AB[d2.getMonth()] + '</span></span>' +
        '<span class="main"><b>' + fmt(e.kwh, 2) + ' kWh</b>' +
        '<span>' + fmtHours(e.hours) + (price() ? ' · ' + fmtEuro(e.kwh * price()) : '') + '</span></span>' +
        '<span class="chev">›</span>';
      row.addEventListener('click', function () { openSheet(e.id); });
      box.appendChild(row);
    });
  }

  /* --------------------------------------------------- sheet inserimento */

  var editingId = null;

  function openSheet(id) {
    editingId = id || null;
    var e = id ? state.entries.find(function (x) { return x.id === id; }) : null;
    $('sheetTitle').textContent = e ? 'Modifica ricarica' : 'Nuova ricarica';
    $('fDate').value = e ? e.date : iso(new Date());
    $('fHours').value = e ? fmt(e.hours, 2) : '';
    $('fKwh').value = e ? fmt(e.kwh, 2) : '';
    $('btnDelete').hidden = !e;
    $('sheetErr').hidden = true;
    markRead('fHours', false);
    markRead('fKwh', false);
    $('sheetBack').hidden = false;
    document.body.style.overflow = 'hidden';
    if (!e) setTimeout(function () { $('fHours').focus(); }, 260);
  }

  function closeSheet() {
    $('sheetBack').hidden = true;
    document.body.style.overflow = '';
    editingId = null;
  }

  $('fab').addEventListener('click', function () { openSheet(null); });
  $('btnCancel').addEventListener('click', closeSheet);
  $('sheetBack').addEventListener('click', function (ev) {
    if (ev.target === $('sheetBack')) closeSheet();
  });

  $('sheet').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var date = $('fDate').value;
    var hours = parseNum($('fHours').value, true);
    var kwh = parseNum($('fKwh').value, false);
    var err = null;

    if (!date) err = 'Inserisci la data della ricarica.';
    else if (!isFinite(hours) || hours <= 0) err = 'Ore non valide. Usa 7,5 oppure 7:30.';
    else if (hours > 48) err = 'Le ore di ricarica sembrano troppe (max 48).';
    else if (!isFinite(kwh) || kwh <= 0) err = 'Inserisci i kWh caricati, es. 42,8.';
    else if (kwh > 500) err = 'I kWh sembrano troppi (max 500).';

    if (err) {
      $('sheetErr').textContent = err;
      $('sheetErr').hidden = false;
      return;
    }

    if (editingId) {
      var e = state.entries.find(function (x) { return x.id === editingId; });
      e.date = date; e.hours = hours; e.kwh = kwh;
      toast('Ricarica aggiornata');
    } else {
      state.entries.push({
        id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        date: date, hours: hours, kwh: kwh, created: Date.now()
      });
      toast('Ricarica salvata');
    }
    save();
    renderLog();
    closeSheet();
  });

  $('btnDelete').addEventListener('click', function () {
    if (!editingId) return;
    if (!confirm('Eliminare questa ricarica?')) return;
    state.entries = state.entries.filter(function (x) { return x.id !== editingId; });
    save();
    renderLog();
    closeSheet();
    toast('Ricarica eliminata');
  });

  /* ------------------------------------------- lettura foto del caricatore */

  var photoUrl = null;
  var rect = { x: 0.06, y: 0.34, w: 0.88, h: 0.28 };

  function markRead(id, on) {
    $(id).parentNode.classList.toggle('filled', !!on);
  }

  function applyRect() {
    var r = $('cropRect').style;
    r.left = (rect.x * 100) + '%';
    r.top = (rect.y * 100) + '%';
    r.width = (rect.w * 100) + '%';
    r.height = (rect.h * 100) + '%';
  }

  function fitStage() {
    var img = $('cropImg'), stage = $('cropStage');
    var wrap = document.querySelector('.crop-wrap');
    if (!img.naturalWidth) return;
    var s = Math.min(wrap.clientWidth / img.naturalWidth, wrap.clientHeight / img.naturalHeight);
    stage.style.width = Math.round(img.naturalWidth * s) + 'px';
    stage.style.height = Math.round(img.naturalHeight * s) + 'px';
  }

  function closeCrop() {
    $('cropBack').hidden = true;
    $('cropStatus').hidden = true;
    if (photoUrl) { URL.revokeObjectURL(photoUrl); photoUrl = null; }
  }

  $('btnPhoto').addEventListener('click', function () { $('filePhoto').click(); });

  $('filePhoto').addEventListener('change', function () {
    var f = this.files && this.files[0];
    this.value = '';
    if (!f) return;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = URL.createObjectURL(f);
    var img = $('cropImg');
    img.onload = function () {
      fitStage();
      rect = { x: 0.06, y: 0.34, w: 0.88, h: 0.28 };
      applyRect();
    };
    img.onerror = function () { closeCrop(); toast('Foto non leggibile'); };
    img.src = photoUrl;
    $('cropStatus').hidden = true;
    $('cropGo').disabled = false;
    $('cropBack').hidden = false;
  });

  window.addEventListener('resize', function () { if (!$('cropBack').hidden) fitStage(); });

  /* --- trascinamento del riquadro --- */
  (function () {
    var box = $('cropRect'), drag = null;

    box.addEventListener('pointerdown', function (e) {
      var mode = e.target.classList.contains('h') ? e.target.classList[1] : 'move';
      drag = { mode: mode, sx: e.clientX, sy: e.clientY, r: { x: rect.x, y: rect.y, w: rect.w, h: rect.h } };
      box.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    box.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var stage = $('cropStage');
      var dx = (e.clientX - drag.sx) / stage.clientWidth;
      var dy = (e.clientY - drag.sy) / stage.clientHeight;
      var r = drag.r, m = drag.mode;
      var nx = r.x, ny = r.y, nw = r.w, nh = r.h;

      if (m === 'move') { nx = r.x + dx; ny = r.y + dy; }
      else {
        if (m.charAt(1) === 'w') { nx = r.x + dx; nw = r.w - dx; } else { nw = r.w + dx; }
        if (m.charAt(0) === 'n') { ny = r.y + dy; nh = r.h - dy; } else { nh = r.h + dy; }
      }
      nw = Math.max(0.05, Math.min(1, nw));
      nh = Math.max(0.05, Math.min(1, nh));
      rect.x = Math.max(0, Math.min(1 - nw, nx));
      rect.y = Math.max(0, Math.min(1 - nh, ny));
      rect.w = nw; rect.h = nh;
      applyRect();
    });

    ['pointerup', 'pointercancel'].forEach(function (ev) {
      box.addEventListener(ev, function () { drag = null; });
    });
  })();

  $('cropCancel').addEventListener('click', closeCrop);

  $('cropGo').addEventListener('click', function () {
    var img = $('cropImg'), st = $('cropStatus');
    if (!img.naturalWidth) return;

    var crop = {
      x: Math.round(rect.x * img.naturalWidth),
      y: Math.round(rect.y * img.naturalHeight),
      w: Math.round(rect.w * img.naturalWidth),
      h: Math.round(rect.h * img.naturalHeight)
    };

    this.disabled = true;
    st.hidden = false;
    st.className = 'crop-status';
    st.textContent = 'Preparo il lettore…';

    ChargerOCR.read(img, crop, function (msg, p) {
      st.textContent = msg + (p > 0 && p < 1 ? ' ' + Math.round(p * 100) + '%' : '');
    }).then(function (res) {
      $('cropGo').disabled = false;

      var h = res.hours != null ? res.hours : res.hoursMaybe;
      var k = res.kwh != null ? res.kwh : res.kwhMaybe;
      if (h == null && k == null) {
        st.className = 'crop-status err';
        st.textContent = 'Non ci sono riuscito. Stringi il riquadro sui soli numeri e riprova.';
        return;
      }

      // in formato orologio, così il valore è confrontabile a colpo d'occhio
      // con quello che resta scritto sul display del caricatore
      if (h != null) {
        var tot = Math.round(h * 60);
        $('fHours').value = Math.floor(tot / 60) + ':' + pad(tot % 60);
        markRead('fHours', true);
      }
      if (k != null) { $('fKwh').value = fmt(k, 2); markRead('fKwh', true); }
      if (!editingId) $('fDate').value = iso(new Date());
      closeCrop();

      // Un valore letto da una sola elaborazione, o una potenza media fuori
      // scala, meritano un avviso più deciso della solita conferma.
      var incerto = res.doubt || res.hoursMaybe != null || res.kwhMaybe != null;
      if (incerto) toast('Lettura incerta: verifica bene i numeri');
      else if (h != null && k != null) toast('Letti: controlla prima di salvare');
      else toast('Letto solo un valore, completa a mano');
    }).catch(function (err) {
      $('cropGo').disabled = false;
      st.className = 'crop-status err';
      st.textContent = (err && err.message) || 'Lettura non riuscita';
    });
  });

  /* ---------------------------------------------------------- report / PDF */

  function inRange() {
    var from = $('repFrom').value, to = $('repTo').value;
    return state.entries.filter(function (e) {
      return (!from || e.date >= from) && (!to || e.date <= to);
    }).sort(function (a, b) { return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0); });
  }

  function setPreset(name) {
    var now = new Date(), y = now.getFullYear(), m = now.getMonth(), from, to;
    if (name === 'thisMonth') { from = new Date(y, m, 1); to = new Date(y, m + 1, 0); }
    else if (name === 'lastMonth') { from = new Date(y, m - 1, 1); to = new Date(y, m, 0); }
    else if (name === 'last3') { from = new Date(y, m - 2, 1); to = new Date(y, m + 1, 0); }
    else if (name === 'thisYear') { from = new Date(y, 0, 1); to = new Date(y, 11, 31); }
    else {
      var all = state.entries.map(function (e) { return e.date; }).sort();
      $('repFrom').value = all[0] || iso(new Date());
      $('repTo').value = all[all.length - 1] || iso(new Date());
      markPreset(name); renderPreview(); return;
    }
    $('repFrom').value = iso(from);
    $('repTo').value = iso(to);
    markPreset(name);
    renderPreview();
  }

  function markPreset(name) {
    document.querySelectorAll('#presets .chip').forEach(function (c) {
      c.classList.toggle('is-active', c.dataset.preset === name);
    });
  }

  document.querySelectorAll('#presets .chip').forEach(function (c) {
    c.addEventListener('click', function () { setPreset(c.dataset.preset); });
  });
  ['repFrom', 'repTo'].forEach(function (id) {
    $(id).addEventListener('change', function () { markPreset(''); renderPreview(); });
  });

  function renderPreview() {
    var list = inRange(), t = totals(list), p = price();
    var rows = [
      ['Ricariche nel periodo', t.n],
      ['Ore di ricarica', t.n ? fmtHours(t.hours) : '—'],
      ['Energia totale', fmt(t.kwh, 2) + ' kWh']
    ];
    if (p) rows.push(['Prezzo applicato', fmt(p, 4) + ' €/kWh']);

    var html = rows.map(function (r) {
      return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>';
    }).join('');
    html += '<div class="tot"><dt>' + (p ? 'Importo totale' : 'Media per ricarica') + '</dt><dd>' +
      (p ? fmtEuro(t.kwh * p) : (t.n ? fmt(t.kwh / t.n, 2) + ' kWh' : '—')) + '</dd></div>';

    $('repPreview').innerHTML = html;
    $('btnPdf').disabled = list.length === 0;
    $('pdfHint').textContent = list.length
      ? 'Il PDF viene creato sul telefono: funziona anche senza connessione.'
      : 'Nessuna ricarica in questo periodo.';
  }

  /* --------------------------------------------------------- costruzione PDF */

  var INK = [0.08, 0.10, 0.13];
  var MUT = [0.42, 0.46, 0.52];
  var ACC = [0.05, 0.55, 0.30];
  var LINE = [0.80, 0.83, 0.87];
  var ZEBRA = [0.965, 0.972, 0.980];

  function buildReportPdf() {
    var list = inRange();
    var t = totals(list);
    var p = price();
    var s = state.settings;
    var doc = new MiniPDF.Doc();
    var W = doc.width, H = doc.height;
    var ML = 48, MR = W - 48, CW = MR - ML;

    /* --- intestazione --- */
    doc.rect(0, 0, W, 5, ACC);
    var y = 74;
    doc.text(ML, y, 'Report ricariche elettriche', { size: 20, bold: true, color: INK });
    y += 20;
    doc.text(ML, y, (s.vehicle || 'Omoda 7') + (s.owner ? '  ·  ' + s.owner : ''), { size: 11, color: MUT });

    y += 30;
    var from = $('repFrom').value, to = $('repTo').value;
    doc.text(ML, y, 'Periodo: ' + (from ? fmtDate(from) : 'inizio') + ' — ' + (to ? fmtDate(to) : 'oggi'),
      { size: 12, bold: true, color: INK });

    /* --- riquadri riepilogo --- */
    y += 16;
    var boxes = [
      ['Ricariche', String(t.n)],
      ['Ore totali', fmtHours(t.hours)],
      ['Energia', fmt(t.kwh, 2) + ' kWh']
    ];
    if (p) boxes.push(['Importo', fmtEuro(t.kwh * p)]);

    var gap = 10, bw = (CW - gap * (boxes.length - 1)) / boxes.length, bh = 56;
    boxes.forEach(function (b, i) {
      var bx = ML + i * (bw + gap);
      doc.rect(bx, y, bw, bh, [0.96, 0.97, 0.98]);
      doc.rect(bx, y, bw, 2.5, i === boxes.length - 1 && p ? ACC : [0.85, 0.88, 0.91]);
      doc.text(bx + 12, y + 22, b[0].toUpperCase(), { size: 7.5, bold: true, color: MUT });
      doc.text(bx + 12, y + 41, b[1], { size: 13.5, bold: true, color: i === boxes.length - 1 && p ? ACC : INK });
    });
    y += bh + 30;

    /* --- colonne condivise fra riepilogo mensile e dettaglio --- */
    var cols = p
      ? [{ x: ML, a: 'left' }, { x: ML + 250, a: 'right' }, { x: MR - 95, a: 'right' }, { x: MR, a: 'right' }]
      : [{ x: ML, a: 'left' }, { x: ML + 250, a: 'right' }, { x: MR, a: 'right' }];
    var heads = p ? ['Data', 'Ore di ricarica', 'kWh', 'Importo'] : ['Data', 'Ore di ricarica', 'kWh'];
    var kwhCol = cols[2].x - 8, eurCol = p ? cols[3].x - 8 : 0;

    /* --- riepilogo mensile (solo se il periodo copre più mesi) --- */
    var months = {};
    list.forEach(function (e) {
      var k = e.date.slice(0, 7);
      if (!months[k]) months[k] = { kwh: 0, hours: 0, n: 0 };
      months[k].kwh += e.kwh; months[k].hours += e.hours; months[k].n++;
    });
    var mKeys = Object.keys(months).sort();

    if (mKeys.length > 1) {
      doc.text(ML, y, 'RIEPILOGO MENSILE', { size: 8, bold: true, color: MUT });
      y += 8;
      doc.line(ML, y, MR, y, LINE, 0.8);
      y += 17;
      mKeys.forEach(function (k) {
        var mm = months[k], parts = k.split('-');
        var label = MESI[+parts[1] - 1] + ' ' + parts[0];
        doc.text(ML, y, label.charAt(0).toUpperCase() + label.slice(1), { size: 10.5, color: INK });
        doc.text(ML + 160, y, mm.n + (mm.n === 1 ? ' ricarica' : ' ricariche'), { size: 10.5, color: MUT });
        doc.text(kwhCol, y, fmt(mm.kwh, 2) + ' kWh', { size: 10.5, bold: true, color: INK, align: 'right' });
        if (p) doc.text(eurCol, y, fmtEuro(mm.kwh * p), { size: 10.5, color: INK, align: 'right' });
        y += 17;
      });
      y += 16;
    }

    /* --- tabella dettaglio --- */
    var ROW = 21, BOTTOM = H - 72;

    function tableHead() {
      doc.rect(ML, y - 13, CW, 20, [0.93, 0.95, 0.96]);
      heads.forEach(function (h, i) {
        doc.text(cols[i].x + (cols[i].a === 'right' ? -8 : 8), y + 1, h,
          { size: 8.5, bold: true, color: MUT, align: cols[i].a });
      });
      y += 18;
    }

    doc.text(ML, y, 'DETTAGLIO RICARICHE', { size: 8, bold: true, color: MUT });
    y += 21;
    tableHead();

    list.forEach(function (e, idx) {
      if (y + ROW > BOTTOM) {
        doc.addPage();
        y = 68;
        tableHead();
      }
      if (idx % 2 === 1) doc.rect(ML, y - 13, CW, ROW, ZEBRA);
      var vals = [fmtDate(e.date), fmtHours(e.hours), fmt(e.kwh, 2)];
      if (p) vals.push(fmtEuro(e.kwh * p));
      vals.forEach(function (v, i) {
        doc.text(cols[i].x + (cols[i].a === 'right' ? -8 : 8), y + 1, v,
          { size: 10, color: INK, align: cols[i].a });
      });
      y += ROW;
    });

    /* --- riga totali --- */
    if (y + 34 > BOTTOM) { doc.addPage(); y = 68; }
    doc.line(ML, y - 12, MR, y - 12, INK, 1);
    y += 8;
    doc.text(ML + 8, y, 'TOTALE (' + t.n + (t.n === 1 ? ' ricarica)' : ' ricariche)'),
      { size: 10.5, bold: true, color: INK });
    doc.text(cols[1].x - 8, y, fmtHours(t.hours), { size: 10.5, bold: true, color: INK, align: 'right' });
    doc.text(cols[2].x - 8, y, fmt(t.kwh, 2) + ' kWh', { size: 11.5, bold: true, color: p ? INK : ACC, align: 'right' });
    if (p) doc.text(cols[3].x - 8, y, fmtEuro(t.kwh * p), { size: 11.5, bold: true, color: ACC, align: 'right' });
    y += 22;

    if (p) {
      doc.text(ML + 8, y, 'Importo calcolato a ' + fmt(p, 4) + ' €/kWh.', { size: 9, color: MUT });
      y += 16;
    }

    /* --- nota --- */
    var note = $('repNote').value.trim();
    if (note) {
      y += 10;
      if (y + 40 > BOTTOM) { doc.addPage(); y = 68; }
      doc.rect(ML, y - 12, 2.5, 12 + 13 * doc.wrap(note, CW - 22, 9.5, false).length, [0.85, 0.88, 0.91]);
      doc.wrap(note, CW - 22, 9.5, false).forEach(function (ln) {
        doc.text(ML + 14, y, ln, { size: 9.5, color: MUT });
        y += 13;
      });
    }

    /* --- piè di pagina su tutte le pagine --- */
    var n = doc.pageCount();
    var gen = new Date();
    var stamp = 'Generato il ' + gen.getDate() + ' ' + MESI[gen.getMonth()] + ' ' + gen.getFullYear() +
      ' alle ' + pad(gen.getHours()) + ':' + pad(gen.getMinutes());
    for (var i = 0; i < n; i++) {
      doc.usePage(i);
      doc.line(ML, H - 48, MR, H - 48, LINE, 0.6);
      doc.text(ML, H - 36, stamp, { size: 8, color: MUT });
      doc.text(MR, H - 36, 'Pagina ' + (i + 1) + ' di ' + n, { size: 8, color: MUT, align: 'right' });
    }

    return doc.build({
      title: 'Report ricariche ' + (s.vehicle || 'Omoda 7'),
      author: s.owner || ''
    });
  }

  function reportFilename() {
    var f = ($('repFrom').value || '').replace(/-/g, ''), t = ($('repTo').value || '').replace(/-/g, '');
    return 'ricariche-' + (f && t ? f + '-' + t : iso(new Date()).replace(/-/g, '')) + '.pdf';
  }

  $('btnPdf').addEventListener('click', function () {
    var list = inRange();
    if (!list.length) { toast('Nessuna ricarica nel periodo scelto'); return; }

    var bytes, blob, file, name = reportFilename();
    try {
      bytes = buildReportPdf();
      blob = new Blob([bytes], { type: 'application/pdf' });
      file = new File([blob], name, { type: 'application/pdf' });
    } catch (err) {
      console.error(err);
      toast('Errore nella creazione del PDF');
      return;
    }

    var t = totals(list), p = price();
    var text = 'Ricariche ' + (state.settings.vehicle || 'Omoda 7') + ': ' +
      fmt(t.kwh, 2) + ' kWh' + (p ? ' — ' + fmtEuro(t.kwh * p) : '') + '.';

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Report ricariche', text: text })
        .catch(function (err) { if (err && err.name !== 'AbortError') downloadBlob(blob, name); });
    } else {
      downloadBlob(blob, name);
      toast('PDF salvato nei download');
    }
  });

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* ------------------------------------------------------------ impostazioni */

  function renderSettings() {
    $('setVehicle').value = state.settings.vehicle || '';
    $('setOwner').value = state.settings.owner || '';
    $('setPrice').value = state.settings.price != null ? fmt(state.settings.price, 4) : '';
    $('brandSub').textContent = state.settings.vehicle || 'Omoda 7';
  }

  $('setVehicle').addEventListener('input', function () {
    state.settings.vehicle = this.value.trim();
    $('brandSub').textContent = state.settings.vehicle || 'Omoda 7';
    save();
  });
  $('setOwner').addEventListener('input', function () {
    state.settings.owner = this.value.trim();
    save();
  });
  $('setPrice').addEventListener('change', function () {
    var v = parseNum(this.value, false);
    state.settings.price = (isFinite(v) && v > 0) ? v : null;
    this.value = state.settings.price != null ? fmt(state.settings.price, 4) : '';
    save();
    renderLog();
    renderPreview();
  });

  $('btnExport').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    downloadBlob(blob, 'backup-ricariche-' + iso(new Date()) + '.json');
    toast('Backup esportato');
  });

  $('btnImport').addEventListener('click', function () { $('fileImport').click(); });

  $('fileImport').addEventListener('change', function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var d = JSON.parse(r.result);
        if (!d || !Array.isArray(d.entries)) throw new Error('formato');
        if (!confirm('Sostituire i dati attuali con il backup (' + d.entries.length + ' ricariche)?')) return;
        state.entries = d.entries;
        if (d.settings) Object.assign(state.settings, d.settings);
        save(); renderLog(); renderSettings(); renderPreview();
        toast('Backup importato');
      } catch (e) {
        toast('File di backup non valido');
      }
    };
    r.readAsText(f);
    this.value = '';
  });

  $('btnWipe').addEventListener('click', function () {
    if (!state.entries.length) { toast('Non c\'è niente da cancellare'); return; }
    if (!confirm('Cancellare TUTTE le ' + state.entries.length + ' ricariche? L\'operazione non è reversibile.')) return;
    state.entries = [];
    save(); renderLog(); renderPreview();
    toast('Ricariche cancellate');
  });

  /* ------------------------------------------------------------ installazione */

  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    $('btnInstall').hidden = false;
  });
  $('btnInstall').addEventListener('click', function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.finally(function () {
      deferredPrompt = null;
      $('btnInstall').hidden = true;
    });
  });
  window.addEventListener('appinstalled', function () { $('btnInstall').hidden = true; });

  /* --------------------------------------------------------------- avvio */

  load();
  renderSettings();
  renderLog();
  setPreset('thisMonth');
  showView('log');

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (e) {
        console.warn('Service worker non registrato', e);
      });
    });
  }
})();
