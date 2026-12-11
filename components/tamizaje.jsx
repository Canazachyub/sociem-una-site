// ============ Tamizaje, Campaña de Salud CPAIS ============
// App de campo para las campañas: signos vitales, glucosa capilar y pruebas
// rápidas de ITS. Todo se guarda en ESTE dispositivo (localStorage) y no
// viaja a ningún servidor: funciona sin internet y no depende de la planilla.
// Cada paciente se envía solo a la hoja de la campaña (backend/Tamizaje.gs)
// en cuanto hay internet; allí se genera su ficha en PDF y se guarda en Drive.
// Sin señal, queda en cola en el celular y se reintenta sola.
// Prefijo de globales: tz* / Tz*.

const TZ_KEY = 'sociem_tamizaje_v1';
const TZ_CFG = 'sociem_tamizaje_cfg';
const TZ_DEL = 'sociem_tamizaje_borrados';
// Web App de backend/Tamizaje.gs. Vacío = cada celular pega la dirección en
// "Sincronizar con Google Sheets".
// Clave fija: la app es solo para los brigadistas y así nadie tiene que
// configurar nada; se sincroniza sola desde el primer paciente.
const TZ_SYNC_CLAVE = 'cpais-3de520';
const TZ_SYNC_URL = 'https://script.google.com/macros/s/AKfycbzBGdPcCt6Qdizgu5bSfMyt1R2G0sk7dsW-JTSlxnwriidVSrjmKStRRPHRAFrKFH6f/exec';
const TZ_JORNADAS = [
  { id: 'c1', corto: '1ra campaña', label: '1ra campaña, vie 11 dic', fecha: '2026-12-11' },
  { id: 'c2', corto: '2da campaña', label: '2da campaña, sáb 12 dic', fecha: '2026-12-12' },
  { id: 'practica', corto: 'Práctica', label: 'Práctica / prueba', fecha: '' },
];
const tzJornada = (id) => TZ_JORNADAS.find(j => j.id === id) || TZ_JORNADAS[2];
const tzHoy = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};
const tzJornadaPorDefecto = () => { const j = TZ_JORNADAS.find(x => x.fecha === tzHoy()); return j ? j.id : 'practica'; };
const tzLeer = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } };
const tzEscribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
const tzNuevoId = () => (window.crypto && crypto.randomUUID)
  ? crypto.randomUUID()
  : 'tz' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const tzNum = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(',', '.'));
  return isFinite(n) ? n : null;
};
const tzFechaHora = (iso) => {
  try { return new Date(iso).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  catch (e) { return iso || ''; }
};
const tzFecha = (iso) => {
  try { return new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  catch (e) { return ''; }
};

// ---------- Interpretación orientativa ----------
// Umbrales de referencia para tamizaje comunitario. No es diagnóstico: el
// médico o docente supervisor decide. Saturación ajustada a Puno (~3800 m).
const TZ_NIVELES = { ok: 0, leve: 1, alto: 2, urgente: 3 };
const tzR = (nivel, texto) => ({ nivel, texto });

const tzEvalPA = (s, d) => {
  s = tzNum(s); d = tzNum(d);
  if (s === null || d === null) return null;
  if (s >= 180 || d >= 120) return tzR('urgente', 'Crisis hipertensiva. Requiere referencia inmediata.');
  if (s >= 140 || d >= 90) return tzR('alto', 'Presión arterial elevada (140/90 mmHg o más). Se recomienda evaluación médica.');
  if (s < 90 || d < 60) return tzR('leve', 'Presión arterial baja. Indagar síntomas asociados.');
  if (s >= 120 || d >= 80) return tzR('leve', 'Presión arterial normal alta. Se recomienda control periódico.');
  return tzR('ok', 'Normal');
};
const tzEvalFC = (v) => {
  v = tzNum(v); if (v === null) return null;
  if (v < 40) return tzR('alto', 'Bradicardia marcada. Se recomienda evaluación médica.');
  if (v > 130) return tzR('alto', 'Taquicardia marcada. Se recomienda evaluación médica.');
  if (v < 60) return tzR('leve', 'Bradicardia (puede ser fisiológica en deportistas).');
  if (v > 100) return tzR('leve', 'Taquicardia. Repetir la medición en reposo.');
  return tzR('ok', 'Normal');
};
const tzEvalTemp = (v) => {
  v = tzNum(v); if (v === null) return null;
  if (v >= 39.5) return tzR('alto', 'Fiebre alta. Se recomienda evaluación médica.');
  if (v >= 38) return tzR('alto', 'Fiebre.');
  if (v >= 37.5) return tzR('leve', 'Febrícula.');
  if (v < 35) return tzR('alto', 'Hipotermia. Se recomienda evaluación médica.');
  return tzR('ok', 'Normal');
};
const tzEvalSat = (v) => {
  v = tzNum(v); if (v === null) return null;
  if (v < 85) return tzR('alto', 'Saturación baja para la altitud. Se recomienda evaluación médica.');
  if (v < 88) return tzR('leve', 'Saturación limítrofe para la altitud. Repetir la medición.');
  return tzR('ok', 'Normal para la altitud');
};
const tzEvalGlu = (v, tipo) => {
  v = tzNum(v); if (v === null) return null;
  if (v < 54) return tzR('urgente', 'Hipoglucemia severa. Administrar glucosa y referir.');
  if (v < 70) return tzR('alto', 'Hipoglucemia. Administrar glucosa y repetir la medición.');
  if (tipo === 'ayunas') {
    if (v >= 126) return tzR('alto', 'Valor sugestivo de diabetes. Se recomienda prueba confirmatoria.');
    if (v >= 100) return tzR('leve', 'Glucosa alterada en ayunas. Se recomienda control.');
  } else {
    if (v >= 200) return tzR('alto', 'Valor sugestivo de diabetes. Se recomienda prueba confirmatoria.');
    if (v >= 140) return tzR('leve', 'Glucosa elevada. Se recomienda control en ayunas.');
  }
  return tzR('ok', 'Normal');
};
const tzEvalITS = (v) => {
  if (v === 'R') return tzR('alto', 'Reactivo. Requiere consejería y prueba confirmatoria.');
  if (v === 'IND') return tzR('leve', 'Indeterminado. Repetir la prueba.');
  if (v === 'NR') return tzR('ok', 'No reactivo');
  return null;
};
const TZ_ITS = [
  { k: 'vih', label: 'VIH' },
  { k: 'sifilis', label: 'Sífilis' },
  { k: 'hepb', label: 'Hepatitis B' },
];
const TZ_ITS_TXT = { '': 'No realizado', NR: 'No reactivo', R: 'Reactivo', IND: 'Indeterminado' };

// Todas las alertas de un registro, en orden de gravedad.
const tzEvaluar = (r) => {
  const out = [];
  const add = (campo, ev) => { if (ev) out.push({ campo, ...ev }); };
  add('PA', tzEvalPA(r.pas, r.pad));
  add('FC', tzEvalFC(r.fc));
  add('T°', tzEvalTemp(r.temp));
  add('SatO₂', tzEvalSat(r.sat));
  add('Glucosa', tzEvalGlu(r.glucosa, r.glucosaTipo));
  TZ_ITS.forEach(t => add(t.label, tzEvalITS(r[t.k])));
  return out.sort((a, b) => TZ_NIVELES[b.nivel] - TZ_NIVELES[a.nivel]);
};
const tzNivelMax = (r) => {
  const ev = tzEvaluar(r);
  return ev.length ? ev[0].nivel : null;
};

// Rango físicamente plausible: fuera de él casi siempre es un error de tipeo.
const TZ_RANGOS = {
  pas: [60, 260], pad: [30, 160], fc: [25, 220], temp: [32, 43], sat: [50, 100], glucosa: [20, 600], edad: [0, 110],
};
const tzFueraDeRango = (k, v) => {
  const n = tzNum(v); const r = TZ_RANGOS[k];
  return r && n !== null && (n < r[0] || n > r[1]);
};

const tzVacio = (cfg) => ({
  id: '', num: 0, creado: '', actualizado: '',
  jornada: cfg.jornada, lugar: cfg.lugar || '', brigadista: cfg.brigadista || '',
  nombre: '', dni: '', edad: '', sexo: '', telefono: '', consentimiento: false,
  pas: '', pad: '', fc: '', temp: '', sat: '',
  glucosa: '', glucosaTipo: 'casual',
  vih: '', sifilis: '', hepb: '',
  notas: '', derivado: false, derivadoA: '',
  // Textos de la ficha PDF: null = usar la sugerencia automática; texto = lo que escribió el brigadista.
  nSV: null, nGlu: null, nITS: null, nInd: null,
});

// ---------- Textos sugeridos para la ficha PDF (siempre editables) ----------
// Cada sugerencia es una lista de líneas {t, rojo}; rojo = se imprime como alerta.
const tzSugerencias = (r) => {
  const pa = tzEvalPA(r.pas, r.pad), fc = tzEvalFC(r.fc), te = tzEvalTemp(r.temp), sa = tzEvalSat(r.sat);
  const gl = tzEvalGlu(r.glucosa, r.glucosaTipo);
  const malo = (ev) => ev && ev.nivel !== 'ok';

  const sv = [];
  [['Presión arterial', pa], ['Frecuencia cardiaca', fc], ['Temperatura', te], ['Saturación', sa]].forEach(([n, ev]) => {
    if (!ev) return;
    const t = ev.texto.toLowerCase().startsWith(n.toLowerCase()) ? ev.texto : n + ': ' + ev.texto;
    sv.push(malo(ev) ? { t, rojo: true } : { t: n + ': dentro de parámetros normales.' });
  });

  const glu = [];
  if (gl) {
    glu.push({ t: r.glucosaTipo === 'ayunas' ? 'Medición capilar en ayunas.' : 'Medición capilar casual (sin ayuno).' });
    glu.push(malo(gl) ? { t: gl.texto, rojo: true } : { t: 'Valor dentro de parámetros normales.' });
  }

  const its = [];
  const hizo = TZ_ITS.some(t => r[t.k]);
  const reac = TZ_ITS.some(t => r[t.k] === 'R'), ind = TZ_ITS.some(t => r[t.k] === 'IND');
  if (hizo) {
    its.push({ t: 'Pruebas rápidas realizadas con consejería y consentimiento informado' + (r.consentimiento ? ' otorgado.' : ' no registrado.') });
    if (reac) its.push({ t: 'Resultado reactivo: se brindó consejería post-test y se indica prueba confirmatoria en un establecimiento de salud.', rojo: true });
    else if (ind) its.push({ t: 'Resultado indeterminado: se recomienda repetir la prueba.', rojo: true });
    else its.push({ t: 'Resultados no reactivos en las pruebas realizadas.' });
  }

  const ins = [];
  const g = tzNum(r.glucosa), sis = tzNum(r.pas), dia = tzNum(r.pad);
  if (pa && pa.nivel === 'urgente') ins.push({ t: 'Acuda hoy mismo al servicio de emergencia más cercano para la evaluación de su presión arterial.', rojo: true });
  else if (pa && pa.nivel === 'alto') ins.push({ t: 'Acuda a su establecimiento de salud en los próximos días para confirmar la medición de su presión arterial y recibir indicación médica.', rojo: true });
  else if (pa && pa.nivel === 'leve' && (sis < 90 || dia < 60)) ins.push({ t: 'Su presión arterial está baja. Si presenta mareos, visión borrosa o desmayos, consulte en su establecimiento de salud.' });
  else if (pa && pa.nivel === 'leve') ins.push({ t: 'Controle su presión arterial de forma periódica, reduzca el consumo de sal y realice actividad física regular.' });
  if (malo(gl) && g < 70) ins.push({ t: 'Su glucosa está baja. Consuma un alimento o bebida azucarada; si presenta sudoración, temblor o confusión, acuda a emergencia.', rojo: true });
  else if (gl && gl.nivel === 'alto') ins.push({ t: 'Acuda a su establecimiento de salud para una prueba confirmatoria de glucosa en ayunas o hemoglobina glicosilada (HbA1c).', rojo: true });
  else if (gl && gl.nivel === 'leve') ins.push({ t: 'Realice un control de glucosa en ayunas y limite el consumo de azúcares, gaseosas y harinas refinadas.' });
  if (te && te.nivel === 'alto') ins.push({ t: 'Presenta temperatura elevada. Consulte en su establecimiento de salud, manténgase hidratado y evite automedicarse.', rojo: true });
  else if (te && te.nivel === 'leve') ins.push({ t: 'Controle su temperatura en las próximas horas; si supera los 38 °C, consulte en su establecimiento de salud.' });
  if (sa && sa.nivel === 'alto') ins.push({ t: 'Su saturación de oxígeno está baja para la altitud. Consulte en su establecimiento de salud, especialmente si presenta falta de aire.', rojo: true });
  else if (sa && sa.nivel === 'leve') ins.push({ t: 'Su saturación de oxígeno está en el límite para la altitud. Repita la medición en reposo en su establecimiento de salud.' });
  if (fc && fc.nivel === 'alto') ins.push({ t: 'Su frecuencia cardiaca está fuera de lo esperado. Consulte en su establecimiento de salud, sobre todo si presenta palpitaciones o mareos.', rojo: true });
  else if (fc && fc.nivel === 'leve') ins.push({ t: 'Repita la medición de su pulso en reposo; si continúa alterado, consulte en su establecimiento de salud.' });
  if (reac) {
    ins.push({ t: 'Acuda al establecimiento de salud indicado para realizar la prueba confirmatoria. Su resultado es confidencial y el tratamiento es gratuito en los establecimientos del Ministerio de Salud.', rojo: true });
    ins.push({ t: 'Use preservativo en todas sus relaciones sexuales hasta contar con el resultado confirmatorio.' });
  } else if (ind) {
    ins.push({ t: 'Repita la prueba rápida en su establecimiento de salud en las próximas semanas.' });
  }
  if (!ins.length) ins.push({ t: 'Sus resultados se encuentran dentro de parámetros normales. Mantenga una alimentación saludable, actividad física regular y realice un control preventivo al menos una vez al año.' });
  ins.push({ t: 'Ante dolor de pecho, dificultad para respirar, desmayo o pérdida de fuerza en un lado del cuerpo, acuda de inmediato al servicio de emergencia.' });

  return { nSV: sv, nGlu: glu, nITS: its, nInd: ins };
};
const tzUnir = (lineas) => lineas.map(l => l.t).join('\n');
// Texto final de cada recuadro (el editado o la sugerencia) y qué líneas van en rojo.
const tzTextos = (r) => {
  const sug = tzSugerencias(r), out = {};
  Object.keys(sug).forEach(k => {
    out[k] = { txt: r[k] != null ? r[k] : tzUnir(sug[k]), rojos: sug[k].filter(l => l.rojo).map(l => l.t) };
  });
  return out;
};

// Recuadro editable: muestra la sugerencia hasta que el brigadista la cambia.
const TzNotaEditable = ({ k, titulo, f, set, sug, filas }) => {
  const editado = f[k] != null;
  return (
    <label className="tz-campo tz-full">
      <span className="tz-lbl">{titulo} {editado
        ? <button type="button" className="tz-restaurar" onClick={(e) => { e.preventDefault(); set(k, null); }}>Volver a la sugerencia</button>
        : <em className="tz-auto">sugerido, puedes editarlo</em>}</span>
      <textarea rows={filas || 3} value={editado ? f[k] : tzUnir(sug[k])} onChange={e => set(k, e.target.value)}
        placeholder="Sin texto: el recuadro queda en blanco en la ficha." />
    </label>
  );
};

const tzTxtAlerta = (ev) => ev && ev.nivel !== 'ok' ? ev.texto : '';
// Registro tal como llega a la hoja: los datos crudos más las alertas en texto.
const tzParaHoja = (r) => ({
  ...r,
  jornada: tzJornada(r.jornada).corto,
  alertas: tzEvaluar(r).filter(e => e.nivel !== 'ok').map(e => e.campo + ': ' + e.texto).join(' | '),
  interp: {
    pa: tzTxtAlerta(tzEvalPA(r.pas, r.pad)), fc: tzTxtAlerta(tzEvalFC(r.fc)), temp: tzTxtAlerta(tzEvalTemp(r.temp)),
    sat: tzTxtAlerta(tzEvalSat(r.sat)), glu: tzTxtAlerta(tzEvalGlu(r.glucosa, r.glucosaTipo)),
  },
});
const tzPendiente = (r) => r.syncAt !== r.actualizado;

// Generador del PDF con el formato oficial (components/tamizaje-pdf.js + jsPDF):
// se carga solo al entrar a #/tamizaje.
let tzPdfCarga = null;
const tzCargarScript = (src) => new Promise((ok, no) => {
  const el = document.createElement('script');
  el.src = src; el.onload = ok; el.onerror = () => no(new Error('no cargó ' + src));
  document.head.appendChild(el);
});
const tzCargarPdf = () => {
  if (window.tzPdf) return Promise.resolve();
  if (!tzPdfCarga) {
    tzPdfCarga = tzCargarScript('vendor/jspdf.umd.min.js?v=252')
      .then(() => tzCargarScript('components/tamizaje-pdf.js?v=20261210i'))
      .catch(e => { tzPdfCarga = null; throw e; });
  }
  return tzPdfCarga;
};

// ---------- Piezas de UI ----------
const TzChip = ({ ev, corto }) => {
  if (!ev) return null;
  return <span className={'tz-chip tz-' + ev.nivel}>{corto ? ev.campo : ev.campo + ': ' + ev.texto}</span>;
};

const TzAlerta = ({ ev }) => ev ? <div className={'tz-alerta tz-' + ev.nivel}>{ev.texto}</div> : null;

const TzSegmentado = ({ valor, opciones, onChange, nombre }) => (
  <div className="tz-seg" role="radiogroup" aria-label={nombre}>
    {opciones.map(o => (
      <button key={o.v} type="button" role="radio" aria-checked={valor === o.v}
        className={'tz-seg-btn' + (valor === o.v ? ' on' : '') + (o.tono ? ' tz-tono-' + o.tono : '')}
        onClick={() => onChange(valor === o.v && o.v !== '' ? '' : o.v)}>{o.t}</button>
    ))}
  </div>
);

const TzCampoNum = ({ label, unidad, k, f, set, paso, ayuda }) => (
  <label className="tz-campo">
    <span className="tz-lbl">{label}</span>
    <span className="tz-input-u">
      <input type="text" inputMode="decimal" autoComplete="off" value={f[k]} step={paso}
        onChange={e => set(k, e.target.value.replace(/[^0-9.,]/g, ''))} />
      {unidad && <span className="tz-u">{unidad}</span>}
    </span>
    {tzFueraDeRango(k, f[k]) && <span className="tz-warn">¿Valor correcto?</span>}
    {ayuda}
  </label>
);

// ---------- Formulario ----------
const TzFormulario = ({ inicial, onGuardar, onCancelar, editando }) => {
  const [f, setF] = React.useState(inicial);
  const [error, setError] = React.useState('');
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));

  const evPA = tzEvalPA(f.pas, f.pad);
  const evGlu = tzEvalGlu(f.glucosa, f.glucosaTipo);
  const usaITS = TZ_ITS.some(t => f[t.k]);
  const alertas = tzEvaluar(f).filter(e => e.nivel === 'alto' || e.nivel === 'urgente');
  const sug = tzSugerencias(f);

  const guardar = (e) => {
    e.preventDefault();
    if (!f.nombre.trim()) { setError('Escribe el nombre del paciente.'); return; }
    if (usaITS && !f.consentimiento) { setError('Las pruebas de ITS requieren consentimiento informado. Márcalo antes de guardar.'); return; }
    setError('');
    onGuardar({ ...f, nombre: f.nombre.trim().replace(/\s+/g, ' ') });
  };

  return (
    <form className="tz-form" onSubmit={guardar} noValidate>
      {editando && <div className="tz-editando">Editando a <b>{inicial.nombre}</b> (N° {inicial.num})</div>}

      <section className="tz-card">
        <h3 className="tz-h3"><span className="tz-num">1</span> Paciente</h3>
        <label className="tz-campo tz-full">
          <span className="tz-lbl">Nombre y apellidos *</span>
          <input type="text" autoComplete="off" autoCapitalize="words" value={f.nombre}
            onChange={e => set('nombre', e.target.value)} placeholder="Ej. María Quispe Mamani" />
        </label>
        <div className="tz-grid3">
          <label className="tz-campo">
            <span className="tz-lbl">Edad</span>
            <span className="tz-input-u">
              <input type="text" inputMode="numeric" value={f.edad} onChange={e => set('edad', e.target.value.replace(/\D/g, '').slice(0, 3))} />
              <span className="tz-u">años</span>
            </span>
          </label>
          <div className="tz-campo">
            <span className="tz-lbl">Sexo</span>
            <TzSegmentado nombre="Sexo" valor={f.sexo} onChange={v => set('sexo', v)}
              opciones={[{ v: 'F', t: 'F' }, { v: 'M', t: 'M' }]} />
          </div>
          <label className="tz-campo">
            <span className="tz-lbl">DNI (opcional)</span>
            <input type="text" inputMode="numeric" value={f.dni} onChange={e => set('dni', e.target.value.replace(/\D/g, '').slice(0, 8))} />
          </label>
        </div>
        <label className="tz-campo tz-full">
          <span className="tz-lbl">Celular (opcional, para avisar resultados)</span>
          <input type="tel" inputMode="tel" value={f.telefono} onChange={e => set('telefono', e.target.value.replace(/[^0-9+ ]/g, '').slice(0, 15))} />
        </label>
      </section>

      <section className="tz-card">
        <h3 className="tz-h3"><span className="tz-num">2</span> Signos vitales</h3>
        <div className="tz-campo tz-full">
          <span className="tz-lbl">Presión arterial</span>
          <div className="tz-pa">
            <input type="text" inputMode="numeric" aria-label="Sistólica" placeholder="Sist." value={f.pas}
              onChange={e => set('pas', e.target.value.replace(/\D/g, '').slice(0, 3))} />
            <span className="tz-pa-sep">/</span>
            <input type="text" inputMode="numeric" aria-label="Diastólica" placeholder="Diast." value={f.pad}
              onChange={e => set('pad', e.target.value.replace(/\D/g, '').slice(0, 3))} />
            <span className="tz-u">mmHg</span>
          </div>
          {(tzFueraDeRango('pas', f.pas) || tzFueraDeRango('pad', f.pad)) && <span className="tz-warn">¿Valor correcto?</span>}
          <TzAlerta ev={evPA} />
        </div>
        <div className="tz-grid3">
          <TzCampoNum label="Frec. cardiaca" unidad="lpm" k="fc" f={f} set={set} ayuda={<TzAlerta ev={tzEvalFC(f.fc)} />} />
          <TzCampoNum label="Temperatura" unidad="°C" k="temp" f={f} set={set} ayuda={<TzAlerta ev={tzEvalTemp(f.temp)} />} />
          <TzCampoNum label="Saturación" unidad="%" k="sat" f={f} set={set} ayuda={<TzAlerta ev={tzEvalSat(f.sat)} />} />
        </div>
      </section>

      <section className="tz-card">
        <h3 className="tz-h3"><span className="tz-num">3</span> Glucosa capilar</h3>
        <div className="tz-grid2">
          <TzCampoNum label="Glucosa" unidad="mg/dL" k="glucosa" f={f} set={set} />
          <div className="tz-campo">
            <span className="tz-lbl">Condición</span>
            <TzSegmentado nombre="Condición de la toma" valor={f.glucosaTipo} onChange={v => set('glucosaTipo', v || 'casual')}
              opciones={[{ v: 'ayunas', t: 'Ayunas' }, { v: 'casual', t: 'Casual' }]} />
          </div>
        </div>
        <TzAlerta ev={evGlu} />
      </section>

      <section className="tz-card">
        <h3 className="tz-h3"><span className="tz-num">4</span> Tamizaje de ITS (prueba rápida)</h3>
        <label className={'tz-consent' + (usaITS && !f.consentimiento ? ' falta' : '')}>
          <input type="checkbox" checked={!!f.consentimiento} onChange={e => set('consentimiento', e.target.checked)} />
          <span>El paciente recibió consejería pre-test y <b>dio su consentimiento</b> para las pruebas.</span>
        </label>
        {TZ_ITS.map(t => (
          <div className="tz-its-fila" key={t.k}>
            <span className="tz-its-nom">{t.label}</span>
            <TzSegmentado nombre={t.label} valor={f[t.k] || ''} onChange={v => set(t.k, v)}
              opciones={[{ v: '', t: '—' }, { v: 'NR', t: 'No reactivo', tono: 'ok' }, { v: 'R', t: 'Reactivo', tono: 'alto' }, { v: 'IND', t: 'Indet.', tono: 'leve' }]} />
          </div>
        ))}
        {TZ_ITS.some(t => f[t.k] === 'R') && (
          <div className="tz-alerta tz-alto">Una prueba rápida reactiva <b>no es diagnóstico</b>: brinda consejería post-test en privado y deriva para prueba confirmatoria.</div>
        )}
      </section>

      <section className="tz-card">
        <h3 className="tz-h3"><span className="tz-num">5</span> Notas y derivación</h3>
        <label className="tz-campo tz-full">
          <span className="tz-lbl">Notas</span>
          <textarea rows="3" value={f.notas} onChange={e => set('notas', e.target.value)} placeholder="Síntomas, antecedentes, consejería brindada…" />
        </label>
        {alertas.length > 0 && !f.derivado && (
          <div className="tz-sugerencia">
            Hay {alertas.length === 1 ? 'un valor' : alertas.length + ' valores'} que sugieren derivar ({alertas.map(a => a.campo).join(', ')}).
          </div>
        )}
        <label className="tz-check">
          <input type="checkbox" checked={!!f.derivado} onChange={e => set('derivado', e.target.checked)} />
          <span>Derivado a un establecimiento de salud</span>
        </label>
        {f.derivado && (
          <label className="tz-campo tz-full">
            <span className="tz-lbl">¿A dónde?</span>
            <input type="text" value={f.derivadoA} onChange={e => set('derivadoA', e.target.value)} placeholder="Ej. Hospital Regional Manuel Núñez Butrón" />
          </label>
        )}
      </section>

      <section className="tz-card">
        <h3 className="tz-h3"><span className="tz-num">6</span> Textos de la ficha PDF</h3>
        <p className="tz-ayuda">La app sugiere estos textos según los resultados. Revísalos y corrígelos si hace falta: así saldrán en la ficha del paciente.</p>
        <TzNotaEditable k="nSV" titulo="Notas de signos vitales" f={f} set={set} sug={sug} />
        <TzNotaEditable k="nGlu" titulo="Notas de glucosa" f={f} set={set} sug={sug} filas={2} />
        <TzNotaEditable k="nITS" titulo="Notas de ITS" f={f} set={set} sug={sug} />
        <TzNotaEditable k="nInd" titulo="Indicaciones para el paciente" f={f} set={set} sug={sug} filas={5} />
      </section>

      {error && <div className="tz-error" role="alert">{error}</div>}
      <div className="tz-acciones">
        {onCancelar && <button type="button" className="tz-btn tz-btn-sec" onClick={onCancelar}>Cancelar</button>}
        <button type="submit" className="tz-btn tz-btn-pri">{editando ? 'Guardar cambios' : 'Guardar paciente'}</button>
      </div>
    </form>
  );
};

