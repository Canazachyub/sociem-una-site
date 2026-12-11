/* ============================================================================
   Tamizaje, PDF del paciente con el formato oficial de CPAIS
   ----------------------------------------------------------------------------
   Página 1: "FICHA DE CONTROL" (fondo rosado, tarjeta blanca, tablas
   FECHA/CONCEPTO/RESULTADO y recuadros de Notas).
   Página 2: tarjeta "SIGNOS VITALES" y tarjeta "TAMIZAJE DE ITS" (borde azul,
   pastillas celestes, flechas y caduceo de fondo).
   Las coordenadas salen de las plantillas de Canva (495×720 px = A4), para
   que el PDF quede igual al formato impreso.
   Se carga solo en #/tamizaje (JS plano, sin Babel). Expone window.tzPdf.
   ======================================================================== */
(function () {
  var FUENTES = { normal: 'Poppins-Regular', medium: 'Poppins-Medium', semibold: 'Poppins-SemiBold', bold: 'Poppins-Bold', italic: 'Poppins-Italic' };
  var recursos = null;

  function aBase64(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('No se pudo cargar ' + url);
      return r.arrayBuffer();
    }).then(function (buf) {
      var u = new Uint8Array(buf), s = '';
      for (var i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      return btoa(s);
    });
  }

  function preparar() {
    if (recursos) return recursos;
    var base = new URL('.', location.href).href;
    var f = {};
    recursos = Promise.all(Object.keys(FUENTES).map(function (k) {
      return aBase64(base + 'assets/fonts/' + FUENTES[k] + '.ttf').then(function (b) { f[k] = b; });
    })).then(function () {
      var opc = function (u) { return aBase64(base + u).catch(function () { return ''; }); };
      return Promise.all([opc('assets/tamizaje/caduceo.png'), opc('assets/logos/pdf/CPAIS.png'), opc('assets/logos/pdf/logo_SOCIEM-UNA.png')]);
    }).then(function (img) {
      return { fuentes: f, caduceo: img[0], cpais: img[1], sociem: img[2] };
    }).catch(function (e) { recursos = null; throw e; });
    return recursos;
  }

  function logos(doc, R, x, y, alto, sep) {
    var lx = x;
    [R.cpais, R.sociem].forEach(function (b) {
      if (!b) return;
      doc.addImage('data:image/png;base64,' + b, 'PNG', lx, y, alto, alto, undefined, 'FAST');
      lx += alto + sep;
    });
  }

  function nuevoDoc(R) {
    var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    Object.keys(FUENTES).forEach(function (k) {
      doc.addFileToVFS(FUENTES[k] + '.ttf', R.fuentes[k]);
      doc.addFont(FUENTES[k] + '.ttf', 'Poppins', k);
    });
    return doc;
  }

  // ---------- utilidades ----------
  var hex = function (h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; };
  function relleno(doc, c) { var a = hex(c); doc.setFillColor(a[0], a[1], a[2]); }
  function trazo(doc, c) { var a = hex(c); doc.setDrawColor(a[0], a[1], a[2]); }
  function tinta(doc, c) { var a = hex(c); doc.setTextColor(a[0], a[1], a[2]); }
  function fuente(doc, estilo, pt) { doc.setFont('Poppins', estilo); doc.setFontSize(pt); }
  // Texto centrado respetando el espaciado entre letras.
  function centrado(doc, t, cx, cy, esp) {
    esp = esp || 0;
    var w = doc.getTextWidth(t) + esp * Math.max(0, t.length - 1);
    doc.text(t, cx - w / 2, cy, { baseline: 'middle', charSpace: esp });
  }
  function pastilla(doc, x, y, w, h, color, t, pt, esp, estilo) {
    relleno(doc, color);
    doc.roundedRect(x, y, w, h, h / 2, h / 2, 'F');
    fuente(doc, estilo || 'normal', pt); tinta(doc, '#1B1B1B');
    centrado(doc, t, x + w / 2, y + h / 2 + 0.15, esp);
  }
  function recortar(doc, t, ancho) {
    t = String(t || '');
    if (doc.getTextWidth(t) <= ancho) return t;
    while (t.length > 1 && doc.getTextWidth(t + '…') > ancho) t = t.slice(0, -1);
    return t + '…';
  }
  function fechaCorta(iso) {
    try { var d = new Date(iso); return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); }
    catch (e) { return ''; }
  }
  var vacio = function (v) { return v === '' || v === null || v === undefined; };
  var conU = function (v, u) { return vacio(v) ? '' : v + ' ' + u; };
  var ITS = { '': '', NR: 'No reactivo', R: 'Reactivo', IND: 'Indeterminado' };

  // ======================= PÁGINA 1, FICHA DE CONTROL =======================
  // Plantilla 495×720 px → A4 210×297 mm
  var X = function (px) { return px * 210 / 495; };
  var Y = function (py) { return py * 297 / 720; };

  function fondoRosado(doc) {
    relleno(doc, '#FDE6EF'); doc.rect(0, 0, 210, 297, 'F');
    // manchas y trazos rosados del fondo (se asoman por los bordes)
    relleno(doc, '#F9C7DB');
    doc.ellipse(X(95), Y(705), X(120), Y(70), 'F');
    doc.ellipse(X(330), Y(712), X(95), Y(55), 'F');
    doc.ellipse(X(-10), Y(470), X(40), Y(90), 'F');
    doc.ellipse(X(500), Y(560), X(35), Y(70), 'F');
    trazo(doc, '#F6B3CD'); doc.setLineWidth(2.2);
    doc.ellipse(X(70), Y(28), X(55), Y(30), 'S');
    doc.ellipse(X(245), Y(18), X(60), Y(22), 'S');
    doc.ellipse(X(470), Y(110), X(30), Y(60), 'S');
    doc.setLineWidth(0.2);
  }

  function tablaFicha(doc, cab, top, altoFila, filas) {
    var cols = [46, 88, 181, 285];
    fuente(doc, 'bold', 5.6); tinta(doc, '#111111');
    centrado(doc, 'FECHA', X((cols[0] + cols[1]) / 2), Y(cab), 0);
    centrado(doc, 'CONCEPTO', X((cols[1] + cols[2]) / 2), Y(cab), 0);
    centrado(doc, 'RESULTADO', X((cols[2] + cols[3]) / 2), Y(cab), 0);
    trazo(doc, '#2B2B2B'); doc.setLineWidth(0.22);
    filas.forEach(function (f, i) {
      var y0 = Y(top + i * altoFila), h = Y(altoFila);
      for (var c = 0; c < 3; c++) doc.rect(X(cols[c]), y0, X(cols[c + 1]) - X(cols[c]), h, 'S');
      var cy = y0 + h / 2 + 0.2;
      fuente(doc, 'normal', 6.2); tinta(doc, '#111111');
      if (f.fecha) centrado(doc, f.fecha, X((cols[0] + cols[1]) / 2), cy, 0);
      centrado(doc, f.concepto, X((cols[1] + cols[2]) / 2), cy, 0);
      if (f.valor) {
        fuente(doc, 'semibold', 7.6); tinta(doc, f.alerta ? '#C62828' : '#111111');
        var w = X(cols[3]) - X(cols[2]) - 3;
        doc.text(recortar(doc, f.valor, w), X(cols[2]) + 1.8, cy, { baseline: 'middle' });
      }
    });
  }

  function recuadroNotas(doc, x1, y1, x2, y2, lineas) {
    trazo(doc, '#1B1B1B'); doc.setLineWidth(0.25);
    doc.roundedRect(X(x1), Y(y1), X(x2) - X(x1), Y(y2) - Y(y1), 3, 3, 'S');
    if (!lineas.length) return;
    var x = X(x1) + 2.4, y = Y(y1) + 4, ancho = X(x2) - X(x1) - 4.8, limite = Y(y2) - 2;
    lineas.forEach(function (l) {
      fuente(doc, l.negrita ? 'semibold' : 'normal', 6.6); tinta(doc, l.rojo ? '#C62828' : '#222222');
      doc.splitTextToSize(l.t, ancho).forEach(function (seg) {
        if (y > limite) return;
        doc.text(seg, x, y); y += 3.1;
      });
      y += 0.8;
    });
  }

  function paginaFicha(doc, R, r, ev) {
    fondoRosado(doc);
    relleno(doc, '#FFFFFF');
    doc.roundedRect(X(20), Y(33), X(478) - X(20), Y(641) - Y(33), 4.5, 4.5, 'F');

    // Encabezado institucional y logos
    fuente(doc, 'medium', 5.6); tinta(doc, '#8A6A7A');
    doc.text('CAMPAÑA DE SALUD E INTERVENCIÓN SOCIAL 2026', X(52), Y(55), { charSpace: 0.45 });
    logos(doc, R, X(456) - 33.5, Y(44), 15.5, 2.5);

    // Título
    fuente(doc, 'bold', 31); tinta(doc, '#0D0D0D');
    doc.text('FICHA', X(51), Y(96));
    relleno(doc, '#0D0D0D'); doc.rect(X(52), Y(104.5), X(152) - X(52), 0.55, 'F');
    fuente(doc, 'italic', 17); doc.text('DE CONTROL', X(175), Y(95));

    // Nombre / Fecha
    var f = fechaCorta(r.creado);
    pastilla(doc, X(46), Y(124), X(110) - X(46), Y(136) - Y(124), '#FBD0E4', 'Nombre', 6, 0.55);
    pastilla(doc, X(302), Y(124), X(360) - X(302), Y(136) - Y(124), '#FBD0E4', 'Fecha', 6, 0.55);
    fuente(doc, 'semibold', 9.5); tinta(doc, '#111111');
    doc.text(recortar(doc, r.nombre, X(292) - X(116)), X(116), Y(130) + 0.3, { baseline: 'middle' });
    doc.text(f, X(366), Y(130) + 0.3, { baseline: 'middle' });
    var sub = [r.edad ? r.edad + ' años' : '', r.sexo === 'F' ? 'Femenino' : r.sexo === 'M' ? 'Masculino' : '', r.dni ? 'DNI ' + r.dni : ''].filter(Boolean).join(', ');
    if (sub) { fuente(doc, 'normal', 6.8); tinta(doc, '#555555'); doc.text(sub, X(116), Y(146)); }

    // Signos vitales
    tablaFicha(doc, 173, 185, 24.5, [
      { fecha: f, concepto: 'Presión arterial', valor: r.pas && r.pad ? r.pas + '/' + r.pad + ' mmHg' : '', alerta: ev.pa },
      { fecha: f, concepto: 'Frecuencia cardiaca', valor: conU(r.fc, 'lpm'), alerta: ev.fc },
      { fecha: f, concepto: 'Temperatura', valor: conU(r.temp, '°C'), alerta: ev.temp },
      { fecha: f, concepto: 'Saturación', valor: conU(r.sat, '%'), alerta: ev.sat },
    ]);
    pastilla(doc, X(300), Y(161), X(452) - X(300), Y(178) - Y(161), '#FBD0E4', 'Notas', 6.4, 0.6);
    var nSV = [];
    [ev.pa, ev.fc, ev.temp, ev.sat].forEach(function (t) { if (t) nSV.push({ t: t, rojo: true }); });
    if (!nSV.length && (r.pas || r.fc || r.temp || r.sat)) nSV.push({ t: 'Signos vitales dentro de parámetros normales.' });
    recuadroNotas(doc, 303, 190, 452, 283, nSV);

    // Glucosa
    pastilla(doc, X(46), Y(308), X(197) - X(46), Y(325) - Y(308), '#FBD0E4', 'TAMIZAJE DE GLUCOSA', 6.2, 0.65);
    pastilla(doc, X(303), Y(308), X(454) - X(303), Y(325) - Y(308), '#FBD0E4', 'Notas', 6.4, 0.6);
    tablaFicha(doc, 351, 363, 23, [
      { fecha: f, concepto: 'Glucosa', valor: r.glucosa ? r.glucosa + ' mg/dL' : '', alerta: ev.glu },
    ]);
    var nG = [];
    if (r.glucosa) nG.push({ t: r.glucosaTipo === 'ayunas' ? 'Medición capilar en ayunas.' : 'Medición capilar casual (sin ayuno).' });
    if (r.glucosa && !ev.glu) nG.push({ t: 'Valor dentro de parámetros normales.' });
    if (ev.glu) nG.push({ t: ev.glu, rojo: true });
    recuadroNotas(doc, 305, 338, 454, 386, nG);

    // ITS
    pastilla(doc, X(46), Y(402), X(197) - X(46), Y(418) - Y(402), '#FBD0E4', 'TAMIZAJE DE ITS', 6.2, 0.65);
    tablaFicha(doc, 444, 457, 24.7, [
      { fecha: r.vih ? f : '', concepto: 'VIH', valor: ITS[r.vih || ''], alerta: r.vih === 'R' },
      { fecha: r.sifilis ? f : '', concepto: 'Sífilis', valor: ITS[r.sifilis || ''], alerta: r.sifilis === 'R' },
      { fecha: r.hepb ? f : '', concepto: 'Hepatitis B', valor: ITS[r.hepb || ''], alerta: r.hepb === 'R' },
    ]);
    var nI = [];
    var hizoITS = r.vih || r.sifilis || r.hepb;
    if (hizoITS) nI.push({ t: 'Pruebas rápidas realizadas con consentimiento informado' + (r.consentimiento ? ' otorgado.' : ' no registrado.') });
    if (r.vih === 'R' || r.sifilis === 'R' || r.hepb === 'R') nI.push({ t: 'Resultado reactivo: se brindó consejería y se indica prueba confirmatoria en un establecimiento de salud.', rojo: true });
    else if (r.vih === 'IND' || r.sifilis === 'IND' || r.hepb === 'IND') nI.push({ t: 'Resultado indeterminado: se recomienda repetir la prueba.', rojo: true });
    else if (hizoITS) nI.push({ t: 'Resultados no reactivos en las pruebas realizadas.' });
    recuadroNotas(doc, 307, 437, 456, 519, nI);

    // Observaciones, referencia y pie (espacio libre inferior de la plantilla)
    var y = Y(548);
    if (r.notas) {
      fuente(doc, 'semibold', 7); tinta(doc, '#111111'); doc.text('Observaciones:', X(46), y);
      fuente(doc, 'normal', 7); tinta(doc, '#222222');
      var obs = doc.splitTextToSize(String(r.notas), X(456) - X(46) - 22).slice(0, 4);
      obs.forEach(function (seg, i) { doc.text(seg, X(46) + 21, y + i * 3.2); });
      y += obs.length * 3.2 + 1.5;
    }
    if (r.derivado) {
      fuente(doc, 'semibold', 7.2); tinta(doc, '#C62828');
      doc.text('Referencia: ' + (r.derivadoA || 'establecimiento de salud'), X(46), y + 1);
    }
    trazo(doc, '#D9C7D0'); doc.setLineWidth(0.2);
    doc.line(X(46), Y(606), X(456), Y(606));
    fuente(doc, 'normal', 6); tinta(doc, '#6E6E6E');
    doc.text(['Ficha N° ' + ('00' + (r.num || '')).slice(-3), r.jornadaTxt, r.lugar].filter(Boolean).join(', '), X(46), Y(616));
    if (r.brigadista) doc.text('Responsable de la atención: ' + r.brigadista, X(456), Y(616), { align: 'right' });
    fuente(doc, 'italic', 5.4); tinta(doc, '#8A8A8A');
    doc.text('Resultados de tamizaje con fines de orientación; no constituyen diagnóstico. Saturación referida a la altitud de Puno (3800 m s. n. m.).', X(46), Y(627));
  }

  // ======================= PÁGINA 2, TARJETAS =======================
  // Tarjeta de la plantilla: 218×291 px → 89×122 mm (0,4083 mm/px)
  var K = 89 / 218;

  function flecha(doc, x, y) {
    relleno(doc, '#0E1F7A');
    doc.triangle(x, y - 1.75, x + 6.2, y, x, y + 1.75, 'F');
    relleno(doc, '#1E6FD9');
    doc.triangle(x + 1.6, y - 0.95, x + 5.2, y, x + 1.6, y + 0.95, 'F');
    relleno(doc, '#FFFFFF');
    doc.triangle(x, y - 1.75, x + 1.7, y, x, y + 1.75, 'F');
  }

  function tarjeta(doc, R, ox, oy, titulo, r, items) {
    var W = 218 * K, H = 291 * K;
    relleno(doc, '#FFFFFF'); trazo(doc, '#2A0FA0'); doc.setLineWidth(0.75);
    doc.roundedRect(ox, oy, W, H, 4, 4, 'FD');
    if (R.caduceo) {
      var t = W * 0.8;
      doc.addImage('data:image/png;base64,' + R.caduceo, 'PNG', ox + W / 2 - t / 2, oy + 62 * K, t, t, undefined, 'FAST');
    }
    pastilla(doc, ox + 28 * K, oy + 13 * K, 151 * K, 17 * K, '#C5CCFA', titulo, 6.6, 0.95, 'medium');
    pastilla(doc, ox + 8 * K, oy + 50 * K, 60 * K, 12 * K, '#CFE0FB', 'Nombre', 5.6, 0.55, 'semibold');
    pastilla(doc, ox + 6 * K, oy + 82 * K, 59 * K, 12 * K, '#CFE0FB', 'Fecha', 5.6, 0.55, 'semibold');
    fuente(doc, 'semibold', 7.6); tinta(doc, '#111111');
    doc.text(recortar(doc, r.nombre, W - 72 * K - 4), ox + 72 * K, oy + 56 * K + 0.2, { baseline: 'middle' });
    doc.text(fechaCorta(r.creado), ox + 70 * K, oy + 88 * K + 0.2, { baseline: 'middle' });
    items.forEach(function (it, i) {
      var y = oy + (125 + i * 24) * K;
      flecha(doc, ox + 12 * K, y);
      fuente(doc, 'semibold', 6.8); tinta(doc, '#111111');
      doc.text(it.label + ':', ox + 30 * K, y + 0.2, { baseline: 'middle' });
      if (it.valor) {
        var lx = ox + 30 * K + doc.getTextWidth(it.label + ':') + 1.6;
        fuente(doc, 'semibold', 7.6); tinta(doc, it.alerta ? '#C62828' : '#0E1F7A');
        doc.text(recortar(doc, it.valor, ox + W - 3 - lx), lx, y + 0.2, { baseline: 'middle' });
      }
    });
    if (r.derivado) {
      fuente(doc, 'semibold', 6.2); tinta(doc, '#C62828');
      doc.splitTextToSize('Referencia: ' + (r.derivadoA || 'establecimiento de salud'), W - 8).slice(0, 2).forEach(function (s, i) {
        doc.text(s, ox + 4, oy + H - 18.5 + i * 3);
      });
    }
    var n = (R.cpais ? 1 : 0) + (R.sociem ? 1 : 0), al = 9;
    logos(doc, R, ox + W / 2 - (n * al + (n - 1) * 2) / 2, oy + H - 13, al, 2);
  }

  function paginaTarjetas(doc, R, r, ev) {
    var ox1 = 12, ox2 = 12 + 89 + 8, oy = 12;
    tarjeta(doc, R, ox1, oy, 'SIGNOS VITALES', r, [
      { label: 'Presión arterial', valor: r.pas && r.pad ? r.pas + '/' + r.pad + ' mmHg' : '', alerta: ev.pa },
      { label: 'Frecuencia cardiaca', valor: conU(r.fc, 'lpm'), alerta: ev.fc },
      { label: 'Temperatura', valor: conU(r.temp, '°C'), alerta: ev.temp },
      { label: 'Saturación', valor: conU(r.sat, '%'), alerta: ev.sat },
      { label: 'Glucemia', valor: r.glucosa ? r.glucosa + ' mg/dL' : '', alerta: ev.glu },
    ]);
    if (r.vih || r.sifilis || r.hepb) {
      tarjeta(doc, R, ox2, oy, 'TAMIZAJE DE ITS', Object.assign({}, r, { derivado: false }), [
        { label: 'Sífilis', valor: ITS[r.sifilis || ''], alerta: r.sifilis === 'R' },
        { label: 'VIH', valor: ITS[r.vih || ''], alerta: r.vih === 'R' },
        { label: 'Hepatitis B', valor: ITS[r.hepb || ''], alerta: r.hepb === 'R' },
      ]);
    }
  }

  // r: registro de la app + interp {pa, fc, temp, sat, glu} (textos de alerta, '' si normal)
  function crear(r) {
    return preparar().then(function (R) {
      var doc = nuevoDoc(R);
      var ev = r.interp || {};
      doc.setProperties({ title: 'Ficha de control, ' + (r.nombre || ''), author: 'CPAIS, SOCIEM-UNA', creator: 'sociemunapuno.com/#/tamizaje' });
      paginaFicha(doc, R, r, ev);
      doc.addPage();
      paginaTarjetas(doc, R, r, ev);
      return doc;
    });
  }

  window.tzPdf = {
    base64: function (r) { return crear(r).then(function (d) { return d.output('datauristring').split(',')[1]; }); },
    blobUrl: function (r) { return crear(r).then(function (d) { return d.output('bloburl'); }); },
  };
})();
