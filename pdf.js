/* ===========================================================================
   MiniPDF — generatore PDF minimale, senza dipendenze esterne.
   Scrive un PDF 1.4 con font base Helvetica (WinAnsiEncoding), così l'app
   può creare il report anche completamente offline.
   =========================================================================== */
(function (global) {
  'use strict';

  /* --- caratteri non-Latin1 che vogliamo comunque poter stampare --------- */
  var REMAP = {
    '€': '\x80', // €
    '‘': "'", '’': "'", '“': '"', '”': '"',
    '–': '-', '—': '-', '…': '...', ' ': ' ',
    '·': '-'
  };

  /* --- larghezze Helvetica (unità/1000) per i codici 32..126 ------------- */
  var W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
    556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,
    667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
    278,278,278,469,556,333,
    556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,
    334,260,334,584];

  var W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,
    556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,
    722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
    333,278,333,584,556,333,
    556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,
    389,280,389,584];

  function toWinAnsi(s) {
    s = String(s == null ? '' : s);
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (REMAP[c] !== undefined) { out += REMAP[c]; continue; }
      var code = s.charCodeAt(i);
      out += (code <= 255) ? c : '?';
    }
    return out;
  }

  function esc(s) {
    return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  /** Larghezza in punti di una stringa già convertita in WinAnsi. */
  function stringWidth(s, size, bold) {
    var tbl = bold ? W_BOLD : W_REG, total = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      total += (c >= 32 && c <= 126) ? tbl[c - 32] : 556;
    }
    return total * size / 1000;
  }

  function num(v) {
    var r = Math.round(v * 1000) / 1000;
    return (Math.abs(r) < 0.0005 ? 0 : r).toString();
  }

  /* ======================================================================= */

  function PdfDoc(opts) {
    opts = opts || {};
    this.width = opts.width || 595.28;   // A4
    this.height = opts.height || 841.89;
    this.pages = [];
    this.addPage();
  }

  PdfDoc.prototype.addPage = function () {
    this.ops = [];
    this.pages.push(this.ops);
    return this;
  };

  PdfDoc.prototype.pageCount = function () { return this.pages.length; };

  /** Passa a una pagina già creata (indice 0-based). */
  PdfDoc.prototype.usePage = function (i) { this.ops = this.pages[i]; return this; };

  PdfDoc.prototype._col = function (c) {
    return num(c[0]) + ' ' + num(c[1]) + ' ' + num(c[2]);
  };

  /**
   * Testo. y è misurata dall'alto della pagina (più comodo per i layout).
   * opt: {size, bold, color:[r,g,b], align:'left'|'right'|'center'}
   */
  PdfDoc.prototype.text = function (x, y, str, opt) {
    opt = opt || {};
    var size = opt.size || 10;
    var bold = !!opt.bold;
    var color = opt.color || [0, 0, 0];
    var s = toWinAnsi(str);
    if (!s.length) return this;

    if (opt.align === 'right') x -= stringWidth(s, size, bold);
    else if (opt.align === 'center') x -= stringWidth(s, size, bold) / 2;

    this.ops.push(
      'BT ' + this._col(color) + ' rg /' + (bold ? 'F2' : 'F1') + ' ' + num(size) +
      ' Tf ' + num(x) + ' ' + num(this.height - y) + ' Td (' + esc(s) + ') Tj ET'
    );
    return this;
  };

  /** Rettangolo pieno. y dall'alto, h verso il basso. */
  PdfDoc.prototype.rect = function (x, y, w, h, color) {
    this.ops.push(this._col(color || [0, 0, 0]) + ' rg ' +
      num(x) + ' ' + num(this.height - y - h) + ' ' + num(w) + ' ' + num(h) + ' re f');
    return this;
  };

  /** Linea orizzontale/obliqua. */
  PdfDoc.prototype.line = function (x1, y1, x2, y2, color, w) {
    this.ops.push(num(w || 0.6) + ' w ' + this._col(color || [0, 0, 0]) + ' RG ' +
      num(x1) + ' ' + num(this.height - y1) + ' m ' +
      num(x2) + ' ' + num(this.height - y2) + ' l S');
    return this;
  };

  /** Spezza un testo in righe che stanno entro maxW. */
  PdfDoc.prototype.wrap = function (str, maxW, size, bold) {
    var words = toWinAnsi(str).split(/\s+/).filter(Boolean), lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + ' ' + words[i] : words[i];
      if (stringWidth(test, size, bold) > maxW && cur) { lines.push(cur); cur = words[i]; }
      else cur = test;
    }
    if (cur) lines.push(cur);
    return lines;
  };

  PdfDoc.prototype.textWidth = function (s, size, bold) {
    return stringWidth(toWinAnsi(s), size, bold);
  };

  /** Serializza il documento in un Uint8Array. */
  PdfDoc.prototype.build = function (meta) {
    meta = meta || {};
    var n = this.pages.length;
    // Numerazione oggetti: 1=Catalog, 2=Pages, 3=F1, 4=F2, 5=Info,
    // poi per ogni pagina: Page e Contents.
    var objs = [];                       // objs[i] = corpo dell'oggetto i+1
    var pageIds = [], contentIds = [];
    for (var p = 0; p < n; p++) { pageIds.push(6 + p * 2); contentIds.push(7 + p * 2); }

    objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[1] = '<< /Type /Pages /Kids [' + pageIds.map(function (i) { return i + ' 0 R'; }).join(' ') +
      '] /Count ' + n + ' >>';
    objs[2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

    var d = new Date();
    var pad = function (v) { return String(v).padStart(2, '0'); };
    var stamp = 'D:' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
      pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
    objs[4] = '<< /Title (' + esc(toWinAnsi(meta.title || 'Report')) + ') ' +
      '/Author (' + esc(toWinAnsi(meta.author || '')) + ') ' +
      '/Creator (Ricariche Omoda 7) /CreationDate (' + stamp + ') >>';

    for (var i = 0; i < n; i++) {
      var stream = this.pages[i].join('\n');
      objs[pageIds[i] - 1] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
        num(this.width) + ' ' + num(this.height) + '] ' +
        '/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' +
        contentIds[i] + ' 0 R >>';
      objs[contentIds[i] - 1] = '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream';
    }

    var out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    var offsets = [];
    for (var k = 0; k < objs.length; k++) {
      offsets[k] = out.length;
      out += (k + 1) + ' 0 obj\n' + objs[k] + '\nendobj\n';
    }
    var xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    for (var j = 0; j < objs.length; j++) {
      out += String(offsets[j]).padStart(10, '0') + ' 00000 n \n';
    }
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R /Info 5 0 R >>\n' +
      'startxref\n' + xref + '\n%%EOF';

    var bytes = new Uint8Array(out.length);
    for (var b = 0; b < out.length; b++) bytes[b] = out.charCodeAt(b) & 0xFF;
    return bytes;
  };

  global.MiniPDF = { Doc: PdfDoc, stringWidth: stringWidth, toWinAnsi: toWinAnsi };
})(this);
