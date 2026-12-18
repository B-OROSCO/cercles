// Onglets Évènements, Anniversaires et Chronologie : listes, calendriers et frise.
import * as d3 from 'd3';
import { col, today, DT, EVENT_TYPES, ET, normBirth } from '../model.js';
import { dataTable } from '../table.js';
import { personOptions, psortToggle } from '../psort.js';
import { timeline, KINDS, typeName } from '../timeline.js';
import { keep } from '../keep.js';
import { monthWeeks, birthdaysIn, unionsIn, byDay, JOURS, upcoming, NOCES } from '../calendar.js';
import { commit, view } from '../main.js';
import { $, D, MOIS, avatar, cById, circleOptions, dayText, esc, fdate, fm, modal, pById, pColor, plural } from './core.js';
import { filesBox, hydrateFiles } from './fiche.js';
import { eEdit } from './personnes.js';

/* ---------- évènements : liste et calendriers ---------- */
const evIcon = e => ET.get(e.type)?.icone || '📌';
const typeOptions = (v, empty) => (empty ? `<option value="">${empty}</option>` : '') + EVENT_TYPES.map(t => `<option value="${t.id}" ${t.id === v ? 'selected' : ''}>${t.icone} ${esc(t.nom)}</option>`).join('');
const now0 = new Date();
const EV = keep('evenements', { vue: 'mois', y: now0.getFullYear(), m: now0.getMonth(), type: '', bday: true }, { skip: ['y', 'm'] });
const fdateLong = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };

