// ============ Tamizaje · Campaña de Salud CPAIS ============
// App de campo para las campañas: signos vitales, glucosa capilar y pruebas
// rápidas de ITS. Todo se guarda en ESTE dispositivo (localStorage) y no
// viaja a ningún servidor: funciona sin internet y no depende de la planilla.
// Al final del día se exporta a Excel (CSV) o a un respaldo .json; los
// respaldos de varios celulares se fusionan importándolos en uno solo.
// Además, si hay dirección y clave de sincronización, cada registro se envía
// a una hoja de Google (backend/Tamizaje.gs) en cuanto hay internet; el
// celular sigue siendo la copia principal y la cola se reintenta sola.
// Prefijo de globales: tz* / Tz*.

const TZ_KEY = 'sociem_tamizaje_v1';
const TZ_CFG = 'sociem_tamizaje_cfg';
const TZ_DEL = 'sociem_tamizaje_borrados';
// Web App de backend/Tamizaje.gs. Vacío = cada celular pega la dirección en
// "Sincronizar con Google Sheets".
const TZ_SYNC_URL = 'https://script.google.com/macros/s/AKfycbzBGdPcCt6Qdizgu5bSfMyt1R2G0sk7dsW-JTSlxnwriidVSrjmKStRRPHRAFrKFH6f/exec';
const TZ_JORNADAS = [
  { id: 'c1', corto: '1ra campaña', label: '1ra campaña · vie 11 dic', fecha: '2026-12-11' },
  { id: 'c2', corto: '2da campaña', label: '2da campaña · sáb 12 dic', fecha: '2026-12-12' },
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
  if (s >= 180 || d >= 120) return tzR('urgente', 'Crisis hipertensiva · derivar de inmediato');
  if (s >= 140 || d >= 90) return tzR('alto', 'Presión alta (≥140/90) · derivar a evaluación');
  if (s < 90 || d < 60) return tzR('leve', 'Presión baja · preguntar síntomas');
  if (s >= 120 || d >= 80) return tzR('leve', 'Normal-alta · consejería y control');
  return tzR('ok', 'Normal');
};
const tzEvalFC = (v) => {
  v = tzNum(v); if (v === null) return null;
  if (v < 40) return tzR('alto', 'Bradicardia marcada · derivar');
  if (v > 130) return tzR('alto', 'Taquicardia marcada · derivar');
  if (v < 60) return tzR('leve', 'Bradicardia (normal en deportistas)');
  if (v > 100) return tzR('leve', 'Taquicardia · repetir en reposo');
  return tzR('ok', 'Normal');
};
const tzEvalTemp = (v) => {
  v = tzNum(v); if (v === null) return null;
  if (v >= 39.5) return tzR('alto', 'Fiebre alta · derivar');
  if (v >= 38) return tzR('alto', 'Fiebre');
  if (v >= 37.5) return tzR('leve', 'Febrícula');
  if (v < 35) return tzR('alto', 'Hipotermia');
  return tzR('ok', 'Normal');
};
const tzEvalSat = (v) => {
  v = tzNum(v); if (v === null) return null;
  if (v < 85) return tzR('alto', 'Saturación baja · derivar');
  if (v < 88) return tzR('leve', 'Algo baja para la altura · repetir');
  return tzR('ok', 'Normal para la altura');
};
const tzEvalGlu = (v, tipo) => {
  v = tzNum(v); if (v === null) return null;
  if (v < 54) return tzR('urgente', 'Hipoglucemia severa · dar azúcar y derivar');
  if (v < 70) return tzR('alto', 'Hipoglucemia · dar azúcar y repetir');
  if (tipo === 'ayunas') {
    if (v >= 126) return tzR('alto', 'Sospecha de diabetes · derivar para confirmar');
    if (v >= 100) return tzR('leve', 'Glucosa alterada en ayunas · control');
  } else {
    if (v >= 200) return tzR('alto', 'Sospecha de diabetes · derivar para confirmar');
    if (v >= 140) return tzR('leve', 'Elevada · repetir en ayunas');
  }
  return tzR('ok', 'Normal');
};
const tzEvalITS = (v) => {
  if (v === 'R') return tzR('alto', 'Reactivo · consejería y prueba confirmatoria');
  if (v === 'IND') return tzR('leve', 'Indeterminado · repetir prueba');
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
});

