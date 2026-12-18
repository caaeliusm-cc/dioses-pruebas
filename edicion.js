/* Selector de edición de Dioses del Olimpo: lee ediciones.json (si no está, usa la lista por defecto) */
(function () {
  const BASE = window.ED_BASE || '', CUR = window.ED_CUR || 2026;
  const DEF = [{ anio: 2027, ruta: '2027/', estado: 'Próximamente' }, { anio: 2026, ruta: '', estado: 'Finalizada' }];
  const draw = list => {
    const bar = document.querySelector('.brand > div:last-child'); if (!bar) return; let w = document.getElementById('edsel'); if (w) w.remove();
    w = document.createElement('div'); w.id = 'edsel'; w.className = 'edsel';
    w.innerHTML = '<button type="button" class="acc" id="edbtn" aria-haspopup="true" aria-expanded="false">Edición ' + CUR + ' <span class="edcar">▾</span></button><div class="edmenu" id="edmenu" hidden><div class="edh">Ediciones</div>' +
      list.slice().sort((a, b) => b.anio - a.anio).map(e => '<a class="edi' + (e.anio === CUR ? ' on' : '') + '" href="' + BASE + e.ruta + '"><b>' + e.anio + '</b><small>' + (e.estado || '') + '</small></a>').join('') + '</div>';
    bar.insertBefore(w, bar.firstChild);
    const btn = w.querySelector('#edbtn'), m = w.querySelector('#edmenu');
    btn.onclick = ev => { ev.stopPropagation(); m.hidden = !m.hidden; btn.setAttribute('aria-expanded', String(!m.hidden)); };
  };
  document.addEventListener('click', ev => { const m = document.getElementById('edmenu'); if (m && !m.hidden && !ev.target.closest('#edsel')) m.hidden = true; });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { const m = document.getElementById('edmenu'); if (m) m.hidden = true; } });
  draw(DEF);
  try { fetch(BASE + 'ediciones.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).then(j => { if (Array.isArray(j) && j.length) draw(j); }).catch(() => { }); } catch (e) { }
})();