const tzPA = (r) => (r.pas && r.pad) ? r.pas + '/' + r.pad + ' mmHg' : '';

// ---------- Página ----------
const TamizajePage = ({ theme, toggleTheme }) => {
  const [regs, setRegs] = React.useState(() => {
    const v = tzLeer(TZ_KEY, []);
    return Array.isArray(v) ? v : [];
  });
  const [cfg, setCfg] = React.useState(() => ({ jornada: tzJornadaPorDefecto(), lugar: '', brigadista: '', ...tzLeer(TZ_CFG, {}) }));
  const [vista, setVista] = React.useState('nuevo');
  const [edit, setEdit] = React.useState(null);
  const [formKey, setFormKey] = React.useState(0);
  const [toast, setToast] = React.useState(null);
  const [fallo, setFallo] = React.useState('');
  const [q, setQ] = React.useState('');
  const [filtroJ, setFiltroJ] = React.useState('actual');
  // Sincronización con la hoja
  const [borrados, setBorrados] = React.useState(() => { const v = tzLeer(TZ_DEL, []); return Array.isArray(v) ? v : []; });
  const [sync, setSync] = React.useState({ estado: '', msg: '' });
  const regsRef = React.useRef(regs); regsRef.current = regs;
  const borradosRef = React.useRef(borrados); borradosRef.current = borrados;
  const cfgRef = React.useRef(cfg); cfgRef.current = cfg;
  const enviando = React.useRef(false);
  const syncUrl = (cfg.syncUrl || TZ_SYNC_URL || '').trim();
  const puedeSync = !!(syncUrl && (cfg.clave || TZ_SYNC_CLAVE));
  const pendientes = regs.filter(tzPendiente).length;

  React.useEffect(() => {
    const prev = document.title;
    document.title = 'Tamizaje, Campaña de Salud, SOCIEM-UNA';
    tzCargarPdf().catch(() => {}); // precargar para generar PDF sin esperas
    return () => { document.title = prev; };
  }, []);
  React.useEffect(() => {
    setFallo(tzEscribir(TZ_KEY, regs) ? '' : 'No se pudo guardar en este dispositivo (memoria llena o navegación privada). Exporta ya los datos.');
  }, [regs]);
  React.useEffect(() => { tzEscribir(TZ_CFG, cfg); }, [cfg]);
  React.useEffect(() => { tzEscribir(TZ_DEL, borrados); }, [borrados]);

  // Envía la cola (lotes de 40) a la hoja. Solo marca como sincronizada la
  // versión que se envió: si se editó mientras tanto, queda pendiente.
  const sincronizar = async (manual) => {
    if (enviando.current) return;
    const c = cfgRef.current;
    const url = (c.syncUrl || TZ_SYNC_URL || '').trim(), clave = (c.clave || TZ_SYNC_CLAVE || '').trim();
    if (!url || !clave) { if (manual) setSync({ estado: 'error', msg: 'Falta la dirección o la clave de sincronización.' }); return; }
    if (!navigator.onLine) { setSync({ estado: 'offline', msg: 'Sin internet: se enviará cuando vuelva la señal.' }); return; }
    const lote = regsRef.current.filter(tzPendiente).slice(0, 3);
    const del = borradosRef.current.slice(0, 100);
    if (!lote.length && !del.length) { setSync({ estado: 'ok', msg: 'Todo enviado y con PDF.' }); return; }
    enviando.current = true;
    setSync({ estado: 'enviando', msg: lote.length ? 'Generando PDF de ' + lote.length + '…' : 'Actualizando…' });
    try {
      // Cada paciente viaja con su ficha ya armada en el formato oficial.
      const registros = [];
      for (const r of lote) {
        const h = tzParaHoja(r);
        try { await tzCargarPdf(); h.pdfB64 = await window.tzPdf.base64({ ...r, interp: h.interp, textos: tzTextos(r), jornadaTxt: h.jornada }); }
        catch (e) { h.pdfB64 = ''; } // sin PDF local, la hoja arma uno simple
        registros.push(h);
      }
      const res = await fetch(url, { method: 'POST', body: JSON.stringify({ clave, registros, eliminar: del }) });
      let data;
      try { data = await res.json(); } catch (e) { throw new Error('la hoja no respondió bien (¿está desplegada y con espacio?)'); }
      if (!data.ok) throw new Error(data.error || 'error de la hoja');
      const enviados = new Map(lote.map(r => [r.id, r.actualizado]));
      const pdfs = data.pdfs || {};
      setRegs(prev => prev.map(r => {
        const pdf = pdfs[r.id] || r.pdf;
        return enviados.get(r.id) === r.actualizado ? { ...r, syncAt: r.actualizado, pdf } : (pdf !== r.pdf ? { ...r, pdf } : r);
      }));
      setBorrados(prev => prev.filter(id => del.indexOf(id) < 0));
      setSync({ estado: 'ok', msg: 'PDF listos, ' + new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) });
      enviando.current = false;
      if (lote.length === 3 || del.length === 100) setTimeout(() => sincronizar(), 800);
    } catch (err) {
      enviando.current = false;
      setSync({ estado: 'error', msg: 'No se pudo enviar: ' + (err && err.message || err) + '. Se reintentará.' });
    }
  };
  // Automático: poco después de cada cambio, cada minuto y al volver la señal.
  React.useEffect(() => {
    if (!puedeSync || (!pendientes && !borrados.length)) return;
    const t = setTimeout(() => sincronizar(), 2500);
    return () => clearTimeout(t);
  }, [puedeSync, pendientes, borrados.length, regs]);
  React.useEffect(() => {
    if (!puedeSync) return;
    const i = setInterval(() => sincronizar(), 60000);
    const on = () => sincronizar();
    window.addEventListener('online', on);
    return () => { clearInterval(i); window.removeEventListener('online', on); };
  }, [puedeSync]);

  // Avisar antes de cerrar si hay pacientes que aún no se enviaron.
  React.useEffect(() => {
    const h = (e) => { if (pendientes) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [pendientes]);
  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const setC = (k, v) => setCfg(p => ({ ...p, [k]: v }));
  const deJornada = regs.filter(r => r.jornada === cfg.jornada);
  // El formulario no depende de la cabecera: jornada, lugar y brigadista se
  // toman al guardar, así escribir en la cabecera no borra lo ya digitado.
  const inicial = React.useMemo(() => edit || tzVacio({}), [edit, formKey]);

  const guardar = (f) => {
    const ahora = new Date().toISOString();
    if (f.id) {
      setRegs(prev => prev.map(r => r.id === f.id ? { ...f, actualizado: ahora } : r));
      setToast({ texto: 'Cambios guardados: ' + f.nombre + '. Se rehace su PDF.' });
      setEdit(null);
      setVista('lista');
    } else {
      const num = regs.filter(r => r.jornada === cfg.jornada).reduce((m, r) => Math.max(m, r.num || 0), 0) + 1;
      const nuevo = { ...f, jornada: cfg.jornada, lugar: cfg.lugar, brigadista: cfg.brigadista, id: tzNuevoId(), num, creado: ahora, actualizado: ahora };
      setRegs(prev => [...prev, nuevo]);
      setToast({ texto: 'Guardado N° ' + num + ': ' + nuevo.nombre + '. Su PDF se sube a Drive solo.' });
      setFormKey(k => k + 1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const eliminar = (r) => {
    if (!window.confirm('¿Eliminar el registro de ' + r.nombre + '?' + (r.syncAt ? ' También se borrará de la hoja y su PDF.' : '') + ' No se puede deshacer.')) return;
    setRegs(prev => prev.filter(x => x.id !== r.id));
    if (r.syncAt) setBorrados(prev => prev.concat(r.id));
  };
  const editar = (r) => { setEdit(r); setVista('nuevo'); window.scrollTo({ top: 0 }); };

  // Lista filtrada
  const listaVisible = regs
    .filter(r => filtroJ === 'todas' || r.jornada === (filtroJ === 'actual' ? cfg.jornada : filtroJ))
    .filter(r => {
      if (!q.trim()) return true;
      const s = q.trim().toLowerCase();
      return (r.nombre || '').toLowerCase().includes(s) || (r.dni || '').includes(s) || String(r.num) === s;
    })
    .slice().reverse();

  // Resumen
  const resumen = (lista) => {
    const n = (fn) => lista.filter(fn).length;
    const nivel = (fn) => (r) => { const ev = fn(r); return ev && (ev.nivel === 'alto' || ev.nivel === 'urgente'); };
    return {
      total: lista.length,
      f: n(r => r.sexo === 'F'), m: n(r => r.sexo === 'M'),
      conPA: n(r => tzEvalPA(r.pas, r.pad)), paAlta: n(nivel(r => tzEvalPA(r.pas, r.pad))),
      conGlu: n(r => tzEvalGlu(r.glucosa, r.glucosaTipo)), gluAlta: n(r => { const ev = tzEvalGlu(r.glucosa, r.glucosaTipo); return ev && ev.nivel !== 'ok'; }),
      its: TZ_ITS.map(t => ({ ...t, hechas: n(r => r[t.k]), reactivas: n(r => r[t.k] === 'R') })),
      derivados: n(r => r.derivado),
    };
  };
  const resJ = resumen(deJornada);

  return (
    <div className="tz-root">
      <header className="tz-top">
        <a href="#/" className="tz-logos" aria-label="Volver al inicio">
          <img src={comiteLogoUrl('CPAIS')} alt="CPAIS" />
          <img src={LOGO_URL} alt="SOCIEM-UNA" />
        </a>
        <div className="tz-top-txt">
          <span className="tz-kicker">Campaña de Salud, CPAIS</span>
          <h1 className="tz-h1">Tamizaje</h1>
        </div>
        {puedeSync && (
          <button type="button" className={'tz-sync tz-sync-' + (sync.estado || 'ok') + (pendientes ? ' pend' : '')}
            onClick={() => sincronizar(true)} title={sync.msg || 'Sincronizar ahora'}>
            {sync.estado === 'enviando' ? '⟳' : pendientes ? '☁ ' + pendientes : '☁ ✓'}
          </button>
        )}
        <button type="button" className="tz-icono" onClick={toggleTheme} aria-label="Cambiar tema claro u oscuro"
          title={theme === 'dark' ? 'Modo claro (mejor al sol)' : 'Modo oscuro'}>
          {theme === 'dark' ? '☀' : '☾'}
        </button>
      </header>

      <div className="tz-config">
        <label className="tz-campo">
          <span className="tz-lbl">Jornada</span>
          <select value={cfg.jornada} onChange={e => setC('jornada', e.target.value)}>
            {TZ_JORNADAS.map(j => <option key={j.id} value={j.id}>{j.label}</option>)}
          </select>
        </label>
        <label className="tz-campo">
          <span className="tz-lbl">Brigadista</span>
          <input type="text" value={cfg.brigadista} onChange={e => setC('brigadista', e.target.value)} placeholder="Tu nombre" />
        </label>
        <label className="tz-campo">
          <span className="tz-lbl">Lugar</span>
          <input type="text" value={cfg.lugar} onChange={e => setC('lugar', e.target.value)} placeholder="Comunidad o local" />
        </label>
      </div>

      <nav className="tz-tabs" role="tablist">
        <button role="tab" aria-selected={vista === 'nuevo'} className={vista === 'nuevo' ? 'on' : ''}
          onClick={() => { setVista('nuevo'); }}>{edit ? 'Editando' : '+ Nuevo'}</button>
        <button role="tab" aria-selected={vista === 'lista'} className={vista === 'lista' ? 'on' : ''}
          onClick={() => setVista('lista')}>Atendidos <span className="tz-badge">{deJornada.length}</span></button>
        <button role="tab" aria-selected={vista === 'resumen'} className={vista === 'resumen' ? 'on' : ''}
          onClick={() => setVista('resumen')}>Resumen</button>
      </nav>

      {fallo && <div className="tz-error" role="alert">{fallo}</div>}

      <main className="tz-main">
        {vista === 'nuevo' && (
          <TzFormulario key={edit ? edit.id : 'nuevo-' + formKey} inicial={inicial} editando={!!edit}
            onGuardar={guardar} onCancelar={edit ? () => { setEdit(null); setVista('lista'); } : null} />
        )}

        {vista === 'lista' && (
          <div className="tz-lista">
            <div className="tz-filtros">
              <input type="search" placeholder="Buscar por nombre, DNI o N°" value={q} onChange={e => setQ(e.target.value)} />
              <select value={filtroJ} onChange={e => setFiltroJ(e.target.value)} aria-label="Jornada">
                <option value="actual">Esta jornada</option>
                <option value="todas">Todas</option>
                {TZ_JORNADAS.map(j => <option key={j.id} value={j.id}>{j.corto}</option>)}
              </select>
            </div>
            {listaVisible.length === 0 && <p className="tz-vacio">Aún no hay pacientes registrados aquí.</p>}
            {listaVisible.map(r => {
              const ev = tzEvaluar(r).filter(e => e.nivel !== 'ok');
              const max = ev.length ? ev[0].nivel : 'ok';
              return (
                <article key={r.id} className={'tz-item tz-borde-' + max}>
                  <div className="tz-item-cab">
                    <span className="tz-item-num">{r.num}</span>
                    <div className="tz-item-nom">
                      <b>{r.nombre}</b>
                      <small>{[r.edad && r.edad + ' a', r.sexo, tzFechaHora(r.creado), filtroJ !== 'actual' && tzJornada(r.jornada).corto].filter(Boolean).join(', ')}</small>
                    </div>
                    {r.derivado && <span className="tz-chip tz-alto">Derivado</span>}
                    {tzPendiente(r) && <span className="tz-chip tz-leve" title="Aún no se envía">☁ pendiente</span>}
                  </div>
                  <div className="tz-item-vals">
                    {tzPA(r) && <span>PA {r.pas}/{r.pad}</span>}
                    {r.fc && <span>FC {r.fc}</span>}
                    {r.temp && <span>T° {r.temp}</span>}
                    {r.sat && <span>Sat {r.sat}%</span>}
                    {r.glucosa && <span>Glu {r.glucosa}</span>}
                    {TZ_ITS.filter(t => r[t.k]).map(t => <span key={t.k}>{t.label}: {r[t.k] === 'R' ? 'R' : r[t.k] === 'NR' ? 'NR' : 'Ind.'}</span>)}
                  </div>
                  {ev.length > 0 && <div className="tz-item-chips">{ev.map((e, i) => <TzChip key={i} ev={e} />)}</div>}
                  <div className="tz-item-acc">
                    <button type="button" onClick={() => editar(r)}>Editar</button>
                    {r.pdf && !tzPendiente(r)
                      ? <a className="tz-pdf" href={r.pdf} target="_blank" rel="noopener noreferrer">Ver PDF</a>
                      : <span className="tz-pdf-esp">PDF al enviarse…</span>}
                    <button type="button" className="tz-peligro" onClick={() => eliminar(r)}>Eliminar</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {vista === 'resumen' && (
          <div className="tz-resumen">
            <section className="tz-card">
              <h3 className="tz-h3">{tzJornada(cfg.jornada).label}</h3>
              <div className="tz-kpis">
                <div className="tz-kpi"><b>{resJ.total}</b><span>Atendidos</span><small>{resJ.f} F, {resJ.m} M</small></div>
                <div className="tz-kpi"><b>{resJ.paAlta}</b><span>Presión alta</span><small>de {resJ.conPA} tomadas</small></div>
                <div className="tz-kpi"><b>{resJ.gluAlta}</b><span>Glucosa alterada</span><small>de {resJ.conGlu} tomadas</small></div>
                <div className="tz-kpi"><b>{resJ.derivados}</b><span>Derivados</span></div>
              </div>
              <table className="tz-tabla">
                <thead><tr><th>Prueba rápida</th><th>Realizadas</th><th>Reactivas</th></tr></thead>
                <tbody>{resJ.its.map(t => <tr key={t.k}><td>{t.label}</td><td>{t.hechas}</td><td>{t.reactivas}</td></tr>)}</tbody>
              </table>
            </section>

            <p className="tz-legal">Las interpretaciones son orientativas para tamizaje comunitario y no reemplazan el criterio del médico supervisor. Saturación referida a la altura de Puno (≈3800 m).</p>
          </div>
        )}
      </main>

      {toast && (
        <div className={'tz-toast' + (toast.error ? ' error' : '')} role="status">
          <span>{toast.texto}</span>
          <button type="button" aria-label="Cerrar" onClick={() => setToast(null)}>×</button>
        </div>
      )}
    </div>
  );
};