// Registro tal como llega a la hoja: los datos crudos más las alertas en texto.
const tzParaHoja = (r) => ({
  ...r,
  jornada: tzJornada(r.jornada).corto,
  alertas: tzEvaluar(r).filter(e => e.nivel !== 'ok').map(e => e.campo + ': ' + e.texto).join(' | '),
});
const tzPendiente = (r) => r.syncAt !== r.actualizado;

// ---------- Exportar / importar ----------
const tzDescargar = (nombre, contenido, tipo) => {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
// Excel en español abre bien el CSV con ";" y BOM. Las celdas que empiezan
// con = + - @ se anteponen con ' para que Excel no las ejecute como fórmula.
const tzCelda = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const tzCSV = (regs) => {
  const cab = ['Jornada', 'N°', 'Fecha y hora', 'Lugar', 'Brigadista', 'Nombre', 'DNI', 'Edad', 'Sexo', 'Teléfono',
    'Consentimiento', 'PA sistólica', 'PA diastólica', 'PA interpretación', 'FC', 'FC interpretación',
    'Temperatura', 'Temp. interpretación', 'SatO2', 'SatO2 interpretación', 'Glucosa mg/dL', 'Glucosa tipo',
    'Glucosa interpretación', 'VIH', 'Sífilis', 'Hepatitis B', 'Derivado', 'Derivado a', 'Notas'];
  const txt = (ev) => ev ? ev.texto : '';
  const filas = regs.map(r => [
    tzJornada(r.jornada).corto, r.num, tzFechaHora(r.creado), r.lugar, r.brigadista, r.nombre, r.dni, r.edad, r.sexo, r.telefono,
    r.consentimiento ? 'Sí' : 'No', r.pas, r.pad, txt(tzEvalPA(r.pas, r.pad)), r.fc, txt(tzEvalFC(r.fc)),
    r.temp, txt(tzEvalTemp(r.temp)), r.sat, txt(tzEvalSat(r.sat)), r.glucosa, r.glucosa ? r.glucosaTipo : '',
    txt(tzEvalGlu(r.glucosa, r.glucosaTipo)), TZ_ITS_TXT[r.vih || ''], TZ_ITS_TXT[r.sifilis || ''], TZ_ITS_TXT[r.hepb || ''],
    r.derivado ? 'Sí' : 'No', r.derivadoA, r.notas,
  ]);
  return '﻿' + [cab, ...filas].map(f => f.map(tzCelda).join(';')).join('\r\n');
};
// Fusiona por id: gana la versión editada más recientemente.
const tzFusionar = (actuales, entrantes) => {
  const mapa = new Map(actuales.map(r => [r.id, r]));
  let nuevos = 0, actualizados = 0;
  entrantes.forEach(r => {
    if (!r || !r.id || !r.nombre) return;
    const prev = mapa.get(r.id);
    if (!prev) { mapa.set(r.id, r); nuevos++; }
    else if (String(r.actualizado || '') > String(prev.actualizado || '')) { mapa.set(r.id, r); actualizados++; }
  });
  const lista = Array.from(mapa.values()).sort((a, b) => String(a.creado).localeCompare(String(b.creado)));
  return { lista, nuevos, actualizados };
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

      {error && <div className="tz-error" role="alert">{error}</div>}
      <div className="tz-acciones">
        {onCancelar && <button type="button" className="tz-btn tz-btn-sec" onClick={onCancelar}>Cancelar</button>}
        <button type="submit" className="tz-btn tz-btn-pri">{editando ? 'Guardar cambios' : 'Guardar paciente'}</button>
      </div>
    </form>
  );
};

// ---------- Impresión (tarjetas y ficha) ----------
const TzMarca = () => (
  <div className="tzp-marca">
    <img src={comiteLogoUrl('CPAIS')} alt="" />
    <img src={LOGO_URL} alt="" />
  </div>
);
const tzPA = (r) => (r.pas && r.pad) ? r.pas + '/' + r.pad + ' mmHg' : '';
const tzU = (v, u) => (v === '' || v === null || v === undefined) ? '' : v + ' ' + u;

