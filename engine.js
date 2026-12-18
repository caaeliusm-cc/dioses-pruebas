/* Motor del campeonato: tabla, goleadores, crónicas y lector de mensajes de la mesa.
   Sin DOM, para poder probarlo aparte. */
(function (root) {
  const norm = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
  const slug = s => norm(s).replace(/ /g, '-');

  function lev(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  const tokenMatch = (t, words) => words.some(w => w === t || (t.length >= 4 && w.length >= 4 && lev(t, w) <= (t.length >= 7 ? 2 : 1)));

  const goalsOf = m => {
    if (m.eventos && m.eventos.length) {
      let l = 0, v = 0;
      m.eventos.forEach(e => {
        if (e.tipo === 'gol') (e.equipo === m.local ? l++ : v++);
        if (e.tipo === 'autogol') (e.equipo === m.local ? v++ : l++);
      });
      return [l, v];
    }
    return [m.gl, m.gv];
  };
  const isPlayed = m => m.estado === 'finalizado';
  const isLive = m => m.estado === 'en_vivo';

  function standings(matches, teams, grupo) {
    const t = {};
    Object.keys(teams).filter(k => teams[k] === grupo).forEach(k => t[k] = { equipo: k, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, dif: 0, pts: 0, am: 0, ro: 0 });
    matches.filter(m => m.grupo === grupo && isPlayed(m)).forEach(m => {
      const [gl, gv] = goalsOf(m); if (gl == null || gv == null) return;
      const a = t[m.local], b = t[m.visita]; if (!a || !b) return;
      (m.eventos || []).forEach(ev => { const x = t[ev.equipo]; if (x) { if (ev.tipo === 'amarilla') x.am++; if (ev.tipo === 'roja') x.ro++; } });
      a.pj++; b.pj++; a.gf += gl; a.gc += gv; b.gf += gv; b.gc += gl;
      if (gl > gv) { a.pg++; b.pp++; a.pts += 3; } else if (gl < gv) { b.pg++; a.pp++; b.pts += 3; } else { a.pe++; b.pe++; a.pts++; b.pts++; }
    });
    return Object.values(t).map(x => (x.dif = x.gf - x.gc, x)).sort((x, y) => y.pts - x.pts || y.dif - x.dif || x.am - y.am || x.ro - y.ro || y.gf - x.gf || x.equipo.localeCompare(y.equipo)).map((x, i) => (x.pos = i + 1, x));
  }

  function scorers(matches, teams) {
    const s = {};
    matches.forEach(m => (m.eventos || []).forEach(e => {
      if (e.tipo !== 'gol' || !e.jugador) return;
      const club = e.de || e.equipo, k = club + '|' + e.jugador;
      (s[k] = s[k] || { jugador: e.jugador, equipo: club, grupo: teams[club] || '-', goles: 0 }).goles++;
    }));
    return Object.values(s).sort((a, b) => b.goles - a.goles || a.jugador.localeCompare(b.jugador)).map((x, i) => (x.pos = i + 1, x));
  }

  const ord = n => n + '°';
  function chronicle(matches, teams) {
    const out = [];
    const key = m => m.fin ? 'z' + String(m.fin).padStart(15, '0') : (m.fecha || '') + ' ' + (m.bloque || '') + ' ' + String(m.id).padStart(4, '0');
    const done = matches.filter(m => m.grupo && isPlayed(m)).sort((a, b) => key(a).localeCompare(key(b)));
    done.map((last, i) => [last, i]).slice(-5).reverse().forEach(([last, i]) => {
      const g = last.grupo, [gl, gv] = goalsOf(last);
      if (g === 'KO') {
        const w0 = gl > gv ? last.local : gl < gv ? last.visita : null, l0 = w0 === last.local ? last.visita : w0 === last.visita ? last.local : null, fase = last.fase || 'fase eliminatoria';
        const t0 = w0 ? (last.fase === 'Gran final' ? `${w0} venció ${Math.max(gl, gv)}-${Math.min(gl, gv)} a ${l0} en la gran final y se coronó campeón del torneo.` : `${w0} venció ${Math.max(gl, gv)}-${Math.min(gl, gv)} a ${l0} en ${/^[A-ZÁÉÍÓÚ]/.test(fase) ? fase.charAt(0).toLowerCase() + fase.slice(1) : fase}.`) : `${last.local} y ${last.visita} igualaron ${gl}-${gl === gv ? gv : gv} en ${fase.charAt(0).toLowerCase() + fase.slice(1)} y lo definieron por penales.`;
        out.push({ tipo: 'cronica', fecha: last.fecha, grupo: g, texto: t0, local: last.local, visita: last.visita, ganador: w0, marcador: gl + '-' + gv, matchId: last.id }); return;
      }
      const tab = standings(done.slice(0, i + 1), teams, g);
      const win = gl > gv ? last.local : gl < gv ? last.visita : null;
      const lose = win === last.local ? last.visita : win === last.visita ? last.local : null;
      const row = k => tab.find(x => x.equipo === k);
      const gls = (last.eventos || []).filter(e => e.tipo === 'gol' && e.equipo === win);
      const names = [...new Set(gls.map(e => e.jugador))];
      let txt;
      if (win) {
        const w = row(win);
        txt = `Con su triunfo ${Math.max(gl, gv)}-${Math.min(gl, gv)} ante ${lose}, ${win} ${w.pos === 1 ? 'queda primero' : 'sube al ' + ord(w.pos) + ' lugar'} del Grupo ${g} con ${w.pts} puntos`;
        if (names.length) txt += `, con goles de ${names.join(' y ')}`;
        txt += '.';
        if (w.pos <= 2) txt += ` Con esto se mantiene entre los dos primeros del grupo y avanza en su camino a la siguiente ronda.`;
      } else {
        txt = `${last.local} y ${last.visita} igualaron ${gl}-${gv} en el Grupo ${g}. Ambos suman un punto y la tabla sigue apretada.`;
      }
      out.push({ tipo: 'cronica', fecha: last.fecha, grupo: g, texto: txt, local: last.local, visita: last.visita, ganador: win, marcador: gl + '-' + gv, matchId: last.id });
    });
    matches.filter(m => m.estado === 'por reprogramar').forEach(m => out.push({ tipo: 'aviso', fecha: null, grupo: m.grupo, local: m.local, visita: m.visita, matchId: m.id, texto: `${m.local} vs ${m.visita} (Grupo ${m.grupo}) está pendiente de reprogramación. Se avisará la nueva fecha aquí.` }));
    matches.filter(isLive).forEach(m => { const [a, b] = goalsOf(m); out.unshift({ tipo: 'vivo', fecha: m.fecha, grupo: m.grupo, texto: `En juego: ${m.local} ${a}-${b} ${m.visita}.`, local: m.local, visita: m.visita, marcador: a + '-' + b, matchId: m.id }); });
    return out;
  }

  /* Lector de mensajes de la mesa: "Gol de Blackout, marcó Pedro Valenzuela" */
  function parseMesa(texto, match, players) {
    const T = norm(texto), words = T.split(' ');
    let tipo = null;
    if (/autogol|en contra/.test(T)) tipo = 'autogol';
    else if (/amarill/.test(T)) tipo = 'amarilla';
    else if (/roja|expuls/.test(T)) tipo = 'roja';
    else if (/\bgol|anot|marc|convirti/.test(T)) tipo = 'gol';
    const teamScore = k => {
      const toks = norm(k).split(' ').filter(Boolean);
      if (T.includes(norm(k))) return 1;
      return toks.filter(t => tokenMatch(t, words)).length / toks.length;
    };
    const cands = [match.local, match.visita];
    const sc = cands.map(teamScore);
    let equipo = null;
    if (sc[0] !== sc[1] && Math.max(...sc) >= 0.5) equipo = cands[sc[0] > sc[1] ? 0 : 1];
    const pScore = (p) => { const toks = norm(p).split(' ').filter(Boolean); return toks.length ? toks.filter(t => tokenMatch(t, words)).length / toks.length : 0; };
    let best = null;
    (equipo ? [equipo] : cands).forEach(k => (players[k] || []).forEach(p => { const s = pScore(p.nombre); if (s >= 0.5 && (!best || s > best.s)) best = { s, jugador: p.nombre, equipo: k }; }));
    const jugador = best ? best.jugador : null;
    if (!equipo && best) equipo = best.equipo;
    const dudas = [];
    if (!tipo) dudas.push('tipo de evento');
    if (!equipo) dudas.push('equipo');
    if (!jugador) dudas.push('jugador');
    return { tipo, equipo, jugador, dudas };
  }

  /* Oráculo: 3 puntos por resultado exacto, 1 por acertar ganador o empate */
  function scorePred(p, m) {
    if (!p || !isPlayed(m)) return null;
    const [a, b] = goalsOf(m); if (a == null || b == null) return null;
    if (p[0] === a && p[1] === b) return 3;
    return Math.sign(p[0] - p[1]) === Math.sign(a - b) ? 1 : 0;
  }
  function leaderboard(matches, users) {
    return users.map(u => {
      let pts = 0, ex = 0, ac = 0, n = 0;
      matches.forEach(m => { const s = scorePred(u.preds[m.id], m); if (s == null) return; n++; pts += s; if (s === 3) ex++; if (s >= 1) ac++; });
      return { nombre: u.nombre, pts, exactos: ex, aciertos: ac, jugados: n };
    }).sort((a, b) => b.pts - a.pts || b.exactos - a.exactos || a.nombre.localeCompare(b.nombre)).map((x, i) => (x.pos = i + 1, x));
  }

  const api = { tokenMatch, norm, slug, standings, scorers, chronicle, parseMesa, goalsOf, isPlayed, isLive, scorePred, leaderboard };
  if (typeof module !== 'undefined') module.exports = api; else root.Engine = api;
})(this);
