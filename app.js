(async function () {
  /* ---------- conexión con la hoja de Google (API) ---------- */
  const API_URL = 'https://script.google.com/macros/s/AKfycby6YFwiKxKzKcZyJ6P9BTDMnb5SfT661IkRazd_t1EWTW96vAzBY1HI8iRi3r1X-09X9g/exec';
  const ENV = 'test'; /* 'prod' = sitio oficial · 'test' = entorno de pruebas */
  const SHARED = ['sched', 'groupsApplied', 'extraTeams', 'ko', 'prog', 'sorteo', 'look', 'cerrados'];
  const PRIVK = ['regPriv'];
  /* distribuciones de pestañas (inicio y demás): compartidas vía Sheet; la de Mesa queda por dispositivo */
  const isLay = k => k === 'layout' || /^layout_[^#]*$/.test(k);
  /* el sitio oficial y el de pruebas comparten dominio (y por tanto localStorage): el de pruebas usa su propio prefijo para no pisarse entre pestañas */
  const LP = ENV === 'test' ? 't_' : '', lk = k => (k === 'tok' ? k : LP + k);
  const lkeys = () => { const a = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (LP) { if (k.indexOf(LP) === 0) a.push(k.slice(LP.length)); } else if (k.indexOf('t_') !== 0) a.push(k); } } catch (e) { } return a; };
  const rawGet = k => { try { return localStorage.getItem(lk(k)); } catch (e) { return null; } };
  const rawSet = (k, v) => { try { v == null ? localStorage.removeItem(lk(k)) : localStorage.setItem(lk(k), v); } catch (e) { } };
  const TOK = { v: rawGet('tok') };
  const api = async b => { try { const r = await fetch(API_URL, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(Object.assign({ token: TOK.v, env: ENV }, b)) }); return await r.json(); } catch (e) { return { ok: false, error: 'red' }; } };
  const SRV = { rol: null, email: null, pron: [], ok: false };
  /* identidad recordada: al volver a entrar se muestra al tiro como conectado, sin esperar al servidor */
  try { const W = JSON.parse(rawGet('who') || 'null'); if (TOK.v && W && W.email) { SRV.rol = W.rol; SRV.email = W.email; } } catch (e) { }
  const unchunk = (d, k) => { const raw = d[k]; if (raw == null) return null; try { const j = JSON.parse(raw); if (j && j.__chunks) { let t = ''; for (let i = 0; i < j.__chunks; i++) t += d[k + '#' + i] || ''; return t; } } catch (e) { } return raw; };
  let PULLING = false;
  async function pull() {
    if (PULLING) return false; PULLING = true;
    let r; try { r = await api({ action: 'leer' }); } finally { PULLING = false; }
    if (!r.ok) { if (r.error === 'sin_sesion') { TOK.v = null; rawSet('tok', null); } return false; }
    SRV.ok = true; SRV.rol = r.rol; SRV.email = r.email; SRV.pron = r.pron || [];
    if (TOK.v && !r.email) { TOK.v = null; rawSet('tok', null); rawSet('who', null); } /* el servidor confirma que la sesión ya no existe */
    else if (r.email) rawSet('who', JSON.stringify({ email: r.email, rol: r.rol }));
    SHARED.forEach(k => rawSet(k, unchunk(r.datos, k)));
    try { const have = Object.keys(r.datos).filter(isLay); have.forEach(k => rawSet(k, unchunk(r.datos, k))); lkeys().forEach(k => { if (isLay(k) && !have.includes(k)) rawSet(k, null); }); } catch (e) { }
    PRIVK.forEach(k => rawSet(k, unchunk(r.datos, 'priv_' + k)));
    return true;
  }
  /* carga rápida: si ya visitó antes, muestra al tiro lo guardado y actualiza en segundo plano */
  const HAD = !!rawGet('lastpull');
  const PULLP = pull().then(ok => { if (ok) rawSet('lastpull', String(Date.now())); return ok; });
  if (!HAD) await Promise.race([PULLP, new Promise(res => setTimeout(res, 3500))]);
  const E = Engine, D = DATA;
  const HIST = !!(D.edicion && D.edicion.hist), ph = m => m.fase || ('Grupo ' + m.grupo);
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const fdate = f => { if (!f) return 'Por definir'; const d = new Date(f + 'T12:00:00'); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };

  /* ---------- recursos: logos y Zeus ---------- */
  const blobOf = uri => { const [h, d] = uri.split(','); const bin = atob(d), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return URL.createObjectURL(new Blob([u], { type: h.match(/:(.*?);/)[1] })); };
  const LOGO = {}; Object.keys(ASSETS.logos).forEach(k => LOGO[k] = blobOf(ASSETS.logos[k]));
  const ZEUS = { full: blobOf(ASSETS.zeus.full), bust: blobOf(ASSETS.zeus.bust), face: blobOf(ASSETS.zeus.face), caa: blobOf(ASSETS.caa) };
  const lg = (t, c) => LOGO[t] ? `<img class="lg ${c || ''}" src="${LOGO[t]}" alt="">` : '';
  const emp = msg => `<div class="empty ez"><img src="${ZEUS.face}" alt=""><span>${msg}</span></div>`;

  /* ---------- estado ---------- */
  const S = { demo: true, matches: [], players: {}, following: {}, toast: null };
  const TEAMS0 = JSON.parse(JSON.stringify(D.teams));
  const base = () => D.matches.map(m => ({ ...m, eventos: [], gl: null, gv: null, estado: m.estado === 'programado' ? 'programado' : 'por reprogramar' }));
  const NAMES = ['Matías R.', 'Joaquín S.', 'Felipe C.', 'Diego M.', 'Cristóbal P.', 'Nicolás A.', 'Tomás V.', 'Ignacio L.'];
  function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

  function loadBase() {
    D.teams = JSON.parse(JSON.stringify(TEAMS0));
    S.matches = base();
    S.players = JSON.parse(JSON.stringify(D.players));
    Object.keys(D.teams).forEach(t => S.players[t] = S.players[t] || []);
    applyExtra();
  }
  function loadReal() {
    if (HIST) { S.matches = JSON.parse(JSON.stringify(D.matches)); S.players = JSON.parse(JSON.stringify(D.players)); Object.keys(D.teams).forEach(t => S.players[t] = S.players[t] || []); return; }
    loadBase();
    const ga = store.get('groupsApplied', null); if (ga) Object.entries(ga).forEach(([t, g]) => { if (D.teams[t] !== undefined) D.teams[t] = g; });
    const sv = store.get('sched', null); if (sv) S.matches = sv;
  }
  function loadDemo() {
    loadBase();
    Object.keys(D.teams).forEach(t => {
      if (S.players[t].length >= 5 || S.extra.some(x => x.name === t)) return;
      const h = hash(t);
      for (let i = 0; S.players[t].length < 6; i++) S.players[t].push({ nombre: NAMES[(h + i * 3) % NAMES.length] + ' (' + t.replace(/[^A-Z]/g, '').slice(0, 3) + ')' });
    });
    S.matches.forEach(m => {
      if (!m.fecha) return;
      const h = hash(m.local + m.visita);
      if (m.fecha <= '2026-05-04') {
        const gl = h % 4, gv = (h >> 3) % 4;
        m.estado = 'finalizado';
        const ev = []; let min = 4;
        const add = (eq, n) => { for (let i = 0; i < n; i++) { const pl = S.players[eq]; ev.push({ min: min, tipo: 'gol', equipo: eq, jugador: pl[(h + i + min) % Math.min(pl.length, 3)].nombre }); min += 5 + ((h + i) % 4); } };
        add(m.local, gl); add(m.visita, gv); ev.sort((a, b) => a.min - b.min);
        m.eventos = ev; m.gl = gl; m.gv = gv;
      }
    });
    const live = S.matches.find(m => m.fecha === '2026-05-12');
    if (live) {
      live.estado = 'en_vivo'; live.minuto = 23;
      live.eventos = [{ min: 9, tipo: 'gol', equipo: live.local, jugador: S.players[live.local][0].nombre }, { min: 17, tipo: 'amarilla', equipo: live.visita, jugador: S.players[live.visita][1].nombre }];
    }
  }

  /* ---------- rutas ---------- */
  /* Roles por correo. En la versión real el servidor verifica el correo (código al correo) y consulta la hoja de accesos. */
  const ROLE_NAMES = { owner: 'Dueño', org: 'Organización', mesa: 'Mesa' };
  const PERMS = { owner: ['mesa', 'difusion', 'encuentros', 'apariencia', 'accesos', 'inscripciones'], org: ['mesa', 'difusion', 'encuentros', 'apariencia', 'inscripciones'], mesa: ['mesa'] };
  const PEND = {}; let PT = null;
  const canPush = k => SRV.rol === 'owner' || SRV.rol === 'org' || (SRV.rol === 'mesa' && (k === 'sched' || k === 'cerrados'));
  async function pushKey(k) {
    const sk = PRIVK.includes(k) ? 'priv_' + k : k, str = JSON.stringify(PEND[k]); delete PEND[k];
    const put = (c, v) => api({ action: 'guardar', clave: c, valor: v });
    if (str.length <= 40000) { const r = await put(sk, str); if (!r.ok) toast(r.error === 'sin_permiso' ? 'Tu rol no puede guardar eso.' : r.error === 'sin_sesion' ? 'Tu sesión venció. Vuelve a ingresar.' : 'No se pudo guardar. Revisa tu conexión.'); return; }
    const n = Math.ceil(str.length / 40000);
    for (let i = 0; i < n; i++) await put(sk + '#' + i, str.slice(i * 40000, (i + 1) * 40000));
    await put(sk, JSON.stringify({ __chunks: n }));
  }
  function flush() { PT = null; Object.keys(PEND).forEach(k => pushKey(k)); }
  const store = { get(k, d) { try { const v = localStorage.getItem(lk(k)); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(lk(k), JSON.stringify(v)); } catch (e) { } if ((SHARED.includes(k) || PRIVK.includes(k) || isLay(k)) && canPush(k)) { PEND[k] = v; clearTimeout(PT); PT = setTimeout(flush, 1200); } } };
  const syncCerrados = () => { if (canPush('cerrados')) store.set('cerrados', S.matches.filter(m => E.isLive(m) || E.isPlayed(m)).map(m => m.id)); };
  S.access = []; S.role = SRV.rol;
  S.registry = {}; S.pronAll = {};
  function applyPron() {
    S.registry = {}; S.pronAll = {};
    (SRV.pron || []).forEach(p => { const k = p.mio ? S.user : 'a:' + p.apodo; S.registry[k] = p.apodo; if (String(p.partido) === 'reg') return; (S.pronAll[k] = S.pronAll[k] || {})[p.partido] = [+p.l, +p.v]; });
  }
  S.user = SRV.email || null; applyPron();
  const roleOf = e => (e && e === S.user) ? S.role : null;
  const isUsm = e => /@([a-z0-9-]+\.)*usm\.cl$/i.test(e || '');
  const can = p => { if (HIST && (p === 'mesa' || p === 'encuentros')) return false; const r = S.user && roleOf(S.user); return !!(r && PERMS[r] && PERMS[r].includes(p)); };
  const TABS_PUB = [['inicio', 'Inicio'], ['tablas', 'Tablas'], ['goleadores', 'Goleadores'], ['fixture', 'Partidos'], ['calendario', 'Calendario'], ['oraculo', 'Oráculo'], ['cruces', 'Eliminatorias'], ['equipos', 'Equipos'], ['bases', 'Bases']];
  let look = store.get('look', {}), lookImg = store.get('lookImg', {});
  const TABS_STAFF = [['mesa', 'Modo mesa', 'mesa'], ['difusion', 'Difusión', 'difusion'], ['inscripciones', 'Inscripciones', 'inscripciones'], ['accesos', 'Accesos', 'accesos']];
  const tabsAll = () => { const o = look.order || []; return TABS_PUB.concat(TABS_STAFF.map(([k, n]) => [k, n])).map((t, i) => [t, i]).sort((a, b) => { const x = o.indexOf(a[0][0]), y = o.indexOf(b[0][0]); return (x < 0 ? 1000 + a[1] : x) - (y < 0 ? 1000 + b[1] : y); }).map(x => x[0]); };
  const tabs = () => tabsAll().filter(([k]) => { const st = TABS_STAFF.find(x => x[0] === k); return st ? can(st[2]) : (k === 'inicio' || !(look.hide || {})[k]); }).map(([k, n]) => [k, (look.tabs || {})[k] || n]);
  const route = () => { const h = (location.hash || '#inicio').slice(1); return h === 'encuentros' ? 'calendario' : h; };
  const teamHref = t => '#equipo-' + E.slug(t);
  const teamBySlug = s => Object.keys(D.teams).find(t => E.slug(t) === s);

  function renderChrome(r) {
    const live = S.matches.some(E.isLive);
    $('#tabs').innerHTML = tabs().map(([k, n]) => `<a href="#${k}" ${r === k || (k === 'equipos' && r.startsWith('equipo-')) || (k === 'fixture' && r.startsWith('partido-')) || (k === 'difusion' && r === 'planillas') ? 'aria-current="page"' : ''}>${k === 'fixture' && live ? '<span class="livedot"></span>' : ''}${n}</a>`).join('');
    lookFab();
    $('#accbtn').textContent = S.user ? S.user.split('@')[0] : 'Ingresar';
    $('#demotext').innerHTML = '<b>ENTORNO DE PRUEBAS.</b> Lo que hagas aquí no afecta al sitio oficial. Los datos y pronósticos de este sitio son aparte.';
    $('#demobtn').textContent = S.demo ? 'Ver sin datos de ejemplo' : 'Ver con datos de ejemplo';
  }

  /* ---------- piezas ---------- */
  const tlink = t => `<a class="tlink" href="${teamHref(t)}">${esc(t)}</a>`;
  const tcell = t => `<span class="tc">${lg(t, 's')}${tlink(t)}</span>`;

  function standingsTable(g, compact) {
    const rows = E.standings(S.matches, D.teams, g);
    return `<div class="scroll"><table class="ft std"><thead><tr><th>#</th><th class="l">Equipo</th><th>PJ</th>${compact ? '' : '<th>PG</th><th>PE</th><th>PP</th><th>GF</th><th>GC</th>'}<th>DIF</th><th>PTS</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.pos <= 2 ? 'q' : ''}"><td>${r.pos}</td><td class="l">${tcell(r.equipo)}</td><td>${r.pj}</td>${compact ? '' : `<td>${r.pg}</td><td>${r.pe}</td><td>${r.pp}</td><td>${r.gf}</td><td>${r.gc}</td>`}<td>${r.dif > 0 ? '+' + r.dif : r.dif}</td><td class="pts">${r.pts}</td></tr>`).join('')}</tbody></table></div>`;
  }
  const legend = '<div class="legend"><i></i>Zona de clasificación (resaltada)</div>';

  function matchRow(m) {
    const [a, b] = E.goalsOf(m);
    const live = E.isLive(m), done = E.isPlayed(m);
    const sc = live || done ? `<div class="score">${a ?? 0} - ${b ?? 0}</div>` : `<div class="score pend">${m.estado === 'por reprogramar' ? 'Por reprogramar' : 'vs'}</div>`;
    return `<a class="match" href="#partido-${m.id}" style="text-decoration:none;color:inherit"><div class="t r">${esc(m.local)}${lg(m.local, 's')}</div>${sc}<div class="t">${lg(m.visita, 's')}${esc(m.visita)}</div>
      <div class="meta"><span>${ph(m)}</span><span>${fdate(m.fecha)}${m.bloque ? ' · ' + m.bloque + ' h' : ''}</span>${m.arbitro ? `<span>Árbitro: ${esc(m.arbitro)}</span>` : ''}${live ? `<span class="tag live ltag">${liveTxt(m)}</span>` : done ? '<span class="tag ok">Final</span>' : m.estado === 'por reprogramar' ? '<span class="tag warn">Pendiente</span>' : ''}</div></a>`;
  }

  function feedList() {
    const items = E.chronicle(S.matches, D.teams);
    if (!items.length) return emp('Aquí aparecerán las crónicas, reprogramaciones y avisos a medida que se jueguen partidos.');
    return `<ul class="feed">${items.map(i => `<li class="${i.tipo}"><span class="ic"></span><div><small>${i.tipo === 'vivo' ? 'AHORA' : i.tipo === 'aviso' ? 'AVISO' : 'CRÓNICA'}${i.fecha ? ' · ' + fdate(i.fecha) : ''}</small><p>${esc(i.texto)}</p></div></li>`).join('')}</ul>`;
  }

  const scorersTable = n => {
    const s = E.scorers(S.matches, D.teams).slice(0, n || 99);
    if (!s.length) return emp('Aún no hay goles registrados.');
    return `<div class="scroll"><table><thead><tr><th>#</th><th class="l">Jugador</th><th class="l">Equipo</th><th>Gr.</th><th>Goles</th></tr></thead><tbody>${s.map(x => `<tr><td>${x.pos}</td><td class="l"><b>${esc(x.jugador)}</b></td><td class="l">${tcell(x.equipo)}</td><td>${x.grupo}</td><td class="pts">${x.goles}</td></tr>`).join('')}</tbody></table></div>`;
  };

  /* ---------- vistas ---------- */
  function stripCard(m) {
    const [a, b] = E.goalsOf(m), live = E.isLive(m), done = E.isPlayed(m), sc = x => live || done ? `<span class="s">${x ?? 0}</span>` : '';
    const top = live ? `<span class="tag live">En vivo ${m.minuto || ''}'</span>` : done ? 'Final' : m.estado === 'por reprogramar' ? '<span class="tag warn">Pendiente</span>' : fdate(m.fecha);
    return `<a class="mc" href="#partido-${m.id}"><div class="mt2"><span>${top}</span><span>${ph(m)}</span></div>
      <div class="r">${lg(m.local, 's')}<span class="n">${esc(m.local)}</span>${sc(a)}</div><div class="r">${lg(m.visita, 's')}<span class="n">${esc(m.visita)}</span>${sc(b)}</div>
      <div class="ft">${live || done ? fdate(m.fecha) : (hora(m) ? hora(m) + ' h' : 'Por definir')}</div></a>`;
  }
  function clasifPanel() {
    const g = S.cg || 'A', rows = E.standings(S.matches, D.teams, g);
    return `<section class="panel"><div class="panel-h"><span>Clasificación</span><div class="seg" role="group" aria-label="Grupo">${['A', 'B'].map(x => `<button type="button" data-g="${x}" aria-pressed="${x === g}">Grupo ${x}</button>`).join('')}</div></div><div class="body"><div class="scroll"><table class="ft sm"><thead><tr><th>#</th><th class="l">Equipo</th><th>PJ</th><th>DIF</th><th>PTS</th></tr></thead><tbody>${rows.map(r => `<tr class="${r.pos <= 2 ? 'q' : ''}"><td>${r.pos}</td><td class="l">${tcell(r.equipo)}</td><td>${r.pj}</td><td>${r.dif > 0 ? '+' + r.dif : r.dif}</td><td class="pts">${r.pts}</td></tr>`).join('')}</tbody></table></div>${legend}<p style="margin:8px 0 0"><a href="#tablas">Ver tablas completas</a></p></div></section>`;
  }
  /* ---------- inicio: bloques editables ---------- */
  /* ---------- bloques editables (inicio y mesa) ---------- */
  const HB = {
    resumen: { t: 'Resumen', span: 8 }, partido: { t: 'Partido en vivo o partidos de la semana', span: 4 }, detalle: { t: 'Resumen detallado', span: 4 },
    clasif: { t: 'Clasificación', span: 4 }, goleadores: { t: 'Goleadores', span: 4 }, proximos: { t: 'Próximos partidos', span: 4 },
    oraculo: { t: 'El Oráculo', span: 4 }, campeones: { t: 'Campeones', span: 4 }, equipos: { t: 'Equipos', span: 12 }, resultados: { t: 'Resultados recientes', span: 12, hidden: true }
  };
  const MB = { marcador: { t: 'Marcador en vivo', span: 6 }, cronometro: { t: 'Cronómetro', span: 6 }, registro: { t: 'Registrar evento', span: 6 }, voz: { t: 'Voz o texto', span: 6 } };
  const PAGES = { inicio: { key: 'layout', defs: HB, perm: 'encuentros', note: 'La distribución del inicio se guarda en el Google Sheet y la ven todos.' }, mesa: { key: 'layoutMesa', defs: MB, perm: 'mesa', note: 'Esta distribución se guarda en este dispositivo, así cada persona de la mesa arma la suya.' } };
  function getLayout(page) {
    const P = PAGES[page], sv = store.get(P.key, null) || {}, order = (sv.order || []).filter(k => P.defs[k]);
    Object.keys(P.defs).forEach(k => { if (!order.includes(k)) order.push(k); });
    const b = {}; order.forEach(k => { const s = (sv.b || {})[k] || {}; b[k] = { span: s.span || P.defs[k].span, h: s.h || 0, hidden: s.hidden !== undefined ? s.hidden : !!P.defs[k].hidden }; });
    return { order, b };
  }
  const saveLayout = (page, L) => store.set(PAGES[page].key, { order: L.order, b: L.b });
  function blocksView(page, arg, R) {
    const P = PAGES[page], L = getLayout(page), ed = S.hedit === page && can(P.perm), vis = L.order.filter(k => !L.b[k].hidden), hid = L.order.filter(k => L.b[k].hidden);
    const bar = !can(P.perm) ? '' : ed
      ? `<div class="edbar"><b>Editando la distribución</b><span class="note">Arrastra los bloques para ordenarlos y usa la esquina dorada para estirarlos. Se guarda solo. ${P.note}</span><button class="btn pri" id="hdone" type="button">Listo</button><button class="btn" id="hreset" type="button">Restablecer</button>${hid.length ? `<span class="note">Ocultos:</span>${hid.map(k => `<button class="btn" data-show="${k}" type="button">+ ${esc(P.defs[k].t)}</button>`).join('')}` : ''}</div>`
      : `<div class="edbar light"><button class="btn" id="hedit" type="button">✎ Editar distribución</button></div>`;
    return `${bar}<div class="bgrid ${ed ? 'editing' : ''}" data-page="${page}">${vis.map((k, n) => { const b = L.b[k]; return `<div class="blk ${b.h ? 'fixed' : ''}" data-id="${k}" style="grid-column:span ${b.span};${b.h ? `height:${b.h}px;` : ''}" ${ed ? 'draggable="true"' : ''}>${ed ? `<div class="btb"><span class="grip">⠿ ${esc(P.defs[k].t)}</span><button type="button" data-act="narrow" aria-label="Más angosto">◀</button><button type="button" data-act="wide" aria-label="Más ancho">▶</button><button type="button" data-act="up" aria-label="Mover antes" ${n === 0 ? 'disabled' : ''}>▲</button><button type="button" data-act="down" aria-label="Mover después" ${n === vis.length - 1 ? 'disabled' : ''}>▼</button>${b.h ? '<button type="button" data-act="auto" aria-label="Altura automática">↕ auto</button>' : ''}<button type="button" data-act="hide" aria-label="Ocultar bloque">✕</button></div><div class="rz" title="Estirar" aria-hidden="true"></div>` : ''}${R[k](arg)}</div>`; }).join('')}</div>`;
  }
  function bindBlocks(page) {
    const he = $('#hedit'); if (he) he.onclick = () => { S.hedit = page; render(); };
    const hd = $('#hdone'); if (hd) hd.onclick = () => { S.hedit = false; render(); };
    const hr = $('#hreset'); if (hr) hr.onclick = () => { store.set(PAGES[page].key, null); render(); };
    document.querySelectorAll('[data-show]').forEach(b => b.onclick = () => { const L = getLayout(page); L.b[b.dataset.show].hidden = false; saveLayout(page, L); render(); });
    const grid = $('.bgrid.editing'); if (!grid) return;
    document.querySelectorAll('.blk').forEach(el => {
      const id = el.dataset.id;
      el.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
        const L = getLayout(page), a = b.dataset.act, bl = L.b[id], vis = L.order.filter(k => !L.b[k].hidden), i = vis.indexOf(id);
        if (a === 'narrow') bl.span = Math.max(3, bl.span - 1); if (a === 'wide') bl.span = Math.min(12, bl.span + 1); if (a === 'auto') bl.h = 0; if (a === 'hide') bl.hidden = true;
        const swap = o => { const x = L.order.indexOf(o), y = L.order.indexOf(id); L.order[x] = id; L.order[y] = o; };
        if (a === 'up' && i > 0) swap(vis[i - 1]); if (a === 'down' && i < vis.length - 1) swap(vis[i + 1]);
        saveLayout(page, L); render();
      });
      el.ondragstart = e => { if (e.target !== el) return; e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('drag'); };
      el.ondragend = () => el.classList.remove('drag');
      el.ondragover = e => { e.preventDefault(); el.classList.add('over'); };
      el.ondragleave = () => el.classList.remove('over');
      el.ondrop = e => { e.preventDefault(); const from = e.dataTransfer.getData('text/plain'); if (!from || from === id) return; const L = getLayout(page); L.order.splice(L.order.indexOf(from), 1); L.order.splice(L.order.indexOf(id), 0, from); saveLayout(page, L); render(); };
      const rz = el.querySelector('.rz');
      rz.onpointerdown = e => {
        e.preventDefault(); rz.setPointerCapture(e.pointerId);
        const L = getLayout(page), gw = grid.getBoundingClientRect().width, colW = (gw + 16) / 12, x0 = e.clientX, y0 = e.clientY, s0 = L.b[id].span, h0 = el.offsetHeight;
        rz.onpointermove = ev => { const sp = Math.max(3, Math.min(12, Math.round(s0 + (ev.clientX - x0) / colW))), h = Math.max(140, Math.round(h0 + ev.clientY - y0)); L.b[id].span = sp; L.b[id].h = h; el.style.gridColumn = 'span ' + sp; el.style.height = h + 'px'; el.classList.add('fixed'); };
        rz.onpointerup = () => { rz.onpointermove = null; rz.onpointerup = null; saveLayout(page, L); render(); };
      };
    });
  }
  const pnl = (title, body, right) => `<section class="panel"><div class="panel-h"><span>${title}</span>${right || ''}</div><div class="body">${body}</div></section>`;
  const HERO = { i: 0, t: null };
  const smatch = (l, v, sc) => `<div class="smatch">${lg(l, 'l')}<span class="vs">${sc || 'VS'}</span>${lg(v, 'l')}</div>`;
  function heroBlock() {
    const items = E.chronicle(S.matches, D.teams).slice(0, 5);
    const sl = items.length ? items.map(i => {
      if (i.tipo === 'vivo') return { k: 'En vivo · ahora', vis: smatch(i.local, i.visita, i.marcador), h: i.texto, p: 'Sigue el marcador y los goles minuto a minuto desde la sección Partidos.' };
      if (i.tipo === 'aviso') return { k: 'Reprogramación', vis: smatch(i.local, i.visita), h: 'Partido por reprogramar', p: i.texto };
      const champ = i.grupo === 'KO' && /campeón del torneo/.test(i.texto || '');
      if (champ) return { k: 'Campeón del torneo', vis: `<div class="swin">${lg(i.ganador, 'xl')}<span>Campeón ${esc(i.ganador)} ${esc(i.marcador)}</span></div>`, h: '¡' + i.ganador + ', campeón!', p: i.texto };
      return { k: 'Crónica' + (i.fecha ? ' · ' + fdate(i.fecha) : ''), vis: i.ganador ? `<div class="swin">${lg(i.ganador, 'xl')}<span>Ganó ${esc(i.ganador)} ${esc(i.marcador)}</span></div>` : smatch(i.local, i.visita, i.marcador), h: i.ganador ? 'Victoria de ' + i.ganador : (i.grupo === 'KO' ? 'Definición por penales' : 'Empate en el Grupo ' + i.grupo), p: i.texto };
    }) : [{ k: 'Dioses del Olimpo · Fútbol 7', vis: '', h: 'Arranca el campeonato', p: 'Sigue los partidos, las tablas y los goleadores del campeonato de fútbol 7 del departamento, todo en un solo lugar.' }];
    return `<section class="hero" data-car="${sl.length}"><div class="tx"><div class="kick2">Resumen del campeonato</div>
      <div class="slides" aria-live="polite">${sl.map((s, n) => `<div class="slide ${n === 0 ? 'on' : ''}"><div class="kick">${esc(s.k)}</div>${s.vis}<h2>${esc(s.h)}</h2><p>${esc(s.p)}</p></div>`).join('')}</div>
      <div class="car"><button type="button" class="cb" data-car="-1" aria-label="Anterior">‹</button>${sl.map((_, n) => `<button type="button" class="dot ${n === 0 ? 'on' : ''}" data-dot="${n}" aria-label="Aviso ${n + 1} de ${sl.length}"></button>`).join('')}<button type="button" class="cb" data-car="1" aria-label="Siguiente">›</button></div>
      <div class="hbtns"><a class="btn pri" href="#tablas" style="text-decoration:none">Ver tablas</a><a class="btn" href="#cruces" style="text-decoration:none;background:#fff;color:#0b1b3b">Eliminatorias</a><a class="btn" href="#oraculo" style="text-decoration:none;background:#fff;color:#0b1b3b">Jugar en El Oráculo</a></div></div><img class="z" src="${ZEUS.full}" alt="Zeus, mascota del torneo"></section>`;
  }
  function wkRow(m) {
    const [a, b] = E.goalsOf(m), live = E.isLive(m), done = E.isPlayed(m), hr = hora(m);
    const mid = live || done ? `<b class="wsc">${a ?? 0}<i>-</i>${b ?? 0}</b><span class="wst ${live ? 'lv' : 'ok'}">${live ? liveTxt(m) : 'Final'}</span>` : m.estado === 'por reprogramar' ? '<b class="wsc small">vs</b><span class="wst warn">Por reprogramar</span>' : `<b class="wsc small">${hr ? hr + ' h' : 'vs'}</b><span class="wst">${m.bloque ? 'Bloque ' + m.bloque : 'Por definir'}</span>`;
    return `<a class="wk" href="#partido-${m.id}"><div class="wkt">${lg(m.local, 'l')}<span>${esc(m.local)}</span></div><div class="wkm">${mid}</div><div class="wkt">${lg(m.visita, 'l')}<span>${esc(m.visita)}</span></div><div class="wkx"><span>${ph(m)}</span>${hr && (live || done) ? `<span>${hr} h</span>` : ''}${m.arbitro ? `<span>Árbitro: ${esc(m.arbitro)}</span>` : ''}</div></a>`;
  }
  function partidoBlock() {
    const lv = S.matches.find(E.isLive);
    if (lv) return boardCard(lv, false, 'En vivo ahora').replace(/<\/div><\/section>$/, `<p style="text-align:center;margin:12px 0 0"><a href="#partido-${lv.id}">Ver detalle del partido</a></p></div></section>`);
    const w = weekDefault(), list = weekMatches(w), link = '<a class="pl" href="#calendario">Ver calendario</a>';
    if (!list.length) return pnl('Partidos de la semana', emp('No hay partidos programados esta semana.'), link);
    return pnl('Partidos de la semana', `<p class="note wkl" style="margin-top:0">${wkLabel(w)}</p><div class="wkbody">${dayGroups(list, wkRow)}</div>`, link);
  }
  const BR = {
    resumen: heroBlock, partido: partidoBlock, clasif: clasifPanel,
    detalle: () => pnl('Resumen detallado', feedList()),
    goleadores: () => pnl('Goleadores', scorersCards(5), '<a class="pl" href="#goleadores">Ver más</a>'),
    proximos: () => { const next = S.matches.filter(m => !E.isPlayed(m) && !E.isLive(m) && m.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(0, 3); return pnl('Próximos partidos', next.length ? next.map(matchRow).join('') : '<div class="empty">No hay partidos programados.</div>', '<a class="pl" href="#fixture">Ver todos</a>'); },
    oraculo: () => pnl('El Oráculo del Olimpo', `<div class="oracle2"><img src="${ZEUS.bust}" alt="Zeus"><div><p style="margin:0 0 10px">Pronostica el marcador antes de cada partido. Resultado exacto: 3 puntos. Solo ganador o empate: 1. Quien más puntos junte compite por los premios.</p><a class="btn pri" href="#oraculo" style="text-decoration:none">Cómo participar</a></div></div>`),
    campeones: () => pnl('Campeones', `<ul class="champs camp">${D.campeones.map(c => { const k = c.logo || c.equipo, ini = c.equipo.split(/\s+/).map(w => w[0]).join('').slice(0, 3); return `<li><span>${esc(c.ed)}</span><span class="clg">${LOGO[k] ? `<img class="lg m" src="${LOGO[k]}" alt="">` : `<span class="lgph" aria-hidden="true">${esc(ini)}</span>`}</span><b>${esc(c.equipo)}</b></li>`; }).join('')}</ul>`),
    equipos: () => pnl('Equipos', `<div class="tlogos">${Object.keys(D.teams).sort().map(t => `<a href="${teamHref(t)}">${lg(t, 'm')}<span>${esc(t)}</span></a>`).join('')}</div>`, '<a class="pl" href="#equipos">Ver todos</a>'),
    resultados: () => `<div class="strip" aria-label="Resultados recientes">${S.matches.filter(E.isPlayed).sort((a, b) => b.fecha.localeCompare(a.fecha)).map(stripCard).join('') || emp('Aún no hay resultados.')}</div>`
  };
  const vInicio = () => blocksView('inicio', null, BR);
  function bindInicio() {
    document.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { S.cg = b.dataset.g; render(); });
    clearInterval(HERO.t);
    const hero = $('.hero[data-car]');
    if (hero) {
      const n = +hero.dataset.car, go = i => { HERO.i = (i + n) % n; hero.querySelectorAll('.slide').forEach((s, k) => s.classList.toggle('on', k === HERO.i)); hero.querySelectorAll('.dot').forEach((s, k) => s.classList.toggle('on', k === HERO.i)); };
      HERO.i = Math.min(HERO.i, n - 1); go(HERO.i);
      hero.querySelectorAll('button[data-car]').forEach(b => b.onclick = () => go(HERO.i + +b.dataset.car));
      hero.querySelectorAll('[data-dot]').forEach(b => b.onclick = () => go(+b.dataset.dot));
      if (n > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) HERO.t = setInterval(() => { if (!document.body.contains(hero)) { clearInterval(HERO.t); return; } if (hero.matches(':hover,:focus-within')) return; go(HERO.i + 1); }, 6500);
    }
    bindBlocks('inicio');
  }

  const gtxt = g => g === 'S/G' ? 'Sin grupo' : 'Grupo ' + g;
  const scorersCards = n => {
    const s = E.scorers(S.matches, D.teams).slice(0, n || 99);
    if (!s.length) return emp('Aún no hay goles registrados.');
    return `<ol class="sc-list">${s.map(x => `<li class="${x.pos === 1 ? 'top' : ''}"><span class="rk">${x.pos}</span>${lg(x.equipo, 'm')}<span class="who"><b>${esc(x.jugador)}</b><small>${esc(x.equipo)}</small></span><span class="gl">${x.goles}</span></li>`).join('')}</ol>`;
  };
  function boardCard(m, follow, label) {
    const [a, b] = E.goalsOf(m), live = E.isLive(m), done = E.isPlayed(m), L = scorerLists(m), show = live || done;
    const tag = live ? `<span class="tag live ltag">${liveTxt(m)}</span>` : done ? '<span class="tag ok">Final</span>' : '<span class="tag">Por jugar</span>';
    const gb = arr => `<div class="gbox"><div class="gt">Goles</div>${arr.length ? arr.map(([n, k]) => `<div class="gr"><span>${esc(n)}</span><i>${k}</i></div>`).join('') : '<div class="gr none">Sin goles</div>'}</div>`;
    const ic = e => e.tipo === 'gol' ? '⚽' : e.tipo === 'autogol' ? '⚽ (autogol)' : e.tipo === 'amarilla' ? '<span class="card-y"></span>' : '<span class="card-r"></span>';
    const evs = (m.eventos || []).slice().sort((x, y) => (y.min || 0) - (x.min || 0));
    const mid = show ? `<div class="sc">${a ?? 0} - ${b ?? 0}</div><span class="fin ${live ? 'lv' : ''}">${live ? 'EN VIVO' : 'FINAL'}</span>` : `<div class="vsb">VS</div><div class="when">${m.fecha ? esc(flong(m.fecha)) : 'Fecha por definir'}${hora(m) ? `<b>${hora(m)} H</b>` : ''}</div>`;
    return `<section class="panel mv"><div class="panel-h"><span>${label || ph(m)}</span>${tag}</div><div class="body">
      <div class="mvgrid"><div class="side">${lg(m.local, 'xl')}<h3>${esc(m.local)}</h3>${show ? gb(L[0]) : ''}</div><div class="mid">${mid}</div><div class="side">${lg(m.visita, 'xl')}<h3>${esc(m.visita)}</h3>${show ? gb(L[1]) : ''}</div></div>
      <p class="mvmeta">${ph(m)}${m.fecha ? ' · ' + fdate(m.fecha) : ''}${m.bloque ? ' · ' + m.bloque + ' h' : ''}${m.arbitro ? ' · Árbitro: ' + esc(m.arbitro) : ''} · ${esc(D.cancha)}</p>
      ${follow && live ? `<div style="text-align:center;margin-top:12px"><button class="btn ${S.following[m.id] ? '' : 'live'}" id="follow" type="button" aria-pressed="${!!S.following[m.id]}">${S.following[m.id] ? '🔔 Siguiendo este partido' : 'Seguir partido'}</button><p class="note">Al seguirlo recibirás un aviso por cada gol y tarjeta. En este prototipo todavía no se envían avisos reales.</p></div>` : ''}
      ${evs.length ? `<ul class="timeline">${evs.map(e => `<li><span class="mn">${e.min != null ? e.min + "'" : '·'}</span><span>${ic(e)}</span><span><b>${esc(e.jugador || 'Jugador sin identificar')}</b> <span class="note">${esc(e.equipo)}</span></span></li>`).join('')}</ul>` : ''}</div></section>`;
  }
  const vTablas = () => `<div class="grid eq">${['A', 'B'].map(g => pnl('Grupo ' + g, `${standingsTable(g)}${legend}`)).join('')}</div><p class="note">Desempate según las bases: puntos, diferencia de goles, tarjetas amarillas y tarjetas rojas (menos es mejor).</p><p><a class="btn" href="#cruces" style="text-decoration:none">Ver cruces de eliminatoria</a></p>`;
  const vGoleadores = () => pnl('Tabla de goleadores', scorersCards());

  function matchTile(m) {
    const [a, b] = E.goalsOf(m), live = E.isLive(m), done = E.isPlayed(m), show = live || done, L = scorerLists(m);
    const tag = live ? `<span class="tag live ltag">${liveTxt(m)}</span>` : done ? '<span class="tag ok">Final</span>' : m.estado === 'por reprogramar' ? '<span class="tag warn">Por reprogramar</span>' : '<span class="tag">Por jugar</span>';
    const gb = arr => `<div class="gbox"><div class="gt">Goles</div>${arr.length ? arr.map(([n, k]) => `<div class="gr"><span>${esc(n)}</span><i>${k}</i></div>`).join('') : '<div class="gr none">Sin goles</div>'}</div>`;
    const mid = show ? `<div class="sc">${a ?? 0} - ${b ?? 0}</div><span class="fin ${live ? 'lv' : ''}">${live ? 'EN VIVO' : 'FINAL'}</span>` : `<div class="vsb">VS</div><div class="when">${m.fecha ? esc(flong(m.fecha)) : 'Fecha por definir'}${hora(m) ? `<b>${hora(m)} H</b>` : ''}</div>`;
    return `<a class="tile mv" href="#partido-${m.id}"><div class="tt"><span>${ph(m)}${show && m.fecha ? ' · ' + esc(fdate(m.fecha)) : ''}</span>${tag}</div>
      <div class="mvgrid"><div class="side">${lg(m.local, 'xl')}<h3>${esc(m.local)}</h3>${show ? gb(L[0]) : ''}</div><div class="mid">${mid}</div><div class="side">${lg(m.visita, 'xl')}<h3>${esc(m.visita)}</h3>${show ? gb(L[1]) : ''}</div></div>
      ${m.arbitro ? `<p class="mvmeta">Árbitro: ${esc(m.arbitro)}</p>` : ''}</a>`;
  }
  function vFixture() {
    const grp = g => { const ms = S.matches.filter(m => m.grupo === g).sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9')); return `<section class="fgroup" id="f-${g}"><h2 class="gh">Grupo ${g}</h2><div class="tiles">${ms.map(matchTile).join('') || emp('Sin partidos todavía.')}</div></section>`; };
    const ko = S.matches.filter(m => m.grupo === 'KO').sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9'));
    const jb = (id, t) => `<button type="button" class="jchip" onclick="var e=document.getElementById('${id}');if(e)e.scrollIntoView({behavior:'smooth',block:'start'})">${t}</button>`;
    const jump = `<nav class="jump" aria-label="Ir a"><span class="jl">Ir a</span>${jb('f-A', 'Grupo A')}${jb('f-B', 'Grupo B')}${ko.length ? jb('f-KO', 'Fase eliminatoria') : ''}</nav>`;
    return `${jump}${grp('A')}${grp('B')}${ko.length ? `<section class="fgroup" id="f-KO"><h2 class="gh">Fase eliminatoria</h2><div class="tiles">${ko.map(matchTile).join('')}</div></section>` : ''}`;
  }

  const TEAM_BG = {
    'BLACKOUT': 'linear-gradient(180deg,#14351c 0%,#0b0b0b 55%,#2e9b4f 100%)',
    'ROMPETELITAS': 'linear-gradient(90deg,#f2f2f2 -40%,#1b1b1b 45%,#050505 100%)',
    'BOKASEKA': 'linear-gradient(90deg,#1a4a80,#2f7cc0)',
    'BASTARDBLENCE': 'linear-gradient(90deg,#0a0a0a 0%,#1a1a1a 45%,#a30000 100%)',
    'FC ROMPEANODOS': 'linear-gradient(90deg,#1c1208 0%,#6b4a1e 55%,#f5e400 100%)',
    '3,14CHULONES': 'linear-gradient(90deg,#16110a 0%,#7a5d10 55%,#d9a514 100%)',
    'DC MILAN': 'linear-gradient(180deg,#e8140c,#ff3a2a 50%,#c90e08)',
    'SAN MARINO': 'linear-gradient(90deg,#4d8fd0,#9ccbf0)',
    'PELACABLES FC': 'linear-gradient(90deg,#0b3560 0%,#1f6fb0 55%,#a9d3f2 100%)'
  };
  const nzp = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const initials = n => { const w = String(n).trim().split(/\s+/); return ((w[0] || '')[0] || '') + ((w.length > 1 ? w[1] : '')[0] || ''); };
  function teamInfo(t) {
    const r = E.standings(S.matches, D.teams, D.teams[t]).find(x => x.equipo === t);
    const all = S.matches.filter(m => (m.local === t || m.visita === t) && E.isPlayed(m)).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
    const form = all.map(m => { const [a, b] = E.goalsOf(m), me = m.local === t ? a : b, ot = m.local === t ? b : a; return me > ot ? 'G' : me < ot ? 'P' : 'E'; });
    const M = koModel(), champ = M.outcome('FIN'), ko = all.filter(m => m.grupo === 'KO');
    let fin = null, rk = 5;
    if (champ && champ.w === t) { fin = 'Campeón'; rk = 0; }
    else if (champ && champ.l === t) { fin = 'Subcampeón'; rk = 1; }
    else if (ko.length) { const f = ko.map(m => m.fase || '').join('|'); if (/Semifinal/.test(f)) { fin = 'Semifinalista'; rk = 2; } else if (/Cuartos/.test(f)) { fin = 'Cuartos de final'; rk = 3; } else { fin = 'Repechaje'; rk = 4; } }
    else if (champ || S.matches.some(m => m.grupo === 'KO' && E.isPlayed(m))) { fin = 'Fase de grupos'; rk = 5; }
    return { r, form, fin, rk };
  }
  function vEquipos() {
    const bg = t => TEAM_BG[t] || 'linear-gradient(90deg,#1f3a5f,#2b5a96)';
    const list = Object.keys(D.teams).map(t => ({ t, ...teamInfo(t) }));
    const hasFin = list.some(x => x.fin);
    list.sort((a, b) => hasFin ? (a.rk - b.rk || b.r.pts - a.r.pts || b.r.dif - a.r.dif || a.t.localeCompare(b.t)) : a.t.localeCompare(b.t));
    return `<div class="tkgrid">${list.map(({ t, r, form, fin, rk }) => `<a class="tk ${rk === 0 ? 'tkchamp' : ''}" href="${teamHref(t)}" style="--bg:${bg(t)}">
      <div class="tkband"></div>${rk === 0 ? '<span class="tkcrown" title="Campeón">🏆</span>' : ''}
      <div class="tkcrest">${lg(t, 'xl')}</div>
      <h3 class="tknm">${esc(t)}</h3>
      <div class="tkchips"><span class="tkc">${gtxt(D.teams[t])}</span>${fin ? `<span class="tkc ${rk <= 1 ? 'gold' : ''}">${fin}</span>` : ''}</div>
      <div class="tkst"><div><b>${r.pts}</b><small>Pts</small></div><div><b>${r.gf}-${r.gc}</b><small>Goles</small></div><div><b>${r.dif > 0 ? '+' : ''}${r.dif}</b><small>Dif</small></div></div>
      <div class="tkform" title="Resultados en orden">${form.map(f => `<i class="${f}">${f}</i>`).join('')}</div>
      <span class="tkgo">Ver equipo →</span></a>`).join('')}</div>`;
  }



  function vEquipo(t) {
    const g = D.teams[t], r = E.standings(S.matches, D.teams, g).find(x => x.equipo === t);
    const ms = S.matches.filter(m => m.local === t || m.visita === t).sort((a, b) => (a.fecha || '9').localeCompare(b.fecha || '9'));
    const gl = E.scorers(S.matches, D.teams).filter(s => s.equipo === t), ti = teamInfo(t);
    const gOf = n => { const w = nzp(n).split(/\s+/); const hit = gl.filter(x => nzp(x.jugador).split(/\s+/).every(k => w.includes(k))); return hit.reduce((q, x) => q + x.goles, 0); };
    const roster = (S.players[t] || []).slice().sort((p, q) => (q.capitan - p.capitan) || (q.delegado - p.delegado));
    return `<a class="back" href="#equipos">← Equipos</a><div class="grid two"><div class="grid">
      <section class="thero" style="--bg:${TEAM_BG[t] || 'linear-gradient(90deg,#1f3a5f,#2b5a96)'}"><div class="thtop">${lg(t, 'xl')}<div class="thid"><small>${gtxt(g)} · ${r.pos}.º lugar${ti.fin ? ' · ' + ti.fin : ''}</small><h2>${esc(t)}</h2><div class="tkform">${ti.form.map(f => `<i class="${f}">${f}</i>`).join('')}</div></div></div>
      <div class="thst">${[['PJ', r.pj], ['PG', r.pg], ['PE', r.pe], ['PP', r.pp], ['GF', r.gf], ['GC', r.gc], ['DIF', r.dif], ['PTS', r.pts]].map(([k, v]) => `<div class="${k === 'PTS' ? 'pt' : ''}"><b>${v}</b><small>${k}</small></div>`).join('')}</div></section>
      <section class="fgroup"><h2 class="gh">Partidos</h2><div class="tiles one">${ms.map(matchTile).join('')}</div></section></div>
      <div class="grid"><section class="card"><h2>Plantel <small class="note" style="font-weight:400">· ${roster.length} jugadores</small></h2>${roster.length ? `<div class="roster" style="--bg:${TEAM_BG[t] || '#1f3a5f'}">${roster.map(p => { const k = gOf(p.nombre); return `<div class="pc"><span class="av">${esc(initials(p.nombre))}</span><span class="pn">${esc(p.nombre)}</span><span class="pb">${p.capitan ? '<span class="tag gold">Capitán</span>' : ''}${p.delegado ? '<span class="tag ok">Delegado</span>' : ''}${p.refuerzo ? '<span class="tag" title="Refuerzo agregado tras la fase de grupos">Refuerzo</span>' : ''}${k ? `<span class="pg">⚽ ${k}</span>` : ''}</span></div>`; }).join('')}</div>` : '<div class="empty">Este equipo aún no tiene plantel cargado.</div>'}<p class="note">Solo se muestran nombres. RUT, correo y teléfono quedan fuera de la página pública.</p></section>
      <section class="card"><h2>Goleadores del equipo</h2>${gl.length ? `<ul class="champs">${gl.map(s => `<li><span>${esc(s.jugador)}</span><b>${s.goles}</b></li>`).join('')}</ul>` : '<div class="empty">Sin goles todavía.</div>'}</section></div></div>`;
  }

  function vPartido(id) {
    const m = S.matches.find(x => x.id === +id); if (!m) return '<p>No encontramos ese partido.</p>';
    return `<a class="back" href="#fixture">← Partidos</a>${boardCard(m, true)}`;
  }

  /* ---------- modo mesa ---------- */
  let pend = null;
  const MR = {
    marcador: m => boardCard(m, false, 'Marcador en vivo').replace(/<\/div><\/section>$/, '<p class="vtag">Así lo está viendo el público. Se actualiza apenas confirmas cada evento.</p></div></section>'),
    cronometro: m => tmCard(m),
    registro: m => pnl('Registrar evento', `<div class="row2"><div class="field"><label for="min">Minuto</label><input id="min" type="number" min="0" max="90" value="${m.minuto || 0}" ${TM.auto ? 'readonly' : ''}><label class="note" style="display:flex;gap:6px;align-items:center;margin-top:4px"><input type="checkbox" id="minauto" ${TM.auto ? 'checked' : ''} style="width:auto"> Automático (cronómetro)</label></div><div class="field"><label for="qteam">Equipo</label><select id="qteam"><option>${esc(m.local)}</option><option>${esc(m.visita)}</option></select></div></div>
      <div class="field" style="margin-top:10px"><label for="qplayer">Jugador</label><select id="qplayer"></select></div>
      <div class="bigbtns"><button class="btn" data-q="gol" type="button">⚽ Gol</button><button class="btn" data-q="autogol" type="button">Autogol</button><button class="btn" data-q="amarilla" type="button">🟨 Amarilla</button><button class="btn" data-q="roja" type="button">🟥 Roja</button></div>`, '<span class="tag live">En vivo</span>'),
    voz: m => pnl('Por voz o texto', `<div class="field"><textarea id="voz" rows="2" aria-label="Mensaje de la mesa" placeholder="Ej: Gol de Blackout, marcó Pedro Valenzuela"></textarea></div>
      <div class="tb"><button class="btn live" id="mic" type="button">🎤 Hablar</button><button class="btn pri" id="interp" type="button">Interpretar</button></div>
      <p class="note" id="micnote">Di por ejemplo «gol de Blackout, marcó Pedro Valenzuela». Te pedirá confirmar antes de publicar.</p>
      <div id="confirm"></div><hr style="border:0;border-top:1px solid var(--line);margin:14px 0"><button class="btn endbtn" type="button">Finalizar partido</button>`)
  };
  function vMesa() {
    const m = S.matches.filter(x => E.isLive(x))[0];
    if (!m) {
      const all = can('encuentros') && S.mesaAll, day = S.mesaDay || todayISO();
      const list = S.matches.filter(x => !E.isPlayed(x) && !E.isLive(x) && (all || x.fecha === day)).sort(byTime);
      return `<section class="card" style="max-width:720px"><h2>Modo mesa</h2><p style="margin-top:4px">${all ? 'Todos los partidos pendientes.' : `${day === todayISO() ? 'Partidos de hoy,' : 'Partidos del'} <b>${fdate(day)}</b>.`} Toca «Iniciar» en el que vas a arbitrar.</p>
        ${list.length ? list.map(x => `<div class="mstart"><div class="ms-t">${lg(x.local, 'l')}<b>${esc(x.local)}</b></div><div class="ms-m"><span class="ms-h">${hora(x) ? hora(x) + ' h' : 'vs'}</span><small>Grupo ${x.grupo}${all && x.fecha ? ' · ' + fdate(x.fecha) : ''}</small></div><div class="ms-t r"><b>${esc(x.visita)}</b>${lg(x.visita, 'l')}</div><button class="btn pri" data-start="${x.id}" type="button">▶ Iniciar</button></div>`).join('') : `<div class="empty">No hay partidos programados para ${all ? 'iniciar' : 'hoy'}.${can('encuentros') ? '' : ' Si hay un cambio de última hora, avisa a la organización.'}</div>`}
        ${can('encuentros') ? `<div class="tb" style="margin-top:12px"><label class="note" for="mday">Otro día:</label><input id="mday" type="date" value="${day}" style="width:auto"><button class="btn" id="mall" type="button">${all ? 'Ver solo el día elegido' : 'Ver todos los pendientes'}</button></div>` : ''}</section>`;
    }
    return blocksView('mesa', m, MR);
  }

  function showConfirm() {
    const m = S.matches.find(E.isLive); const box = $('#confirm'); if (!box) return;
    if (!pend) { box.innerHTML = ''; return; }
    const teams = [m.local, m.visita];
    const tipos = [['gol', 'Gol'], ['autogol', 'Autogol'], ['amarilla', 'Tarjeta amarilla'], ['roja', 'Tarjeta roja']];
    const opts = (arr, sel, ph) => `<option value="">${ph}</option>` + arr.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
    const roster = () => (S.players[pend.equipo || m.local] || []).map(p => p.nombre);
    box.innerHTML = `<div class="confirm"><b>${pend.dudas.length ? 'Faltan datos: ' + pend.dudas.join(', ') : '¿Está bien interpretado?'}</b>
      <div class="field" style="margin-top:8px"><label for="ctipo">Evento</label><select id="ctipo"><option value="">Elegir</option>${tipos.map(([k, n]) => `<option value="${k}" ${pend.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label for="cteam">Equipo</label><select id="cteam">${opts(teams, pend.equipo, 'Elegir')}</select></div>
      <div class="field"><label for="cjug">Jugador</label><select id="cjug">${opts(roster(), pend.jugador, 'Sin identificar')}</select></div>
      <div class="row"><button class="btn pri" id="cok" type="button">Confirmar y publicar</button><button class="btn" id="ccancel" type="button">Descartar</button></div></div>`;
    $('#cteam').onchange = e => { pend.equipo = e.target.value || null; pend.jugador = null; pend.dudas = pend.dudas.filter(d => d !== 'equipo'); showConfirm(); };
    $('#cok').onclick = () => {
      pend.tipo = $('#ctipo').value; pend.equipo = $('#cteam').value; pend.jugador = $('#cjug').value || null;
      if (!pend.tipo || !pend.equipo) { toast('Elige el evento y el equipo.'); return; }
      pushEvent(m, pend); pend = null; render();
    };
    $('#ccancel').onclick = () => { pend = null; showConfirm(); };
  }
  function pushEvent(m, e) { m.minuto = +($('#min') ? $('#min').value : m.minuto) || m.minuto || 0; m.eventos.push({ min: m.minuto, tipo: e.tipo, equipo: e.equipo, jugador: e.jugador }); toast('Publicado en el marcador en vivo.'); }

  function bindMesa() {
    document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => { const m = S.matches.find(x => x.id === +b.dataset.start); m.estado = 'en_vivo'; m.minuto = 0; m.eventos = []; TM.id = null; render(); });
    const md = $('#mday'); if (md) md.onchange = () => { S.mesaDay = md.value || null; S.mesaAll = false; render(); };
    const ma2 = $('#mall'); if (ma2) ma2.onclick = () => { S.mesaAll = !S.mesaAll; render(); };
    bindBlocks('mesa');
    const m = S.matches.find(E.isLive); if (!m) return;
    bindTimer();
    const interp = () => { const t = $('#voz').value.trim(); if (!t) return; pend = E.parseMesa(t, m, S.players); showConfirm(); };
    if ($('#interp')) $('#interp').onclick = interp;
    if ($('#mic')) $('#mic').onclick = () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition, note = $('#micnote');
      if (!SR) { note.textContent = 'Este navegador no tiene reconocimiento de voz. Usa Chrome en el celular o escribe el mensaje.'; return; }
      const rec = new SR(); rec.lang = 'es-CL'; rec.interimResults = false; rec.maxAlternatives = 1;
      $('#mic').textContent = '🎤 Escuchando…';
      rec.onresult = e => { $('#voz').value = e.results[0][0].transcript; interp(); };
      rec.onerror = e => { note.textContent = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'No hay permiso para usar el micrófono. Permítelo en el navegador, o escribe el mensaje.' : 'No se pudo escuchar (' + e.error + '). Intenta otra vez o escribe el mensaje.'; };
      rec.onend = () => { const mb = $('#mic'); if (mb) mb.textContent = '🎤 Hablar'; };
      try { rec.start(); } catch (err) { note.textContent = 'No se pudo iniciar el micrófono.'; }
    };
    if ($('#qteam')) {
      const fillP = () => { $('#qplayer').innerHTML = '<option value="">Sin identificar</option>' + (S.players[$('#qteam').value] || []).map(p => `<option>${esc(p.nombre)}</option>`).join(''); };
      $('#qteam').onchange = fillP; fillP();
      document.querySelectorAll('[data-q]').forEach(bt => bt.onclick = () => { pushEvent(m, { tipo: bt.dataset.q, equipo: $('#qteam').value, jugador: $('#qplayer').value || null }); render(); });
    }
    document.querySelectorAll('.endbtn').forEach(eb => eb.onclick = () => {
      if (!eb.dataset.arm) { const t0 = eb.textContent; eb.dataset.arm = '1'; eb.textContent = '¿Seguro? Toca otra vez para finalizar'; setTimeout(() => { if (eb.isConnected) { delete eb.dataset.arm; eb.textContent = t0; } }, 4000); return; }
      const [a, b] = E.goalsOf(m); m.gl = a; m.gv = b; m.estado = 'finalizado'; m.fin = Date.now(); TM.running = false; TM.id = null; m.fase = null; toast('Partido finalizado: la tabla y los goleadores ya se actualizaron.'); render();
    });
    showConfirm();
  }

  function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3200); }

  /* ---------- acceso por correo ---------- */
  let step = null;
  const PERM_TXT = { owner: 'Todo: modo mesa, planillas y flyers, editar el calendario, ajustar la apariencia y gestionar accesos.', org: 'Modo mesa, planillas y flyers, editar el calendario y ajustar la apariencia.', mesa: 'Registrar goles y tarjetas en el modo mesa.' };
  function vAcceso(need) {
    if (S.user) {
      const r = roleOf(S.user), nick = S.registry[S.user];
      return `<section class="card" style="max-width:560px"><h2>Tu cuenta</h2><p><b>${esc(S.user)}</b></p>
        <p>Rol: <span class="tag ${ROLE_NAMES[r] ? 'ok' : ''}">${ROLE_NAMES[r] || 'Participante'}</span></p>
        ${r ? `<p class="note">${PERM_TXT[r]}</p>` : '<p class="note">Puedes jugar en El Oráculo. Si necesitas funciones de mesa u organización, pídele al dueño que asigne un rol a este correo.</p>'}
        ${nick ? `<p>Apodo en El Oráculo: <b>${esc(nick)}</b></p>` : ''}
        ${need ? '<p><b>Tu rol no permite entrar a esa sección.</b></p>' : ''}
        <button class="btn" id="logout" type="button">Cerrar sesión</button></section>`;
    }
    if (!step) return `<section class="card" style="max-width:560px"><h2>Ingresar</h2><p>${need ? 'Esta sección es solo para la organización. ' : ''}Ingresa con tu correo para jugar en El Oráculo o usar las herramientas de la organización.</p>
      <div class="field"><label for="mail">Correo</label><input id="mail" type="email" autocomplete="email" placeholder="nombre@usm.cl"></div><button class="btn pri" id="sendcode" type="button">Enviar código</button>
      <p class="note" style="margin-top:12px">Solo pueden ingresar correos de la USM (terminan en usm.cl). Te enviamos un código de 6 dígitos; revisa también la carpeta de spam.</p></section>`;
    return `<section class="card" style="max-width:560px"><h2>Revisa tu correo</h2><p>Enviamos un código de 6 dígitos a <b>${esc(step)}</b>.</p>
      <div class="field"><label for="code">Código</label><input id="code" inputmode="numeric" maxlength="6" autocomplete="one-time-code"></div>
      <div class="tb"><button class="btn pri" id="verify" type="button">Entrar</button><button class="btn" id="back2" type="button">Cambiar correo</button></div><p class="note">El código vence en 10 minutos. Si no llega, revisa spam o pide otro.</p></section>`;
  }
  const ERRS = {"dominio_no_permitido": "Solo se permiten correos de la USM (usm.cl).", "espera_un_minuto": "Espera un minuto antes de pedir otro código.", "limite_diario": "Se alcanzó el límite diario de códigos. Intenta mañana.", "codigo_incorrecto": "Código incorrecto.", "codigo_vencido": "El código venció. Pide uno nuevo.", "demasiados_intentos": "Demasiados intentos. Pide un código nuevo.", "correo_invalido": "Escribe un correo válido.", "red": "Sin conexión con el servidor. Intenta de nuevo."};
  const errMsg = e => ERRS[e] || 'Algo salió mal. Intenta de nuevo.';
  function bindAcceso() {
    const lo = $('#logout'); if (lo) lo.onclick = () => { api({ action: 'salir' }); rawSet('tok', null); rawSet('who', null); location.reload(); };
    const sc = $('#sendcode'); if (sc) { const go = () => { const v = $('#mail').value.trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { toast('Escribe un correo válido.'); return; } sc.disabled = true; api({ action: 'pedir_codigo', email: v }).then(r => { sc.disabled = false; if (!r.ok) { toast(errMsg(r.error)); return; } step = v; render(); toast('Código enviado. Si no lo ves, revisa Spam o Correo no deseado.'); }); }; sc.onclick = go; $('#mail').onkeydown = e => { if (e.key === 'Enter') go(); }; }
    const vf = $('#verify'); if (vf) {
      const go = () => { vf.disabled = true; api({ action: 'verificar_codigo', email: step, codigo: $('#code').value.trim() }).then(async r => { vf.disabled = false; if (!r.ok) { toast(errMsg(r.error)); return; } TOK.v = r.token; rawSet('tok', r.token); step = null; await pull(); S.user = SRV.email; S.role = SRV.rol; applyPron(); hydrate(); await loadRoles(); if (route() === 'acceso') location.hash = '#inicio'; render(); toast('Sesión iniciada.'); }); };
      vf.onclick = go; $('#code').onkeydown = e => { if (e.key === 'Enter') go(); }; $('#back2').onclick = () => { step = null; render(); };
    }
  }

  /* ---------- accesos (solo dueño) ---------- */
  function vAccesos() {
    return `<section class="card"><h2>Accesos del equipo</h2>${S.accessLoaded ? '' : accessKick() + '<p class="note">Cargando accesos…</p>'}<p class="note" style="margin-top:0">Quien aparezca aquí con su correo puede usar las herramientas según su rol. El dueño es quien administra esta lista.</p>
      <div class="scroll"><table><thead><tr><th class="l">Correo</th><th class="l">Rol</th><th></th></tr></thead><tbody>${S.access.map((a, i) => `<tr><td class="l">${esc(a.email)}</td><td class="l">${a.rol === 'owner' ? '<span class="tag">Dueño</span>' : `<select data-role="${i}" aria-label="Rol de ${esc(a.email)}"><option value="org" ${a.rol === 'org' ? 'selected' : ''}>Organización</option><option value="mesa" ${a.rol === 'mesa' ? 'selected' : ''}>Mesa</option></select>`}</td><td>${a.rol === 'owner' ? '' : `<button class="btn" data-del="${i}" type="button">Quitar</button>`}</td></tr>`).join('')}</tbody></table></div>
      ${ENV === 'test' && S.role === 'owner' ? `<h3 style="margin-top:16px">Publicar en el sitio oficial</h3><p class="note" style="margin-top:0">Copia al sitio oficial todo lo configurado aquí (partidos, equipos, sorteo, apariencia). No copia inscripciones privadas ni pronósticos.</p><div class="tb"><button class="btn pri" id="promo" type="button">Pasar cambios al sitio oficial</button><button class="btn" id="rtest" type="button">Borrar datos de prueba</button></div>` : ''}
      <h3 style="margin-top:16px">Agregar colaborador</h3><div class="row2"><div class="field"><label for="newmail">Correo</label><input id="newmail" type="email"></div><div class="field"><label for="newrole">Rol</label><select id="newrole"><option value="mesa">Mesa: lleva el partido y registra goles</option><option value="org">Organización: además imprime, edita encuentros y crea flyers</option></select></div><button class="btn pri" id="addacc" type="button">Agregar</button></div>
      <p class="note" style="margin-top:12px">La lista vive en la hoja de Google y solo el dueño puede cambiarla. Solo correos de la USM pueden iniciar sesión.</p></section>`;
  }
  async function loadRoles() { if (S.role !== 'owner') { S.access = []; S.accessLoaded = false; return; } const r = await api({ action: 'roles_leer' }); if (r.ok) { S.access = r.roles; S.accessLoaded = true; } return r.ok; }
  function accessKick() { if (S.accessTry) return ''; S.accessTry = 1; loadRoles().then(() => { S.accessTry = 0; render(); }); return ''; }
  let RSAVE = Promise.resolve();
  function saveRoles(msg) { if (!S.accessLoaded) { toast('Aún se están cargando los accesos. Espera un momento e inténtalo de nuevo.'); loadRoles().then(render); return; } toast(msg); render(); const snap = JSON.stringify(S.access); RSAVE = RSAVE.then(() => api({ action: 'roles_guardar', roles: JSON.parse(snap) })).then(r => { if (!r.ok) { toast('No se pudo guardar los accesos. Revisa tu conexión e inténtalo de nuevo.'); loadRoles().then(render); } }); }
  function bindAccesos() {
    const pr = $('#promo'); if (pr) pr.onclick = async () => { if (!confirm('¿Pasar los datos de este entorno de pruebas al sitio oficial? Reemplaza lo que haya allí.')) return; pr.disabled = true; const r = await api({ action: 'promover' }); pr.disabled = false; toast(r.ok ? 'Listo: ' + r.n + ' elementos pasaron al sitio oficial.' : 'No se pudo: ' + (r.error || 'error')); };
    const rt = $('#rtest'); if (rt) rt.onclick = async () => { if (!confirm('¿Borrar todos los datos de prueba? El sitio oficial no se toca.')) return; const r = await api({ action: 'reset_test' }); toast(r.ok ? 'Datos de prueba borrados.' : 'No se pudo borrar.'); if (r.ok) setTimeout(() => location.reload(), 800); };
    document.querySelectorAll('[data-role]').forEach(s => s.onchange = () => { S.access[+s.dataset.role].rol = s.value; saveRoles('Rol actualizado.'); });
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { S.access.splice(+b.dataset.del, 1); saveRoles('Colaborador quitado.'); });
    $('#addacc').onclick = () => { const e = $('#newmail').value.trim().toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { toast('Escribe un correo válido.'); return; } if (S.access.some(a => a.email === e)) { toast('Ese correo ya tiene un rol.'); return; } S.access.push({ email: e, rol: $('#newrole').value }); saveRoles('Colaborador agregado.'); };
  }

  /* ---------- encuentros (organización) ---------- */
  S.cal = null; S.calsel = null;
  function calRange() { if (!HIST) return null; const ms = S.matches.filter(x => x.fecha).map(x => x.fecha.slice(0, 7)).sort(); return ms.length ? [ms[0], ms[ms.length - 1]] : null; }
  function calMonth() {
    const rg = calRange(); if (S.cal) return rg ? (S.cal < rg[0] ? rg[0] : S.cal > rg[1] ? rg[1] : S.cal) : S.cal;
    const m = S.matches.find(E.isLive) || S.matches.filter(x => x.fecha && !E.isPlayed(x)).sort((a, b) => a.fecha.localeCompare(b.fecha))[0] || S.matches.filter(x => x.fecha).sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
    return (m ? m.fecha : new Date().toISOString().slice(0, 10)).slice(0, 7);
  }
  function editRow(m, teams) {
    const locked = E.isPlayed(m) || E.isLive(m);
    return `<div class="evrow ${S.calsel && m.fecha === S.calsel ? 'sel' : ''}" data-row="${m.id}"><div class="eh">${lg(m.local, 's')}${esc(m.local)} <span class="note">vs</span> ${lg(m.visita, 's')}${esc(m.visita)}<small>Grupo ${m.grupo}${locked ? ' · ' + (E.isPlayed(m) ? 'finalizado' : 'en juego') : m.estado === 'por reprogramar' ? ' · por reprogramar' : ''}</small></div>
      <div class="ef"><div class="field" style="margin:0"><label for="d${m.id}">Fecha</label><input id="d${m.id}" type="date" value="${m.fecha || ''}" ${locked ? 'disabled' : ''} style="width:auto"></div>
      <div class="field" style="margin:0"><label for="b${m.id}">Bloque</label><select id="b${m.id}" ${locked ? 'disabled' : ''} style="width:auto"><option value="">—</option>${Object.keys(D.bloques).map(b => `<option value="${b}" ${m.bloque === b ? 'selected' : ''}>${b} (${D.bloques[b]})</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><label for="a${m.id}">Árbitro</label><select id="a${m.id}" ${locked ? 'disabled' : ''} style="width:auto"><option value="">—</option>${teams.map(t => `<option ${m.arbitro === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      ${m.fecha && !locked ? `<label class="ldchk" style="align-self:end"><input type="checkbox" id="k${m.id}"> Ambos equipos de acuerdo</label>` : ''}
      ${locked ? '' : `<button class="btn pri" data-save="${m.id}" type="button">Guardar</button>`}</div>${m.hist && m.hist.length ? `<div class="note">Reprogramado ${m.hist.length} vez/veces · antes: ${fdate(m.hist[m.hist.length - 1].de)}</div>` : ''}</div>`;
  }
  const pad2 = n => String(n).padStart(2, '0');
  const isoOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const todayISO = () => isoOf(new Date());
  const addDays = (ds, n) => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d); };
  const mondayOf = ds => { const d = new Date(ds + 'T12:00:00'); return addDays(ds, -((d.getDay() + 6) % 7)); };
  function weekDefault() {
    const dated = S.matches.filter(m => m.fecha), t = todayISO(), w = mondayOf(t);
    if (dated.some(m => mondayOf(m.fecha) === w)) return w;
    const lv = S.matches.find(E.isLive); if (lv && lv.fecha) return mondayOf(lv.fecha);
    const up = dated.filter(m => !E.isPlayed(m)).sort((a, b) => a.fecha.localeCompare(b.fecha)), nx = up.find(m => m.fecha >= t) || up[0];
    if (nx) return mondayOf(nx.fecha);
    const last = dated.slice().sort((a, b) => b.fecha.localeCompare(a.fecha))[0]; return last ? mondayOf(last.fecha) : w;
  }
  const byTime = (a, b) => (a.fecha + (hora(a) || '')).localeCompare(b.fecha + (hora(b) || ''));
  const wkLabel = w => { const a = new Date(w + 'T12:00:00'), b = new Date(addDays(w, 6) + 'T12:00:00'); return `Semana del ${a.getDate()} ${MESES[a.getMonth()]} al ${b.getDate()} ${MESES[b.getMonth()]}`; };
  const dayGroups = (list, fn) => { const g = {}; list.forEach(m => (g[m.fecha] = g[m.fecha] || []).push(m)); return Object.keys(g).sort().map(ds => `<div class="wkday"><h4>${fdate(ds)}</h4>${g[ds].map(fn).join('')}</div>`).join(''); };
  function vCalendario() {
    const ed = can('encuentros'); if (!ed) S.cmode = 'cal'; if (ed && S.cmode === 'sorteo') return vSorteo(); if (ed && S.cmode === 'prog') return vProg();
    const teams = Object.keys(D.teams).sort(), rg = calRange(), ym = calMonth(), [Y, Mo] = ym.split('-').map(Number), start = (new Date(Y, Mo - 1, 1).getDay() + 6) % 7, nd = new Date(Y, Mo, 0).getDate(), todayS = todayISO();
    const rows = Math.ceil((start + nd) / 7), cells = []; for (let i = 0; i < rows * 7; i++) { const dn = i - start + 1; cells.push({ dn, inM: dn >= 1 && dn <= nd }); }
    const pend = S.matches.filter(m => !m.fecha), inM = S.matches.filter(m => m.fecha && m.fecha.slice(0, 7) === ym).sort(byTime), seen = [...new Set(inM.map(m => m.fecha))];
    let sel = S.calsel; if (sel !== 'pend' && !(sel && sel.slice(0, 7) === ym)) sel = seen.includes(todayS) ? todayS : (seen.find(f => f >= todayS) || seen[seen.length - 1] || `${ym}-01`); S.calsel = sel;
    const day = c => {
      if (!c.inM) return '<div class="day out"></div>';
      const ds = `${ym}-${pad2(c.dn)}`, evs = S.matches.filter(m => m.fecha === ds).sort(byTime);
      return `<div class="day ${sel === ds ? 'sel' : ''} ${ds === todayS ? 'today' : ''}" data-day="${ds}" tabindex="0" role="button" aria-label="${c.dn} de ${MESES_L[Mo - 1]}${evs.length ? ', ' + evs.length + ' partidos' : ''}"><span class="dn">${c.dn}</span><div class="evl">${evs.map(m => `<button class="ev g${m.grupo} ${E.isLive(m) ? 'lv' : ''} ${E.isPlayed(m) ? 'pd' : ''}" type="button" data-ev="${m.id}" title="${esc(m.local)} vs ${esc(m.visita)}">${lg(m.local, 'xs')}${lg(m.visita, 'xs')}<span class="hr">${E.isPlayed(m) ? E.goalsOf(m).join(' - ') : (hora(m) || '')}</span></button>`).join('')}</div><div class="ddots">${evs.map(m => `<i class="g${m.grupo}"></i>`).join('')}</div></div>`;
    };
    const dk = m => { const [a, b] = E.goalsOf(m), live = E.isLive(m), done = E.isPlayed(m), hr = hora(m), st = live ? liveTxt(m) : done ? 'Final' : m.estado === 'por reprogramar' ? 'Por reprogramar' : (m.bloque ? 'Bloque ' + m.bloque : 'Por definir');
      return `<a class="dk g${m.grupo} ${live ? 'lv' : ''} ${done ? 'pd' : ''}" href="#partido-${m.id}"><div class="dkh"><b>${hr || '—'}</b><span>${ph(m)} · ${st}</span></div><div class="dkr">${lg(m.local, 's')}<span>${esc(m.local)}</span><i>${live || done ? (a ?? 0) : ''}</i></div><div class="dkr">${lg(m.visita, 's')}<span>${esc(m.visita)}</span><i>${live || done ? (b ?? 0) : ''}</i></div>${m.arbitro ? `<small class="dka">Árbitro: ${esc(m.arbitro)}</small>` : ''}</a>`; };
    const row = m => ed ? editRow(m, teams) : dk(m);
    const list = sel === 'pend' ? pend : S.matches.filter(m => m.fecha === sel).sort(byTime);
    const title = sel === 'pend' ? 'Por reprogramar' : fdate(sel), cnt = list.length ? `${list.length} ${sel === 'pend' ? 'pendiente' : 'partido'}${list.length === 1 ? '' : 's'}${sel === 'pend' ? '' : ''}` : '';
    return `${ed ? modeBar() : ''}<div class="enc2" id="enc2"><section class="panel c34" data-span="9"><h3 class="vh">Calendario</h3><div class="cal-h2"><div class="cmt"><button type="button" data-cal="-1" aria-label="Mes anterior" ${rg && ym <= rg[0] ? 'disabled style="opacity:.3;cursor:default"' : ''}>◀</button><h3>${MESES_L[Mo - 1]} ${Y}</h3><button type="button" data-cal="1" aria-label="Mes siguiente" ${rg && ym >= rg[1] ? 'disabled style="opacity:.3;cursor:default"' : ''}>▶</button></div>
      <div class="cleg"><span><i style="background:var(--bar)"></i>Grupo A</span><span><i style="background:var(--accent)"></i>Grupo B</span><span><i style="background:var(--gold)"></i>Eliminatoria</span><span><i style="background:var(--live)"></i>En vivo</span>${pend.length ? `<button type="button" class="pchip ${sel === 'pend' ? 'on' : ''}" data-pend="1">Por reprogramar (${pend.length})</button>` : ''}</div></div>
      <div class="dcal" style="grid-template-rows:auto repeat(${rows},minmax(0,1fr))">${['LUN', 'MAR', 'MIE', 'JUE', 'VIE', 'SAB', 'DOM'].map(d => `<div class="wd">${d}</div>`).join('')}${cells.map(day).join('')}</div></section>
      <section class="panel c14" data-span="3"><h3 class="vh">Detalle del día</h3><div class="panel-h"><span>${title}</span>${cnt ? `<small class="pcnt">${cnt}</small>` : ''}</div><div class="body dkl">
      ${ed ? '<p class="note" style="margin:4px 0 6px">Puedes cambiar fecha, bloque y árbitro. Lo que guardes lo ve todo el mundo.</p>' : ''}
      ${list.length ? list.map(row).join('') : `<div class="empty">No hay partidos ${sel === 'pend' ? 'por reprogramar' : 'ese día'}.</div>`}</div></section></div>`;
  }
  const fitEnc = () => { const e = $('.bgrid[data-page="calendario"]'); if (!e) return; const bl = e.querySelector('.blk'); e.classList.toggle('hasbar', !!(bl && bl.querySelector('.cmode') && !bl.querySelector('.dcal'))); if (window.innerWidth <= 1000) { e.style.height = ''; return; } const t = e.getBoundingClientRect().top + window.scrollY; e.style.height = Math.max(430, window.innerHeight - t - 16) + 'px'; };
  const fitCal = () => { if (window.innerWidth <= 1000) return; document.querySelectorAll('.dcal .day:not(.out)').forEach(c => { const l = c.querySelector('.evl'); if (!l) return; const ps = [...l.querySelectorAll('.ev')]; ps.forEach(p => p.style.display = ''); const o = c.querySelector('.more'); if (o) o.remove(); if (!ps.length) return; const ph = ps[0].offsetHeight || 22, avail = c.clientHeight - l.offsetTop - 3, fit = Math.floor((avail + 3) / (ph + 3)); if (fit >= ps.length) return; const k = Math.max(1, fit); if (k >= ps.length) return; ps.slice(k).forEach(p => p.style.display = 'none'); const m = document.createElement('span'); m.className = 'more'; m.textContent = '+' + (ps.length - k) + ' más'; c.appendChild(m); }); };
  const fitDk = () => { const l = $('.dkl'); if (!l) return; l.classList.remove('tight'); if (window.innerWidth > 1000 && l.scrollHeight > l.clientHeight + 1) l.classList.add('tight'); };
  const fitAll = () => { fitEnc(); fitCal(); fitDk(); };
  window.addEventListener('resize', () => { clearTimeout(window._fe); window._fe = setTimeout(fitAll, 120); });
  function bindCalendario() {
    document.querySelectorAll('[data-cm]').forEach(b => b.onclick = () => { S.cmode = b.dataset.cm; render(); });
    if (can('encuentros') && S.cmode === 'sorteo') { bindSorteo(); return; }
    if (can('encuentros') && S.cmode === 'prog') { bindProg(); return; }
    document.querySelectorAll('[data-cal]').forEach(b => b.onclick = () => { const [Y, M] = calMonth().split('-').map(Number), d = new Date(Y, M - 1 + +b.dataset.cal, 1); S.cal = d.getFullYear() + '-' + pad2(d.getMonth() + 1); S.calsel = null; render(); });
    document.querySelectorAll('[data-pend]').forEach(b => b.onclick = () => { S.calsel = 'pend'; render(); });
    document.querySelectorAll('.dcal .day[data-day]').forEach(c => { c.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); S.calsel = c.dataset.day; render(); } }; });
    document.querySelectorAll('.dcal .day[data-day]').forEach(b => b.onclick = e => { if (e.target.closest('[data-ev]')) return; S.calsel = b.dataset.day; render(); });
    document.querySelectorAll('[data-ev]').forEach(b => b.onclick = () => { const m = S.matches.find(x => x.id === +b.dataset.ev); S.calsel = m.fecha; S.cwk = mondayOf(m.fecha); render(); });
    fitAll();
    document.querySelectorAll('[data-save]').forEach(b => b.onclick = () => {
      if (!can('encuentros')) return;
      const m = S.matches.find(x => x.id === +b.dataset.save), id = m.id;
      const f = $('#d' + id).value || null, old = m.fecha, nb = $('#b' + id).value || null; let aviso = '';
      if (old && f !== old) {
        const k = $('#k' + id); if (!k || !k.checked) { toast('Para mover un partido ya programado, marca que ambos equipos están de acuerdo.'); return; }
        const dd = diffDays(old, todayISO()); if (dd >= 0 && dd < S.prog.aviso) aviso = ` Ojo: faltan ${dd} día(s) y las bases piden avisar con ${S.prog.aviso}; decidan capitanes y delegados.`;
        (m.hist = m.hist || []).push({ de: old, a: f, cuando: todayISO() });
      }
      if (f && nb) { const o = S.matches.filter(x => x !== m && x.fecha === f && x.bloque === nb).length; if (o >= S.prog.canchas) aviso += ' Ese bloque ya está ocupado.'; }
      if (f && S.matches.some(x => x !== m && x.fecha === f && [x.local, x.visita].some(t => t === m.local || t === m.visita))) aviso += ' Uno de los equipos ya juega ese día.';
      m.fecha = f; m.bloque = nb; m.arbitro = $('#a' + id).value || null;
      m.estado = f ? 'programado' : 'por reprogramar'; persistSched();
      if (f) { S.cal = f.slice(0, 7); S.calsel = f; S.cwk = mondayOf(f); }
      toast((f ? 'Encuentro actualizado.' : 'Sin fecha: quedó como pendiente de reprogramación.') + aviso); render();
    });
  }
  S.cwk = null;

  /* ---------- sorteo de grupos y programación inicial (organización) ---------- */
  S.cmode = 'cal'; S.mesaDay = null; S.mesaAll = false;
  const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  const GN = i => 'AB'[i];
  const diffDays = (a, b) => Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 864e5);
  const SD0 = () => ({ seeds: [], assign: {}, log: [], caps: null });
  S.sort = store.get('sorteo', null) || SD0();
  const saveSort = () => store.set('sorteo', S.sort);
  const allTeams = () => Object.keys(D.teams).sort();
  const capsOf = () => { const n = allTeams().length; if (S.sort.caps && S.sort.caps.length === 2 && S.sort.caps[0] + S.sort.caps[1] === n) return S.sort.caps; return [Math.floor(n / 2), Math.ceil(n / 2)]; };
  function drawNext() {
    const st = S.sort, left = allTeams().filter(t => !(t in st.assign)); if (!left.length) return null;
    const caps = capsOf(), cnt = [0, 0]; Object.values(st.assign).forEach(g => cnt[g]++);
    const seedsLeft = left.filter(t => st.seeds.includes(t)), pool = seedsLeft.length ? seedsLeft : left, t = pool[rnd(pool.length)];
    const ok = [0, 1].filter(i => caps[i] - cnt[i] > 0); let cand;
    if (!ok.length) cand = [cnt[0] <= cnt[1] ? 0 : 1];
    else if (seedsLeft.length) { const sc = [0, 0]; Object.entries(st.assign).forEach(([tm, g]) => { if (st.seeds.includes(tm)) sc[g]++; }); const mn = Math.min(...ok.map(i => sc[i])); cand = ok.filter(i => sc[i] === mn); }
    else { const mx = Math.max(...ok.map(i => caps[i] - cnt[i])); cand = ok.filter(i => caps[i] - cnt[i] === mx); }
    const g = cand[rnd(cand.length)]; st.assign[t] = g; st.log.push({ t, g, seed: seedsLeft.length > 0 }); saveSort(); return { t, g };
  }
  function applyGroups() {
    Object.entries(S.sort.assign).forEach(([t, g]) => { if (D.teams[t] !== undefined) D.teams[t] = GN(g); const x = S.extra.find(e => e.name === t); if (x) x.grupo = GN(g); });
    saveExtra(); store.set('groupsApplied', Object.fromEntries(Object.entries(S.sort.assign).map(([t, g]) => [t, GN(g)])));
  }
  function vSorteo() {
    const teams = allTeams(), st = S.sort, caps = capsOf(), cnt = [0, 0]; Object.values(st.assign).forEach(g => cnt[g]++);
    const left = teams.filter(t => !(t in st.assign)), done = !left.length, last = st.log[st.log.length - 1];
    const stage = last ? `<div class="tb-res">${lg(last.t, 'xl')}<div><div class="tb-t">${esc(last.t)}</div><div class="tb-g">Grupo ${GN(last.g)}${last.seed ? ' · cabeza de serie' : ''}</div></div></div>` : '<div class="tb-res idle"><div class="tb-t">Listo para sortear</div><div class="tb-g">Marca las cabezas de serie y saca la primera bola</div></div>';
    const col = i => `<div class="gcol"><h4>Grupo ${GN(i)} <span class="note">${cnt[i]}/${caps[i]}</span></h4>${teams.filter(t => st.assign[t] === i).map(t => `<div class="gt">${lg(t, 's')}<span>${esc(t)}${st.seeds.includes(t) ? ' <small class="tag">Cabeza</small>' : ''}</span><select data-mvt="${esc(t)}" aria-label="Mover ${esc(t)}"><option value="0" ${i === 0 ? 'selected' : ''}>A</option><option value="1" ${i === 1 ? 'selected' : ''}>B</option><option value="x">Sacar</option></select></div>`).join('') || '<div class="empty" style="padding:8px">Vacío</div>'}</div>`;
    return `<div>${modeBar()}
      <section class="card" data-span="5"><div class="sec-h"><h2>Equipos y cabezas de serie</h2></div><p class="note" style="margin-top:0">Marca como cabezas de serie a los finalistas del torneo pasado. Se reparten primero, uno por grupo; el resto sale de la tómbola.</p>
        <div class="scroll"><table class="ft"><thead><tr><th class="l">Equipo</th><th>Cabeza</th><th>Actual</th></tr></thead><tbody>${teams.map(t => `<tr><td class="l">${lg(t, 's')} <b>${esc(t)}</b></td><td><input type="checkbox" data-seed="${esc(t)}" ${st.seeds.includes(t) ? 'checked' : ''} ${t in st.assign ? 'disabled' : ''} aria-label="Cabeza de serie: ${esc(t)}"></td><td>${esc(D.teams[t])}</td></tr>`).join('')}</tbody></table></div>
        <div class="ldr" style="margin-top:12px"><span>Cupos del Grupo A</span><input type="number" id="capA" min="1" max="${teams.length - 1}" value="${caps[0]}" style="width:70px" ${st.log.length ? 'disabled' : ''}></div><p class="note">Grupo B: ${caps[1]} cupos (${teams.length} equipos en total). Con 9 equipos quedan 4 y 5, como ahora.</p></section>
      <section class="card tombola" data-span="7"><div class="sec-h"><h2>Tómbola</h2><span class="tag">${done ? 'Sorteo completo' : left.length + ' por sortear'}</span></div>
        <div class="tb-stage" id="tbstage" aria-live="polite">${stage}</div>
        <div class="tb-pot" aria-label="Equipos que aún no salen">${left.map(t => `<span class="tb-ball ${st.seeds.includes(t) ? 'seed' : ''}">${esc(t)}</span>`).join('') || '<span class="note">No quedan equipos en la tómbola.</span>'}</div>
        <div class="tb"><button class="btn pri big" id="tbdraw" type="button" ${done ? 'disabled' : ''}>🎱 Sacar siguiente equipo</button><button class="btn" id="tball" type="button" ${done ? 'disabled' : ''}>Sorteo completo automático</button><button class="btn" id="tbundo" type="button" ${st.log.length ? '' : 'disabled'}>Deshacer último</button><button class="btn" id="tbreset" type="button" ${st.log.length ? '' : 'disabled'}>Reiniciar</button></div>
        <p class="note">Usa el generador aleatorio seguro del navegador. Para hacerlo frente a los capitanes, proyecta esta pantalla y saca una bola a la vez.</p>
        ${st.log.length ? `<ol class="tb-log">${st.log.map(x => `<li><b>${esc(x.t)}</b> → Grupo ${GN(x.g)}${x.seed ? ' <small class="tag">Cabeza de serie</small>' : ''}</li>`).join('')}</ol>` : ''}</section>
      <section class="card" data-span="12"><div class="sec-h"><h2>Grupos resultantes</h2></div><div class="gcols">${col(0)}${col(1)}</div>
        ${S.matches.some(m => E.isPlayed(m) || E.isLive(m)) ? '<p class="warnline">⚠ Ya hay partidos jugados con los grupos actuales. Si cambias los grupos, esos resultados quedarán inconsistentes.</p>' : ''}
        ${left.length ? `<p class="note">Sin grupo todavía: ${left.map(esc).join(', ')}</p>` : ''}
        <div class="tb"><button class="btn pri" id="tbapply" type="button" ${done ? '' : 'disabled'}>Aplicar estos grupos al campeonato</button></div>
        <p class="note">Puedes mover equipos a mano con el selector de cada uno. Al aplicar, las tablas y los equipos pasan a los nuevos grupos. Los partidos que ya estaban programados siguen con los grupos anteriores hasta que generes la programación inicial en el siguiente paso${S.demo ? '. Estás viendo datos de ejemplo: nada de esto se guarda hasta que pases a los datos reales' : ''}.</p></section></div>`;
  }
  function bindSorteo() {
    const st = S.sort, again = () => { saveSort(); render(); };
    document.querySelectorAll('[data-seed]').forEach(c => c.onchange = () => { const t = c.dataset.seed; st.seeds = st.seeds.filter(x => x !== t); if (c.checked) st.seeds.push(t); again(); });
    const ca = $('#capA'); if (ca) ca.onchange = () => { const n = allTeams().length, a = Math.max(1, Math.min(n - 1, +ca.value || 1)); st.caps = [a, n - a]; again(); };
    const anim = cb => { const pool = allTeams().filter(t => !(t in st.assign)), box = $('#tbstage'); if (noMotion() || !box || pool.length < 2) { cb(); return; } let k = 0; ['tbdraw', 'tball'].forEach(i => { const b = $('#' + i); if (b) b.disabled = true; }); const iv = setInterval(() => { box.innerHTML = `<div class="tb-res idle spin"><div class="tb-t">${esc(pool[k++ % pool.length])}</div></div>`; if (k > 14) { clearInterval(iv); cb(); } }, 80); };
    $('#tbdraw').onclick = () => anim(() => { drawNext(); render(); });
    $('#tball').onclick = () => { while (drawNext()); render(); };
    $('#tbundo').onclick = () => { const l = st.log.pop(); if (l) delete st.assign[l.t]; again(); };
    $('#tbreset').onclick = () => { st.assign = {}; st.log = []; again(); };
    document.querySelectorAll('[data-mvt]').forEach(s => s.onchange = () => { const t = s.dataset.mvt; if (s.value === 'x') delete st.assign[t]; else st.assign[t] = +s.value; st.log = st.log.filter(x => x.t !== t); again(); });
    $('#tbapply').onclick = () => { applyGroups(); toast('Grupos aplicados. Sigue con la programación inicial.'); S.cmode = 'prog'; render(); };
  }

  /* --- instrucciones en lenguaje natural --- */
  const nz = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const WD = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 }, WDN = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const MONRE = '(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)', MONI = m => ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'].indexOf(m === 'setiembre' ? 'septiembre' : m) + 1;
  function dateRanges(t, yr) {
    const out = [], iso = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`; let rest = t;
    const take = (re, f) => { rest = rest.replace(re, (...a) => { const r = f(a); if (r) out.push(r); return ' '; }); };
    take(new RegExp(`del (\\d{1,2})(?: de ${MONRE})? al (\\d{1,2}) de ${MONRE}`, 'g'), a => { const m2 = MONI(a[4]), m1 = a[2] ? MONI(a[2]) : m2; return { a: iso(yr, m1, +a[1]), b: iso(yr, m2, +a[3]) }; });
    take(new RegExp(`entre el (\\d{1,2})(?: de ${MONRE})? y el (\\d{1,2}) de ${MONRE}`, 'g'), a => { const m2 = MONI(a[4]), m1 = a[2] ? MONI(a[2]) : m2; return { a: iso(yr, m1, +a[1]), b: iso(yr, m2, +a[3]) }; });
    take(/(\d{4})-(\d{2})-(\d{2})/g, a => ({ a: a[0], b: a[0] }));
    take(new RegExp(`(\\d{1,2}) de ${MONRE}`, 'g'), a => { const d = iso(yr, MONI(a[2]), +a[1]); return { a: d, b: d }; });
    take(/(\d{1,2})\/(\d{1,2})/g, a => { const d = iso(yr, +a[2], +a[1]); return { a: d, b: d }; });
    return out;
  }
  function teamsIn(sentence) {
    const s = nz(sentence), words = E.norm(sentence).split(' ');
    return allTeams().filter(t => { const toks = E.norm(t).split(' ').map(x => x.replace(/^\d+/, '')).filter(x => x.length >= 4); return toks.length ? toks.every(k => words.some(w => w === k || (w.length >= 6 && (k.startsWith(w) || w.startsWith(k))))) : s.includes(nz(t)); });
  }
  function parseInstr(text, yr) {
    const C = { glob: { blocked: [] }, team: {}, ok: [], bad: [] };
    const tc = t => C.team[t] = C.team[t] || { noWd: [], onlyWd: null, noDates: [], min: null, max: null, onlyB: null, noB: [] };
    String(text || '').split(/[\n;]+|\.(?=\s|$)/).map(x => x.trim()).filter(Boolean).forEach(raw => {
      const t = nz(raw), T = teamsIn(raw), W = Object.keys(WD).filter(k => new RegExp('\\b' + k + 's?\\b').test(t)).map(k => WD[k]), D2 = dateRanges(t, yr), fd = r => fdate(r.a) + (r.b !== r.a ? ' al ' + fdate(r.b) : ''), nm = T.join(' y ');
      let hit = false, m;
      if ((m = t.match(/maximo (\d+) partidos? por dia/))) { C.glob.maxDia = +m[1]; C.ok.push(`Máximo ${m[1]} partido(s) por equipo en un mismo día`); hit = true; }
      if ((m = t.match(/descanso (?:minimo )?de (\d+) dias?/))) { C.glob.rest = +m[1]; C.ok.push(`Descanso mínimo de ${m[1]} día(s) entre partidos de un equipo`); hit = true; }
      if ((m = t.match(/(\d+) partidos? por semana/))) { C.glob.maxSem = +m[1]; C.ok.push(`Máximo ${m[1]} partido(s) por equipo por semana`); hit = true; }
      if (!hit && !T.length && D2.length && /(empezar|comenzar|iniciar|inicio|partir)/.test(t)) { C.glob.start = D2[0].a; C.ok.push('Comenzar el ' + fdate(D2[0].a)); hit = true; }
      else if (!hit && !T.length && D2.length && /(terminar|finalizar|a mas tardar|antes del|fin de la fase)/.test(t)) { C.glob.end = D2[D2.length - 1].b; C.ok.push('Terminar a más tardar el ' + fdate(D2[D2.length - 1].b)); hit = true; }
      else if (!hit && !T.length && D2.length) { D2.forEach(r => C.glob.blocked.push(r)); C.ok.push('Sin partidos: ' + D2.map(fd).join(', ')); hit = true; }
      if (!hit && T.length) {
        const only = /(solo|unicamente|solamente)/.test(t), neg = /\bno\b|evitar|sin poder/.test(t), B = (t.match(/\b(\d{2}-\d{2})\b/) || [])[1];
        T.forEach(x => {
          const c = tc(x);
          if (B && D.bloques[B]) { if (only) { c.onlyB = B; C.ok.push(`${x}: solo en el bloque ${B}`); hit = true; } else if (neg) { c.noB.push(B); C.ok.push(`${x}: no en el bloque ${B}`); hit = true; } }
          else if (W.length && only && !neg) { c.onlyWd = W; C.ok.push(`${x}: solo juega ${W.map(w => WDN[w]).join(', ')}`); hit = true; }
          else if (W.length && neg) { c.noWd = c.noWd.concat(W); C.ok.push(`${x}: no puede jugar ${W.map(w => WDN[w]).join(', ')}`); hit = true; }
          else if (D2.length && /(no antes|desde el|a partir del|despues del)/.test(t) && !/no despues/.test(t)) { c.min = D2[0].a; C.ok.push(`${x}: no antes del ${fdate(D2[0].a)}`); hit = true; }
          else if (D2.length && /(no despues|hasta el|antes del)/.test(t)) { c.max = D2[D2.length - 1].b; C.ok.push(`${x}: no después del ${fdate(D2[D2.length - 1].b)}`); hit = true; }
          else if (D2.length && neg) { D2.forEach(r => c.noDates.push(r)); C.ok.push(`${x}: no disponible ${D2.map(fd).join(', ')}`); hit = true; }
        });
      }
      if (!hit) C.bad.push(raw);
    });
    return C;
  }

  /* --- programación inicial --- */
  const PROG0 = () => ({ start: null, dias: [1, 2, 3, 4], bloques: Object.keys(D.bloques), canchas: 1, maxDia: 1, maxSem: 2, rest: 2, arb: true, aviso: 3, instr: '' });
  S.prog = Object.assign(PROG0(), store.get('prog', {})); S.progOut = null;
  const savProg = () => store.set('prog', S.prog);
  const nextMonday = () => { const t = todayISO(); return addDays(t, ((8 - new Date(t + 'T12:00:00').getDay()) % 7) || 7); };
  function genSched(P, C) {
    const keep = S.matches.filter(m => E.isPlayed(m) || E.isLive(m)), warn = [], G = C.glob, yrStart = G.start || P.start || nextMonday();
    const maxDia = G.maxDia ?? P.maxDia, maxSem = G.maxSem ?? P.maxSem, rest = G.rest ?? P.rest, end = G.end || addDays(yrStart, 240);
    const pairs = [];
    ['A', 'B'].forEach((g, gi) => {
      const T = allTeams().filter(t => D.teams[t] === g); if (T.length < 2) { warn.push(`El Grupo ${g} tiene ${T.length} equipo(s): no hay partidos que armar.`); return; }
      const arr = T.slice(); if (arr.length % 2) arr.push(null); const n = arr.length;
      for (let r = 0; r < n - 1; r++) { for (let i = 0; i < n / 2; i++) { const a = arr[i], b = arr[n - 1 - i]; if (a && b) { const f = (r + i) % 2; pairs.push({ g, gi, r, a: f ? b : a, b: f ? a : b }); } } arr.splice(1, 0, arr.pop()); }
    });
    const have = new Set(keep.map(m => [m.local, m.visita].sort().join('|')));
    let rem = pairs.filter(p => !have.has([p.a, p.b].sort().join('|'))).sort((x, y) => x.r - y.r || x.gi - y.gi);
    const bl = P.bloques.slice().sort((a, b) => (D.bloques[a] || '').localeCompare(D.bloques[b] || '')), occ = {}, last = {}, perDay = {}, perWeek = {}, cnt = {};
    keep.forEach(m => { if (m.fecha && m.bloque) occ[m.fecha + '|' + m.bloque] = (occ[m.fecha + '|' + m.bloque] || 0) + 1; [m.local, m.visita].forEach(t => { if (m.fecha) { (last[t] = last[t] || []).push(m.fecha); perDay[t + m.fecha] = (perDay[t + m.fecha] || 0) + 1; const w = mondayOf(m.fecha); perWeek[t + w] = (perWeek[t + w] || 0) + 1; } cnt[t] = (cnt[t] || 0) + 1; }); });
    const inR = (d, rs) => rs.some(r => d >= r.a && d <= r.b), out = [];
    const ok = (p, d, wd, b) => [p.a, p.b].every(t => {
      if ((perDay[t + d] || 0) >= maxDia) return false; if (last[t] && last[t].some(x => Math.abs(diffDays(d, x)) < rest)) return false; if ((perWeek[t + mondayOf(d)] || 0) >= maxSem) return false;
      const c = C.team[t]; if (c) { if (c.noWd.includes(wd)) return false; if (c.onlyWd && !c.onlyWd.includes(wd)) return false; if (inR(d, c.noDates)) return false; if (c.min && d < c.min) return false; if (c.max && d > c.max) return false; if (c.onlyB && b !== c.onlyB) return false; if (c.noB.includes(b)) return false; }
      return true;
    });
    for (let d = yrStart; d <= end && rem.length; d = addDays(d, 1)) {
      const wd = new Date(d + 'T12:00:00').getDay(); if (!P.dias.includes(wd) || inR(d, G.blocked)) continue;
      for (const b of bl) { for (let c = 0; c < P.canchas - (occ[d + '|' + b] || 0) && rem.length; c++) {
        const cand = rem.filter(p => ok(p, d, wd, b)); if (!cand.length) break;
        cand.sort((x, y) => (x.r * 1000 + ((cnt[x.a] || 0) + (cnt[x.b] || 0)) * 10) - (y.r * 1000 + ((cnt[y.a] || 0) + (cnt[y.b] || 0)) * 10));
        const p = cand[0]; rem = rem.filter(x => x !== p);
        out.push({ grupo: p.g, local: p.a, visita: p.b, bloque: b, fecha: d, estado: 'programado', gl: null, gv: null, eventos: [], arbitro: null });
        [p.a, p.b].forEach(t => { (last[t] = last[t] || []).push(d); perDay[t + d] = (perDay[t + d] || 0) + 1; const w = mondayOf(d); perWeek[t + w] = (perWeek[t + w] || 0) + 1; cnt[t] = (cnt[t] || 0) + 1; });
      } }
    }
    if (rem.length) warn.push(`${rem.length} partido(s) no cupieron antes del ${fdate(end)} con estas reglas (quedan «por programar»). Prueba con más días, más bloques o menos restricciones.`);
    rem.forEach(p => out.push({ grupo: p.g, local: p.a, visita: p.b, bloque: null, fecha: null, estado: 'por programar', gl: null, gv: null, eventos: [], arbitro: null }));
    if (P.arb) {
      const rc = {}; keep.forEach(m => { if (m.arbitro) rc[m.arbitro] = (rc[m.arbitro] || 0) + 1; });
      const play = {}; keep.concat(out).forEach(m => { if (m.fecha) { (play[m.fecha] = play[m.fecha] || new Set()).add(m.local).add(m.visita); } });
      out.filter(m => m.fecha).sort((a, b) => (a.fecha + a.bloque).localeCompare(b.fecha + b.bloque)).forEach(m => {
        const wd = new Date(m.fecha + 'T12:00:00').getDay(), free = t => { const k = C.team[t]; return !k || !((k.noWd.includes(wd)) || (k.onlyWd && !k.onlyWd.includes(wd)) || inR(m.fecha, k.noDates) || (k.min && m.fecha < k.min) || (k.max && m.fecha > k.max)); };
        let c = allTeams().filter(t => t !== m.local && t !== m.visita && !play[m.fecha].has(t) && free(t)); if (!c.length) c = allTeams().filter(t => t !== m.local && t !== m.visita && free(t)); if (!c.length) c = allTeams().filter(t => t !== m.local && t !== m.visita);
        c.sort((x, y) => (rc[x] || 0) - (rc[y] || 0) || hash(x + m.fecha) - hash(y + m.fecha)); m.arbitro = c[0]; rc[c[0]] = (rc[c[0]] || 0) + 1;
      });
    }
    return { out, warn, keep };
  }
  function checkSched() {
    const L = [], ms = S.matches, canchas = S.prog.canchas;
    const byD = {}; ms.filter(m => m.fecha).forEach(m => (byD[m.fecha] = byD[m.fecha] || []).push(m));
    Object.keys(byD).sort().forEach(d => {
      const tc = {}; byD[d].forEach(m => [m.local, m.visita].forEach(t => (tc[t] = tc[t] || []).push(m)));
      Object.entries(tc).forEach(([t, a]) => { if (a.length > 1) L.push(`${fdate(d)}: ${t} juega ${a.length} partidos el mismo día.`); });
      const sl = {}; byD[d].forEach(m => (sl[m.bloque] = sl[m.bloque] || []).push(m));
      Object.entries(sl).forEach(([b, a]) => { if (a.length > canchas) L.push(`${fdate(d)} bloque ${b}: ${a.length} partidos en ${canchas} cancha(s).`); a.forEach(m => { if (m.arbitro && [m.local, m.visita].includes(m.arbitro)) L.push(`${fdate(d)}: ${m.arbitro} es árbitro de su propio partido.`); if (m.arbitro && a.some(o => o !== m && [o.local, o.visita].includes(m.arbitro))) L.push(`${fdate(d)} bloque ${b}: ${m.arbitro} arbitra y juega a la vez.`); }); });
    });
    ['A', 'B'].forEach(g => { const T = allTeams().filter(t => D.teams[t] === g), seen = {}; ms.filter(m => D.teams[m.local] === g && D.teams[m.visita] === g).forEach(m => { const k = [m.local, m.visita].sort().join('|'); seen[k] = (seen[k] || 0) + 1; });
      Object.entries(seen).forEach(([k, n]) => { if (n > 1) L.push(`Grupo ${g}: ${k.replace('|', ' vs ')} está repetido ${n} veces.`); });
      for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) if (!seen[[T[i], T[j]].sort().join('|')]) L.push(`Grupo ${g}: falta ${T[i]} vs ${T[j]}.`);
      ms.filter(m => m.grupo === g && (D.teams[m.local] !== g || D.teams[m.visita] !== g)).forEach(m => L.push(`Grupo ${g}: ${m.local} vs ${m.visita} incluye un equipo que ya no es de este grupo.`)); });
    const nod = ms.filter(m => !m.fecha).length; if (nod) L.push(`${nod} partido(s) sin fecha.`);
    return L;
  }
  const persistSched = () => { store.set('sched', S.matches); syncCerrados(); };
  function vProg() {
    const P = S.prog, C = parseInstr(P.instr, +(P.start || nextMonday()).slice(0, 4)), O = S.progOut, chk = checkSched();
    const num = (id, lab, v, mn, mx) => `<label class="ldr" for="${id}"><span>${lab}</span><input id="${id}" type="number" min="${mn}" max="${mx}" value="${v}" style="width:80px"></label>`;
    const prev = O ? (() => {
      const sc = O.out.filter(m => m.fecha), cntT = {}; O.out.forEach(m => [m.local, m.visita].forEach(t => (cntT[t] = cntT[t] || { n: 0, a: 0 }).n++)); O.out.forEach(m => { if (m.arbitro) (cntT[m.arbitro] = cntT[m.arbitro] || { n: 0, a: 0 }).a++; });
      const first = sc[0] && sc.map(m => m.fecha).sort()[0], lastD = sc.length && sc.map(m => m.fecha).sort().pop();
      return `<section class="card" data-span="12"><div class="sec-h"><h2>Versión cero de la programación</h2><span class="tag">${O.out.length} partidos</span></div>
        <p>${sc.length ? `Del <b>${fdate(first)}</b> al <b>${fdate(lastD)}</b>, ${sc.length} partido(s) con fecha y bloque.` : 'No se pudo ubicar ningún partido.'} ${O.keep.length ? `Se conservan ${O.keep.length} partido(s) ya jugados o en juego.` : ''}</p>
        ${O.warn.map(w => `<p class="warnline">⚠ ${esc(w)}</p>`).join('')}
        <div class="scroll" style="max-height:420px"><table class="ft"><thead><tr><th>Fecha</th><th>Hora</th><th>Gr.</th><th class="l">Partido</th><th class="l">Árbitro</th></tr></thead><tbody>${O.out.slice().sort((a, b) => ((a.fecha || '9') + (a.bloque || '')).localeCompare((b.fecha || '9') + (b.bloque || ''))).map(m => `<tr><td>${m.fecha ? fdate(m.fecha) : 'Por programar'}</td><td>${m.bloque ? D.bloques[m.bloque] + ' h' : '—'}</td><td>${m.grupo}</td><td class="l">${esc(m.local)} vs ${esc(m.visita)}</td><td class="l">${esc(m.arbitro || '—')}</td></tr>`).join('')}</tbody></table></div>
        <div class="scroll"><table class="ft sm"><thead><tr><th class="l">Equipo</th><th>Partidos</th><th>Arbitrajes</th></tr></thead><tbody>${Object.keys(cntT).sort().map(t => `<tr><td class="l">${esc(t)}</td><td>${cntT[t].n}</td><td>${cntT[t].a}</td></tr>`).join('')}</tbody></table></div>
        <div class="tb"><button class="btn pri" id="pgapply" type="button" ${O.out.length ? '' : 'disabled'}>Aplicar como programación</button><button class="btn" id="pgdrop" type="button">Descartar</button></div>
        <p class="note">Al aplicar se reemplazan los partidos que aún no se jugaron (los pronósticos hechos sobre ellos se pierden). Después puedes ajustar cada partido en la vista Calendario; ahí las reprogramaciones piden que ambos equipos estén de acuerdo.${S.demo ? ' Estás viendo datos de ejemplo: no se guarda hasta que pases a los datos reales.' : ''}</p></section>`;
    })() : '';
    return `<div>${modeBar()}
      <section class="card" data-span="6"><div class="sec-h"><h2>Parámetros</h2></div>
        <label class="ldr" for="pgstart"><span>Primer día de partidos</span><input id="pgstart" type="date" value="${P.start || nextMonday()}" style="width:auto"></label>
        <div class="ldr"><span>Días de juego</span></div><div class="chk">${[1, 2, 3, 4, 5, 6].map(d => `<label><input type="checkbox" data-pd="${d}" ${P.dias.includes(d) ? 'checked' : ''}> ${WDN[d].slice(0, 3)}</label>`).join('')}</div>
        <div class="ldr"><span>Bloques</span></div><div class="chk">${Object.keys(D.bloques).map(b => `<label><input type="checkbox" data-pb="${b}" ${P.bloques.includes(b) ? 'checked' : ''}> ${b} (${D.bloques[b]} h)</label>`).join('')}</div>
        ${num('pgcan', 'Canchas disponibles a la vez', P.canchas, 1, 4)}${num('pgmd', 'Máx. partidos por equipo al día', P.maxDia, 1, 3)}${num('pgms', 'Máx. partidos por equipo por semana', P.maxSem, 1, 7)}${num('pgrest', 'Descanso mínimo entre partidos (días)', P.rest, 0, 14)}${num('pgav', 'Aviso mínimo para reprogramar (días, según bases)', P.aviso, 0, 14)}
        <label class="ldchk" style="margin-top:10px"><input type="checkbox" id="pgarb" ${P.arb ? 'checked' : ''}> Asignar árbitro (un equipo que no juegue ese día, repartido parejo)</label></section>
      <section class="card" data-span="6"><div class="sec-h"><h2>Instrucciones específicas</h2></div><p class="note" style="margin-top:0">Escríbelas con tus palabras, una por línea. Pisan a los parámetros de al lado.</p>
        <textarea id="pginstr" rows="7" aria-label="Instrucciones para la programación" placeholder="Ej:&#10;Sin partidos del 11 al 15 de mayo&#10;Blackout no puede jugar los lunes&#10;DC Milan solo juega jueves&#10;Bokaseka no antes del 18 de mayo&#10;Comenzar el 20 de abril&#10;Máximo 1 partido por semana">${esc(P.instr)}</textarea>
        <div class="understood" id="pgund">${C.ok.length ? `<b>Entendí:</b><ul>${C.ok.map(x => `<li>✔ ${esc(x)}</li>`).join('')}</ul>` : '<p class="note">Aquí verás lo que entendí de tus instrucciones.</p>'}${C.bad.length ? `<b>No entendí:</b><ul>${C.bad.map(x => `<li>? ${esc(x)}</li>`).join('')}</ul><p class="note">Prueba con frases como «X no puede jugar los lunes», «X solo juega jueves», «sin partidos del 1 al 5 de mayo», «X no antes del 10 de mayo».</p>` : ''}</div>
        <div class="tb"><button class="btn" id="pgrev" type="button">Revisar lo que entendí</button><button class="btn pri big" id="pggen" type="button">⚙ Generar versión cero</button></div></section>
      ${prev}
      <section class="card" data-span="12"><div class="sec-h"><h2>Revisión de la programación actual</h2><span class="tag ${chk.length ? 'warn' : 'ok'}">${chk.length ? chk.length + ' aviso(s)' : 'Todo en orden'}</span></div>${chk.length ? `<ul class="chklist">${chk.map(x => `<li>⚠ ${esc(x)}</li>`).join('')}</ul>` : '<p>No hay choques de horario, repeticiones ni partidos faltantes.</p>'}</section></div>`;
  }
  function bindProg() {
    const P = S.prog;
    const num = (id, k) => { const e = $('#' + id); e.onchange = () => { P[k] = +e.value; savProg(); }; };
    num('pgcan', 'canchas'); num('pgmd', 'maxDia'); num('pgms', 'maxSem'); num('pgrest', 'rest'); num('pgav', 'aviso');
    $('#pgstart').onchange = e => { P.start = e.target.value || null; savProg(); };
    document.querySelectorAll('[data-pd]').forEach(c => c.onchange = () => { const d = +c.dataset.pd; P.dias = P.dias.filter(x => x !== d); if (c.checked) P.dias.push(d); savProg(); });
    document.querySelectorAll('[data-pb]').forEach(c => c.onchange = () => { const b = c.dataset.pb; P.bloques = P.bloques.filter(x => x !== b); if (c.checked) P.bloques.push(b); savProg(); });
    $('#pgarb').onchange = e => { P.arb = e.target.checked; savProg(); };
    $('#pginstr').oninput = e => { P.instr = e.target.value; savProg(); };
    $('#pgrev').onclick = () => { P.instr = $('#pginstr').value; savProg(); const sc = scrollY; render(); scrollTo(0, sc); };
    $('#pggen').onclick = () => {
      P.instr = $('#pginstr').value; savProg(); if (!P.dias.length || !P.bloques.length) { toast('Elige al menos un día y un bloque.'); return; }
      S.progOut = genSched(P, parseInstr(P.instr, +(P.start || nextMonday()).slice(0, 4))); render(); const x = $('#pgapply'); if (x) x.scrollIntoView({ block: 'center' });
    };
    const ap = $('#pgapply'); if (ap) ap.onclick = () => { const O = S.progOut; let id = Math.max(0, ...S.matches.map(m => m.id)); S.matches = O.keep.concat(O.out.map(m => ({ ...m, id: ++id }))); persistSched(); S.progOut = null; S.cmode = 'cal'; const f = O.out.filter(m => m.fecha).map(m => m.fecha).sort()[0]; if (f) { S.cal = f.slice(0, 7); S.cwk = mondayOf(f); } toast('Programación aplicada. Ahora puedes pulirla en el calendario.'); render(); };
    const dr = $('#pgdrop'); if (dr) dr.onclick = () => { S.progOut = null; render(); };
  }
  const modeBar = () => `<section class="card cmode" data-span="12"><h3 class="vh">Herramientas de organización</h3><div class="seg2" role="group" aria-label="Herramientas de organización">${[['cal', '📅 Calendario'], ['sorteo', '🎱 Sorteo de grupos'], ['prog', '⚙ Programación inicial']].map(([k, n]) => `<button type="button" class="btn" data-cm="${k}" aria-pressed="${S.cmode === k}">${n}</button>`).join('')}</div></section>`;

  /* ---------- Oráculo (pronósticos) ---------- */
  const DEMO_ORACULO = ['Pitia', 'Hermes', 'Atenea', 'Ares', 'Apolo'];
  const takenNick = n => { const k = E.norm(n); return Object.values(S.registry).some(x => E.norm(x) === k); };
  const myPron = () => S.pronAll[S.user] || {};
  function boardRows() {
    const played = S.matches.filter(E.isPlayed);
    const users = S.demo ? DEMO_ORACULO.map(n => ({ nombre: n, preds: Object.fromEntries(played.map(m => [m.id, [hash(n + m.id) % 4, (hash(m.id + n) >> 2) % 4]])) })) : [];
    Object.keys(S.registry).forEach(em => { if (S.pronAll[em]) users.push({ nombre: S.registry[em] + (em === S.user ? ' (tú)' : ''), preds: S.pronAll[em] }); });
    return E.leaderboard(S.matches, users);
  }
  function oraculoJugar() {
    if (!S.user) return `<p>Para participar ingresa con tu correo de la USM.</p><a class="btn pri" href="#acceso" style="text-decoration:none;display:inline-block">Ingresar</a>`;
    if (!isUsm(S.user)) return `<p>Tu correo (${esc(S.user)}) no es de la USM. Para jugar necesitas un correo que termine en usm.cl.</p>`;
    const nick = S.registry[S.user];
    if (!nick) return `<p>Elige tu apodo. <b>Queda fijo para siempre</b>, así tus puntos nunca se pierden por un error de tipeo.</p><div class="field"><label for="nick">Apodo (3 a 20 caracteres)</label><input id="nick" maxlength="20" autocomplete="off"></div><button class="btn pri" id="setnick" type="button">Fijar mi apodo</button>`;
    const open = S.matches.filter(m => !E.isPlayed(m) && !E.isLive(m) && m.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha)), mp = myPron();
    return `<p>Participas como <b>${esc(nick)}</b> <span class="tag ok">Apodo fijo</span></p>${open.length ? open.map(m => { const p = mp[m.id] || []; return `<div class="pi"><span class="mt">${esc(m.local)} vs ${esc(m.visita)}<br><small class="note">${fdate(m.fecha)}</small></span><label class="note" for="p-${m.id}-l">Local</label><input class="num" id="p-${m.id}-l" type="number" min="0" max="30" value="${p[0] ?? ''}"><label class="note" for="p-${m.id}-v">Visita</label><input class="num" id="p-${m.id}-v" type="number" min="0" max="30" value="${p[1] ?? ''}"></div>`; }).join('') + '<button class="btn pri" id="savep" type="button" style="margin-top:12px">Guardar mis pronósticos</button>' : '<div class="empty">No hay partidos abiertos para pronosticar.</div>'}`;
  }
  function vOraculo() {
    const rows = boardRows(), reg = S.user && isUsm(S.user) && S.registry[S.user];
    const prizes = [['Pitia del Olimpo', 'Quien más puntos sume en todo el campeonato.'], ['Mejor de la fase de grupos', 'Premio aparte para quien lidere al terminar los grupos.'], ['Ojo de águila', 'Más resultados exactos acertados.'], ['Golpe de suerte', 'Sorteo entre quienes pronostiquen todas las fechas.']];
    const rules = `<ol class="steps"><li>Ingresa con tu correo USM y elige tu apodo una sola vez.</li><li>Pon tu marcador para cada partido que aún no empieza. Los pronósticos se cierran cuando parte el partido.</li><li><b>Resultado exacto: 3 puntos.</b> Solo aciertas quién gana o el empate: 1 punto.</li><li>Desempata quien tenga más resultados exactos.</li></ol>`;
    const intro = `<p>Es el juego de pronósticos del campeonato. Antes de cada partido dices cuántos goles crees que hará cada equipo. Cuando termina, el Oráculo compara y reparte puntos automáticamente.</p>`;
    const prizeHtml = `<p class="note" style="margin-top:0">Propuestas para que la organización elija. Pueden ser desde algo simbólico hasta algo con auspicio.</p><div class="prizes">${prizes.map(p => `<div class="prize"><b>${p[0]}</b>${p[1]}</div>`).join('')}</div><p class="note">Ideas de premio: trofeo o mención en la página, entradas o consumos de algún auspiciador, merchandising del centro de alumnos.</p>`;
    const tabla = `<section class="card" data-span="${reg ? 5 : 5}"><div class="sec-h"><h2>Tabla del Oráculo</h2>${S.demo ? '<span class="tag">Ejemplo</span>' : ''}</div>${rows.length ? `<div class="scroll"><table class="ft"><thead><tr><th>#</th><th class="l">Participante</th><th>Pts</th><th>Exactos</th><th>PJ</th></tr></thead><tbody>${rows.map(x => `<tr${x.nombre.endsWith('(tú)') ? ' class="me"' : ''}><td>${x.pos}</td><td class="l"><b>${esc(x.nombre)}</b></td><td class="pts">${x.pts}</td><td>${x.exactos}</td><td>${x.jugados}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">La tabla aparecerá cuando haya partidos jugados y pronósticos.</div>'}</section>`;
    if (reg) return `<div>${oraHero()}
      <section class="card" data-span="7"><div class="sec-h"><h2>Tus pronósticos</h2></div>${oraculoJugar()}</section>${tabla}
      <section class="card" data-span="12"><div class="sec-h"><h2>Cómo te fue</h2></div><div class="phl">${oraHist()}</div></section>
      <section class="card" data-span="12"><details class="ora-rules"><summary>Reglas y premios del Oráculo</summary>${intro}${rules}<h3 style="margin-top:14px">Premios posibles <span class="tag">A definir</span></h3>${prizeHtml}</details><p class="note" style="margin-top:12px">Tus pronósticos quedan guardados en la hoja de Google, una cuenta por correo. Los de otras personas se ven recién cuando parte el partido.</p></section></div>`;
    return `<div><section class="card" data-span="7" style="border-left:6px solid var(--accent)"><div class="ora-h"><h2 style="margin:0">El Oráculo del Olimpo</h2><img src="${ZEUS.bust}" alt="Zeus"></div>${intro}${rules}</section>
      <section class="card" data-span="5"><div class="sec-h"><h2>Tus pronósticos</h2></div>${oraculoJugar()}<p class="note" style="margin-top:12px">Tus pronósticos quedan guardados en la hoja de Google, una cuenta por correo. Los de otras personas se ven recién cuando parte el partido.</p></section>
      <section class="card" data-span="7"><div class="sec-h"><h2>Premios posibles</h2><span class="tag">A definir</span></div>${prizeHtml}</section>${tabla}</div>`;
  }
  function bindOraculo() {
    const sn = $('#setnick'); if (sn) sn.onclick = () => {
      const n = $('#nick').value.trim().replace(/\s+/g, ' ');
      if (!/^[\p{L}\p{N}_ .-]{3,20}$/u.test(n)) { toast('Usa de 3 a 20 letras, números, espacios, punto o guion.'); return; }
      if (takenNick(n)) { toast('Ese apodo ya está en uso. Elige otro.'); return; }
      api({ action: 'pronosticar', partido: 'reg', apodo: n, l: 0, v: 0 }).then(r => { if (!r.ok) { toast(r.error === 'apodo_usado' ? 'Ese apodo ya está en uso. Elige otro.' : errMsg(r.error)); return; } SRV.pron.push({ apodo: r.apodo, partido: 'reg', l: 0, v: 0, mio: true }); applyPron(); toast('Apodo fijado: ' + r.apodo); render(); });
    };
    document.querySelectorAll('[data-rep]').forEach(x => x.onclick = () => showCel(+x.dataset.rep, 0, true));
    const b = $('#savep'); if (b) b.onclick = () => {
      const jobs = [];
      S.matches.filter(m => !E.isPlayed(m) && !E.isLive(m) && m.fecha).forEach(m => { const l = $('#p-' + m.id + '-l').value, v = $('#p-' + m.id + '-v').value; if (l !== '' && v !== '') jobs.push(api({ action: 'pronosticar', partido: m.id, apodo: S.registry[S.user], l: +l, v: +v }).then(r => ({ m, l: +l, v: +v, r }))); });
      b.disabled = true;
      Promise.all(jobs).then(res => { b.disabled = false; const bad = res.filter(x => !x.r.ok); res.filter(x => x.r.ok).forEach(x => { SRV.pron = SRV.pron.filter(p => !(p.mio && String(p.partido) === String(x.m.id))); SRV.pron.push({ apodo: S.registry[S.user], partido: x.m.id, l: x.l, v: x.v, mio: true }); }); applyPron(); toast(bad.length ? (bad[0].r.error === 'partido_cerrado' ? 'Un partido ya empezó y no se pudo guardar.' : errMsg(bad[0].r.error)) : 'Pronósticos guardados.'); render(); });
    };
  }

  /* ---------- Oráculo: panel personal y celebración de Zeus ---------- */
  S.seen = store.get('pronSeen', {});
  const finKey = m => m.fin ? 'z' + String(m.fin).padStart(15, '0') : (m.fecha || '') + ' ' + (m.bloque || '') + ' ' + String(m.id).padStart(4, '0');
  const TIER = s => s === 3 ? 'pleno' : s === 1 ? 'acierto' : 'fallo';
  const TIER_T = { pleno: '¡PLENO DEL OLIMPO!', acierto: '¡BUEN OJO!', fallo: 'SIN SUERTE ESTA VEZ' };
  const TIER_B = { pleno: '⚡ PLENO +3', acierto: '✔ ACIERTO +1', fallo: 'SIN PUNTOS' };
  const ZMSG = {
    pleno: ['¡Los dioses lo vieron venir! Clavaste el marcador exacto y el Olimpo entero te aplaude.', '¡Pleno! Ni mi rayo es tan certero como tu pronóstico. Tres puntos bien merecidos.', 'Marcador exacto. Ni Apolo, con todas sus profecías, lo habría dicho mejor. ¡Gloria para ti!', '¡Increíble, mortal! Acertaste hasta los goles. Hoy el Oráculo habla por tu boca.'],
    acierto: ['Bien visto: acertaste quién se llevaba el partido. Te faltó el marcador exacto para la gloria total.', 'Buen ojo, mortal. Sumas un punto y sigues en la carrera por el Olimpo.', 'Casi pleno: el ganador lo tenías claro. Afina los goles y la próxima será la tuya.'],
    fallo: ['Hoy el Olimpo no estuvo de tu lado. Hasta los dioses fallamos; el próximo pronóstico es tuyo.', 'No acertaste esta vez, pero los grandes oráculos se forjan en la derrota. ¡Sigue jugando!', 'El fútbol es caprichoso, hasta para mí. Levanta la cabeza: queda campeonato por delante.', 'Un tropiezo no hace al perdedor. Vuelve a pronosticar y recupera tu lugar en la tabla.']
  };
  function laurel(col) {
    let s = '';
    [-1, 1].forEach(side => { for (let i = 0; i < 9; i++) { const th = 8 + i * 17, r = i % 2 ? 90 : 84, a = th * Math.PI / 180, x = side * r * Math.sin(a), y = r * Math.cos(a), rot = Math.atan2(-Math.sin(a), side * Math.cos(a)) * 180 / Math.PI + (i % 2 ? 22 : -22) * side; s += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="12" ry="5.2" transform="rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${col}" opacity="${(.78 + (i % 3) * .08).toFixed(2)}"/>`; } });
    return `<svg class="zlaurel" viewBox="-108 -108 216 216" aria-hidden="true">${s}</svg>`;
  }
  const BOLT = '<svg class="zbolt" viewBox="0 0 40 80" aria-hidden="true"><polygon points="24,0 4,46 18,46 10,80 36,30 21,30" fill="#ffd54a" stroke="#b8860b" stroke-width="2" stroke-linejoin="round"/></svg>';
  function zeusScene(tier, mini) {
    const img = tier === 'pleno' ? ZEUS.full : ZEUS.bust, col = tier === 'fallo' ? '#8aa0bd' : tier === 'pleno' ? '#e5b94a' : '#d9a92f';
    return `<div class="zs ${tier} ${mini ? 'mini' : ''}">${laurel(col)}<div class="zdisk"><div class="zrays"></div>${tier === 'fallo' ? '<div class="zrain"></div>' : ''}<img class="zimg" src="${img}" alt="Zeus ${tier === 'pleno' ? 'celebrando' : tier === 'acierto' ? 'satisfecho' : 'tras la tormenta'}"></div>${tier === 'pleno' && !mini ? `<span class="zb l">${BOLT}</span><span class="zb r">${BOLT}</span>` : ''}</div>`;
  }
  let CEL = null;
  const noMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function confetti(cv, n, cols) {
    const ctx = cv.getContext('2d'), W = cv.width = innerWidth, H = cv.height = innerHeight, t0 = performance.now();
    const P = Array.from({ length: n }, () => ({ x: Math.random() * W, y: -Math.random() * H * .7 - 10, vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 4, w: 6 + Math.random() * 7, h: 4 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: cols[Math.floor(Math.random() * cols.length)] }));
    (function fr(t) {
      if (!cv.isConnected) return; const el = t - t0; ctx.clearRect(0, 0, W, H); ctx.globalAlpha = el > 4200 ? Math.max(0, 1 - (el - 4200) / 1000) : 1;
      P.forEach(p => { p.x += p.vx + Math.sin(p.y / 40) * .6; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore(); });
      if (el < 5300) requestAnimationFrame(fr); else cv.remove();
    })(t0);
  }
  function meRow() { const rows = boardRows(), me = rows.find(r => r.nombre.endsWith('(tú)')); return { me, n: rows.length }; }
  function showCel(id, rest, replay) {
    const m = S.matches.find(x => x.id === id), p = myPron()[id]; if (!m || !p) return;
    const sc = E.scorePred(p, m), tier = TIER(sc), [a, b] = E.goalsOf(m), { me, n } = meRow(), msg = ZMSG[tier][hash(String(id) + tier) % ZMSG[tier].length];
    const bk = document.createElement('div'); bk.className = 'celbk'; bk.setAttribute('role', 'dialog'); bk.setAttribute('aria-modal', 'true'); bk.setAttribute('aria-labelledby', 'celh');
    bk.innerHTML = `<div class="cel ${tier}"><div class="cel-top">${zeusScene(tier)}</div><h2 id="celh">${TIER_T[tier]}</h2><div class="cel-pts">${sc === 3 ? '+3 puntos' : sc === 1 ? '+1 punto' : '0 puntos'}</div>
      <div class="cel-m">${lg(m.local, 'l')}<b>${a} - ${b}</b>${lg(m.visita, 'l')}</div><div class="cel-n">${esc(m.local)} vs ${esc(m.visita)}</div>
      <div class="cel-p"><span>Tu pronóstico <b>${p[0]}-${p[1]}</b></span><span>Resultado <b>${a}-${b}</b></span></div>
      <p class="cel-z"><b>Zeus dice:</b> «${msg}»</p>${me ? `<p class="cel-t">Llevas <b>${me.pts}</b> punto${me.pts === 1 ? '' : 's'} · puesto <b>${me.pos}</b> de ${n}</p>` : ''}
      <div class="cel-b"><button class="btn pri" id="celok" type="button">${rest ? `Siguiente (${rest} más)` : 'Seguir'}</button>${route() === 'oraculo' ? '' : '<a class="btn" href="#oraculo" id="celgo">Ver mi tabla</a>'}</div></div>`;
    document.body.appendChild(bk); CEL = id;
    if (!noMotion() && tier !== 'fallo') { const cv = document.createElement('canvas'); cv.className = 'cfx'; bk.appendChild(cv); confetti(cv, tier === 'pleno' ? 190 : 70, tier === 'pleno' ? ['#e5b94a', '#ffd54a', '#1559d6', '#ffffff', '#d62839', '#12b5d6'] : ['#e5b94a', '#1559d6', '#ffffff']); }
    const close = () => { document.removeEventListener('keydown', key); bk.remove(); CEL = null; if (!replay) { (S.seen[S.user] = S.seen[S.user] || []).push(id); store.set('pronSeen', S.seen); setTimeout(celebrate, 250); } };
    const key = e => { if (e.key === 'Escape') close(); if (e.key === 'Tab') { const f = [...bk.querySelectorAll('button,a')], i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); } };
    document.addEventListener('keydown', key); $('#celok').onclick = close; const go = $('#celgo'); if (go) go.addEventListener('click', close); $('#celok').focus();
  }
  function celebrate() {
    if (CEL || !S.user || !isUsm(S.user) || ['mesa', 'planillas'].includes(route())) return;
    const mine = myPron(), seen = S.seen[S.user] || [];
    const q = S.matches.filter(m => E.isPlayed(m) && mine[m.id] && E.scorePred(mine[m.id], m) != null && !seen.includes(m.id)).sort((a, b) => finKey(a).localeCompare(finKey(b)));
    if (q.length) showCel(q[0].id, q.length - 1, false);
  }
  const oraHist = () => {
    const mine = myPron(), L = S.matches.filter(m => E.isPlayed(m) && mine[m.id] && E.scorePred(mine[m.id], m) != null).sort((a, b) => finKey(b).localeCompare(finKey(a)));
    if (!L.length) return '<div class="empty">Cuando termine un partido que pronosticaste, Zeus te contará cómo te fue.</div>';
    return L.map(m => { const s = E.scorePred(mine[m.id], m), t = TIER(s), [a, b] = E.goalsOf(m), p = mine[m.id]; return `<div class="ph ${t}"><div class="phm">${lg(m.local, 's')}<span>${esc(m.local)}</span><b class="phs">${a}-${b}</b><span>${esc(m.visita)}</span>${lg(m.visita, 's')}</div><div class="php">Tu pronóstico <b>${p[0]}-${p[1]}</b></div><span class="pbadge ${t}">${TIER_B[t]}</span><button class="ldz" type="button" data-rep="${m.id}" aria-label="Ver mensaje de Zeus de ${esc(m.local)} contra ${esc(m.visita)}">Ver a Zeus</button></div>`; }).join('');
  };
  function oraHero() {
    const { me, n } = meRow(), mine = myPron(), last = S.matches.filter(m => E.isPlayed(m) && mine[m.id] && E.scorePred(mine[m.id], m) != null).sort((a, b) => finKey(b).localeCompare(finKey(a)))[0];
    const tier = last ? TIER(E.scorePred(mine[last.id], last)) : 'acierto', nick = S.registry[S.user];
    const msg = !last ? 'Aún no hay resultados para tus pronósticos. Deja tus marcadores y yo los reviso apenas termine cada partido.' : tier === 'pleno' ? `Tu último golpe fue un pleno en ${last.local} vs ${last.visita}. ¡Sigue así!` : tier === 'acierto' ? `Acertaste al ganador de ${last.local} vs ${last.visita}. Ahora a por el marcador exacto.` : `${last.local} vs ${last.visita} no salió como pensabas. La próxima fecha es tu revancha.`;
    const ac = me && me.jugados ? Math.round(me.aciertos * 100 / me.jugados) + '%' : '—';
    return `<section class="card ora-hero" data-span="12"><div class="oh-z">${zeusScene(tier === 'fallo' ? 'acierto' : tier, true)}</div><div class="oh-tx"><div class="kick">El Oráculo del Olimpo</div><h2>¡Hola, ${esc(nick)}!</h2><p class="oh-msg"><b>Zeus:</b> «${esc(msg)}»</p>
      <div class="oh-st"><div><b>${me ? me.pts : 0}</b><span>Puntos</span></div><div><b>${me && me.jugados ? me.pos + '°' : '—'}</b><span>Puesto de ${n}</span></div><div><b>${me ? me.exactos : 0}</b><span>Plenos</span></div><div><b>${ac}</b><span>Acierto</span></div></div></div></section>`;
  }

  /* ---------- Difusión: planillas y flyers ---------- */
  const monday = f => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const weeksOf = () => [...new Set(S.matches.filter(m => m.fecha).map(m => monday(m.fecha)))].sort();
  const wlabel = w => { const a = new Date(w + 'T12:00:00'), b = new Date(a); b.setDate(a.getDate() + 6); return `${a.getDate()} ${MESES[a.getMonth()]} al ${b.getDate()} ${MESES[b.getMonth()]}`; };
  const weekMatches = w => S.matches.filter(m => m.fecha && monday(m.fecha) === w).sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.bloque || '').localeCompare(b.bloque || ''));
  function defaultWeek() { const ws = weeksOf(); return ws.find(w => weekMatches(w).some(m => !E.isPlayed(m))) || ws[ws.length - 1]; }
  S.wk = null; S.fday = null; S.sel = []; S.fk = 'partidos'; S.fpage = 0; S.fsc = true; S.cg = 'A'; S.hedit = false;
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const flong = f => { const d = new Date(f + 'T12:00:00'); return `${DIAS_L[d.getDay()]} ${String(d.getDate()).padStart(2, '0')} de ${MESES_L[d.getMonth()]}`.toUpperCase(); };
  const hora = m => (m.bloque && D.bloques[m.bloque]) || '';
  const PER = 4;
  const pagesOf = list => { const n = Math.max(1, Math.ceil(list.length / PER)), sz = Math.ceil(list.length / n) || 1; return Array.from({ length: n }, (_, i) => list.slice(i * sz, (i + 1) * sz)); };
  const flyerList = () => S.fk === 'resultados' ? weekMatches(S.wk).filter(E.isPlayed) : weekMatches(S.wk);
  const scorerLists = m => { const l = {}, v = {}; (m.eventos || []).forEach(e => { if (e.tipo === 'gol') { const t = e.equipo === m.local ? l : v, k = e.jugador || 'Sin identificar'; t[k] = (t[k] || 0) + 1; } else if (e.tipo === 'autogol') { const t = e.equipo === m.local ? v : l, k = (e.jugador || 'Sin identificar') + ' (a.g.)'; t[k] = (t[k] || 0) + 1; } }); return [Object.entries(l), Object.entries(v)]; };
  const dayList = () => { const l = [...new Set(weekMatches(S.wk).map(m => m.fecha))]; if (!l.includes(S.fday)) { const hoy = new Date().toLocaleDateString('sv'); S.fday = l.includes(hoy) ? hoy : (l[0] || null); } return l; };
  const FY0 = 780; /* inicio del contenido del flyer: deja libre arriba la zona que tapa Instagram (cuenta y barra de progreso) */
  const rowsOf = m => Math.min(4, Math.max(...scorerLists(m).map(x => x.length)));
  const rectH = m => rowsOf(m) ? rowsOf(m) * 44 + 46 : 72;
  const hRes = m => S.fsc ? 252 + rectH(m) + 24 : 270;
  function flyerPages() {
    const list = flyerList(); if (S.fk === 'partidos') return pagesOf(list); if (S.fk !== 'resultados') return [[]];
    const avail = 1920 - FY0 - 150, gap = 26, pages = []; let cur = [], used = 0;
    list.forEach(m => { const h = hRes(m); if (cur.length && used + h + gap > avail) { pages.push(cur); cur = []; used = 0; } cur.push(m); used += h + gap; });
    if (cur.length) pages.push(cur); return pages.length ? pages : [[]];
  }

  function vDifusion() {
    const ws = weeksOf(); if (!S.wk || !ws.includes(S.wk)) S.wk = defaultWeek();
    const wm = weekMatches(S.wk), pg = (S.fk === 'partidos' || S.fk === 'resultados') ? flyerPages().length : 1;
    if (S.fpage >= pg) S.fpage = 0;
    return `<div class="grid eq"><section class="card"><h2>Planillas de partido</h2>
      <p class="note" style="margin-top:0">Carta horizontal, con los planteles escritos. Observaciones en el reverso.</p>
      <div class="field"><label for="wk">Semana</label><select id="wk">${ws.map(w => `<option value="${w}" ${w === S.wk ? 'selected' : ''}>${wlabel(w)}</option>`).join('')}</select></div>
      ${wm.length ? wm.map(m => `<label class="chk"><input type="checkbox" class="selm" value="${m.id}" checked> <span>${esc(m.local)} vs ${esc(m.visita)} <small class="note">· ${fdate(m.fecha)}${m.bloque ? ' ' + m.bloque + ' h' : ''}</small></span></label>`).join('') : '<div class="empty">No hay partidos esa semana.</div>'}
      <button class="btn pri" id="topl" type="button" style="margin-top:12px">Ver planillas para imprimir</button></section>
    <section class="card"><h2>Flyers para historias</h2>
      <div class="row2"><div class="field"><label for="fk">Tipo de flyer</label><select id="fk"><option value="partidos" ${S.fk === 'partidos' ? 'selected' : ''}>Partidos de la semana</option><option value="resultados" ${S.fk === 'resultados' ? 'selected' : ''}>Resultados de la semana</option><option value="tablaA" ${S.fk === 'tablaA' ? 'selected' : ''}>Tabla Grupo A</option><option value="tablaB" ${S.fk === 'tablaB' ? 'selected' : ''}>Tabla Grupo B</option><option value="goleadores" ${S.fk === 'goleadores' ? 'selected' : ''}>Goleadores</option><option value="matchday" ${S.fk === 'matchday' ? 'selected' : ''}>Match Day</option></select></div>
      <div class="field"><label for="fwk">Semana</label><select id="fwk">${ws.map(w => `<option value="${w}" ${w === S.wk ? 'selected' : ''}>${wlabel(w)}</option>`).join('')}</select></div>
      ${S.fk === 'matchday' ? (() => { const dl = dayList(); return `<div class="field"><label for="fday">Día</label><select id="fday">${dl.map(d => `<option value="${d}" ${d === S.fday ? 'selected' : ''}>${esc(flong(d))}</option>`).join('')}</select></div>`; })() : ''}${pg > 1 ? `<div class="field"><label for="fpage">Imagen</label><select id="fpage">${Array.from({ length: pg }, (_, i) => `<option value="${i}" ${i === S.fpage ? 'selected' : ''}>${i + 1} de ${pg}</option>`).join('')}</select></div>` : ''}${S.fk === 'resultados' ? `<div class="field"><label for="fsc">Goleadores</label><select id="fsc"><option value="1" ${S.fsc ? 'selected' : ''}>Mostrar bajo cada equipo</option><option value="0" ${S.fsc ? '' : 'selected'}>Ocultar e invitar a la página</option></select></div>` : ''}</div>
      <canvas class="flyer" id="flyer" width="1080" height="1920" aria-label="Vista previa del flyer"></canvas>
      <div class="tb" style="margin-top:12px"><button class="btn pri" id="dlf" type="button">Descargar imagen</button></div>
      <p class="note">Formato 1080 × 1920 para historias. Se usan los logos y la foto de estadio de tu Excel.</p></section></div>`;
  }

  /* planilla carta horizontal: anverso + reverso */
  const BALL = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="#fff" stroke="#000" stroke-width="1.3"/><polygon points="12,7 16,10 14.6,14.8 9.4,14.8 8,10" fill="#000"/><path d="M12 7V2.5M16 10l4.6-1.4M14.6 14.8l3 3.9M9.4 14.8l-3 3.9M8 10L3.4 8.6" stroke="#000" stroke-width="1.1" fill="none"/></svg>';
  function planilla(m) {
    const gp = t => (S.players[t] || []);
    const nombre = (t, k) => { const p = gp(t).find(x => x[k]); return p ? p.nombre : ''; };
    const tabla = t => `<div><div class="tn">${esc(t)}</div><table><colgroup><col style="width:9%"><col style="width:31%"><col style="width:17%"><col style="width:16%"><col style="width:9%"><col style="width:9%"><col style="width:9%"></colgroup><thead><tr><th>N° CAM.</th><th>NOMBRE Y APELLIDO</th><th>ROL USM</th><th>FIRMA</th><th>T. AMAR.</th><th>T. ROJA</th><th>GOLES</th></tr></thead><tbody>${Array.from({ length: 11 }, (_, i) => `<tr><td></td><td>${esc(gp(t)[i] ? gp(t)[i].nombre : '')}</td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')}</tbody></table></div>`;
    const row = (k, v) => `<div class="r"><span>${k}</span><span class="v">${esc(v || '')}</span></div>`;
    const ident = `${esc(m.local)} vs ${esc(m.visita)} · ${ph(m)}${m.fecha ? ' · ' + flong(m.fecha) : ''}`;
    return `<div class="sheet"><div class="dl"></div><div class="ptitle">${BALL}<span>CAMPEONATO DIOSES DEL OLIMPO 2026</span>${BALL}</div><div class="dl"></div>
      <div class="pband">PLANILLA DE PARTIDO</div>
      <div class="pinfo"><img src="${ASSETS.caa}" alt="Logo del Centro de Alumnos"><div class="blk">${row('FECHA:', m.fecha ? flong(m.fecha) : '')}${row('JORNADA:', '')}</div><div class="blk">${row('HORA:', hora(m))}${row('ÁRBITRO:', m.arbitro)}</div><div class="blk">${row('CANCHA:', D.cancha)}${row('ASIST. 1:', '')}${row('ASIST. 2:', '')}</div></div>
      <div class="dl"></div><div class="pres"><span>RESULTADO:</span><span class="g">${esc(m.local)}</span><span>VS</span><span class="g">${esc(m.visita)}</span></div><div class="dl"></div>
      <div class="tbls">${tabla(m.local)}${tabla(m.visita)}</div>
      <div class="sig"><div>DELEGADO LOCAL<small>${esc(nombre(m.local, 'delegado'))}</small></div><div>CAPITÁN LOCAL<small>${esc(nombre(m.local, 'capitan'))}</small></div><div>DELEGADO VISITANTE<small>${esc(nombre(m.visita, 'delegado'))}</small></div><div>CAPITÁN VISITANTE<small>${esc(nombre(m.visita, 'capitan'))}</small></div></div></div>
    <div class="sheet"><div class="dl"></div><div class="obst">OBSERVACIONES</div><div class="dl"></div><div class="obsbox">${ident}</div><div class="refsig">FIRMA ÁRBITRO</div></div>`;
  }
  function vPlanillas() {
    const ms = S.sel.map(id => S.matches.find(m => m.id === id)).filter(Boolean);
    return `<div class="tb noprint"><a class="back" href="#difusion" style="margin:0">← Difusión</a><button class="btn pri" id="print" type="button">Imprimir o guardar como PDF</button><span class="note">${ms.length} partido(s), ${ms.length * 2} páginas. Para imprimir a doble cara elige «voltear por el borde corto» y el reverso queda derecho.</span></div><div class="sheets">${ms.length ? ms.map(planilla).join('') : '<div class="empty">No elegiste partidos.</div>'}</div>`;
  }

  /* ---------- flyers en canvas ---------- */
  const IMGS = {};
  const loadImg = src => new Promise(r => { if (IMGS[src]) return r(IMGS[src]); const i = new Image(); i.onload = () => { IMGS[src] = i; r(i); }; i.onerror = () => r(null); i.src = src; });
  function rr(c, x, y, w, h, r) { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); } }
  const GOLD = '#e5b94a';
  async function drawFlyer() {
    const cv = $('#flyer'); if (!cv) return; const c = cv.getContext('2d'), W = 1080, H = 1920;
    await Promise.all([ASSETS.stadium, ASSETS.caa].concat(Object.values(ASSETS.logos)).map(loadImg));
    try { await Promise.all([document.fonts.load('700 80px Oswald'), document.fonts.load('600 40px Oswald'), document.fonts.load('600 40px "Source Sans 3"')]); } catch (e) { }
    const F = 'Oswald, "Arial Narrow", sans-serif', B = '"Source Sans 3", Arial, sans-serif';
    const sp = v => { if ('letterSpacing' in c) c.letterSpacing = v + 'px'; };
    const txt = (t, x, y, font, color, al, ls) => { c.font = font; c.fillStyle = color; c.textAlign = al || 'center'; c.textBaseline = 'alphabetic'; sp(ls || 0); c.fillText(t, x, y); sp(0); };
    const fit = (t, max, font) => { let k = 1; c.font = font; const n0 = +font.match(/(\d+)px/)[1]; while (c.measureText(t).width > max && k > .4) { k -= .04; c.font = font.replace(/\d+px/, Math.round(n0 * k) + 'px'); } return c.font; };
    const BB = {};
    const bbox = im => { if (BB[im.src || im]) return BB[im.src || im]; const w = im.width, h = im.height, k = document.createElement('canvas'); k.width = w; k.height = h; const g = k.getContext('2d'); g.drawImage(im, 0, 0); let x0 = w, y0 = h, x1 = 0, y1 = 0; try { const d = g.getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } } catch (e) { } if (x1 <= x0 || y1 <= y0) { x0 = 0; y0 = 0; x1 = w - 1; y1 = h - 1; } return BB[im.src || im] = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; };
    const logoV = (name, cx, cy, size) => { const im = IMGS[ASSETS.logos[name]]; if (!im) { c.fillStyle = '#26415c'; c.beginPath(); c.arc(cx, cy, size / 2, 0, 7); c.fill(); return; } const b = bbox(im), k = Math.min(size / b.w, size / b.h); c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 22; c.shadowOffsetY = 8; c.drawImage(im, b.x, b.y, b.w, b.h, cx - b.w * k / 2, cy - b.h * k / 2, b.w * k, b.h * k); c.restore(); };
    const tctr = (s, cx, y, font, color, ls) => { c.font = font; sp(0); const w = c.measureText(s).width + (ls || 0) * Math.max(0, s.length - 1); txt(s, cx - w / 2, y, font, color, 'left', ls); };
    const logo = (name, cx, cy, size) => { const im = IMGS[ASSETS.logos[name]]; if (!im) { c.fillStyle = '#26415c'; c.beginPath(); c.arc(cx, cy, size / 2, 0, 7); c.fill(); return; } const k = Math.min(size / im.width, size / im.height); c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 22; c.shadowOffsetY = 8; c.drawImage(im, cx - im.width * k / 2, cy - im.height * k / 2, im.width * k, im.height * k); c.restore(); };

    /* fondo: foto de estadio con capas oscuras */
    c.fillStyle = '#04101b'; c.fillRect(0, 0, W, H);
    const st = IMGS[ASSETS.stadium]; if (st) { const k = Math.max(W / st.width, H / st.height); const w = st.width * k, h = st.height * k; c.globalAlpha = .9; c.drawImage(st, (W - w) / 2, (H - h) / 2, w, h); c.globalAlpha = 1; }
    let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(4,14,26,.80)'); g.addColorStop(.4, 'rgba(5,18,32,.66)'); g.addColorStop(1, 'rgba(2,8,14,.92)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    g = c.createRadialGradient(W / 2, 480, 40, W / 2, 480, 760); g.addColorStop(0, 'rgba(46,120,210,.30)'); g.addColorStop(1, 'rgba(46,120,210,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.03)'; for (let i = -2; i < 9; i++) { c.beginPath(); c.moveTo(i * 180, 0); c.lineTo(i * 180 + 90, 0); c.lineTo(i * 180 + 90 - 520, H); c.lineTo(i * 180 - 520, H); c.fill(); }

    /* cabecera: pestaña blanca con escudo del CAA */
    const HY = 196; /* la pestaña baja para no chocar con la cabecera de Instagram */
    rr(c, W / 2 - 340, HY, 680, 212, 44); c.fillStyle = '#ffffff'; c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 30; c.shadowOffsetY = 10; c.fill(); c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
    const caa = IMGS[ASSETS.caa]; if (caa) c.drawImage(caa, W / 2 - 310, HY + 36, 130, 130);
    txt('CENTRO DE ALUMNOS', W / 2 - 150, HY + 86, `600 34px ${F}`, '#0b2a47', 'left'); txt('DEPARTAMENTO DE', W / 2 - 150, HY + 126, `600 34px ${F}`, '#0b2a47', 'left'); txt('ELECTRICIDAD', W / 2 - 150, HY + 166, `600 34px ${F}`, '#0b2a47', 'left');
    txt(D.insta, W / 2 - 150, HY + 194, `600 24px ${B}`, '#5b6b7d', 'left');

    const ws = weeksOf(), semana = ws.indexOf(S.wk) + 1, fase = weekMatches(S.wk).every(m => m.grupo === 'A' || m.grupo === 'B') ? 'FASE DE GRUPOS' : 'ELIMINATORIA';
    const title = (t1, t2, t3) => {
      const o = 190;
      txt('DIOSES DEL OLIMPO · FÚTBOL 7', W / 2, 290 + o, `600 30px ${B}`, GOLD, 'center', 6);
      txt(t1, W / 2, 392 + o, fit(t1, 900, `700 112px ${F}`), '#ffffff', 'center', 3);
      txt(t2, W / 2, 452 + o, fit(t2, 900, `500 38px ${F}`), '#c9d6e4', 'center', 5);
      c.fillStyle = GOLD; c.fillRect(W / 2 - 150, 482 + o, 300, 4); c.save(); c.translate(W / 2, 484 + o); c.rotate(Math.PI / 4); c.fillRect(-9, -9, 18, 18); c.restore();
      if (t3) txt(t3, W / 2, 536 + o, `600 28px ${B}`, '#9fb3c8', 'center', 3);
    };
    const kind = S.fk;
    let y0 = FY0;
    if (kind === 'partidos' || kind === 'resultados') {
      const res = kind === 'resultados', pages = flyerPages(), list = pages[Math.min(S.fpage, pages.length - 1)] || [];
      title(res ? 'RESULTADOS' : `SEMANA ${semana || 1}`, res ? `SEMANA ${semana || 1} · ${fase}` : fase, wlabel(S.wk).toUpperCase());
      const panel = (y, h) => { rr(c, 60, y, 960, h, 34); c.fillStyle = 'rgba(7,18,32,.80)'; c.fill(); c.strokeStyle = 'rgba(229,185,74,.5)'; c.lineWidth = 2; c.stroke(); };
      if (!list.length) { txt('Sin partidos para mostrar', W / 2, 1000, `600 44px ${B}`, '#9fb3c8'); }
      else if (res) {
        let y = y0 + 20;
        list.forEach(m => {
          const h = hRes(m), [a, b] = E.goalsOf(m), win = a > b ? 'l' : b > a ? 'v' : '';
          panel(y, h); logo(m.local, 215, y + 112, 150); logo(m.visita, 865, y + 112, 150);
          txt(`${a ?? 0} - ${b ?? 0}`, 540, y + 138, `700 112px ${F}`, GOLD, 'center', 2);
          rr(c, 540 - 62, y + 164, 124, 40, 20); c.fillStyle = 'rgba(229,185,74,.18)'; c.fill(); txt('FINAL', 540, y + 193, `600 24px ${F}`, GOLD, 'center', 4);
          txt(m.local, 215, y + 226, fit(m.local, 290, `600 42px ${F}`), win === 'v' ? '#9fb3c8' : '#fff'); txt(m.visita, 865, y + 226, fit(m.visita, 290, `600 42px ${F}`), win === 'l' ? '#9fb3c8' : '#fff');
          if (S.fsc) {
            const L = scorerLists(m), rh = rectH(m);
            [[84, L[0]], [596, L[1]]].forEach(([x0, arr]) => {
              rr(c, x0, y + 252, 400, rh, 20); c.fillStyle = 'rgba(255,255,255,.07)'; c.fill(); c.strokeStyle = 'rgba(229,185,74,.35)'; c.lineWidth = 1.5; c.stroke();
              txt('GOLES', x0 + 20, y + 252 + 28, `600 18px ${F}`, GOLD, 'left', 4);
              if (!arr.length) txt('Sin goles', x0 + 20, y + 252 + 28 + 32, `500 26px ${B}`, '#9fb3c8', 'left');
              arr.slice(0, 4).forEach(([n, k], i) => { const yy = y + 252 + 34 + i * 44 + 30; txt(n, x0 + 20, yy, fit(n, 290, `500 26px ${B}`), '#fff', 'left'); c.fillStyle = GOLD; c.beginPath(); c.arc(x0 + 366, yy - 9, 16, 0, 7); c.fill(); txt(String(k), x0 + 366, yy - 1, `700 22px ${F}`, '#0b2a47', 'center'); });
            });
          }
          y += h + 26;
        });
      } else {
        const gap = 28, avail = H - y0 - 150, h = Math.min(360, Math.floor((avail - gap * (list.length - 1)) / list.length)), s = Math.min(1, h / 330);
        let y = y0 + (list.length <= 2 ? 40 : 0);
        list.forEach(m => {
          panel(y, h);
          const ls = Math.min(220, h * .6), lcy = y + h * .36;
          logo(m.local, 215, lcy, ls); logo(m.visita, 865, lcy, ls);
          const nf = Math.round(42 * s) + 'px';
          txt(m.local, 215, y + h * .80, fit(m.local, 290, `600 ${nf} ${F}`), '#fff'); txt(m.visita, 865, y + h * .80, fit(m.visita, 290, `600 ${nf} ${F}`), '#fff');
          const r = 66 * s, cx = 540, cy = y + h * .27; c.beginPath(); for (let i = 0; i < 6; i++) { const an = Math.PI / 3 * i + Math.PI / 6; c.lineTo(cx + r * Math.cos(an), cy + r * Math.sin(an)); } c.closePath();
          const hg = c.createLinearGradient(cx, cy - r, cx, cy + r); hg.addColorStop(0, '#2f7be0'); hg.addColorStop(1, '#0b3a8f'); c.fillStyle = hg; c.fill(); c.strokeStyle = GOLD; c.lineWidth = 3; c.stroke();
          txt('VS', cx, cy + 20 * s, `700 ${Math.round(56 * s)}px ${F}`, '#fff', 'center', 2);
          txt(flong(m.fecha), 540, y + h * .57, fit(flong(m.fecha), 270, `500 ${Math.round(30 * s)}px ${F}`), '#e8eef5', 'center', 1);
          if (hora(m)) txt(hora(m) + ' H', 540, y + h * .73, `700 ${Math.round(54 * s)}px ${F}`, GOLD, 'center', 2);
          const foot = `${m.arbitro ? 'ÁRBITRA ' + m.arbitro + '  ·  ' : ''}${D.cancha}`;
          txt(foot, 540, y + h * .94, fit(foot, 860, `500 ${Math.round(24 * s)}px ${B}`), '#b9c8d8', 'center', 2);
          y += h + gap;
        });
      }
    } else if (kind === 'matchday') {
      dayList(); const list = weekMatches(S.wk).filter(m => m.fecha === S.fday), n = list.length;
      const fase2 = n && list.every(m => m.grupo === 'A' || m.grupo === 'B') ? 'FASE DE GRUPOS' : 'ELIMINATORIA';
      /* título grande a la izquierda, texto a la derecha de "DAY" */
      const px = f => +f.match(/(\d+)px/)[1], fm = fit('MATCH', 640, `700 250px ${F}`), fz = px(fm), x0 = 64;
      txt('MATCH', x0, 640, `700 ${fz}px ${F}`, '#ffffff', 'left', 2); txt('DAY', x0, 640 + Math.round(fz * .86), `700 ${fz}px ${F}`, GOLD, 'left', 2);
      c.font = `700 ${fz}px ${F}`; const wDay = c.measureText('DAY').width, tx = x0 + wDay + 50, base = 640 + Math.round(fz * .86);
      [['FÚTBOL 7', 34, '#ffffff'], ['DIOSES', 34, GOLD], ['DEL OLIMPO', 34, GOLD], ['2026', 34, '#c9d6e4']].forEach(([s, z, col], i) => txt(s, tx, Math.max(base - 3 * 46, 640 + 70) + i * 46, `600 ${z}px ${F}`, col, 'left', 7));
      c.fillStyle = GOLD; c.fillRect(tx - 24, Math.max(base - 3 * 46, 640 + 70) - 30, 4, 4 * 46 - 2);
      txt(fase2, x0 + 4, base + 64, `600 28px ${B}`, '#9fb3c8', 'left', 5);
      if (!n) txt('No hay partidos ese día', W / 2, 1200, `600 44px ${B}`, '#9fb3c8');
      const top = 1000, gap = 34, avail = H - top - 230, bh = Math.min(n === 1 ? 400 : n === 2 ? 340 : 300, Math.floor((avail - gap * (Math.max(n, 1) - 1)) / Math.max(n, 1)));
      let y = top + Math.max(0, Math.floor((avail - (n * (bh + gap) - gap)) / 2));
      const d = S.fday ? new Date(S.fday + 'T12:00:00') : null, dn = d ? DIAS_L[d.getDay()].toUpperCase() : '', dd = d ? `${d.getDate()} DE ${MESES_L[d.getMonth()].toUpperCase()}` : '';
      list.forEach(m => {
        const cap = (m.grupo === 'A' || m.grupo === 'B') ? 'GRUPO ' + m.grupo : String(m.fase || m.grupo || '').toUpperCase();
        if (cap) txt(cap, W - 50, y - 12, `600 22px ${B}`, GOLD, 'right', 5);
        c.fillStyle = 'rgba(7,18,32,.84)'; c.fillRect(0, y, W, bh); c.fillStyle = 'rgba(229,185,74,.65)'; c.fillRect(0, y, W, 2); c.fillRect(0, y + bh - 2, W, 2); c.fillRect(0, y, 10, bh);
        const cy = y + bh * .46, ls = Math.min(180, bh * .58);
        txt(dn, 50, cy - 8, fit(dn, 190, `600 40px ${F}`), '#ffffff', 'left', 1); txt(dd, 50, cy + 36, fit(dd, 190, `500 30px ${F}`), '#c9d6e4', 'left', 1);
        logoV(m.local, 385, cy, ls); logoV(m.visita, 675, cy, ls);
        const vf = Math.min(70, Math.round(bh * .22)); tctr('VS', 530, cy + vf * .35, `700 ${vf}px ${F}`, GOLD, 2);
        const nf = fit(m.local, 270, `600 26px ${F}`), nf2 = fit(m.visita, 270, `600 26px ${F}`), fnn = `600 ${Math.min(px(nf), px(nf2))}px ${F}`;
        { const ny = Math.min(y + bh - 18, cy + ls / 2 + 46); tctr(m.local, 385, ny, fnn, '#e8eef5', 1); tctr(m.visita, 675, ny, fnn, '#e8eef5', 1); }
        if (hora(m)) txt(hora(m), 935, cy + 30, fit(hora(m), 190, `700 ${Math.min(110, Math.round(bh * .34))}px ${F}`), '#ffffff', 'center', 1);
        y += bh + gap;
      });
      const foot = `CANCHA ${D.cancha}`; c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(60, H - 200, 960, 1); txt(foot, W / 2, H - 150, fit(foot, 860, `600 26px ${B}`), '#d5e0ec', 'center', 8);
    } else if (kind === 'tablaA' || kind === 'tablaB') {
      const g2 = kind === 'tablaA' ? 'A' : 'B', rows = E.standings(S.matches, D.teams, g2);
      title('TABLA', `GRUPO ${g2} · ${fase}`, wlabel(S.wk).toUpperCase());
      const rh = Math.min(200, Math.floor((H - y0 - 60 - 150) / rows.length)), top = y0 + 20;
      rr(c, 60, top, 960, 56 + rh * rows.length, 34); c.fillStyle = 'rgba(7,18,32,.80)'; c.fill(); c.strokeStyle = 'rgba(229,185,74,.5)'; c.lineWidth = 2; c.stroke();
      [[110, '#', 'center'], [280, 'EQUIPO', 'left'], [720, 'PJ', 'center'], [830, 'DIF', 'center'], [945, 'PTS', 'center']].forEach(([x, t, al]) => txt(t, x, top + 38, `600 26px ${F}`, GOLD, al, 3));
      rows.forEach((r, i) => { const yy = top + 56 + i * rh, cy = yy + rh / 2; if (i < 2) { const gg = c.createLinearGradient(60, 0, 1020, 0); gg.addColorStop(0, 'rgba(60,200,120,.28)'); gg.addColorStop(1, 'rgba(60,200,120,.05)'); c.fillStyle = gg; c.fillRect(70, yy, 940, rh - 6); }
        txt(String(r.pos), 110, cy + 16, `700 48px ${F}`, '#fff'); logo(r.equipo, 200, cy, Math.min(100, rh * .8)); txt(r.equipo, 280, cy + 15, fit(r.equipo, 400, `600 44px ${F}`), '#fff', 'left');
        txt(String(r.pj), 720, cy + 15, `500 42px ${F}`, '#e8eef5'); txt((r.dif > 0 ? '+' : '') + r.dif, 830, cy + 15, `500 42px ${F}`, '#e8eef5'); txt(String(r.pts), 945, cy + 18, `700 56px ${F}`, GOLD); });
    } else {
      const sc = E.scorers(S.matches, D.teams).slice(0, 6);
      title('GOLEADORES', fase, 'TABLA GENERAL');
      if (!sc.length) txt('Aún no hay goles registrados', W / 2, 1000, `600 44px ${B}`, '#9fb3c8');
      const rh = Math.min(170, Math.floor((H - 150 - y0 - 20) / 6) - 14); sc.forEach((r, i) => { const yy = y0 + 20 + i * (rh + 14); rr(c, 60, yy, 960, rh, 30); c.fillStyle = i === 0 ? 'rgba(229,185,74,.20)' : 'rgba(7,18,32,.80)'; c.fill(); c.strokeStyle = 'rgba(229,185,74,.5)'; c.lineWidth = 2; c.stroke();
        txt(String(r.pos), 120, yy + rh / 2 + 18, `700 60px ${F}`, i === 0 ? GOLD : '#fff'); logo(r.equipo, 255, yy + rh / 2, 120);
        txt(r.jugador.toUpperCase(), 350, yy + rh / 2 - 2, fit(r.jugador.toUpperCase(), 450, `600 44px ${F}`), '#fff', 'left'); txt(r.equipo, 350, yy + rh / 2 + 40, `500 28px ${B}`, '#b9c8d8', 'left', 1);
        txt(String(r.goles), 950, yy + rh / 2 + 22, `700 80px ${F}`, GOLD); });
    }
    c.fillStyle = GOLD; c.fillRect(W / 2 - 60, H - 120, 120, 3);
    const cta = kind === 'resultados' ? (S.fsc ? 'MÁS DETALLE EN LA PÁGINA DEL CAMPEONATO' : 'GOLEADORES Y DETALLE EN LA PÁGINA DEL CAMPEONATO') : `${D.insta}  ·  RESULTADOS Y TABLAS AL INSTANTE`;
    txt(cta, W / 2, H - 70, fit(cta, 940, `600 28px ${B}`), '#b9c8d8', 'center', 3);
  }
  function bindDifusion() {
    const syncWk = v => { S.wk = v; S.fpage = 0; render(); };
    $('#wk').onchange = e => syncWk(e.target.value); $('#fwk').onchange = e => syncWk(e.target.value);
    $('#fk').onchange = e => { S.fk = e.target.value; S.fpage = 0; if (S.fk === 'resultados' && !weekMatches(S.wk).some(E.isPlayed)) { const w = weeksOf().filter(x => weekMatches(x).some(E.isPlayed)).pop(); if (w) S.wk = w; } render(); };
    const fd = $('#fday'); if (fd) fd.onchange = e => { S.fday = e.target.value; drawFlyer(); };
    const fsc = $('#fsc'); if (fsc) fsc.onchange = e => { S.fsc = e.target.value === '1'; S.fpage = 0; render(); };
    const fp = $('#fpage'); if (fp) fp.onchange = e => { S.fpage = +e.target.value; drawFlyer(); };
    const tp = $('#topl'); if (tp) tp.onclick = () => { S.sel = [...document.querySelectorAll('.selm:checked')].map(x => +x.value); location.hash = '#planillas'; };
    $('#dlf').onclick = () => { $('#flyer').toBlob(b => { try { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'flyer-' + S.fk + '-' + S.wk + '.png'; document.body.appendChild(a); a.click(); a.remove(); toast('Imagen lista. Si no se descargó, mantén presionado el flyer para guardarlo.'); } catch (e) { toast('No se pudo descargar aquí. Mantén presionado el flyer para guardarlo.'); } }); };
    drawFlyer();
  }

  /* ---------- Zeus, guía de la página ---------- */
  const CH = { msgs: [] };
  const fm = m => `${m.local} vs ${m.visita} (${m.fecha ? fdate(m.fecha) : 'por definir'}${hora(m) ? ', ' + hora(m) + ' h' : ''})`;
  const rs = m => { const [a, b] = E.goalsOf(m); return `${m.local} ${a}-${b} ${m.visita}`; };
  function teamOf(q) { const words = q.split(' '); return Object.keys(D.teams).find(t => E.norm(t).split(' ').filter(w => w.length >= 4).some(tk => words.some(w => w === tk || (w.length >= 5 && tk.length >= 5 && (tk.includes(w) || w.includes(tk))) || E.tokenMatch(w, [tk])))); }
  function zeusAnswer(raw) {
    const q = E.norm(raw), L = [], lk = (h, l) => L.push([h, l]), say = t => ({ t, links: L });
    const played = S.matches.filter(E.isPlayed), live = S.matches.filter(E.isLive);
    const up = S.matches.filter(m => !E.isPlayed(m) && !E.isLive(m) && m.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const t = teamOf(q), R = re => re.test(q);
    const tab = g => E.standings(S.matches, D.teams, g).map(r => `${r.pos}. ${r.equipo} · ${r.pts} pts`).join('\n');
    if (!q || R(/^(hola|buenas|buenos|hey|ola|saludos|que tal)/)) { lk('#fixture', 'Partidos'); lk('#tablas', 'Tablas'); lk('#oraculo', 'El Oráculo'); return say('¡Hola! Soy Zeus, el guía del campeonato. Te cuento cuándo juega tu equipo, cómo van las tablas, quién lidera en goles o cómo jugar en El Oráculo. ¿Qué buscas?'); }
    if (t) {
      const g = D.teams[t], row = E.standings(S.matches, D.teams, g).find(x => x.equipo === t);
      const mine = S.matches.filter(m => m.local === t || m.visita === t), nxt = mine.filter(m => !E.isPlayed(m) && !E.isLive(m) && m.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha))[0], lst = mine.filter(E.isPlayed).sort((a, b) => b.fecha.localeCompare(a.fecha))[0], lv = mine.find(E.isLive), pend = mine.find(m => m.estado === 'por reprogramar');
      lk(teamHref(t), 'Página de ' + t);
      if (R(/goleador|goles|anot/)) { const s = E.scorers(S.matches, D.teams).filter(x => x.equipo === t).slice(0, 3); lk('#goleadores', 'Tabla de goleadores'); return say(s.length ? `Goleadores de ${t}:\n` + s.map(x => `${x.jugador}: ${x.goles}`).join('\n') : `${t} todavía no registra goles.`); }
      if (R(/plantel|jugadores|integrantes|equipo completo/)) return say(`El plantel de ${t} está en su página.`);
      if (R(/resultado|gano|perdio|empat|ultimo|le fue/)) { if (lst) lk('#partido-' + lst.id, 'Ver el partido'); return say(lst ? `Último resultado de ${t}: ${rs(lst)} (${fdate(lst.fecha)}).` : `${t} aún no ha jugado.`); }
      if (R(/posicion|tabla|lugar|puntos|clasific|como va|va el|va la/)) { lk('#tablas', 'Ver tablas'); return say(`${t} va ${row.pos}° en el Grupo ${g} con ${row.pts} puntos (${row.pj} jugados, diferencia ${row.dif > 0 ? '+' : ''}${row.dif}).`); }
      if (R(/juega|proximo|cuando|partido|hora|fecha|cancha|donde|arbitr/)) { if (lv) { lk('#partido-' + lv.id, 'Ver en vivo'); return say(`${t} está jugando ahora: ${rs(lv)}.`); } if (nxt) { lk('#partido-' + nxt.id, 'Ver el partido'); return say(`El próximo partido de ${t}: ${fm(nxt)}${nxt.arbitro ? '. Árbitra ' + nxt.arbitro : ''}. Cancha: ${D.cancha}.`); } return say(pend ? `El partido de ${t} (${pend.local} vs ${pend.visita}) está pendiente de reprogramación.` : `${t} no tiene más partidos programados por ahora.`); }
      return say(`${t}: va ${row.pos}° en el Grupo ${g} con ${row.pts} puntos. ${nxt ? 'Próximo partido: ' + fm(nxt) + '.' : 'No tiene partidos programados.'}`);
    }
    if (R(/en vivo|ahora|marcador|transmision/)) { if (live.length) { live.forEach(m => lk('#partido-' + m.id, 'Ver ' + m.local + ' vs ' + m.visita)); return say('En juego ahora:\n' + live.map(m => `${rs(m)} (${m.minuto || 0}')`).join('\n')); } lk('#fixture', 'Partidos'); return say(up[0] ? `No hay partidos en juego ahora. El próximo es ${fm(up[0])}.` : 'No hay partidos en juego ahora.'); }
    if (R(/oraculo|pronostic|quiniela|apost|premio|puntaje|adivin/)) { lk('#oraculo', 'Ir al Oráculo'); if (R(/premio/)) return say('Los premios aún se definen. Hay propuestas como Pitia del Olimpo (más puntos), mejor de la fase de grupos, ojo de águila (más exactos) y un sorteo. Están en la página del Oráculo.'); return say('El Oráculo es el juego de pronósticos: antes de cada partido pones tu marcador. Resultado exacto = 3 puntos; solo ganador o empate = 1. Necesitas un correo USM y tu apodo queda fijo.'); }
    if (R(/registr|ingres|cuenta|correo|apodo|login|entrar|sesion/)) { lk('#acceso', 'Ingresar'); return say('Ingresa con tu correo; te llega un código. Para jugar en El Oráculo el correo debe ser de la USM y eliges un apodo una sola vez. Si eres de la organización, tu rol se asigna con ese mismo correo.'); }
    if (R(/rol|colaborador|mesa|planilla|flyer|difusion|organiz|permiso/)) { lk('#acceso', 'Ingresar'); return say('Las herramientas de mesa, planillas, flyers y edición de encuentros son para el equipo organizador. El dueño asigna el rol a cada correo: Mesa registra goles y tarjetas; Organización además imprime, crea flyers y edita encuentros.'); }
    if (R(/eliminatoria|cruces|llave|semifinal|final|playoff|cuartos/)) { lk('#cruces', 'Ver cruces'); return say('La fase eliminatoria: los 2.º y 3.º de cada grupo se enfrentan (2.º contra el 3.º del grupo opuesto) y los ganadores pasan a semifinales, donde esperan los 1.º. En la sección Eliminatorias los cruces se arman solos con la tabla.'); }
    if (R(/bases|reglamento|reglas|inscrib|inscripcion|costo|cuanto cuesta|multa|tarjeta/)) { lk('#bases', 'Leer las bases'); return say('Inscripción: $30.000 por equipo, con nómina de 6 a 10 jugadores. Partidos de 2 tiempos de 20 minutos con 5 de descanso. Las multas son $1.000 (dos amarillas seguidas) y $2.000 (roja). Todo el detalle está en Bases.'); }
    if (R(/campeon|historial|ganador|anteriores|edicion/)) { lk('#inicio', 'Inicio'); return say('Campeones anteriores:\n' + D.campeones.map(c => `${c.ed}: ${c.equipo}`).join('\n') + ''); }
    if (R(/reprogram|pendiente|suspend|aplaz/)) { const p = S.matches.filter(m => m.estado === 'por reprogramar'); lk('#fixture', 'Ver partidos'); return say(p.length ? 'Pendientes de reprogramación:\n' + p.map(m => `${m.local} vs ${m.visita} (Grupo ${m.grupo})`).join('\n') : 'No hay partidos pendientes de reprogramar.'); }
    if (R(/cancha|donde|estadio|horario|bloque|a que hora/)) { lk('#fixture', 'Partidos'); return say(`Se juega en ${D.cancha}. Bloque 13-14: ${D.bloques['13-14']} h. Bloque 15-16: ${D.bloques['15-16']} h.`); }
    if (R(/arbitr/)) { lk('#fixture', 'Partidos'); return say(up.length ? 'Próximos árbitros:\n' + up.slice(0, 3).map(m => `${m.local} vs ${m.visita}: ${m.arbitro || 'por definir'}`).join('\n') : 'No hay partidos próximos.'); }
    if (R(/notific|avis|seguir/)) return say('En un partido en vivo toca «Seguir partido» y te avisamos de goles y tarjetas. En este prototipo todavía no se envían avisos reales.');
    if (R(/goleador|maximo|quien va|goles/)) { const s = E.scorers(S.matches, D.teams).slice(0, 3); lk('#goleadores', 'Tabla de goleadores'); return say(s.length ? 'Goleadores:\n' + s.map(x => `${x.pos}. ${x.jugador} (${x.equipo}): ${x.goles}`).join('\n') : 'Aún no hay goles registrados.'); }
    const gm = q.match(/grupo ?([ab])/);
    if (gm || R(/tabla|posicion|clasific|puntos/)) { lk('#tablas', 'Ver tablas'); return say(gm ? `Grupo ${gm[1].toUpperCase()}:\n${tab(gm[1].toUpperCase())}` : `Grupo A:\n${tab('A')}\n\nGrupo B:\n${tab('B')}`); }
    if (R(/partido|semana|fixture|calendario|juega|proximo|hoy|manana|cuando/)) { lk('#fixture', 'Todos los partidos'); return say(up.length ? 'Próximos partidos:\n' + up.slice(0, 4).map(fm).join('\n') + '\n\nSi me dices el equipo, te doy el suyo.' : 'No hay partidos programados por ahora.'); }
    lk('#fixture', 'Partidos'); lk('#tablas', 'Tablas'); lk('#goleadores', 'Goleadores'); lk('#oraculo', 'El Oráculo');
    return say('No estoy seguro de haberte entendido. Puedo ayudarte con partidos, tablas, goleadores, el Oráculo, el ingreso con tu correo o un equipo en particular. Prueba con el nombre de tu equipo.');
  }
  function initChat() {
    const fab = document.createElement('button'); fab.className = 'chat-fab noprint'; fab.type = 'button'; fab.setAttribute('aria-expanded', 'false'); fab.innerHTML = `<img src="${ZEUS.face}" alt=""><span>Pregúntale a Zeus</span>`;
    const panel = document.createElement('div'); panel.className = 'chat-panel noprint'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Zeus, guía del campeonato');
    panel.innerHTML = `<div class="chat-h"><img src="${ZEUS.face}" alt=""><div><b>Zeus</b><small>Guía del campeonato</small></div><button type="button" id="chatx" aria-label="Cerrar">×</button></div><div class="chat-msgs" id="chatmsgs"></div><div class="chips2" id="chatchips"></div><form class="chat-in" id="chatform"><input id="chatq" autocomplete="off" aria-label="Escribe tu pregunta" placeholder="Pregúntame algo"><button class="btn pri" type="submit">Enviar</button></form>`;
    document.body.append(fab, panel);
    const draw = () => { const box = $('#chatmsgs'); box.innerHTML = CH.msgs.map(m => `<div class="bub ${m.who}">${esc(m.t)}${m.links && m.links.length ? `<div class="lk">${m.links.map(([h, l]) => `<a href="${h}">${esc(l)}</a>`).join('')}</div>` : ''}</div>`).join(''); box.scrollTop = box.scrollHeight; };
    const ask = txt => { const t = txt.trim(); if (!t) return; CH.msgs.push({ who: 'me', t }); const a = zeusAnswer(t); CH.msgs.push({ who: 'bot', t: a.t, links: a.links }); draw(); };
    const g = zeusAnswer('hola'); CH.msgs.push({ who: 'bot', t: g.t, links: g.links }); draw();
    $('#chatchips').innerHTML = ['¿Cuándo juega Blackout?', '¿Cómo va el Grupo A?', 'Goleadores', '¿Cómo juego el Oráculo?', 'Partidos de la semana'].map(c => `<button type="button">${esc(c)}</button>`).join('');
    document.querySelectorAll('#chatchips button').forEach(b => b.onclick = () => ask(b.textContent));
    const toggle = open => { panel.classList.toggle('open', open); fab.setAttribute('aria-expanded', String(open)); if (open) $('#chatq').focus(); };
    fab.onclick = () => toggle(!panel.classList.contains('open')); $('#chatx').onclick = () => toggle(false);
    $('#chatform').onsubmit = e => { e.preventDefault(); ask($('#chatq').value); $('#chatq').value = ''; };
  }

  /* ---------- cronómetro de la mesa ---------- */
  const TM = { id: null, phase: 't1', dur: 1200, left: 1200, running: false, end: 0, auto: true };
  const PH = { t1: ['1.er tiempo', 1200], ent: ['Entretiempo', 300], t2: ['2.º tiempo', 1200], fin: ['Fin del partido', 0] };
  const tmLeft = () => TM.running ? Math.max(0, (TM.end - Date.now()) / 1000) : TM.left;
  const tmFmt = s => { s = Math.ceil(s); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  function tmMinute() { if (TM.phase === 'ent') return 20; if (TM.phase === 'fin') return 40; const base = TM.phase === 't2' ? 20 : 0, el = TM.dur - tmLeft(); return el > 0 ? Math.min(base + 20, base + Math.floor(el / 60) + 1) : base; }
  function tmSet(ph) { TM.phase = ph; TM.dur = TM.left = PH[ph][1]; TM.running = false; }
  function tmReset(m) { TM.id = m.id; TM.auto = true; tmSet('t1'); m.fase = 't1'; }
  function beep() { try { const a = new (window.AudioContext || window.webkitAudioContext)(); [0, .35, .7].forEach(t => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(.2, a.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + t + .25); o.start(a.currentTime + t); o.stop(a.currentTime + t + .3); }); } catch (e) { } }
  const liveTxt = m => m.fase === 'ent' ? 'Entretiempo' : 'En vivo ' + (m.minuto || 0) + "'";
  function tmPaint() {
    const m = S.matches.find(x => x.id === TM.id && E.isLive(x)); if (!m) return;
    if (TM.auto || TM.running) { m.minuto = tmMinute(); } m.fase = TM.phase;
    const d = $('#tmdisp'); if (d) {
      d.textContent = tmFmt(tmLeft()); d.classList.toggle('run', TM.running); $('#tmlabel').textContent = PH[TM.phase][0] + (TM.running ? '' : ' · en pausa');
      $('#tmgo').textContent = TM.running ? '⏸ Pausar' : (tmLeft() < TM.dur - 0.5 ? '▶ Reanudar' : '▶ Iniciar');
      document.querySelectorAll('.endbtn').forEach(b => b.classList.toggle('pulse', TM.phase === 'fin'));
      document.querySelectorAll('[data-ph]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ph === TM.phase)));
      const mi = $('#min'); if (mi && TM.auto && document.activeElement !== mi) mi.value = m.minuto;
    }
    document.querySelectorAll('.ltag').forEach(t => t.textContent = liveTxt(m));
  }
  function tmTick() {
    if (TM.id === null) return;
    if (TM.running && tmLeft() <= 0) {
      TM.running = false; TM.left = 0; beep();
      const nx = { t1: 'ent', ent: 't2', t2: 'fin' }[TM.phase]; const was = PH[TM.phase][0];
      tmPaint(); tmSet(nx); toast(nx === 'fin' ? 'Terminó el 2.º tiempo. Finaliza el partido para guardar el resultado.' : `Terminó: ${was}. Listo para ${PH[nx][0].toLowerCase()}.`);
    }
    tmPaint();
  }
  setInterval(tmTick, 250);
  function tmCard(m) {
    if (TM.id !== m.id) tmReset(m);
    return `<section class="panel tmc"><div class="panel-h"><span>Cronómetro</span><span class="note2">2 × 20 min · entretiempo 5</span></div><div class="body">
      <div class="tmwrap"><div class="tmdisp ${TM.running ? 'run' : ''}" id="tmdisp" aria-live="off">${tmFmt(tmLeft())}</div><div class="tmlabel" id="tmlabel">${PH[TM.phase][0]}${TM.running ? '' : ' · en pausa'}</div></div>
      <div class="tb" style="justify-content:center"><button class="btn pri big" id="tmgo" type="button">${TM.running ? '⏸ Pausar' : (tmLeft() < TM.dur - .5 ? '▶ Reanudar' : '▶ Iniciar')}</button><button class="btn" id="tmminus" type="button" aria-label="Restar un minuto">−1 min</button><button class="btn" id="tmplus" type="button" aria-label="Sumar un minuto">+1 min</button></div>
      <div class="seg2" role="group" aria-label="Fase del partido" style="margin-top:12px">${['t1', 'ent', 't2'].map(p => `<button type="button" class="btn" data-ph="${p}" aria-pressed="${p === TM.phase}">${PH[p][0]}</button>`).join('')}</div>
      <div class="endrow"><button class="btn live endbtn" type="button">■ Finalizar partido</button><span class="note">Úsalo cuando termine el partido, o para cortarlo antes de tiempo. Guarda el resultado y actualiza tablas y goleadores.</span></div>
      <p class="note" style="margin:8px 0 0">El minuto de cada gol y tarjeta se toma del cronómetro. Al terminar cada fase suena un aviso y queda lista la siguiente.</p></div></section>`;
  }
  function bindTimer() {
    const go = $('#tmgo'); if (!go) return;
    go.onclick = () => { if (TM.running) { TM.left = tmLeft(); TM.running = false; } else { if (TM.left <= 0) return; TM.end = Date.now() + TM.left * 1000; TM.running = true; } tmPaint(); };
    const adj = s => { const l = Math.max(0, Math.min(PH[TM.phase][1] + 600, tmLeft() + s)); if (TM.running) TM.end = Date.now() + l * 1000; else TM.left = l; TM.dur = Math.max(TM.dur, l); tmPaint(); };
    $('#tmminus').onclick = () => adj(-60); $('#tmplus').onclick = () => adj(60);
    document.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => { tmSet(b.dataset.ph); tmPaint(); });
    const ma = $('#minauto'); if (ma) ma.onchange = () => { TM.auto = ma.checked; $('#min').readOnly = TM.auto; tmPaint(); };
    tmPaint();
  }

  /* ---------- eliminatorias ---------- */
  S.ko = HIST ? JSON.parse(JSON.stringify(D.ko || {})) : store.get('ko', {});
  function koModel() {
    const A = E.standings(S.matches, D.teams, 'A'), B = E.standings(S.matches, D.teams, 'B');
    const pend = S.matches.filter(m => m.estado !== 'por reprogramar' && m.grupo && !E.isPlayed(m)).length, complete = S.matches.length > 0 && pend === 0 && !S.matches.some(m => m.estado === 'por reprogramar');
    const at = (T, i) => T[i] ? T[i].equipo : null;
    const slots = {
      QF1: { a: at(A, 1), b: at(B, 2), la: '2.º Grupo A', lb: '3.º Grupo B' },
      QF2: { a: at(B, 1), b: at(A, 2), la: '2.º Grupo B', lb: '3.º Grupo A' },
      SF1: { a: at(A, 0), b: null, la: '1.º Grupo A', lb: 'Ganador QF2', from: ['QF2'] },
      SF2: { a: at(B, 0), b: null, la: '1.º Grupo B', lb: 'Ganador QF1', from: ['QF1'] },
      FIN: { a: null, b: null, la: 'Ganador SF1', lb: 'Ganador SF2' },
      TER: { a: null, b: null, la: 'Perdedor SF1', lb: 'Perdedor SF2' }
    };
    const res = k => S.ko[k] || {};
    const outcome = k => { const s = slots[k], r = res(k); if (s.a && s.b && (r.ga == null || r.ga === '' || r.gb == null || r.gb === '') && (r.w === 'a' || r.w === 'b')) return { w: s[r.w], l: s[r.w === 'a' ? 'b' : 'a'] }; if (!s.a || !s.b || r.ga == null || r.gb == null || r.ga === '' || r.gb === '') return null; let w = r.ga > r.gb ? 'a' : r.ga < r.gb ? 'b' : (r.pa != null && r.pb != null && r.pa !== r.pb ? (r.pa > r.pb ? 'a' : 'b') : (r.w === 'a' || r.w === 'b' ? r.w : null)); return w ? { w: s[w], l: s[w === 'a' ? 'b' : 'a'] } : null; };
    const fill = () => { const q1 = outcome('QF1'), q2 = outcome('QF2'); slots.SF1.b = q2 ? q2.w : null; slots.SF2.b = q1 ? q1.w : null; const s1 = outcome('SF1'), s2 = outcome('SF2'); slots.FIN.a = s1 ? s1.w : null; slots.FIN.b = s2 ? s2.w : null; slots.TER.a = s1 ? s1.l : null; slots.TER.b = s2 ? s2.l : null; };
    fill();
    return { slots, res, outcome, complete };
  }
  const COPA_SVG = '<svg viewBox="0 0 100 130" aria-hidden="true"><defs><linearGradient id="gg" x1="0" x2="1"><stop offset="0" stop-color="#f6d66b"/><stop offset=".5" stop-color="#e5b94a"/><stop offset="1" stop-color="#b8860b"/></linearGradient></defs><path d="M25 8h50v30c0 20-12 32-25 34-13-2-25-14-25-34z" fill="url(#gg)"/><path d="M25 14H10c0 18 6 28 18 32M75 14h15c0 18-6 28-18 32" fill="none" stroke="url(#gg)" stroke-width="6" stroke-linecap="round"/><rect x="44" y="70" width="12" height="22" fill="url(#gg)"/><path d="M30 100h40l-6-10H36z" fill="url(#gg)"/><rect x="26" y="100" width="48" height="12" rx="3" fill="url(#gg)"/><rect x="32" y="112" width="36" height="10" rx="3" fill="#8a5d00"/></svg>';
  function bkOrigin(t) {
    const g = D.teams[t], r = E.standings(S.matches, D.teams, g).find(x => x.equipo === t); let o = `${r.pos}.º Grupo ${g}`;
    const rep = S.matches.find(m => /^Repechaje/.test(m.fase || '') && E.isPlayed(m));
    if (rep) { const [a, b] = E.goalsOf(rep); if ((a > b ? rep.local : rep.visita) === t) o += ' · vía repechaje'; }
    return o;
  }
  const BK = { e2: ['QF2', 'ELIMINATORIA 2', 0, 516, 'e'], e1: ['QF1', 'ELIMINATORIA 1', 1064, 516, 'e'], s1: ['SF1', 'SEMIFINAL 1', 256, 386, 's'], s2: ['SF2', 'SEMIFINAL 2', 808, 386, 's'], fi: ['FIN', 'GRAN FINAL', 512, 250, 'f'], te: ['TER', 'TERCER LUGAR', 512, 650, 't'] };
  function bkCard(id, M, pos) {
    const [k, title, x, y, kind] = BK[id], s = M.slots[k], r = M.res(k), o = M.outcome(k), ed = can('encuentros'), tied = r.ga != null && r.ga !== '' && r.ga === r.gb;
    const mm = s.a && s.b ? S.matches.find(m => m.grupo === 'KO' && ((m.local === s.a && m.visita === s.b) || (m.local === s.b && m.visita === s.a))) : null;
    const meta = mm && mm.fecha ? `${fdate(mm.fecha).replace(/^[A-Za-zÁÉÍÓÚáéíóúñ]{3,4}\.?\s(?=\d)/, '')}${mm.bloque ? ' · ' + mm.bloque + ' h' : ''}` : (kind === 't' ? 'Por confirmar' : 'Por definir');
    const cap = (side, team) => {
      if (!team) return s['l' + side];
      if (kind === 's' && side === 'b') return 'Ganador Elim. ' + (k === 'SF1' ? 2 : 1);
      if (kind === 't') return o ? (o.w === team ? 'Ganó' : 'Perdió') : 'Perdedor semifinal';
      return bkOrigin(team);
    };
    const row = (side, team, g, p) => {
      const win = o && o.w === team, lose = o && o.l === team;
      const sc = ed && s.a && s.b ? `<input class="ki" type="number" min="0" data-k="${k}" data-f="g${side}" value="${g ?? ''}" aria-label="Goles ${esc(team || '')}">${tied ? `<input class="ki pen" type="number" min="0" data-k="${k}" data-f="p${side}" value="${p ?? ''}" aria-label="Penales ${esc(team || '')}" title="Penales">` : ''}` : `<div class="bsc"><span>${g == null || g === '' ? '–' : g}</span>${tied && win ? `<em>${p != null ? 'PEN ' + p : 'PENALES'}</em>` : ''}</div>`;
      return `<div class="brow ${win ? 'w' : ''} ${lose ? 'l' : ''}"><div class="bcr">${team ? lg(team, 'm') : '<span class="bq">?</span>'}</div><div class="bnm"><b>${team ? esc(team) : esc(s['l' + side])}</b><small>${esc(cap(side, team))}</small></div>${sc}</div>`;
    };
    const st = pos ? `style="left:${x}px;top:${y}px;width:${kind === 'f' ? 260 : 220}px"` : '';
    return `<div class="bcard ${kind === 'f' ? 'final' : ''} ${kind === 't' ? 'ter' : ''}" ${st}><div class="bhd"><span>${title}</span><span>${meta}</span></div>${row('a', s.a, r.ga, r.pa)}${row('b', s.b, r.gb, r.pb)}</div>`;
  }
  function bkEdges(M) {
    const champ = M.outcome('FIN'), cw = champ ? champ.w : null, gold = k => { const o = M.outcome(k); return !!(cw && o && o.w === cw); };
    const path = (x1, y1, x2, y2, r = 9) => { const mx = (x1 + x2) / 2, dy = y2 < y1 ? -1 : 1, dx = x2 > x1 ? 1 : -1; return `M${x1},${y1} H${mx - dx * r} Q${mx},${y1} ${mx},${y1 + dy * r} V${y2 - dy * r} Q${mx},${y2} ${mx + dx * r},${y2} H${x2}`; };
    const E4 = [[220, 590, 256, 460, 'QF2'], [476, 460, 512, 341, 'SF1'], [1064, 590, 1028, 460, 'QF1'], [808, 460, 772, 341, 'SF2']];
    return `<defs><filter id="bkgl"><feGaussianBlur stdDeviation="4"/></filter></defs>` + E4.map(([a, b, c, d, k]) => { const p = path(a, b, c, d); return gold(k) ? `<path class="egl" d="${p}"/><path class="eg" d="${p}"/>` : `<path class="e1" d="${p}"/>`; }).join('') + [[220, 590], [476, 460], [1064, 590], [808, 460]].map(([a, b]) => `<circle class="dot" cx="${a}" cy="${b}" r="5"/>`).join('');
  }
  function vCruces() {
    const M = koModel(), champ = M.outcome('FIN'), copa = ASSETS.copa ? `<img src="${blobOf(ASSETS.copa)}" alt="Copa">` : COPA_SVG, anio = (D.edicion && D.edicion.anio) || '';
    const rep = S.matches.find(m => m.grupo === 'KO' && /^Repechaje/.test(m.fase || '') && E.isPlayed(m));
    const repTxt = rep ? `Repechaje · <b>${esc(rep.local)} ${E.goalsOf(rep).join(' – ')} ${esc(rep.visita)}</b>${rep.fecha ? ' · ' + fdate(rep.fecha) : ''}` : '';
    const ter = M.outcome('TER'), terNote = ter && (M.res('TER').ga == null || M.res('TER').ga === '') ? 'Tercer lugar · marcador por confirmar' : '';
    const plate = champ ? `<div class="bplate">${lg(champ.w, 'm')}<div><small>Campeón${anio ? ' ' + anio : ''}</small><b>${esc(champ.w)}</b></div></div>` : '';
    const ids = ['e2', 'e1', 's1', 's2', 'fi', 'te'];
    return `<section class="panel"><div class="panel-h"><span>Fase eliminatoria</span><span class="tag ${M.complete ? 'ok' : ''}">${M.complete ? 'Fase de grupos terminada' : 'Provisorio'}</span></div><div class="body">
      <div class="bkfit bkdesk"><div class="bk" id="bkstage">
        <div class="stripes"></div>
        <svg class="pitch" viewBox="0 0 1284 840" fill="none" stroke="var(--pitch)" stroke-opacity="var(--pitcho)" stroke-width="3"><line x1="642" y1="0" x2="642" y2="840"/><circle cx="642" cy="470" r="130"/><rect x="-2" y="320" width="150" height="260"/><rect x="1136" y="320" width="150" height="260"/></svg>
        <div class="bttl"><small>Dioses del Olimpo</small><b>Fase<br>eliminatoria</b><i></i></div><div class="bedi"><b>${anio}</b><small>Edición</small></div>
        <svg class="bedges" viewBox="0 0 1284 840">${bkEdges(M)}</svg>
        <div class="btrophy">${copa}</div>${plate}
        ${ids.map(id => bkCard(id, M, true)).join('')}
        <div class="bfoot"><span>${repTxt}</span><span>${terNote}</span></div>
      </div></div>
      <div class="bkmob">${champ ? `<div class="bplate m"><div class="bcopa">${copa}</div>${lg(champ.w, 'm')}<div><small>Campeón${anio ? ' ' + anio : ''}</small><b>${esc(champ.w)}</b></div></div>` : ''}
        <h3 class="bmh">Eliminatorias</h3>${bkCard('e1', M, false)}${bkCard('e2', M, false)}
        <h3 class="bmh">Semifinales</h3>${bkCard('s1', M, false)}${bkCard('s2', M, false)}
        <h3 class="bmh">Gran final</h3>${bkCard('fi', M, false)}
        <h3 class="bmh">Tercer lugar</h3>${bkCard('te', M, false)}
        ${repTxt ? `<p class="note" style="text-align:center">${repTxt}</p>` : ''}</div>
      <p class="note">Según las bases: los 2.º y 3.º de cada grupo juegan una eliminatoria (2.º cabeza de serie contra el 3.º del grupo opuesto). Los ganadores van a semifinales, donde esperan los 1.º. ${M.complete ? '' : 'Los cruces se ordenan solos con la tabla actual y quedan definitivos al terminar la fase de grupos.'} Emparejamiento de semifinales usado: el 1.º de cada grupo juega contra el ganador de la eliminatoria donde participó el 2.º del grupo opuesto (así no se repite un cruce de grupo). Semifinales y final: partido único.${can('encuentros') ? ' Como organización puedes anotar los resultados en cada cruce y el ganador avanza solo.' : ''}</p></div></section>`;
  }
  function fitK() { document.querySelectorAll('.bkfit').forEach(f => { const st = f.firstElementChild; if (!st || !f.clientWidth) return; const top = f.getBoundingClientRect().top + window.scrollY, av = window.innerHeight - top - 16, sc = Math.max(.5, Math.min(1, f.clientWidth / 1284, av / 840)); st.style.transform = `scale(${sc})`; st.style.marginLeft = Math.max(0, (f.clientWidth - 1284 * sc) / 2) + 'px'; f.style.height = (840 * sc) + 'px'; }); }
  window.addEventListener('resize', fitK);
  function bindCruces() {
    fitK(); setTimeout(fitK, 400);
    document.querySelectorAll('.ki').forEach(i => i.onchange = () => { const k = i.dataset.k, f = i.dataset.f; S.ko[k] = S.ko[k] || {}; S.ko[k][f] = i.value === '' ? null : +i.value; store.set('ko', S.ko); render(); });
  }

  /* ---------- bases ---------- */
  const BASES = [
    ['Reseña del campeonato', ['Dioses del Olimpo es un torneo de futbolito en la cancha de cemento de la universidad (7x7), organizado por el Centro de Alumnos de Ingeniería Eléctrica junto al departamento de deportes y recreación (DEFIDER).', 'Busca una instancia de participación deportiva masiva y recreativa que favorezca la integración entre alumnos, profesores y funcionarios del departamento.']],
    ['Quién puede participar e inscripción', ['Pueden participar alumnos matriculados, egresados (memoristas), exalumnos titulados, profesores y funcionarios del Departamento de Ingeniería Eléctrica de la UTFSM Casa Central. Los alumnos deben acreditar su condición de alumno regular.', 'Si se detecta una inscripción anómala, el jugador se elimina; si ya jugó, su equipo pierde ese partido.', 'Inscripción: $30.000 por equipo, pagados íntegros al inscribirse (no se aceptan abonos).', 'El delegado entrega la nómina al correo caa.eli@usm.cl: mínimo 6 y máximo 10 jugadores, más teléfono y correo del delegado. No hay excepciones por sobrecupo.', 'Entre el fin de la fase de grupos y la eliminatoria se puede agregar un solo jugador (de equipos eliminados o sin equipo), con costo adicional de $3.000.']],
    ['Formato del campeonato', ['Fase de grupos: todos contra todos dentro del grupo. Victoria 3 puntos, empate 1, derrota 0. Cada equipo juega al menos 3 partidos. Desempate: 1) puntos, 2) diferencia de goles, 3) tarjetas amarillas, 4) tarjetas rojas.', 'Fase eliminatoria: los 2.º y 3.º de cada grupo juegan una ronda para definir quién llega a semifinales, donde esperan los 1.º. Los 2.º son cabezas de serie y enfrentan a los 3.º del grupo opuesto.', 'Semifinales: partido único o ida y vuelta, según los equipos inscritos (se informa antes de comenzar). Los ganadores van a la final y los perdedores juegan por el tercer lugar.', 'Final: partido único por el título de campeón.', 'Desde la fase eliminatoria, un empate en tiempo reglamentario se define con tandas de 3 penales por equipo (sin tomar distancia; el pie de apoyo a un costado del balón).']],
    ['Asistencia, aplazamientos y clima', ['Se necesitan al menos 4 jugadores por equipo para jugar; si no, se pierde por default y el rival recibe 3 goles virtuales (no se suman a ningún jugador).', 'Si un equipo no puede jugar, debe avisar con TRES DÍAS de anticipación; de lo contrario el partido se da por perdido. Los equipos piden nuevo horario a la organización o en el CED. Si no se alcanza a avisar o hay un imprevisto de último momento, deciden los capitanes y los delegados del CAA.', 'Con clima adverso el partido no comienza; si ya está en juego se detiene para que capitanes, árbitros y delegados decidan, respetando el marcador y el tiempo jugado.']],
    ['Tarjetas', ['Dos amarillas en un partido equivalen a una roja.', 'Amarilla en 2 partidos consecutivos: suspensión del siguiente partido, salvo que se pague una multa de $1.000 antes del siguiente partido.', 'Roja (directa o por doble amarilla): suspensión de la siguiente fecha, salvo multa de $2.000 pagada antes del siguiente partido. Si reincide en roja, paga la multa y además queda suspendido.', 'El jugador expulsado debe salir de inmediato del encuentro. Las multas se pagan a la comisión organizadora (Centro de Alumnos, Edificio B-208).']],
    ['Reglas técnicas', ['Se espera hasta 5 minutos desde la hora programada, solo con motivo justificado.', 'Dos tiempos de 20 minutos con 5 de descanso, bajo cualquier eventualidad de marcador.', 'Cada equipo en cancha: mínimo 4 y máximo 6 jugadores (5 libres + arquero). Cambios ilimitados, con reingreso permitido.', 'Saque de esquina y saque lateral con las manos y por encima de la cabeza. El lateral no puede entrar al área roja sin dar un bote.', 'Faltas fuera del área: saque de costado a la altura de la falta. Dentro del área: penal.', 'Un gol vale solo si el último toque fue dentro de la mitad de cancha del equipo contrario. Los autogoles valen desde cualquier lugar y los goles de cabeza valen desde cualquier parte.', 'El arquero puede jugar con las manos dentro de su área. Si sale a jugar por el campo, cuenta como jugador de campo. Su saque con la mano no puede pasar la mitad de cancha sin dar un bote en su mitad; con el pie puede llegar a toda la cancha.', 'Los balones controlados por el arquero y puestos en el suelo se consideran jugados. El arquero no puede usar las manos ante un pase intencional con cualquier parte bajo la rodilla (se excluyen rebotes y pases indirectos); sí puede si fue de cabeza, pecho o muslo, siempre que el mismo jugador no levante el balón y lo entregue.', 'Toda agresión física o verbal a quien esté arbitrando o jugando se castiga con tarjeta roja, y los organizadores pueden expulsar del campeonato si la falta es grave.']],
    ['Hinchas y comportamiento', ['Para asistir como espectador hay que informar a la organización nombre, RUT y rol USM (si es alumno), a más tardar una hora antes del partido, por normativa de DEFIDER.', 'Está prohibido el consumo y el ingreso de alcohol, cigarros o cualquier droga al recinto. Jugadores: el equipo es expulsado del campeonato, y el jugador no puede participar ni asistir por 2 años. Árbitros: igual que un jugador si pertenecen a un equipo. Espectadores: 2 años sin entrar a la cancha ni participar.', 'Se pide vocabulario acorde con la situación deportiva a jugadores, árbitros y público.']],
    ['Contacto de la organización', ['Delegados de deportes CAA ELI: Pedro Valenzuela y Cristóbal Peñaloza.', 'Correo: caa.eli@usm.cl · Instagram: @CAA.ELI']]
  ];
  const vBases = () => `<section class="panel"><div class="panel-h"><span>Bases del campeonato</span><span class="tag">Borrador 2026</span></div><div class="body"><p class="note" style="margin-top:0">Estas son las bases de la edición anterior, pendientes de actualizar para este año. Revisa con la organización cualquier duda.</p>${BASES.map((b, i) => `<details class="bs" ${i === 0 ? 'open' : ''}><summary>${esc(b[0])}</summary>${b[1].map(p => `<p>${esc(p)}</p>`).join('')}</details>`).join('')}</div></section>`;

  /* ---------- inscripción de equipos desde el Excel ---------- */
  S.extra = store.get('extraTeams', []); S.priv = store.get('regPriv', {}); S.draft = null; S.draftMsg = '';
  const COLORS = { blanco: '#f2f2f2', negro: '#111111', verde: '#2e9b4f', azul: '#1f5fd0', rojo: '#d32f2f', amarillo: '#f4c20d', naranja: '#f28c1e', celeste: '#4fb3e8', morado: '#6b3fa0', violeta: '#6b3fa0', gris: '#8a8f98', dorado: '#d4a72c', rosado: '#e86fa3', rosa: '#e86fa3', cafe: '#6b4423', burdeo: '#7a1f2b', burdeos: '#7a1f2b', plomo: '#8a8f98', plateado: '#c0c4cc', turquesa: '#18b5b0', fucsia: '#d81b8a', lila: '#b28fd6' };
  const colorHex = n => { const k = E.norm(n || '').split(' ')[0]; return COLORS[k] || (/^#[0-9a-f]{6}$/i.test((n || '').trim()) ? n.trim() : null); };
  function initialsLogo(name) {
    const ini = name.split(/\s+/).map(w => w.replace(/[^A-Za-z0-9ÁÉÍÓÚÑ]/gi, '')[0] || '').join('').slice(0, 3).toUpperCase(), h = hash(name) % 360;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="hsl(${h},55%,32%)" stroke="#e5b94a" stroke-width="5"/><text x="50" y="62" font-family="Arial" font-weight="700" font-size="34" text-anchor="middle" fill="#fff">${ini}</text></svg>`;
    return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
  }
  function applyExtra() {
    S.extra.forEach(t => { D.teams[t.name] = t.grupo || 'S/G'; S.players[t.name] = t.jugadores.map(p => ({ nombre: p.nombre, capitan: p.capitan, delegado: p.delegado })); D.colors[t.name] = t.colores || []; if (LOGO[t.name]) { try { URL.revokeObjectURL(LOGO[t.name]); } catch (e) { } } LOGO[t.name] = blobOf(t.logo || initialsLogo(t.name)); });
  }
  const saveExtra = () => { store.set('extraTeams', S.extra); store.set('regPriv', S.priv); };

  async function inflateRaw(d) { const s = new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder(), files = {};
    let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('El archivo no es un Excel válido.');
    let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true), name = td.decode(u8.subarray(p + 46, p + 46 + nl));
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      files[name] = { method, data: u8.subarray(start, start + cs) }; p += 46 + nl + xl + cl;
    }
    const get = async nm => { const f = files[nm]; if (!f) return null; return f.method === 0 ? f.data : await inflateRaw(f.data); };
    return { names: Object.keys(files), get, text: async nm => { const b = await get(nm); return b ? td.decode(b) : null; } };
  }
  const colIdx = ref => { const m = /^([A-Z]+)/.exec(ref)[1]; let n = 0; for (const c of m) n = n * 26 + c.charCodeAt(0) - 64; return n; };
  const xml = s => new DOMParser().parseFromString(s, 'application/xml');
  async function shrinkImg(bytes, name) {
    const mime = /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.webp$/i.test(name) ? 'image/webp' : 'image/png';
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    try {
      const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      const k = Math.min(1, 256 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/webp', .85); return out.startsWith('data:image/webp') ? out : c.toDataURL('image/png');
    } catch (e) { return null; } finally { URL.revokeObjectURL(url); }
  }
  async function readXlsx(file) {
    const z = await unzip(await file.arrayBuffer());
    const wb = xml(await z.text('xl/workbook.xml') || ''), rels = xml(await z.text('xl/_rels/workbook.xml.rels') || '');
    let sheetPath = 'xl/worksheets/sheet1.xml';
    const sh = wb.getElementsByTagName('sheet')[0];
    if (sh) { const rid = sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id'); const rel = [...rels.getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === rid); if (rel) { const t = rel.getAttribute('Target'); sheetPath = t.startsWith('/') ? t.slice(1) : 'xl/' + t; } }
    const ss = []; const sst = await z.text('xl/sharedStrings.xml');
    if (sst) [...xml(sst).getElementsByTagName('si')].forEach(si => ss.push([...si.getElementsByTagName('t')].map(t => t.textContent).join('')));
    const sd = xml(await z.text(sheetPath)), cells = {};
    [...sd.getElementsByTagName('c')].forEach(c => { const r = c.getAttribute('r'), t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]; let val = ''; if (t === 's' && v) val = ss[+v.textContent] || ''; else if (t === 'inlineStr') val = [...c.getElementsByTagName('t')].map(x => x.textContent).join(''); else if (v) val = v.textContent; val = String(val).trim(); if (val !== '') cells[r] = val; });
    const rowOf = r => +/(\d+)$/.exec(r)[1], keys = Object.keys(cells);
    const rightOf = lbl => { const k = keys.find(r => E.norm(cells[r]) === lbl); if (!k) return ''; const row = rowOf(k), c0 = colIdx(k); const cand = keys.filter(r => rowOf(r) === row && colIdx(r) > c0).sort((a, b) => colIdx(a) - colIdx(b))[0]; return cand ? cells[cand] : ''; };
    const name = rightOf('nombre del equipo'), colores = [rightOf('color 1'), rightOf('color 2'), rightOf('color 3')].filter(Boolean);
    const hk = keys.find(r => E.norm(cells[r]) === 'nombre' && keys.some(q => rowOf(q) === rowOf(r) && /capit/.test(E.norm(cells[q]))));
    const jugadores = []; const priv = { delegado: {} };
    if (hk) {
      const hr = rowOf(hk), col = {}; keys.filter(r => rowOf(r) === hr).forEach(r => { const t = E.norm(cells[r]); if (t === 'nombre') col.n = colIdx(r); else if (/correo/.test(t)) col.c = colIdx(r); else if (/^rol/.test(t)) col.rol = colIdx(r); else if (t === 'rut') col.rut = colIdx(r); else if (/tel/.test(t)) col.t = colIdx(r); else if (/capit/.test(t)) col.cap = colIdx(r); else if (/delegad/.test(t)) col.del = colIdx(r); });
      const at = (row, ci) => { const k = keys.find(r => rowOf(r) === row && colIdx(r) === ci); return k ? cells[k] : ''; };
      for (let r = hr + 1; r <= hr + 14; r++) { const nm = col.n ? at(r, col.n) : ''; if (!nm) continue; const p = { nombre: nm, capitan: !!(col.cap && at(r, col.cap)), delegado: !!(col.del && at(r, col.del)), tieneRol: !!(col.rol && at(r, col.rol)), tieneRut: !!(col.rut && at(r, col.rut)) }; jugadores.push(p); if (p.delegado) priv.delegado = { nombre: nm, correo: col.c ? at(r, col.c) : '', telefono: col.t ? at(r, col.t) : '' }; }
    }
    let logo = null;
    try {
      const dn = z.names.find(n => /^xl\/drawings\/drawing\d+\.xml$/.test(n));
      if (dn) {
        const dr = xml(await z.text(dn)), drel = xml(await z.text('xl/drawings/_rels/' + dn.split('/').pop() + '.rels') || ''), map = {};
        [...drel.getElementsByTagName('Relationship')].forEach(r => map[r.getAttribute('Id')] = r.getAttribute('Target'));
        const pics = [];
        ['twoCellAnchor', 'oneCellAnchor'].forEach(tag => [...dr.getElementsByTagNameNS('*', tag)].forEach(a => { const bl = a.getElementsByTagNameNS('*', 'blip')[0], fr = a.getElementsByTagNameNS('*', 'from')[0]; if (!bl || !fr) return; const id = bl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed'), col = +fr.getElementsByTagNameNS('*', 'col')[0].textContent, row = +fr.getElementsByTagNameNS('*', 'row')[0].textContent; if (map[id]) pics.push({ target: map[id], col, row }); }));
        const best = pics.filter(p => p.row >= 3 && p.col >= 2)[0] || pics[pics.length - 1];
        if (best) { const path = best.target.startsWith('/') ? best.target.slice(1) : 'xl/' + best.target.replace('../', ''); const b = await z.get(path); if (b) logo = await shrinkImg(b, path); }
      }
    } catch (e) { logo = null; }
    return { name, colores: colores.map(colorHex).filter(Boolean), jugadores, priv, logo, colorNames: colores };
  }
  function draftIssues(d) {
    const err = [], warn = [];
    if (!d.name) err.push('No encontré el nombre del equipo (celda junto a «Nombre del Equipo»).');
    if (!d.jugadores.length) err.push('No encontré jugadores en la tabla.');
    if (d.jugadores.length && d.jugadores.length < 6) warn.push(`Tiene ${d.jugadores.length} jugadores y las bases piden mínimo 6.`);
    if (d.jugadores.length > 10) warn.push(`Tiene ${d.jugadores.length} jugadores y las bases permiten máximo 10.`);
    if (!d.jugadores.some(p => p.capitan)) warn.push('No hay capitán marcado.');
    const dl = d.jugadores.find(p => p.delegado);
    if (!dl) warn.push('No hay delegado marcado.'); else { if (!d.priv.delegado.correo) warn.push('Falta el correo del delegado.'); if (!d.priv.delegado.telefono) warn.push('Falta el teléfono del delegado.'); }
    const sr = d.jugadores.filter(p => !p.tieneRol).length; if (sr) warn.push(`${sr} jugador(es) sin rol USM: hay que acreditar que son alumnos regulares.`);
    if (!d.logo) warn.push('No encontré el logo; se usará un escudo con las iniciales.');
    if (S.extra.some(t => t.name === d.name) || (D.teams[d.name] && !S.extra.some(t => t.name === d.name))) warn.push('Ya existe un equipo con este nombre: al inscribir se reemplazan sus datos.');
    return { err, warn };
  }
  function vInscripciones() {
    const d = S.draft, iss = d ? draftIssues(d) : null;
    const prev = d ? `<div class="draft"><div class="dh">${d.logo ? `<img class="lg l" src="${d.logo}" alt="">` : lg('', '')}<div><h3>${esc(d.name || 'Sin nombre')}</h3><div class="chips">${d.colores.map(c => `<span class="chip" style="background:${c}"></span>`).join('')} <span class="note">${esc(d.colorNames.join(' · '))}</span></div></div></div>
      <div class="scroll"><table class="ft"><thead><tr><th class="l">Jugador</th><th>Capitán</th><th>Delegado</th></tr></thead><tbody>${d.jugadores.map(p => `<tr><td class="l">${esc(p.nombre)}</td><td>${p.capitan ? '✓' : ''}</td><td>${p.delegado ? '✓' : ''}</td></tr>`).join('')}</tbody></table></div>
      ${iss.err.map(x => `<p class="bad">⛔ ${esc(x)}</p>`).join('')}${iss.warn.map(x => `<p class="warn2">⚠ ${esc(x)}</p>`).join('')}
      <div class="tb"><div class="field" style="min-width:150px"><label for="dgrp">Grupo</label><select id="dgrp"><option value="">Sin grupo (asignar después)</option><option>A</option><option>B</option></select></div><button class="btn pri" id="dok" type="button" ${iss.err.length ? 'disabled' : ''}>Inscribir equipo</button><button class="btn" id="dno" type="button">Descartar</button></div></div>` : '';
    const list = S.extra.length ? S.extra.map(t => { const dl = (S.priv[t.name] || {}).delegado || {}; return `<div class="ins"><img class="lg m" src="${t.logo || initialsLogo(t.name)}" alt=""><div class="who"><b>${esc(t.name)}</b><small>${t.jugadores.length} jugadores${dl.nombre ? ' · Delegado: ' + esc(dl.nombre) : ''}${dl.correo ? ' · ' + esc(dl.correo) : ''}${dl.telefono ? ' · ' + esc(dl.telefono) : ''}</small></div><label class="note" for="g-${E.slug(t.name)}">Grupo</label><select id="g-${E.slug(t.name)}" data-grp="${esc(t.name)}" style="width:auto"><option value="" ${!t.grupo ? 'selected' : ''}>Sin grupo</option><option ${t.grupo === 'A' ? 'selected' : ''}>A</option><option ${t.grupo === 'B' ? 'selected' : ''}>B</option></select><button class="btn" data-del="${esc(t.name)}" type="button">Quitar</button></div>`; }).join('') : '<div class="empty">Todavía no se ha cargado ningún equipo desde un Excel.</div>';
    return `<div class="grid eq"><section class="panel"><div class="panel-h"><span>Inscribir un equipo</span></div><div class="body"><p class="note" style="margin-top:0">Sube el Excel «Listado de jugadores» que manda cada delegado. Leo el nombre del equipo, los colores, el logo y la tabla de jugadores (capitán y delegado). El RUT, el rol USM y los contactos no se publican: solo el nombre del delegado y su contacto quedan visibles aquí, para la organización.</p>
      <div class="field"><label for="xl">Archivo Excel (.xlsx o .xlsm)</label><input id="xl" type="file" accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></div>${S.draftMsg ? `<p class="bad">${esc(S.draftMsg)}</p>` : ''}${prev}</div></section>
      ${pnl('Equipos cargados desde Excel', list)}</div>`;
  }
  function bindInscripciones() {
    const xl = $('#xl'); if (xl) xl.onchange = async () => { const f = xl.files[0]; if (!f) return; S.draftMsg = ''; try { S.draft = await readXlsx(f); } catch (e) { S.draft = null; S.draftMsg = 'No pude leer ese archivo: ' + (e.message || 'formato no reconocido') + ' Prueba con el .xlsx original de la plantilla.'; } render(); };
    const ok = $('#dok'); if (ok) ok.onclick = () => {
      const d = S.draft, g = $('#dgrp').value, rec = { name: d.name.toUpperCase(), grupo: g, colores: d.colores, jugadores: d.jugadores.map(p => ({ nombre: p.nombre, capitan: p.capitan, delegado: p.delegado })), logo: d.logo };
      S.extra = S.extra.filter(t => t.name !== rec.name).concat(rec); S.priv[rec.name] = { delegado: d.priv.delegado }; saveExtra(); applyExtra(); S.draft = null; toast(`${rec.name} ya forma parte del campeonato${g ? ' (Grupo ' + g + ')' : ', pendiente de grupo'}.`); render();
    };
    const no = $('#dno'); if (no) no.onclick = () => { S.draft = null; render(); };
    document.querySelectorAll('[data-grp]').forEach(s => s.onchange = () => { const t = S.extra.find(x => x.name === s.dataset.grp); t.grupo = s.value; saveExtra(); applyExtra(); render(); });
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { const n = b.dataset.del; S.extra = S.extra.filter(t => t.name !== n); delete S.priv[n]; delete D.teams[n]; delete S.players[n]; delete LOGO[n]; saveExtra(); render(); });
  }

  /* ---------- render ---------- */
  /* ---------- distribución editable en todas las pestañas ---------- */
  const AUTO = ['tablas', 'goleadores', 'fixture', 'calendario', 'oraculo', 'cruces', 'equipos', 'bases', 'difusion', 'inscripciones', 'accesos'];
  const isBlk = n => n.nodeType === 1 && (n.tagName === 'SECTION' || /\b(card|panel|hero)\b/.test(n.className || ''));
  function flatten(nodes) {
    const out = []; let buf = [];
    const flush = () => { if (buf.length) { const d = document.createElement('div'); buf.forEach(x => d.appendChild(x)); out.push(d); buf = []; } };
    nodes.forEach(n => {
      if (n.nodeType !== 1) { if (n.textContent.trim()) buf.push(n); return; }
      if (isBlk(n)) { flush(); out.push(n); }
      else if (n.tagName === 'DIV' && [...n.children].some(isBlk)) { flush(); flatten([...n.childNodes]).forEach(x => out.push(x)); }
      else buf.push(n);
    });
    flush(); return out;
  }
  function autoWrap(page, html) {
    const t = document.createElement('div'); t.innerHTML = html;
    const blocks = flatten([...t.childNodes]), defs = {}, R = {}, seen = {}, n = blocks.length;
    blocks.forEach((el, i) => {
      const h = el.querySelector('.panel-h span, h2, h3, .blabel'), name = (h ? h.textContent : '').trim().replace(/\s+/g, ' ').slice(0, 40) || 'Bloque ' + (i + 1);
      let id = E.slug(name) || 'b' + i; if (seen[id]) id += '-' + (++seen[id]); else seen[id] = 1;
      defs[id] = { t: name, span: +el.dataset.span || (n === 2 ? 6 : 12) }; R[id] = () => el.outerHTML;
    });
    PAGES[page] = { key: 'layout_' + page, defs, perm: 'encuentros', note: 'La distribución de esta pestaña se guarda en el Google Sheet y la ven todos.' };
    const L = getLayout(page), hid = L.order.filter(k => L.b[k].hidden);
    return blocksView(page, null, R) + (hid.length ? `<div hidden aria-hidden="true">${hid.map(k => R[k]()).join('')}</div>` : '');
  }

  /* ---------- editor visual de la página (dueño) ---------- */
  const pathOf = el => { const a = []; let n = el; while (n && n.id !== 'view') { const p = n.parentElement; if (!p) return null; a.unshift(Array.prototype.indexOf.call(p.children, n)); n = p; } return a.join('.'); };
  const byPath = p => { let n = $('#view'); for (const i of String(p).split('.')) { n = n && n.children[+i]; } return n || null; };
  const edits = () => { look.edits = look.edits || {}; look.edits.txt = look.edits.txt || {}; look.edits.img = look.edits.img || {}; return look.edits; };
  const imgStyle = (el, v) => { el.style.width = v.w ? v.w + 'px' : ''; el.style.height = v.w ? 'auto' : ''; el.style.maxWidth = v.w ? 'none' : ''; el.style.transform = (v.dx || v.dy) ? `translate(${v.dx || 0}px,${v.dy || 0}px)` : ''; el.style.position = (v.dx || v.dy) ? 'relative' : ''; };
  function applyEdits() {
    const r = route(), ed = look.edits || {};
    Object.entries(ed.txt || {}).forEach(([k, v]) => { const [rr, p] = k.split('|'); if (rr !== r) return; const el = byPath(p); if (el && el.children.length === 0) el.textContent = v; });
    Object.entries(ed.img || {}).forEach(([k, v]) => { const [rr, p] = k.split('|'); if (rr !== r) return; const el = byPath(p); if (el && el.tagName === 'IMG') imgStyle(el, v); });
  }
  const EDITING = () => document.body.classList.contains('editing');
  const TXT_SEL = '#view h2, #view h3, #view h4, #view p, #view .note, #view summary, #view .panel-h > span, #view label, #view .hero small, #view .hero b, #view .tag';
  let selImg = null;
  function editBar() {
    let b = $('#editbar');
    if (!EDITING()) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'editbar'; document.body.appendChild(b); }
    const k = selImg ? route() + '|' + pathOf(selImg) : null, v = k ? ((look.edits || {}).img || {})[k] || {} : {}, w = Math.round(selImg ? selImg.getBoundingClientRect().width : 0);
    b.innerHTML = `<b>✏️ Modo edición</b><span>Toca un texto para escribirlo. Arrastra una imagen para moverla.</span>${selImg ? `<label>Tamaño <input id="ed-w" type="range" min="16" max="480" value="${v.w || w}"> <output>${v.w || w}px</output></label><button class="btn" id="ed-ri" type="button">Imagen original</button>` : '<span class="ed-h">(toca una imagen para cambiar su tamaño)</span>'}<button class="btn" id="ed-rp" type="button">Deshacer cambios de esta página</button><button class="btn pri" id="ed-ok" type="button">Listo</button>`;
    const w_ = $('#ed-w'); if (w_) { w_.oninput = () => { const x = edits().img[k] = Object.assign(edits().img[k] || {}, { w: +w_.value }); imgStyle(selImg, x); b.querySelector('output').textContent = w_.value + 'px'; }; w_.onchange = () => saveLook(); }
    const ri = $('#ed-ri'); if (ri) ri.onclick = () => { delete edits().img[k]; imgStyle(selImg, {}); saveLook(); editBar(); };
    $('#ed-rp').onclick = () => { const r = route(), ed = edits(); [ed.txt, ed.img].forEach(o => Object.keys(o).forEach(x => { if (x.split('|')[0] === r) delete o[x]; })); saveLook(); selImg = null; render(); };
    $('#ed-ok').onclick = () => setEditing(false);
  }
  function markEditable() {
    if (!EDITING()) return;
    document.querySelectorAll(TXT_SEL).forEach(el => { if (el.children.length || el.closest('table,.match,.tc,.hdr-live,button,a')) return; el.setAttribute('contenteditable', 'true'); el.setAttribute('spellcheck', 'false'); });
    document.querySelectorAll('#view img').forEach(i => i.setAttribute('draggable', 'false'));
  }
  function setEditing(on) {
    document.body.classList.toggle('editing', !!on); selImg = null;
    if (!on) document.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
    markEditable(); editBar(); const f = $('#editfab'); if (f) f.textContent = on ? '✏️ Editando…' : '✏️ Editar página';
  }
  function editFab() {
    let f = $('#editfab');
    if (!can('accesos')) { if (f) f.remove(); if (EDITING()) setEditing(false); return; }
    if (!f) { f = document.createElement('button'); f.id = 'editfab'; f.type = 'button'; f.className = 'btn pri'; f.textContent = '✏️ Editar página'; f.onclick = () => setEditing(!EDITING()); document.body.appendChild(f); }
  }
  document.addEventListener('focusout', e => {
    if (!EDITING() || !e.target.getAttribute || e.target.getAttribute('contenteditable') !== 'true' || !e.target.closest('#view')) return;
    const p = pathOf(e.target); if (p == null) return; const k = route() + '|' + p, v = e.target.textContent.trim();
    if (!v) { delete edits().txt[k]; saveLook(); return; }
    if (edits().txt[k] !== v) { edits().txt[k] = v; saveLook(); toast('Texto guardado.'); }
  });
  document.addEventListener('click', e => {
    if (!EDITING()) return;
    const img = e.target.closest && e.target.closest('#view img');
    if (e.target.closest('#view a, #view button, #view summary')) e.preventDefault();
    if (img) { selImg = img; document.querySelectorAll('#view img.ed-sel').forEach(x => x.classList.remove('ed-sel')); img.classList.add('ed-sel'); editBar(); }
  }, true);
  document.addEventListener('pointerdown', e => {
    if (!EDITING()) return; const img = e.target.closest && e.target.closest('#view img'); if (!img) return;
    const k = route() + '|' + pathOf(img), cur = edits().img[k] || {}, sx = e.clientX - (cur.dx || 0), sy = e.clientY - (cur.dy || 0); let moved = false;
    const mv = ev => { moved = true; const x = edits().img[k] = Object.assign(edits().img[k] || {}, { dx: Math.round(ev.clientX - sx), dy: Math.round(ev.clientY - sy) }); imgStyle(img, x); };
    const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); if (moved) saveLook(); };
    document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up); e.preventDefault();
  });
  (() => { const st = document.createElement('style'); st.textContent = `body.editing #view [contenteditable=true]{outline:1px dashed var(--accent,#2f6fed);outline-offset:2px;cursor:text;min-width:1em}body.editing #view [contenteditable=true]:focus{outline:2px solid var(--accent,#2f6fed);background:rgba(47,111,237,.08)}body.editing #view img{cursor:move;touch-action:none;outline:1px dashed rgba(47,111,237,.6)}body.editing #view img.ed-sel{outline:2px solid var(--accent,#2f6fed)}#editfab{position:fixed;left:14px;bottom:62px;z-index:60}#editbar{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:70;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;max-width:96vw;padding:10px 14px;border-radius:14px;background:var(--card,#fff);border:1px solid var(--line,#ccd);box-shadow:0 8px 30px rgba(0,0,0,.28);font-size:13px}#editbar .ed-h{opacity:.7}#editbar input[type=range]{vertical-align:middle;width:140px}`; document.head.appendChild(st); })();

  function render() {
    const r = route(); renderChrome(r);
    let html, guard = false;
    const need = { mesa: 'mesa', difusion: 'difusion', planillas: 'difusion', accesos: 'accesos', inscripciones: 'inscripciones' }[r];
    if (need && !can(need)) guard = true;
    if (guard) html = vAcceso(true);
    else if (r === 'acceso') html = vAcceso(false);
    else if (r.startsWith('equipo-')) { const t = teamBySlug(r.slice(7)); html = t ? vEquipo(t) : vEquipos(); }
    else if (r.startsWith('partido-')) html = vPartido(r.slice(8));
    else html = ({ inicio: vInicio, tablas: vTablas, goleadores: vGoleadores, fixture: vFixture, equipos: vEquipos, mesa: vMesa, oraculo: vOraculo, difusion: vDifusion, planillas: vPlanillas, calendario: vCalendario, accesos: vAccesos, cruces: vCruces, bases: vBases, inscripciones: vInscripciones }[r] || vInicio)();
    if (!guard && AUTO.includes(r)) html = autoWrap(r, html);
    $('#view').innerHTML = html;
    bindAcceso();
    if (!guard) {
      if (r === 'inicio') bindInicio();
      if (r === 'mesa') bindMesa();
      if (r === 'oraculo') bindOraculo();
      if (r === 'difusion') bindDifusion();
      if (r === 'calendario') bindCalendario();
      if (r === 'accesos') bindAccesos();
      if (r === 'cruces') bindCruces();
      if (r === 'inscripciones') bindInscripciones();
      if (AUTO.includes(r)) bindBlocks(r);
      if (r === 'planillas') { const p = $('#print'); if (p) p.onclick = () => { try { window.print(); } catch (e) { toast('Imprimir no está disponible en esta vista previa.'); } }; }
    }
    applyEdits(); editFab(); markEditable();
    setTimeout(celebrate, 350);
    const f = $('#follow'); if (f) f.onclick = () => { const m = S.matches.find(x => x.id === +r.slice(8)); S.following[m.id] = !S.following[m.id]; render(); toast(S.following[m.id] ? 'Listo, te avisaremos de goles y tarjetas (demo).' : 'Dejaste de seguir este partido.'); };
  }

  $('#accbtn').onclick = () => { location.hash = '#acceso'; render(); };
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  /* ---------- apariencia (dueño y organización) ---------- */
  const COLS = [['accent', 'Color principal'], ['bar', 'Dorado (detalles y barras)'], ['bg', 'Fondo'], ['ink', 'Texto'], ['live', 'En vivo']];
  const COL0 = { light: { accent: '#1559d6', bar: '#e5b94a', bg: '#e9eff8', ink: '#0b1b3b', live: '#d62839' }, dark: { accent: '#2f7be0', bar: '#e5b94a', bg: '#071220', ink: '#f2f6fb', live: '#ff5a5a' } };
  const FD = [['Oswald', "'Oswald','Arial Narrow',sans-serif"], ['Bebas Neue', "'Bebas Neue','Oswald','Arial Narrow',sans-serif"], ['Barlow Condensed', "'Barlow Condensed','Arial Narrow',sans-serif"], ['Montserrat', "'Montserrat','Arial',sans-serif"], ['Georgia (serif)', "Georgia,'Times New Roman',serif"]];
  const FB = [['Source Sans 3', "'Source Sans 3',system-ui,sans-serif"], ['Montserrat', "'Montserrat','Arial',sans-serif"], ['Barlow Condensed', "'Barlow Condensed','Arial Narrow',sans-serif"], ['Sistema', "system-ui,-apple-system,'Segoe UI',Arial,sans-serif"], ['Georgia (serif)', "Georgia,'Times New Roman',serif"]];
  const OPD = { light: 76, dark: 62 }, POD = { light: 30, dark: 100 }, PBD = { light: 6, dark: 5 };
  const hx = h => { h = (h || '#000000').replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16) || 0); };
  const mixc = (a, b, t) => '#' + hx(a).map((v, i) => Math.round(v + (hx(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
  const rgba = (h, a) => `rgba(${hx(h).join(',')},${a})`;
  const lk0 = { css: null, defs: null };
  function lookCSS() {
    let css = '';
    ['light', 'dark'].forEach(th => {
      const set = (look.col || {})[th] || {}, c = Object.assign({}, COL0[th], set); let v = '';
      if (set.accent) v += `--accent:${c.accent};--p1:${mixc(c.accent, '#ffffff', .25)};--p2:${mixc(c.accent, '#000000', .38)};--hbtn:${c.accent};`;
      if (set.bar) v += `--bar:${c.bar};--gold:${th === 'light' ? mixc(c.bar, '#000000', .35) : c.bar};--goldbg:${rgba(c.bar, th === 'light' ? .24 : .15)};`;
      if (set.bg) v += `--bg:${c.bg};--ov1:${rgba(c.bg, .55)};--ov2:${rgba(c.bg, th === 'light' ? .93 : .85)};`;
      if (set.ink) v += `--ink:${c.ink};--headink:${c.ink};`;
      if (set.live) v += `--live:${c.live};`;
      const o = (look.op || {})[th]; if (o != null) v += `--panel:rgba(${th === 'light' ? '255,255,255' : '9,24,46'},${o / 100});`;
      const po = (look.po || {})[th]; if (po != null) v += `--sbo:${po / 100};`;
      if (look.pb != null) v += `--sbf:blur(${look.pb}px) ${th === 'light' ? 'saturate(.5) brightness(1.25)' : 'brightness(.5) saturate(1.1)'};`;
      if (v) css += `:root[data-theme="${th}"]{${v}}\n`;
    });
    if (look.fs) css += `main{zoom:${look.fs / 100}}\n`;
    if (look.nf) css += `nav.tabs a{font-size:${look.nf}px}\n`;
    if (look.hf) css += `.brand h1{font-size:${look.hf}px}\n`;
    if (look.fd) css += `:root{--font-d:${look.fd}}\n`;
    if (look.fb) css += `:root{--font-b:${look.fb}}\n`;
    if (look.r != null) css += `.card,.panel,.tcard,.mc,.chat-panel,.confirm,.hero,.tile{border-radius:${look.r}px}\n`;
    if (look.blur != null) css += `.card,.panel,.tcard,.mc,.chat-panel,.confirm,.tile{backdrop-filter:blur(${look.blur}px) saturate(1.25);-webkit-backdrop-filter:blur(${look.blur}px) saturate(1.25)}\n`;
    return css;
  }
  function applyLook() {
    let st = $('#lookcss'); if (!st) { st = document.createElement('style'); st.id = 'lookcss'; $('#theme').after(st); }
    st.textContent = lookCSS();
    const t = look.t || {}, h1 = $('.brand h1'), sm = $('.brand small'), ft = $('footer.credits');
    if (!lk0.defs) lk0.defs = { h1: h1.textContent, sm: sm.textContent, ft: ft.innerHTML };
    h1.textContent = t.title || lk0.defs.h1; sm.textContent = t.sub || lk0.defs.sm;
    ft.innerHTML = (t.c1 || t.c2) ? `<b>${esc(t.c1 != null && t.c1 !== '' ? t.c1 : 'Dioses del Olimpo · Edición 2026')}</b><br>${esc(t.c2 != null && t.c2 !== '' ? t.c2 : 'Creado por Pedro Valenzuela · Parte de la propiedad intelectual del Centro de Alumnos de Ingeniería Eléctrica (CAA ELI), UTFSM · 2026')}` : lk0.defs.ft;
    $('#brandlogo').src = lookImg.logo || ZEUS.caa;
    document.documentElement.style.setProperty('--stadium', 'url("' + (lookImg.bg || blobOf(ASSETS.stadium)) + '")');
  }
  const saveLook = () => { store.set('look', look); applyLook(); };
  const setP = (path, v) => { let o = look; for (let i = 0; i < path.length - 1; i++) o = o[path[i]] = o[path[i]] || {}; const k = path[path.length - 1]; if (v == null || v === '') delete o[k]; else o[k] = v; saveLook(); };
  function lookFab() {
    let fb = $('#lookfab');
    if (!can('apariencia')) { if (fb) fb.remove(); const d = $('#lookdrawer'); if (d) d.remove(); return; }
    if (!fb) { fb = document.createElement('button'); fb.id = 'lookfab'; fb.type = 'button'; fb.className = 'btn pri'; fb.textContent = '🎨 Apariencia'; fb.setAttribute('aria-label', 'Apariencia'); fb.onclick = () => lookDrawer(!$('#lookdrawer')); document.body.appendChild(fb); }
  }
  function fileData(file, max, png) {
    return new Promise(res => { const fr = new FileReader(); fr.onerror = () => res(null); fr.onload = () => { const im = new Image(); im.onerror = () => res(null); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL(png ? 'image/png' : 'image/jpeg', .82)); }; im.src = fr.result; }; fr.readAsDataURL(file); });
  }
  function lookDrawer(open) {
    let d = $('#lookdrawer');
    if (open === false) { if (d) d.remove(); return; }
    const th = document.documentElement.getAttribute('data-theme') || 'light', set = ((look.col || {})[th]) || {}, c = Object.assign({}, COL0[th], set);
    const prev = d ? [...d.querySelectorAll('details')].map(x => x.open) : [], sc = d ? d.scrollTop : 0;
    if (!d) { d = document.createElement('aside'); d.id = 'lookdrawer'; d.setAttribute('aria-label', 'Editor de apariencia'); document.body.appendChild(d); }
    const sl = (id, lab, min, max, val, unit) => `<label class="ldr" for="${id}"><span>${lab}</span><output id="${id}o">${val}${unit}</output><input id="${id}" type="range" min="${min}" max="${max}" value="${val}" data-unit="${unit}"></label>`;
    const sel = (id, lab, opts, cur) => `<label class="ldr" for="${id}"><span>${lab}</span><select id="${id}">${opts.map(([n, v]) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const t = look.t || {}, hide = look.hide || {}, tn = look.tabs || {};
    d.innerHTML = `<div class="ld-h"><b>Apariencia</b><button type="button" id="ldx" aria-label="Cerrar editor">✕</button></div>
      <p class="note" style="margin:0 0 10px">Los cambios se ven al instante y se guardan en este navegador. Estás editando el <b>modo ${th === 'light' ? 'claro' : 'oscuro'}</b>; cambia el modo arriba para ajustar el otro.</p>
      <details open><summary>Colores</summary>${COLS.map(([k, n]) => `<div class="ldr"><span>${n}</span><input type="color" data-col="${k}" value="${c[k]}" aria-label="${n}"><button type="button" class="ldz" data-colz="${k}" ${set[k] ? '' : 'disabled'} aria-label="Restablecer ${n}">↺</button></div>`).join('')}</details>
      <details><summary>Vidrio y bordes</summary>${sl('ldop', 'Opacidad de los paneles', 20, 100, (look.op || {})[th] ?? OPD[th], '%')}${sl('ldbl', 'Desenfoque del vidrio', 0, 30, look.blur ?? 14, 'px')}${sl('ldr', 'Bordes redondeados', 0, 36, look.r ?? 20, 'px')}</details>
      <details><summary>Fondo</summary>${sl('ldpo', 'Intensidad de la foto', 0, 100, (look.po || {})[th] ?? POD[th], '%')}${sl('ldpb', 'Desenfoque de la foto', 0, 20, look.pb ?? PBD[th], 'px')}
        <div class="ldr"><span>Foto de fondo</span><input type="file" id="ldbg" accept="image/*" aria-label="Subir foto de fondo"><button type="button" class="ldz" id="ldbgz" ${lookImg.bg ? '' : 'disabled'}>Quitar</button></div></details>
      <details><summary>Letras</summary>${sl('ldfs', 'Tamaño del texto de las páginas', 80, 130, look.fs ?? 100, '%')}${sl('ldnf', 'Tamaño del menú', 11, 20, look.nf ?? 14, 'px')}${sl('ldhf', 'Tamaño del título superior', 18, 40, look.hf ?? 26, 'px')}${sel('ldfd', 'Títulos y marcadores', FD, look.fd || FD[0][1])}${sel('ldfb', 'Texto', FB, look.fb || FB[0][1])}</details>
      <details><summary>Textos y logo</summary>
        <label class="ldr" for="ldt1"><span>Título</span><input id="ldt1" data-t="title" value="${esc(t.title || '')}" placeholder="${esc((lk0.defs || {}).h1 || 'Dioses del Olimpo')}"></label>
        <label class="ldr" for="ldt2"><span>Subtítulo</span><input id="ldt2" data-t="sub" value="${esc(t.sub || '')}" placeholder="${esc((lk0.defs || {}).sm || '')}"></label>
        <label class="ldr" for="ldt3"><span>Créditos, línea 1</span><input id="ldt3" data-t="c1" value="${esc(t.c1 || '')}" placeholder="Dioses del Olimpo · Edición 2026"></label>
        <label class="ldr" for="ldt4"><span>Créditos, línea 2</span><input id="ldt4" data-t="c2" value="${esc(t.c2 || '')}" placeholder="Creado por Pedro Valenzuela · …"></label>
        <div class="ldr"><span>Logo</span><input type="file" id="ldlg" accept="image/*" aria-label="Subir logo"><button type="button" class="ldz" id="ldlgz" ${lookImg.logo ? '' : 'disabled'}>Quitar</button></div>
        ${sel('lddt', 'Modo por defecto de los visitantes', [['Claro', 'light'], ['Oscuro', 'dark']], look.dtheme || 'light')}</details>
      <details><summary>Pestañas</summary><p class="note" style="margin:0 0 6px">Cambia el nombre, el orden, o escóndelas del menú (las páginas siguen existiendo).</p>${tabsAll().map(([k, n], i, arr) => `<div class="ldr ldtab"><input data-tn="${k}" value="${esc(tn[k] || '')}" placeholder="${n}" aria-label="Nombre de ${n}"><span class="ldmv"><button type="button" class="ldz" data-mv="${k}" data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir ${n}">▲</button><button type="button" class="ldz" data-mv="${k}" data-d="1" ${i === arr.length - 1 ? 'disabled' : ''} aria-label="Bajar ${n}">▼</button></span>${TABS_STAFF.some(x => x[0] === k) ? '<span class="note" style="grid-column:1/-1;margin:0">Solo la ve el equipo</span>' : `<label class="ldchk" style="grid-column:1/-1"><input type="checkbox" data-th="${k}" ${hide[k] ? '' : 'checked'} ${k === 'inicio' ? 'disabled' : ''}> visible en el menú</label>`}</div>`).join('')}</details>

      <details><summary>Respaldo</summary><p class="note" style="margin:0 0 6px">Copia estos ajustes (sin fotos) para llevarlos a otro navegador o guardarlos.</p><textarea id="ldjson" rows="4" aria-label="Ajustes en texto">${esc(JSON.stringify(look))}</textarea><div style="display:flex;gap:8px;margin-top:6px"><button type="button" class="btn" id="ldapp">Aplicar texto</button></div></details>
      <div class="ld-f"><button type="button" class="btn" id="ldreset">Restablecer todo</button><button type="button" class="btn pri" id="ldok">Listo</button></div>`;
    d.querySelectorAll('details').forEach((x, i) => { if (prev[i] != null) x.open = prev[i]; });
    d.scrollTop = sc;
    const out = (el, v) => { const o = $('#' + el.id + 'o'); if (o) o.textContent = v + el.dataset.unit; };
    const rng = (id, f) => { const el = $('#' + id); el.oninput = () => { out(el, el.value); f(+el.value); }; };
    $('#ldx').onclick = $('#ldok').onclick = () => lookDrawer(false);
    d.querySelectorAll('[data-col]').forEach(i => i.oninput = () => { setP(['col', th, i.dataset.col], i.value); const z = d.querySelector(`[data-colz="${i.dataset.col}"]`); if (z) z.disabled = false; });
    d.querySelectorAll('[data-colz]').forEach(b => b.onclick = () => { setP(['col', th, b.dataset.colz], null); lookDrawer(true); });
    rng('ldop', v => setP(['op', th], v)); rng('ldbl', v => setP(['blur'], v)); rng('ldr', v => setP(['r'], v)); rng('ldpo', v => setP(['po', th], v)); rng('ldpb', v => setP(['pb'], v)); rng('ldfs', v => setP(['fs'], v === 100 ? null : v)); rng('ldnf', v => setP(['nf'], v === 14 ? null : v)); rng('ldhf', v => setP(['hf'], v === 26 ? null : v));
    $('#ldfd').onchange = e => setP(['fd'], e.target.value === FD[0][1] ? null : e.target.value); $('#ldfb').onchange = e => setP(['fb'], e.target.value === FB[0][1] ? null : e.target.value);
    d.querySelectorAll('[data-t]').forEach(i => i.oninput = () => setP(['t', i.dataset.t], i.value.trim() ? i.value : null));
    $('#lddt').onchange = e => { setP(['dtheme'], e.target.value === 'light' ? null : e.target.value); toast('Los visitantes nuevos verán el modo ' + (e.target.value === 'light' ? 'claro' : 'oscuro') + ' al entrar.'); };
    d.querySelectorAll('[data-tn]').forEach(i => i.oninput = () => { setP(['tabs', i.dataset.tn], i.value.trim() || null); renderChrome(route()); });
    d.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => { const arr = tabsAll().map(x => x[0]), i = arr.indexOf(b.dataset.mv), j = i + +b.dataset.d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; setP(['order'], arr); renderChrome(route()); lookDrawer(true); });
    d.querySelectorAll('[data-th]').forEach(i => i.onchange = () => { setP(['hide', i.dataset.th], i.checked ? null : true); renderChrome(route()); });
    const img = (inp, key, max, png) => { $(inp).onchange = async e => { const f = e.target.files[0]; if (!f) return; const u = await fileData(f, max, png); if (!u) { toast('No pude leer esa imagen.'); return; } lookImg[key] = u; try { localStorage.setItem(lk('lookImg'), JSON.stringify(lookImg)); } catch (x) { delete lookImg[key]; toast('La imagen es muy pesada para guardarla en este navegador.'); } applyLook(); lookDrawer(true); }; };
    img('#ldbg', 'bg', 1600, false); img('#ldlg', 'logo', 256, true);
    const rm = (id, key) => { $(id).onclick = () => { delete lookImg[key]; store.set('lookImg', lookImg); applyLook(); lookDrawer(true); }; };
    rm('#ldbgz', 'bg'); rm('#ldlgz', 'logo');
    $('#ldapp').onclick = () => { try { const j = JSON.parse($('#ldjson').value); if (!j || typeof j !== 'object' || Array.isArray(j)) throw 0; look = j; saveLook(); renderChrome(route()); lookDrawer(true); toast('Ajustes aplicados.'); } catch (e) { toast('Ese texto no es un respaldo válido.'); } };
    $('#ldreset').onclick = () => { look = {}; lookImg = {}; store.set('look', look); store.set('lookImg', lookImg); applyLook(); renderChrome(route()); lookDrawer(true); toast('Apariencia restablecida.'); };
  }

  const applyTheme = t => { document.documentElement.setAttribute('data-theme', t); const b = $('#themebtn'); if (b) { b.textContent = t === 'light' ? '🌙 Modo oscuro' : '☀ Modo claro'; b.setAttribute('aria-label', t === 'light' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'); } };
  let theme = store.get('theme', look.dtheme || 'light'); if (theme !== 'dark') theme = 'light'; applyTheme(theme);
  $('#themebtn').onclick = () => { theme = theme === 'light' ? 'dark' : 'light'; store.set('theme', theme); applyTheme(theme); if ($('#lookdrawer')) lookDrawer(true); };
  if (ENV === 'test') { $('#demobar').style.display = ''; $('#demobtn').style.display = 'none'; $('#demox').style.display = 'none'; document.title = 'PRUEBAS · ' + document.title; } else $('#demobar').style.display = 'none';
  function hydrate() { S.extra = store.get('extraTeams', []); S.priv = store.get('regPriv', {}); S.sort = store.get('sorteo', null) || SD0(); S.prog = Object.assign(PROG0(), store.get('prog', {})); S.ko = HIST ? JSON.parse(JSON.stringify(D.ko || {})) : store.get('ko', {}); look = store.get('look', {}); loadReal(); applyLook(); }
  const layKeys = () => lkeys().filter(isLay).sort();
  const sig = () => SHARED.concat(PRIVK).map(k => rawGet(k)).join('|') + layKeys().map(k => k + rawGet(k)).join('|') + JSON.stringify(SRV.pron);
  setInterval(async () => {
    if (document.hidden || PT || Object.keys(PEND).length) return;
    const a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return; if (EDITING()) return;
    const before = sig(); if (!(await pull())) return;
    if (sig() !== before) { applyPron(); hydrate(); render(); }
  }, 25000);
  loadReal(); applyLook(); render(); initChat();
  { const s0 = sig() + '|' + SRV.rol + '|' + SRV.email; PULLP.then(async ok => { if (!ok) return; S.user = SRV.email || null; S.role = SRV.rol; if (S.role === 'owner') { await loadRoles(); if (route() === 'acceso') { const a0 = document.activeElement; if (!(a0 && /INPUT|TEXTAREA|SELECT/.test(a0.tagName))) render(); } } const ae = document.activeElement; if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return; if (sig() + '|' + SRV.rol + '|' + SRV.email !== s0) { applyPron(); hydrate(); render(); } }); }
})();