function eventsShown() {
  const q = $('#qe').value.trim().toLowerCase();
  return D.evenements.filter(e => (!EV.type || e.type === EV.type) && (!q || (e.titre + ' ' + e.lieu).toLowerCase().includes(q)));
}
/* ---------- anniversaires : naissances, mariages et PACS (sans divorce) ---------- */
const AN = keep('anniversaires', { kind: '', days: 90 });
/* ---------- chronologie ---------- */
const CH = keep('chronologie', { cer: '', personne: '', kinds: new Set(KINDS.map(k => k.id)), recent: false, vue: 'liste' });
const KI = new Map(KINDS.map(k => [k.id, k]));
function chronoItems() { return timeline(D, { cer: CH.cer, personne: CH.personne, kinds: CH.kinds }); }
/** Texte d'une entrée de la chronologie ; `who` met en forme un nom. */
function chronoText(it, who, P) {
  const names = it.ids.filter(id => P.has(id)).map(who);
  const age = id => { const p = P.get(id), b = normBirth(p?.naissance); if (!b || b.startsWith('--')) return ''; const n = Math.floor((new Date(it.date) - new Date(b)) / (365.2425 * 864e5)); return n >= 0 && it.kind !== 'naissance' ? ` <span class="note">(${n} ans)</span>` : ''; };
  if (it.kind === 'naissance') return `Naissance de ${names[0]}`;
  if (it.kind === 'deces') return `Décès de ${names[0]}${age(it.ids[0])}`;
  if (it.kind === 'union') return `${typeName(it)} de ${names.join(' et ')}`;
  if (it.kind === 'vie') return `${esc(typeName(it))} · ${names[0]}${age(it.ids[0])}`;
  const e = it.ev, n = it.ids.length;
  return `<b>${esc(e.titre)}</b>${e.lieu ? ` <span class="note">· ${esc(e.lieu)}</span>` : ''}<br><span class="note">${n <= 6 ? names.join(', ') : `${names.slice(0, 5).join(', ')} et ${n - 5} autres`}</span>`;
}
function renderChrono() {
  const P = pById(), list = chronoItems(), ordered = CH.recent ? [...list].reverse() : list;
  const who = id => `<button type="button" class="link" data-chp="${esc(id)}" title="Voir la chronologie de ${esc(P.get(id).nom)}">${esc(P.get(id).nom)}</button>`;
  const years = new Map(); for (const it of ordered) { if (!years.has(it.annee)) years.set(it.annee, []); years.get(it.annee).push(it); }
  const sansAnnee = D.personnes.filter(p => normBirth(p.naissance).startsWith('--')).length;
  $('#chrono').innerHTML = `<div class="ch-bar">
      <label class="f inline">Cercle<select id="ch-cer"><option value="">Tous</option>${circleOptions(CH.cer)}<option value="_" ${CH.cer === '_' ? 'selected' : ''}>Sans cercle</option></select></label>
      <label class="f inline">Personne<select id="ch-p" class="psel"><option value="">Toutes</option>${personOptions(D.personnes, CH.personne)}</select></label>${psortToggle()}
      <div class="seg" role="group" aria-label="Affichage"><button type="button" data-chv="liste" aria-pressed="${CH.vue === 'liste'}">Liste</button><button type="button" data-chv="frise" aria-pressed="${CH.vue === 'frise'}">Frise</button></div>
      <button type="button" class="sm" id="ch-ord" ${CH.vue === 'frise' ? 'hidden' : ''}>${CH.recent ? 'Plus récents d\'abord' : 'Plus anciens d\'abord'} ⇅</button></div>
    <div class="chips ch-kinds">${KINDS.map(k => `<label class="chip"><input type="checkbox" data-chk="${k.id}" ${CH.kinds.has(k.id) ? 'checked' : ''}>${k.icon} ${k.nom}</label>`).join('')}</div>
    <p class="note">${plural(list.length, 'date', 'dates')}${CH.personne ? ` concernant ${esc(P.get(CH.personne)?.nom || '')} <button type="button" class="link" data-chp="">voir tout le monde</button>` : ''}. Cliquez sur un nom pour ne suivre que cette personne.${sansAnnee ? ` Les dates sans année (${plural(sansAnnee, 'naissance', 'naissances')}) ne peuvent pas être placées.` : ''}</p>
    ${list.length && CH.vue === 'frise' ? '<div class="frise" id="frise"></div>' : list.length ? `<div class="tl">${[...years].map(([y, its]) => `<section class="tl-y"><h3>${y}</h3><ul>${its.map(it => `<li class="tl-it k-${it.kind}"><span class="tl-d">${esc(dayText(it.date).replace(/ \d{4}$/, ''))}</span><span class="tl-i" title="${esc(KI.get(it.kind).nom)}">${it.kind === 'evenement' ? evIcon(it.ev) : it.kind === 'vie' || it.kind === 'union' ? DT.get(it.type)?.icon || KI.get(it.kind).icon : KI.get(it.kind).icon}</span><span class="tl-t">${chronoText(it, who, P)}${it.kind === 'evenement' ? ` <button type="button" class="sm ghost" data-act="ee" data-id="${esc(it.ev.id)}">Ouvrir</button>` : ''}</span></li>`).join('')}</ul></section>`).join('')}</div>`
      : '<p class="empty">Aucune date à afficher. Renseignez des dates de naissance (avec l\'année), de mariage ou des évènements.</p>'}`;
  if (CH.vue === 'frise' && list.length) drawFrise(list, P);
}
/** Frise chronologique : une ligne par famille d'entrées, les années en abscisse ; un clic ouvre l'évènement ou suit la personne. */
function drawFrise(list, P) {
  const box = $('#frise'), lanes = KINDS.filter(k => CH.kinds.has(k.id) && list.some(it => it.kind === k.id));
  const t0 = d3.min(list, it => new Date(it.date)), t1 = d3.max(list, it => new Date(it.date));
  const y0 = t0.getFullYear(), y1 = t1.getFullYear() + 1, span = Math.max(1, y1 - y0);
  const L = 150, W = Math.max(box.clientWidth || 900, L + span * 14 + 40), LH = 46, H = lanes.length * LH + 40;
  const x = d3.scaleTime().domain([new Date(y0, 0, 1), new Date(y1, 0, 1)]).range([L, W - 20]);
  const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Frise chronologique');
  const step = span > 150 ? 25 : span > 60 ? 10 : span > 20 ? 5 : 1;
  svg.append('g').attr('class', 'fr-ax').attr('transform', `translate(0,${H - 24})`).call(d3.axisBottom(x).ticks(d3.timeYear.every(step)).tickFormat(d3.timeFormat('%Y')).tickSizeOuter(0));
  svg.append('g').selectAll('line').data(x.ticks(d3.timeYear.every(step))).join('line').attr('class', 'fr-grid').attr('x1', d => x(d)).attr('x2', d => x(d)).attr('y1', 6).attr('y2', H - 24);
  lanes.forEach((k, i) => {
    const y = 14 + i * LH + LH / 2;
    svg.append('text').attr('class', 'fr-lane').attr('x', 8).attr('y', y).attr('dy', '.35em').text(`${k.icon} ${k.nom}`);
    svg.append('line').attr('class', 'fr-track').attr('x1', L).attr('x2', W - 20).attr('y1', y).attr('y2', y);
    const its = list.filter(it => it.kind === k.id);
    const g = svg.append('g').selectAll('g').data(its).join('g').attr('class', `fr-it k-${k.id}`).attr('tabindex', 0).attr('role', 'button')
      .attr('transform', (it, j) => `translate(${x(new Date(it.date))},${y + ((j % 3) - 1) * 9})`)
      .on('click', (e, it) => (it.ev ? openEvent(it.ev.id) : (CH.personne = it.ids[0], renderChrono())))
      .on('keydown', (e, it) => { if (e.key === 'Enter') e.currentTarget.dispatchEvent(new MouseEvent('click')); });
    g.append('circle').attr('r', 6);
    g.append('title').text(it => `${dayText(it.date)} · ${chronoText(it, id => P.get(id)?.nom || '?', P).replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&')}`);
  });
  box.scrollLeft = box.scrollWidth;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-chv]'); if (b) { CH.vue = b.dataset.chv; renderChrono(); } });
