(function MODULE(){
  if(window.Asistente) return;
  var esc=function(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
  var norm=function(s){return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();};
  var MES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'],DIA=['dom','lun','mar','mié','jue','vie','sáb'];
  var fdate=function(f){if(!f)return 'fecha por confirmar';var p=String(f).split('-');if(p.length<3)return String(f);var d=new Date(+p[0],+p[1]-1,+p[2]);return DIA[d.getDay()]+' '+(+p[2])+' '+MES[+p[1]-1];};
  var ord=function(a,b){var x=(a.fecha||'9999-99-99')+' '+(a.hora||'99:99'),y=(b.fecha||'9999-99-99')+' '+(b.hora||'99:99');return x<y?-1:x>y?1:(parseFloat(a.id)||0)-(parseFloat(b.id)||0);};
  var STOP={ing:1,del:1,los:1,las:1,gan:1,semi:1,dep:1,fc:1};
  var CSS=['.as-fab{position:fixed;right:18px;bottom:18px;z-index:9990;display:flex;align-items:center;gap:10px;background:var(--as-c2);color:#fff;border:0;border-radius:99px;padding:6px 16px 6px 6px;font-family:inherit;font-weight:600;font-size:15px;cursor:pointer;box-shadow:0 6px 24px rgba(0,0,0,.35)}',
  '.as-face{position:relative;overflow:hidden;border-radius:50%;background:#fff;flex:none;display:flex;align-items:center;justify-content:center}',
  '.as-fab .as-face{width:44px;height:44px}.as-h .as-face{width:40px;height:40px}',
  '.as-face svg{width:90%;height:90%}',
  '.as-panel{position:fixed;right:18px;bottom:84px;z-index:9991;width:min(390px,calc(100vw - 28px));height:min(560px,calc(100% - 110px));background:var(--as-bg);color:var(--as-ink);border:1px solid var(--as-line);border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.35);display:none;flex-direction:column;overflow:hidden;font-family:inherit;font-size:14.5px;line-height:1.4;text-transform:none;letter-spacing:normal}',
  '.as-panel.open{display:flex}',
  '.as-h{background:linear-gradient(90deg,var(--as-c1),var(--as-c2));color:#fff;padding:10px 14px;display:flex;align-items:center;gap:10px}',
  '.as-h div{flex:1;line-height:1.15}.as-h b{display:block;font-size:17px}.as-h small{opacity:.85;font-size:12px}',
  '.as-x{background:none;border:0;color:#fff;font-size:26px;line-height:1;cursor:pointer;padding:0 4px}',
  '.as-msgs{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px}',
  '.as-m{max-width:90%;padding:9px 12px;border-radius:14px;background:var(--as-bub);word-wrap:break-word}',
  '.as-m.me{align-self:flex-end;background:var(--as-c2);color:#fff}',
  '.as-m .as-sub{display:block;font-size:12px;opacity:.75}',
  '.as-m .as-r{margin:5px 0}',
  '.as-m table{border-collapse:collapse;width:100%;font-size:12.5px;margin-top:4px}',
  '.as-m th,.as-m td{padding:3px 4px;text-align:center;border-bottom:1px solid var(--as-line)}',
  '.as-m th:nth-child(2),.as-m td:nth-child(2){text-align:left}',
  '.as-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}',
  '.as-chip{border:1px solid var(--as-chipc);color:var(--as-chipc);background:transparent;border-radius:99px;padding:5px 11px;font-family:inherit;font-size:13px;font-weight:600;cursor:pointer}',
  '.as-sug{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px;border-top:1px solid var(--as-line)}',
  '.as-f{display:flex;gap:8px;padding:10px 12px;border-top:1px solid var(--as-line)}',
  '.as-f input{flex:1;min-width:0;border:1px solid var(--as-line);border-radius:10px;padding:10px;font-family:inherit;font-size:14.5px;background:var(--as-inp);color:var(--as-ink)}',
  '.as-f button{border:0;border-radius:10px;padding:0 16px;background:var(--as-c2);color:#fff;font-family:inherit;font-weight:700;cursor:pointer}',
  '@media print{.as-fab,.as-panel{display:none!important}}'].join('\n');
  function isDark(){var ink=getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();var m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(ink);if(m)return (parseInt(m[1],16)*.299+parseInt(m[2],16)*.587+parseInt(m[3],16)*.114)>140;return document.documentElement.dataset.theme==='dark';}
  window.Asistente={init:function(cfg){
    var st=document.createElement('style');st.textContent=CSS;document.head.appendChild(st);
    var fab=document.createElement('button');fab.type='button';fab.className='as-fab noprint';fab.setAttribute('aria-expanded','false');
    fab.innerHTML='<span class="as-face"></span><span>Pregúntale a '+esc(cfg.name)+'</span>';
    var panel=document.createElement('div');panel.className='as-panel noprint';panel.setAttribute('role','dialog');panel.setAttribute('aria-label',cfg.name+', '+cfg.role);
    panel.innerHTML='<div class="as-h"><span class="as-face"></span><div><b>'+esc(cfg.name)+'</b><small>'+esc(cfg.role)+'</small></div><button type="button" class="as-x" aria-label="Cerrar">×</button></div><div class="as-msgs"></div><div class="as-sug"></div><form class="as-f"><input type="text" placeholder="Pregúntame algo" autocomplete="off" aria-label="Pregunta"><button type="submit">Enviar</button></form>';
    document.body.appendChild(fab);document.body.appendChild(panel);
    var msgs=panel.querySelector('.as-msgs'),inp=panel.querySelector('input'),sug=panel.querySelector('.as-sug');
    var faces=[fab.querySelector('.as-face'),panel.querySelector('.as-face')];
    function paintFaces(){faces.forEach(function(f){try{cfg.face(f);}catch(e){}});}
    function skin(){var d=isDark(),c=cfg.colors;[fab,panel].forEach(function(el){var s=el.style;s.setProperty('--as-c1',c[0]);s.setProperty('--as-c2',c[1]);s.setProperty('--as-bg',d?'#0d1e36':'#ffffff');s.setProperty('--as-ink',d?'#eaf1fb':'#14233b');s.setProperty('--as-line',d?'rgba(255,255,255,.18)':'rgba(20,35,59,.16)');s.setProperty('--as-bub',d?'#1b3354':'#e8eef9');s.setProperty('--as-inp',d?'#14294a':'#f3f5f9');s.setProperty('--as-chipc',d?'#9cc2ff':c[1]);});}
    function add(html,me,chips){var m=document.createElement('div');m.className='as-m'+(me?' me':'');m.innerHTML=html;if(chips&&chips.length){var w=document.createElement('div');w.className='as-chips';chips.forEach(function(c){var b=document.createElement('button');b.type='button';b.className='as-chip';b.textContent=c;b.setAttribute('data-q',c);w.appendChild(b);});m.appendChild(w);}msgs.appendChild(m);msgs.scrollTop=msgs.scrollHeight;}
    function mline(m){var s=m.played?'<b>'+esc(m.a||'Por definir')+'</b> '+esc(m.sa)+'–'+esc(m.sb)+' <b>'+esc(m.b||'Por definir')+'</b>':'<b>'+esc(m.a||'Por definir')+'</b> vs <b>'+esc(m.b||'Por definir')+'</b>';var meta=[];if(m.secName)meta.push(m.secName);if(m.fase)meta.push(m.fase);meta.push(m.when||(fdate(m.fecha)+(m.hora?' · '+m.hora:'')));if(m.lugar)meta.push(m.lugar);return '<div class="as-r">'+s+'<span class="as-sub">'+esc(meta.join(' · '))+'</span></div>';}
    function list(ms,max){return ms.slice(0,max).map(mline).join('');}
    function tkey(s){return norm(s).replace(/^ing /,'');}
    function findSec(n,M){var r=null;(M.sections||[]).forEach(function(s){s.words.forEach(function(w){if((' '+n+' ').indexOf(' '+norm(w)+' ')>=0)r=s;});});return r;}
    function findTeams(n,M){var words=n.split(' '),best=0,out=[];var al=M.alias||{};Object.keys(al).forEach(function(k){if(words.indexOf(k)>=0&&M.teams.indexOf(al[k])>=0){out.push({t:al[k],s:2});best=2;}});
      M.teams.forEach(function(t){var nt=norm(t);if(!nt)return;var sc=0;if((' '+n+' ').indexOf(' '+nt+' ')>=0)sc=2;else{var tk=nt.split(' ').filter(function(w){return w.length>=3&&!STOP[w];});if(tk.length){var h=tk.filter(function(w){return words.indexOf(w)>=0;}).length;sc=h/tk.length;if(sc<.5)sc=0;}}
        if(sc>0){out.push({t:t,s:sc});if(sc>best)best=sc;}});
      var seen={};return out.filter(function(o){if(o.s<best||seen[tkey(o.t)])return false;seen[tkey(o.t)]=1;return true;}).map(function(o){return o.t;});}
    function tbl(t){var h='<b>'+esc(t.title)+'</b><table><tr><th>#</th><th>Equipo</th>'+t.cols.map(function(c){return '<th>'+esc(c[0])+'</th>';}).join('')+'</tr>';t.rows.forEach(function(r,i){h+='<tr><td>'+(i+1)+'</td><td>'+esc(r.n)+'</td>'+t.cols.map(function(c){return '<td>'+esc(r[c[1]]==null?'':r[c[1]])+'</td>';}).join('')+'</tr>';});return h+'</table>';}
    function note(M){return M.note?'<span class="as-sub">'+esc(M.note)+'</span>':'';}
    function champs(M,sec){var cs=(M.champions||[]).filter(function(c){return !sec||c.sec===sec.id;});var got=cs.filter(function(c){return c.champ;});
      if(got.length){return {html:got.map(function(c){return '<div class="as-r"><b>'+esc(c.title)+'</b>: campeón <b>'+esc(c.champ)+'</b>'+(c.sub?', subcampeón '+esc(c.sub):'')+(c.ter?', 3.º lugar '+esc(c.ter):'')+'</div>';}).join('')+(cs.length>got.length?'<div class="as-r">Aún sin definir: '+esc(cs.filter(function(c){return !c.champ;}).map(function(c){return c.title;}).join(', '))+'.</div>':'')+note(M)};}
      var fin=(M.matches||[]).filter(function(m){return m.final&&!m.played&&(!sec||m.sec===sec.id);}).sort(ord);
      return {html:'Todavía no hay campeón definido.'+(fin.length?' La final es:'+list(fin,4):'')+note(M)};}
    function teamAns(t,M,n,sec){var tn=tkey(t),mine=M.matches.filter(function(m){return (tkey(m.a)===tn||tkey(m.b)===tn)&&(!sec||m.sec===sec.id);}).sort(ord);var nx=mine.filter(function(m){return !m.played;}),ls=mine.filter(function(m){return m.played;}).reverse();
      var wantRes=/resultado|ultimo|como le fue|marcador|gano|perdio|quedo/.test(n),wantNext=/cuando|hora|juega|proximo|siguiente|donde|cancha|que dia/.test(n);var h='<b>'+esc(t)+'</b>';
      if(M.teamInfo&&M.teamInfo[t])h+='<div class="as-r">'+esc(M.teamInfo[t])+'</div>';
      var pos=[];(M.tables||[]).forEach(function(tb){tb.rows.forEach(function(r,i){if(tkey(r.n)===tn)pos.push((i+1)+'.º en '+tb.title+' ('+(r.pts!=null?r.pts+' pts':r.pg+' victorias')+')');});});
      if(pos.length&&!wantNext&&!wantRes)h+='<div class="as-r">Posición: '+esc(pos.join(' · '))+'</div>';
      if(!mine.length)return {html:h+'<div class="as-r">No encuentro partidos de este equipo.</div>'};
      if(!wantRes&&nx.length)h+='<div class="as-r"><b>'+(wantNext?'Próximos':'Próximo')+'</b></div>'+list(nx,wantNext?3:1);
      if(wantNext&&!nx.length&&ls.length)h+='<div class="as-r">Ya jugó todos sus partidos. <b>Últimos resultados</b></div>'+list(ls,3);else if(!wantNext&&ls.length)h+='<div class="as-r"><b>'+(wantRes?'Últimos resultados':'Último resultado')+'</b></div>'+list(ls,wantRes?3:1);
      if(!nx.length&&!ls.length)h+='<div class="as-r">Aún no hay partidos programados.</div>';
      return {html:h+note(M)};}
    var TOP=[['genero',/genero|mixto|mixta|hombres|mujeres|varones|damas|sexo/],['tiempomuerto',/tiempo muerto/],['duracion',/duracion|cuanto dura|cuanto duran|cuantos minutos|tiempos de|sets/],['puntaje',/puntaje|cuantos puntos|puntos da|puntos por|puntua|vale ganar/],['desempate',/desempate|empatan|empate|penal|tiros libres|lanzamientos|tiempo extra/],['wo',/\bw o\b|walkover|no se presenta|no llega/],['sanciones',/sancion|tarjeta|suspen|expuls|disciplina/],['jugadores',/cuantos jugadores|cuantos son|nomina|inscrip|plantel|suplente|banca/],['formato',/modalidad|formato|como se juega|como funciona|reglas|reglamento|de que trata|fases/]];
    var LABEL={genero:'Género en cancha',duracion:'Duración',puntaje:'Puntajes',desempate:'Desempates',sanciones:'Sanciones',wo:'W.O.',jugadores:'Jugadores por equipo',tiempomuerto:'Tiempos muertos'};
    function faqAns(sec,tp,M){var fq=M.faq[sec.id]||{};var body=fq[tp]||fq.formato||'';var lab=tp==='formato'?'Formato y reglas':(LABEL[tp]||tp);var h='<b>'+esc(sec.title)+' · '+esc(lab)+'</b><div class="as-r">'+esc(body)+'</div>';if(tp==='formato'&&M.rulesBy&&M.rulesBy[sec.id]&&M.rulesBy[sec.id].length)h+='<ul>'+M.rulesBy[sec.id].map(function(r){return '<li>'+esc(r)+'</li>';}).join('')+'</ul>';var cs=['genero','puntaje','desempate','duracion'].filter(function(k){return k!==tp;}).map(function(k){return LABEL[k]+' en '+sec.title;});cs.push('Próximos partidos de '+sec.title);return {html:h,chips:cs};}
    function reply(q){var n=norm(q),M=cfg.model(),sec=findSec(n,M);var ms=M.matches.filter(function(m){return !sec||m.sec===sec.id;});var has=function(re){return re.test(n);};
      var secChips=(M.sections||[]).map(function(s){return s.title;});
      if(!n||has(/^(hola|holi|buenas|buen dia|buenos dias|buenas tardes|hey|ayuda|quien eres|que haces)/))return {html:esc(cfg.hello),chips:cfg.chips};
      if(M.faq){var tp=null;for(var k2=0;k2<TOP.length;k2++){if(TOP[k2][1].test(n)){tp=TOP[k2][0];break;}}
        if(tp&&!findTeams(n,M).length){if(sec)return faqAns(sec,tp,M);if(tp==='formato')return {html:'¿De qué deporte quieres saber?',chips:secChips};var parts=(M.sections||[]).filter(function(s){return M.faq[s.id]&&M.faq[s.id][tp];}).map(function(s){return '<div class="as-r"><b>'+esc(s.title)+'</b>: '+esc(M.faq[s.id][tp])+'</div>';});if(parts.length)return {html:'<b>'+esc(LABEL[tp]||tp)+'</b>'+parts.join('')};}}
      if(has(/regla|bases|como se juega|reglamento|formato|cuantos jugadores|duracion|como funciona|de que trata|que es /)){var rl=M.rulesBy?(sec?M.rulesBy[sec.id]:null):(M.rules||cfg.rules);if(M.rulesBy&&!sec)return {html:'¿De qué deporte quieres saber las reglas?',chips:secChips};return {html:(cfg.about&&!sec?'<div class="as-r">'+esc(cfg.about)+'</div>':'')+'<ul>'+(rl||[]).map(function(r){return '<li>'+esc(r)+'</li>';}).join('')+'</ul>'};}
      var teams=findTeams(n,M);
      if(teams.length&&teams.length<=3&&!has(/campeon|podio/)){if(teams.length===2){var a=tkey(teams[0]),b=tkey(teams[1]);var vs=M.matches.filter(function(m){var x=tkey(m.a),y=tkey(m.b);return (x===a&&y===b)||(x===b&&y===a);}).sort(ord);if(vs.length)return {html:'<b>'+esc(teams[0])+' y '+esc(teams[1])+'</b>'+list(vs,3)+note(M)};}
        return {html:teams.map(function(t){return teamAns(t,M,n,sec).html;}).join('<hr>')};}
      if(has(/campeon|ganador del torneo|quien gano|podio|subcampeon|tercer lugar/))return champs(M,sec);
      if(has(/llave|cuartos|semifinal|semis|eliminatoria|playoff|fase final|final/)){var ko=ms.filter(function(m){return m.ko;}).sort(ord);if(!ko.length)return {html:'No hay fases finales cargadas'+(sec?' para '+esc(sec.title):'')+'.'};return {html:'<b>Fases finales</b>'+list(ko,8)+note(M)};}
      if(has(/tabla|posicion|clasificacion|puntaje|ranking|grupo|como va|como van|puntos/)){var tb=(M.tables||[]).filter(function(t){return !sec||t.sec===sec.id;});if(!tb.length)return {html:'Este torneo no tiene tabla de posiciones.'};if(!sec&&tb.length>1&&M.sections&&M.sections.length)return {html:'¿De qué deporte quieres la tabla?',chips:secChips};return {html:tb.slice(0,4).map(tbl).join('<br>')+note(M)};}
      if(has(/resultado|ultimo|marcador|como quedo|como salio|score/)){var pl=ms.filter(function(m){return m.played;}).sort(ord).reverse();if(!pl.length)return {html:'Todavía no hay resultados cargados'+(sec?' de '+esc(sec.title):'')+'.'};return {html:'<b>Últimos resultados</b>'+list(pl,6)+note(M)};}
      if(has(/donde|sede|lugar|cancha|estadio/)&&cfg.where&&!has(/cuando|hora/))return {html:esc(cfg.where)};
      if(has(/cuando|hora|juega|proximo|siguiente|calendario|fixture|programacion|partidos|que dia|hoy|semana|esta semana|agenda/)){var t0=new Date(),iso=t0.getFullYear()+'-'+('0'+(t0.getMonth()+1)).slice(-2)+'-'+('0'+t0.getDate()).slice(-2);var nx=ms.filter(function(m){return !m.played;}).sort(ord);var hoy=has(/hoy/);if(hoy){var h2=nx.filter(function(m){return m.fecha===iso;});if(h2.length)return {html:'<b>Partidos de hoy</b>'+list(h2,8)};}
        if(!nx.length){var pl2=ms.filter(function(m){return m.played;}).sort(ord).reverse();return {html:'No quedan partidos pendientes'+(sec?' de '+esc(sec.title):'')+'.'+(pl2.length?' Estos son los últimos resultados:'+list(pl2,4):'')+note(M)};}
        return {html:(hoy?'Hoy no hay partidos. ':'')+'<b>Próximos partidos</b>'+list(nx,6)+note(M)};}
      if(sec&&M.faq)return faqAns(sec,'formato',M);
      return {html:'No estoy seguro de haber entendido. Puedo contarte de partidos, tablas, resultados, reglas o de un equipo en particular.',chips:cfg.chips};}
    function ask(q){add(esc(q),true);var r;try{r=reply(q);}catch(e){r={html:'Tuve un problema leyendo los datos. Intenta de nuevo en un momento.'};}setTimeout(function(){add(r.html,false,r.chips);},120);}
    function open(o){skin();if(o)paintFaces();panel.classList.toggle('open',o);fab.setAttribute('aria-expanded',o?'true':'false');if(o)setTimeout(function(){inp.focus();},50);}
    fab.addEventListener('click',function(){open(!panel.classList.contains('open'));});
    panel.querySelector('.as-x').addEventListener('click',function(){open(false);});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&panel.classList.contains('open'))open(false);});
    panel.querySelector('form').addEventListener('submit',function(e){e.preventDefault();var v=inp.value.trim();if(!v)return;inp.value='';ask(v);});
    panel.addEventListener('click',function(e){var b=e.target.closest('[data-q]');if(b)ask(b.getAttribute('data-q'));});
    (cfg.suggest||[]).forEach(function(s){var b=document.createElement('button');b.type='button';b.className='as-chip';b.textContent=s;b.setAttribute('data-q',s);sug.appendChild(b);});
    skin();paintFaces();add(esc(cfg.hello),false,cfg.chips);
    new MutationObserver(skin).observe(document.documentElement,{attributes:true});
  }};
})();