const TzTarjetaSV = ({ r }) => (
  <div className="tzp-tarjeta">
    <TzMarca />
    <div className="tzp-tit">Signos vitales</div>
    <div className="tzp-dato"><span>Nombre</span><b>{r.nombre}</b></div>
    <div className="tzp-dato"><span>Fecha</span><b>{tzFecha(r.creado)}</b></div>
    <ul className="tzp-lista">
      <li><span>Presión arterial:</span> <b>{tzPA(r)}</b></li>
      <li><span>Frecuencia cardiaca:</span> <b>{tzU(r.fc, 'lpm')}</b></li>
      <li><span>Temperatura:</span> <b>{tzU(r.temp, '°C')}</b></li>
      <li><span>Saturación:</span> <b>{tzU(r.sat, '%')}</b></li>
      <li><span>Glucemia:</span> <b>{r.glucosa ? r.glucosa + ' mg/dL (' + r.glucosaTipo + ')' : ''}</b></li>
    </ul>
    {r.derivado && <div className="tzp-deriva">Acudir a: {r.derivadoA || 'establecimiento de salud'}</div>}
    <div className="tzp-pie">SOCIEM-UNA · Campaña de Salud CPAIS</div>
  </div>
);

const TzTarjetaITS = ({ r }) => (
  <div className="tzp-tarjeta">
    <TzMarca />
    <div className="tzp-tit">Tamizaje de ITS</div>
    <div className="tzp-dato"><span>Nombre</span><b>{r.nombre}</b></div>
    <div className="tzp-dato"><span>Fecha</span><b>{tzFecha(r.creado)}</b></div>
    <ul className="tzp-lista">
      <li><span>Sífilis:</span> <b>{r.sifilis ? TZ_ITS_TXT[r.sifilis] : ''}</b></li>
      <li><span>VIH:</span> <b>{r.vih ? TZ_ITS_TXT[r.vih] : ''}</b></li>
      <li><span>Hepatitis B:</span> <b>{r.hepb ? TZ_ITS_TXT[r.hepb] : ''}</b></li>
    </ul>
    <div className="tzp-nota">Prueba rápida de tamizaje. Un resultado reactivo requiere prueba confirmatoria.</div>
    <div className="tzp-pie">SOCIEM-UNA · Campaña de Salud CPAIS</div>
  </div>
);

const TzFicha = ({ r }) => {
  const fila = (concepto, valor, ev) => (
    <tr><td>{tzFecha(r.creado)}</td><td>{concepto}</td><td>{valor}{ev && ev.nivel !== 'ok' ? <em> · {ev.texto}</em> : null}</td></tr>
  );
  return (
    <div className="tzp-ficha">
      <div className="tzp-ficha-cab">
        <h1>Ficha <i>de control</i></h1>
        <TzMarca />
      </div>
      <div className="tzp-ficha-datos">
        <div><span>Nombre</span><b>{r.nombre}</b></div>
        <div><span>Fecha</span><b>{tzFecha(r.creado)}</b></div>
        <div><span>Edad / Sexo</span><b>{[r.edad && r.edad + ' años', r.sexo].filter(Boolean).join(' · ')}</b></div>
        <div><span>DNI</span><b>{r.dni}</b></div>
      </div>
      <table className="tzp-tabla">
        <thead><tr><th>Fecha</th><th>Concepto</th><th>Resultado</th></tr></thead>
        <tbody>
          {fila('Presión arterial', tzPA(r), tzEvalPA(r.pas, r.pad))}
          {fila('Frecuencia cardiaca', tzU(r.fc, 'lpm'), tzEvalFC(r.fc))}
          {fila('Temperatura', tzU(r.temp, '°C'), tzEvalTemp(r.temp))}
          {fila('Saturación', tzU(r.sat, '%'), tzEvalSat(r.sat))}
        </tbody>
      </table>
      <div className="tzp-sub">Tamizaje de glucosa</div>
      <table className="tzp-tabla">
        <thead><tr><th>Fecha</th><th>Concepto</th><th>Resultado</th></tr></thead>
        <tbody>{fila('Glucosa (' + r.glucosaTipo + ')', tzU(r.glucosa, 'mg/dL'), tzEvalGlu(r.glucosa, r.glucosaTipo))}</tbody>
      </table>
      <div className="tzp-sub">Tamizaje de ITS</div>
      <table className="tzp-tabla">
        <thead><tr><th>Fecha</th><th>Concepto</th><th>Resultado</th></tr></thead>
        <tbody>
          {fila('VIH', r.vih ? TZ_ITS_TXT[r.vih] : '')}
          {fila('Sífilis', r.sifilis ? TZ_ITS_TXT[r.sifilis] : '')}
          {fila('Hepatitis B', r.hepb ? TZ_ITS_TXT[r.hepb] : '')}
        </tbody>
      </table>
      <div className="tzp-sub">Notas</div>
      <div className="tzp-notas">
        {r.notas}
        {r.derivado && <p><b>Derivado a:</b> {r.derivadoA || 'establecimiento de salud'}</p>}
      </div>
      <div className="tzp-firma">
        <span>Brigadista: {r.brigadista}</span>
        <span>{r.lugar}</span>
      </div>
    </div>
  );
};