document.addEventListener('change', e => {
  const t = e.target; if (!t.closest('#chrono')) return;
  if (t.id === 'ch-cer') CH.cer = t.value; else if (t.id === 'ch-p') CH.personne = t.value; else if (t.dataset.chk) t.checked ? CH.kinds.add(t.dataset.chk) : CH.kinds.delete(t.dataset.chk); else return;
  renderChrono();
});
document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('#ch-ord')) { CH.recent = !CH.recent; renderChrono(); return; }
  const c = t.closest('[data-chp]'); if (c) { CH.personne = c.dataset.chp; if (view !== 'chronologie') location.hash = 'chronologie'; else renderChrono(); window.scrollTo({ top: 0 }); }
});

function renderAnniv() {
  const C = cById(), P = pById(), all = upcoming(D.personnes, new Date(), 366);
  const list = all.filter(x => x.jours < AN.days && (!AN.kind || (AN.kind === 'naissance' ? x.kind === 'naissance' : x.kind !== 'naissance')));
  const nb = all.filter(x => x.jours < AN.days), nN = nb.filter(x => x.kind === 'naissance').length;
  const quand = j => (j === 0 ? '<b class="today">aujourd\'hui</b>' : j === 1 ? 'demain' : `dans ${j} jours`);
  const who = id => { const p = P.get(id); return p ? `<button type="button" class="link" data-act="show" data-id="${esc(id)}">${esc(p.nom)}</button>` : '?'; };
  const what = x => {
    if (x.kind === 'naissance') return x.n != null ? `${x.jours === 0 ? 'fête ses' : 'aura'} ${x.n} ans` : 'anniversaire';
    const u = x.kind === 'pacs' ? 'de PACS' : 'de mariage';
    return x.n != null ? `${x.n} an${x.n > 1 ? 's' : ''} ${u}${x.kind === 'mariage' && NOCES[x.n] ? ` · noces ${/^[aeéiou]/.test(NOCES[x.n]) ? 'd\'' : 'de '}${NOCES[x.n]}` : ''}` : `anniversaire ${u}`;
  };
  let month = '';
  const rows = list.map(x => {
    const [y, m, d] = x.date.split('-').map(Number), dt = new Date(y, m - 1, d), p = P.get(x.id);
    const head = `${MOIS[m - 1]} ${y}` !== month ? (month = `${MOIS[m - 1]} ${y}`, `<li class="an-m">${month}</li>`) : '';
    const o = x.avec && P.get(x.avec);
    return head + `<li class="an-it ${x.jours === 0 ? 'now' : ''}"><span class="an-d"><b>${d}</b><small>${dt.toLocaleDateString('fr-FR', { weekday: 'short' })}</small></span>
      <span class="an-a">${p ? avatar(p, 34, C) : ''}${o ? avatar(o, 34, C) : ''}</span>
      <span class="an-t"><span aria-hidden="true">${x.kind === 'naissance' ? '🎈' : DT.get(x.kind).icon}</span> ${who(x.id)}${o ? ` et ${who(o.id)}` : ''}<br><span class="note">${what(x)} · ${quand(x.jours)}</span></span></li>`;
  }).join('');
  $('#anniv').innerHTML = `<div class="an-bar"><div class="seg" role="group" aria-label="Type d'anniversaire">${[['', `Tous (${nb.length})`], ['naissance', `🎈 Naissances (${nN})`], ['union', `💍 Mariages et PACS (${nb.length - nN})`]].map(([v, l]) => `<button type="button" data-an-k="${v}" aria-pressed="${AN.kind === v}">${l}</button>`).join('')}</div>
    <label class="f inline">Période<select id="an-days">${[[30, '30 prochains jours'], [90, '3 prochains mois'], [366, '12 prochains mois']].map(([v, l]) => `<option value="${v}" ${AN.days === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <p class="note" style="margin:0 0 12px">Les anniversaires de mariage et de PACS viennent des dates « Mariage » et « PACS » des fiches ; ils s'arrêtent si un divorce est enregistré ou si l'un des deux est décédé.</p>
    ${list.length ? `<ul class="an-list">${rows}</ul>` : '<div class="empty">Aucun anniversaire sur cette période. Ajoutez des dates de naissance ou de mariage dans les fiches.</div>'}`;
  for (const b of $('#anniv').querySelectorAll('[data-an-k]')) b.onclick = () => { AN.kind = b.dataset.anK; renderAnniv(); };
  $('#an-days').onchange = e => { AN.days = +e.target.value; renderAnniv(); };
}
function renderEvents() {
  const sel = $('#te-type'); if (!sel.options.length) sel.innerHTML = typeOptions(EV.type, 'Tous les types');
  sel.value = EV.type;
  for (const b of document.querySelectorAll('[data-vue]')) b.setAttribute('aria-pressed', b.dataset.vue === EV.vue);
  $('#te').hidden = EV.vue !== 'liste'; $('#cal').hidden = EV.vue === 'liste';
  if (EV.vue === 'liste') renderList(); else renderCal();
}
function renderList() {
  const C = cById(), P = pById(), q = $('#qe').value.trim();
  dataTable($('#te'), [
    { label: 'Date', edit: eEdit('date', 'date'), cls: 'd', range: 'date', get: e => e.date, html: e => esc(fdate(e.date)) },
    { label: 'Type', edit: eEdit('type', 'select', EVENT_TYPES.map(t => [t.id, t.nom])), get: e => ET.get(e.type)?.nom || '', html: e => `${evIcon(e)} ${esc(ET.get(e.type)?.nom || '')}` },
    { label: 'Évènement', get: e => e.titre, html: e => `<button class="link" data-act="oe" data-id="${esc(e.id)}">${esc(e.titre)}</button>${e.fichiers.length ? `<div class="note">${plural(e.fichiers.length, 'pièce jointe', 'pièces jointes')}</div>` : ''}` },
    { label: 'Lieu', edit: eEdit('lieu'), get: e => e.lieu },
    { label: 'Cercle', get: e => C.get(e.cercle)?.nom || '', html: e => (C.has(e.cercle) ? `<span class="chip"><i class="dot" style="background:${col(C.get(e.cercle).couleur)}"></i>${esc(C.get(e.cercle).nom)}</span>` : '') },
    { label: 'Nb', num: true, range: true, cls: 'n', w: 70, get: e => e.participants.length },
    { label: 'Participants', get: e => e.participants.map(id => P.get(id)?.nom || '?').join(', '), html: e => `<span class="note">${esc(e.participants.map(id => P.get(id)?.nom || '?').join(', '))}</span>` },
  ], eventsShown(), { onEdit: () => commit(), key: 'evenements', sort: { i: 0, dir: -1 }, empty: q || EV.type ? 'Aucun résultat.' : 'Aucun évènement. Ajoutez un repas, un mariage, une réunion…',
    actions: e => `<button class="sm" data-act="ee" data-id="${esc(e.id)}">Modifier</button> <button class="sm ghost" data-act="de" data-id="${esc(e.id)}">Supprimer</button>` });
}
/** Éléments du calendrier pour l'année y : évènements filtrés et anniversaires. */
function calItems(y) {
  const C = cById(), P = pById();
  const evs = eventsShown().filter(e => e.date.startsWith(y + '-')).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'))
    .map(e => ({ date: e.date, k: 'e', id: e.id, label: e.titre, icon: evIcon(e), color: C.has(e.cercle) ? col(C.get(e.cercle).couleur) : '#8a90a0' }));
  const bd = EV.bday && (!EV.type || EV.type === 'anniversaire') ? birthdaysIn(D.personnes, y).map(b => { const p = P.get(b.id); return { date: b.date, k: 'b', id: b.id, label: `${p.nom}${b.age != null ? ` (${b.age} ans)` : ''}`, icon: '🎈', color: pColor(p, C) }; }) : [];
  const un = EV.bday && (!EV.type || EV.type === 'anniversaire' || EV.type === 'mariage') ? unionsIn(D.personnes, y).map(u => { const p = P.get(u.id), o = P.get(u.avec); return { date: u.date, k: 'b', id: u.id, label: `${o ? `${p.nom.split(' ')[0]} et ${o.nom.split(' ')[0]}` : p.nom}${u.ans != null ? ` (${u.ans} ans de ${u.d.type === 'pacs' ? 'PACS' : 'mariage'})` : ''}`, icon: DT.get(u.d.type).icon, color: pColor(p, C) }; }) : [];
  return byDay([...evs, ...bd, ...un]);
}
const calItem = x => `<button class="cal-it ${x.k === 'b' ? 'bd' : ''}" style="--c:${x.color}" data-act="${x.k === 'e' ? 'oe' : 'show'}" data-id="${esc(x.id)}" title="${esc(x.label)}"><span aria-hidden="true">${x.icon}</span> ${esc(x.label)}</button>`;
function renderCal() {
  const t = today(), y = EV.y, m = EV.m, items = calItems(y);
  const title = EV.vue === 'mois' ? `${MOIS[m][0].toUpperCase() + MOIS[m].slice(1)} ${y}` : String(y);
  let body;
  if (EV.vue === 'mois') {
    body = `<div class="cal-m" role="grid" aria-label="${esc(title)}"><div class="cal-h" role="row">${JOURS.map(j => `<div role="columnheader">${j}</div>`).join('')}</div>
      ${monthWeeks(y, m).map(w => `<div class="cal-w" role="row">${w.map(d => { const its = (d.date.startsWith(y + '-') ? items : calItems(+d.date.slice(0, 4))).get(d.date) || []; return `<div role="gridcell" class="cal-d ${d.dansMois ? '' : 'out'} ${d.date === t ? 'today' : ''}">
        <div class="cal-dn"><span>${d.jour}</span><button class="cal-add" data-act="nedate" data-id="${d.date}" aria-label="Ajouter un évènement le ${fdateLong(d.date)}" title="Ajouter un évènement">+</button></div>
        ${its.slice(0, 3).map(calItem).join('')}${its.length > 3 ? `<button class="cal-more" data-act="day" data-id="${d.date}">+ ${its.length - 3} autres</button>` : ''}</div>`; }).join('')}</div>`).join('')}</div>`;
  } else {
    body = `<div class="cal-y">${MOIS.map((nm, mi) => { const n = [...items].filter(([d, v]) => +d.slice(5, 7) === mi + 1).reduce((a, [, v]) => a + v.filter(x => x.k === 'e').length, 0);
      return `<div class="cal-ym"><button class="cal-ymt" data-act="gomonth" data-id="${mi}">${nm[0].toUpperCase() + nm.slice(1)}<small class="note">${n ? plural(n, 'évènement', 'évènements') : ''}</small></button>
      <div class="cal-mini">${JOURS.map(j => `<span class="cal-mh">${j[0].toUpperCase()}</span>`).join('')}${monthWeeks(y, mi).flat().map(d => { if (!d.dansMois) return '<span></span>'; const its = items.get(d.date) || []; const ev = its.filter(x => x.k === 'e');
        return its.length ? `<button class="cal-md ${ev.length ? 'has' : 'bdonly'} ${d.date === t ? 'today' : ''}" style="--c:${(ev[0] || its[0]).color}" data-act="${its.length === 1 && ev.length === 1 ? 'oe' : 'day'}" data-id="${its.length === 1 && ev.length === 1 ? esc(ev[0].id) : d.date}" title="${esc(its.map(x => x.icon + ' ' + x.label).join('\n'))}">${d.jour}</button>` : `<span class="cal-md ${d.date === t ? 'today' : ''}">${d.jour}</span>`; }).join('')}</div></div>`; }).join('')}</div>`;
  }
  $('#cal').innerHTML = `<div class="cal-bar"><div class="cal-nav"><button class="sm" data-act="calprev" aria-label="Précédent">‹</button><h3>${title}</h3><button class="sm" data-act="calnext" aria-label="Suivant">›</button><button class="sm" data-act="caltoday">Aujourd'hui</button></div>
    <label class="ck" style="font-size:14px"><input type="checkbox" id="calbd" ${EV.bday ? 'checked' : ''}>Afficher les anniversaires 🎈</label></div>${body}`;
  $('#calbd').addEventListener('change', ev => { EV.bday = ev.target.checked; renderCal(); });
}
/** Les évènements et anniversaires d'un jour. */
function openDay(date) {
  const its = calItems(+date.slice(0, 4)).get(date) || [];
  modal(`<h3>${esc(fdateLong(date))}</h3>${its.length ? `<div class="cal-day">${its.map(calItem).join('')}</div>` : '<p class="note">Rien ce jour-là.</p>'}
    <div class="btns"><button type="button" class="sm" data-act="nedate" data-id="${date}">Ajouter un évènement ce jour</button></div>`, null);
}
/** Fiche d'un évènement, ouverte depuis le calendrier ou la liste. */
function openEvent(id) {
  const e = D.evenements.find(x => x.id === id); if (!e) return;
  const C = cById(), P = pById(), ps = e.participants.map(x => P.get(x)).filter(Boolean).sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  modal(`<h3>${evIcon(e)} ${esc(e.titre)}</h3>
    <p class="note" style="margin:-8px 0 10px">${esc(ET.get(e.type)?.nom || '')} · ${esc(fdateLong(e.date))}${e.lieu ? ' · ' + esc(e.lieu) : ''}</p>
    ${C.has(e.cercle) ? `<div class="chips" style="margin-bottom:12px"><span class="chip"><i class="dot" style="background:${col(C.get(e.cercle).couleur)}"></i>${esc(C.get(e.cercle).nom)}</span></div>` : ''}
    <div class="box"><h3>${plural(ps.length, 'participant', 'participants')}</h3><div class="soon" style="margin:0">${ps.map(p => `<button type="button" class="chip link" style="text-decoration:none" data-act="show" data-id="${esc(p.id)}">${avatar(p, 26, C)}${esc(p.nom)}</button>`).join('') || '<span class="note">Aucun participant.</span>'}</div></div>
    ${filesBox(e)}
    <div class="btns"><button type="button" class="pri" data-act="ee" data-id="${esc(e.id)}">Modifier</button><button type="button" data-act="evgraph" data-id="${esc(e.id)}">Voir dans le graphe</button><button type="button" class="ghost danger" data-act="de" data-id="${esc(e.id)}">Supprimer</button></div>`, null);
  hydrateFiles(fm);
}
export { CH, EV, chronoItems, chronoText, evIcon, openDay, openEvent, renderAnniv, renderCal, renderChrono, renderEvents, typeOptions };