const TzImpresion = ({ modo, regs }) => {
  let contenido;
  if (modo === 'ficha') contenido = regs.map(r => <TzFicha key={r.id} r={r} />);
  else {
    const Comp = modo === 'its' ? TzTarjetaITS : TzTarjetaSV;
    const lista = modo === 'its' ? regs.filter(r => TZ_ITS.some(t => r[t.k])) : regs;
    contenido = <div className="tzp-rejilla">{lista.map(r => <Comp key={r.id} r={r} />)}</div>;
  }
  return ReactDOM.createPortal(<div className="tz-print">{contenido}</div>, document.body);
};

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
  const [print, setPrint] = React.useState(null);
  const [q, setQ] = React.useState('');
  const [filtroJ, setFiltroJ] = React.useState('actual');
  const fileRef = React.useRef(null);
  // Sincronización con la hoja
  const [borrados, setBorrados] = React.useState(() => { const v = tzLeer(TZ_DEL, []); return Array.isArray(v) ? v : []; });
  const [sync, setSync] = React.useState({ estado: '', msg: '' });
  const regsRef = React.useRef(regs); regsRef.current = regs;
  const borradosRef = React.useRef(borrados); borradosRef.current = borrados;
  const cfgRef = React.useRef(cfg); cfgRef.current = cfg;
  const enviando = React.useRef(false);
  const syncUrl = (cfg.syncUrl || TZ_SYNC_URL || '').trim();
  const puedeSync = !!(syncUrl && (cfg.clave || '').trim());
  const pendientes = regs.filter(tzPendiente).length;

  React.useEffect(() => {
    const prev = document.title;
    document.title = 'Tamizaje · Campaña de Salud · SOCIEM-UNA';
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
    const url = (c.syncUrl || TZ_SYNC_URL || '').trim(), clave = (c.clave || '').trim();
    if (!url || !clave) { if (manual) setSync({ estado: 'error', msg: 'Falta la dirección o la clave de sincronización.' }); return; }
    if (!navigator.onLine) { setSync({ estado: 'offline', msg: 'Sin internet: se enviará cuando vuelva la señal.' }); return; }
    const lote = regsRef.current.filter(tzPendiente).slice(0, 40);
    const del = borradosRef.current.slice(0, 100);
    if (!lote.length && !del.length) { setSync({ estado: 'ok', msg: 'Todo está en la hoja.' }); return; }
    enviando.current = true;
    setSync({ estado: 'enviando', msg: 'Enviando ' + (lote.length || del.length) + '…' });
    try {
      const res = await fetch(url, { method: 'POST', body: JSON.stringify({ clave, registros: lote.map(tzParaHoja), eliminar: del }) });
      let data;
      try { data = await res.json(); } catch (e) { throw new Error('la hoja no respondió bien (¿está desplegada y con espacio?)'); }
      if (!data.ok) throw new Error(data.error || 'error de la hoja');
      const enviados = new Map(lote.map(r => [r.id, r.actualizado]));
      setRegs(prev => prev.map(r => enviados.get(r.id) === r.actualizado ? { ...r, syncAt: r.actualizado } : r));
      setBorrados(prev => prev.filter(id => del.indexOf(id) < 0));
      setSync({ estado: 'ok', msg: 'En la hoja · ' + new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) });
      enviando.current = false;
      if (lote.length === 40 || del.length === 100) setTimeout(() => sincronizar(), 800);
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
  const probarConexion = async () => {
    if (!syncUrl) { setSync({ estado: 'error', msg: 'Pega primero la dirección de la hoja.' }); return; }
    setSync({ estado: 'enviando', msg: 'Probando…' });
    try {
      const res = await fetch(syncUrl + (syncUrl.indexOf('?') < 0 ? '?' : '&') + 'ping=1');
      const data = await res.json();
      if (!data.ok || data.app !== 'sociem-tamizaje') throw new Error('esa dirección no es la hoja de tamizaje');
      setSync({ estado: 'ok', msg: 'Conexión correcta con la hoja "' + data.hoja + '".' });
      if (cfgRef.current.clave) sincronizar(true);
    } catch (e) {
      setSync({ estado: 'error', msg: 'No se pudo conectar: ' + (e && e.message || e) });
    }
  };
  // Avisar antes de cerrar si hay datos sin exportar.
  React.useEffect(() => {
    // Con la sincronización al día ya hay copia fuera del celular.
    const h = (e) => { if (regs.length && !cfg.exportado && (!puedeSync || pendientes)) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [regs.length, cfg.exportado, puedeSync, pendientes]);
  // Imprimir: montar el portal, dejar que pinte y abrir el diálogo.
  React.useEffect(() => {
    if (!print) return;
    document.body.classList.add('tz-imprimiendo');
    const fin = () => { document.body.classList.remove('tz-imprimiendo'); setPrint(null); };
    window.addEventListener('afterprint', fin);
    const t = setTimeout(() => window.print(), 400);
    return () => { clearTimeout(t); window.removeEventListener('afterprint', fin); document.body.classList.remove('tz-imprimiendo'); };
  }, [print]);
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
      setToast({ texto: 'Cambios guardados: ' + f.nombre, r: { ...f } });
      setEdit(null);
      setVista('lista');
    } else {
      const num = regs.filter(r => r.jornada === cfg.jornada).reduce((m, r) => Math.max(m, r.num || 0), 0) + 1;
      const nuevo = { ...f, jornada: cfg.jornada, lugar: cfg.lugar, brigadista: cfg.brigadista, id: tzNuevoId(), num, creado: ahora, actualizado: ahora };
      setRegs(prev => [...prev, nuevo]);
      setToast({ texto: 'Guardado N° ' + num + ': ' + nuevo.nombre, r: nuevo });
      setFormKey(k => k + 1);
    }
    setCfg(p => ({ ...p, exportado: false }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const eliminar = (r) => {
    if (!window.confirm('¿Eliminar el registro de ' + r.nombre + '?' + (r.syncAt ? ' También se borrará de la hoja.' : '') + ' No se puede deshacer.')) return;
    setRegs(prev => prev.filter(x => x.id !== r.id));
    if (r.syncAt) setBorrados(prev => prev.concat(r.id));
  };
  const editar = (r) => { setEdit(r); setVista('nuevo'); window.scrollTo({ top: 0 }); };

  const exportarCSV = (lista, sufijo) => {
    if (!lista.length) return;
    tzDescargar('tamizaje-sociem-' + sufijo + '-' + tzHoy() + '.csv', tzCSV(lista), 'text/csv;charset=utf-8');
    setCfg(p => ({ ...p, exportado: true }));
  };
  const exportarJSON = () => {
    const quien = (cfg.brigadista || 'dispositivo').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30);
    tzDescargar('respaldo-tamizaje-' + quien + '-' + tzHoy() + '.json',
      JSON.stringify({ app: 'sociem-tamizaje', version: 1, exportado: new Date().toISOString(), registros: regs }, null, 1),
      'application/json');
    setCfg(p => ({ ...p, exportado: true }));
  };
  const importar = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const data = JSON.parse(fr.result);
        const lista = Array.isArray(data) ? data : data.registros;
        if (!Array.isArray(lista)) throw new Error('formato');
        const res = tzFusionar(regs, lista);
        setRegs(res.lista);
        setToast({ texto: 'Importado: ' + res.nuevos + ' nuevos, ' + res.actualizados + ' actualizados.' });
      } catch (err) {
        setToast({ texto: 'Ese archivo no es un respaldo de tamizaje válido.', error: true });
      }
    };
    fr.readAsText(file);
  };
  const borrarTodo = () => {
    if (!regs.length) return;
    const aviso = pendientes
      ? pendientes + ' registros AÚN NO llegaron a la hoja y se perderán si no los exportaste. '
      : (puedeSync ? 'Todos ya están en la hoja; esto solo los quita de este celular. ' : '');
    if (!window.confirm(aviso + '¿Borrar los ' + regs.length + ' registros de ESTE dispositivo? No se puede deshacer.')) return;
    setRegs([]);
  };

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
          <span className="tz-kicker">Campaña de Salud · CPAIS</span>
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
          onClick={() => setVista('resumen')}>Resumen y exportar</button>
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
                      <small>{[r.edad && r.edad + ' a', r.sexo, tzFechaHora(r.creado), filtroJ !== 'actual' && tzJornada(r.jornada).corto].filter(Boolean).join(' · ')}</small>
                    </div>
                    {r.derivado && <span className="tz-chip tz-alto">Derivado</span>}
                    {puedeSync && tzPendiente(r) && <span className="tz-chip tz-leve" title="Aún no llegó a la hoja">☁ pendiente</span>}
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
                    <button type="button" onClick={() => setPrint({ modo: 'sv', regs: [r] })}>Tarjeta SV</button>
                    {TZ_ITS.some(t => r[t.k]) && <button type="button" onClick={() => setPrint({ modo: 'its', regs: [r] })}>Tarjeta ITS</button>}
                    <button type="button" onClick={() => setPrint({ modo: 'ficha', regs: [r] })}>Ficha</button>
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
                <div className="tz-kpi"><b>{resJ.total}</b><span>Atendidos</span><small>{resJ.f} F · {resJ.m} M</small></div>
                <div className="tz-kpi"><b>{resJ.paAlta}</b><span>Presión alta</span><small>de {resJ.conPA} tomadas</small></div>
                <div className="tz-kpi"><b>{resJ.gluAlta}</b><span>Glucosa alterada</span><small>de {resJ.conGlu} tomadas</small></div>
                <div className="tz-kpi"><b>{resJ.derivados}</b><span>Derivados</span></div>
              </div>
              <table className="tz-tabla">
                <thead><tr><th>Prueba rápida</th><th>Realizadas</th><th>Reactivas</th></tr></thead>
                <tbody>{resJ.its.map(t => <tr key={t.k}><td>{t.label}</td><td>{t.hechas}</td><td>{t.reactivas}</td></tr>)}</tbody>
              </table>
            </section>

            <section className="tz-card">
              <h3 className="tz-h3">Sincronizar con Google Sheets</h3>
              <p className="tz-p">Cada paciente se guarda primero en este celular y, si hay internet, se envía solo a la hoja de la campaña. Sin señal, queda en cola y se envía al volver.</p>
              {!TZ_SYNC_URL && (
                <label className="tz-campo">
                  <span className="tz-lbl">Dirección de la hoja (te la pasa la coordinación)</span>
                  <input type="text" value={cfg.syncUrl || ''} onChange={e => setC('syncUrl', e.target.value.trim())} placeholder="https://script.google.com/macros/s/…/exec" />
                </label>
              )}
              <label className="tz-campo">
                <span className="tz-lbl">Clave de la campaña</span>
                <input type="text" autoComplete="off" value={cfg.clave || ''} onChange={e => setC('clave', e.target.value)} placeholder="La da la coordinación" />
              </label>
              {sync.msg && <div className={'tz-alerta tz-' + (sync.estado === 'error' ? 'alto' : sync.estado === 'offline' ? 'leve' : 'ok')}>{sync.msg}</div>}
              <p className="tz-p" style={{ marginTop: 10 }}>{puedeSync ? (pendientes ? pendientes + ' pendientes de enviar.' : 'Nada pendiente.') : 'Sincronización desactivada: falta la dirección o la clave.'}</p>
              <div className="tz-botones">
                <button type="button" className="tz-btn tz-btn-sec" onClick={probarConexion}>Probar conexión</button>
                <button type="button" className="tz-btn tz-btn-pri" disabled={!puedeSync} onClick={() => sincronizar(true)}>Enviar ahora</button>
              </div>
            </section>

            <section className="tz-card">
              <h3 className="tz-h3">Exportar</h3>
              <p className="tz-p">Los datos viven solo en este dispositivo. Al terminar la jornada, descarga el Excel y el respaldo, y envíalos a la coordinación de CPAIS.</p>
              <div className="tz-botones">
                <button type="button" className="tz-btn tz-btn-pri" disabled={!deJornada.length} onClick={() => exportarCSV(deJornada, cfg.jornada)}>Excel de esta jornada ({deJornada.length})</button>
                <button type="button" className="tz-btn tz-btn-sec" disabled={!regs.length} onClick={() => exportarCSV(regs, 'todo')}>Excel de todo ({regs.length})</button>
                <button type="button" className="tz-btn tz-btn-sec" disabled={!regs.length} onClick={exportarJSON}>Respaldo .json</button>
              </div>
            </section>

            <section className="tz-card">
              <h3 className="tz-h3">Unir datos de varios celulares</h3>
              <p className="tz-p">Cada brigadista descarga su <b>respaldo .json</b> y lo pasa a un solo celular o laptop. Aquí se importan uno por uno; los repetidos no se duplican.</p>
              <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={importar} />
              <button type="button" className="tz-btn tz-btn-sec" onClick={() => fileRef.current && fileRef.current.click()}>Importar respaldo .json</button>
            </section>

            <section className="tz-card">
              <h3 className="tz-h3">Imprimir la jornada</h3>
              <div className="tz-botones">
                <button type="button" className="tz-btn tz-btn-sec" disabled={!deJornada.length} onClick={() => setPrint({ modo: 'sv', regs: deJornada })}>Tarjetas de signos vitales</button>
                <button type="button" className="tz-btn tz-btn-sec" disabled={!deJornada.some(r => TZ_ITS.some(t => r[t.k]))} onClick={() => setPrint({ modo: 'its', regs: deJornada })}>Tarjetas de ITS</button>
                <button type="button" className="tz-btn tz-btn-sec" disabled={!deJornada.length} onClick={() => setPrint({ modo: 'ficha', regs: deJornada })}>Fichas de control</button>
              </div>
            </section>

            <section className="tz-card tz-card-peligro">
              <h3 className="tz-h3">Privacidad</h3>
              <p className="tz-p">Los resultados de VIH, sífilis y hepatitis B son datos sensibles. Entrégalos en privado y, cuando la coordinación confirme que recibió el Excel, borra los datos de este dispositivo.</p>
              <button type="button" className="tz-btn tz-btn-peligro" disabled={!regs.length} onClick={borrarTodo}>Borrar todo de este dispositivo</button>
            </section>

            <p className="tz-legal">Las interpretaciones son orientativas para tamizaje comunitario y no reemplazan el criterio del médico supervisor. Saturación referida a la altura de Puno (≈3800 m).</p>
          </div>
        )}
      </main>

      {toast && (
        <div className={'tz-toast' + (toast.error ? ' error' : '')} role="status">
          <span>{toast.texto}</span>
          {toast.r && <button type="button" onClick={() => setPrint({ modo: 'sv', regs: [toast.r] })}>Imprimir tarjeta</button>}
          <button type="button" aria-label="Cerrar" onClick={() => setToast(null)}>×</button>
        </div>
      )}
      {print && <TzImpresion modo={print.modo} regs={print.regs} />}
    </div>
  );
};
