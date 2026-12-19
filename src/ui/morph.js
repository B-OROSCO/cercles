// Morphing des portraits d'une personne : fondu déformé d'un portrait à l'autre, du plus ancien au plus récent.
// Les repères du visage (yeux, nez, bouche, menton) se placent à la main ; sans repères, l'image est recadrée au centre.
import { fileURL } from '../files.js';
import { MARKS, duration, layout, lerpPts, normPts, timeline, warp } from '../morph.js';
import { ageAt, ageText, pdateText } from '../portraits.js';
import { commit } from '../main.js';
import { $, esc, fm, modal, plural } from './core.js';

const W = 480, H = 600;
const SPEEDS = [[0.5, 'Lent'], [1, 'Normal'], [2, 'Rapide']];
const canEdit = p => !p._o || p._w;

const loadImg = u => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });

async function openMorph(p) {
  const all = (p.portraits || []).map(x => ({ ...x, pts: normPts(x.pts), on: true }));
  const edit = canEdit(p);
  let changed = false;
  modal(`<div id="mphbox" class="mph"><div class="ag-head"><h3>Morphing des portraits de ${esc(p.nom)}</h3><p class="note" id="mphst" role="status">Chargement des images…</p></div></div>`,
    edit ? () => {
      if (!changed) return;
      for (const x of p.portraits || []) { const y = all.find(z => z.id === x.id); if (y?.pts) x.pts = y.pts; else delete x.pts; }
      commit();
    } : null, 'Enregistrer les repères', true);
  fm.classList.add('agefull');
  const box = $('#mphbox');
  // Images : blob local ou serveur.
  for (const x of all) {
    const u = await fileURL(x.id).catch(() => '');
    x.img = u ? await loadImg(u).catch(() => null) : null;
  }
  if (!box.isConnected) return;
  const ok = all.filter(x => x.img);
  if (ok.length < 2) { $('#mphst').textContent = 'Il faut au moins deux portraits dont l\'image est disponible dans ce navigateur.'; return; }

  let pos = 0, playing = false, speed = 1, loop = true, caption = true, editing = null, rec = null, last = 0;
  const cv = document.createElement('canvas'), A = document.createElement('canvas'), B = document.createElement('canvas');
  for (const c of [cv, A, B]) { c.width = W; c.height = H; }
  const ctx = cv.getContext('2d'), ca = A.getContext('2d'), cb = B.getContext('2d');
  const seq = () => ok.filter(x => x.on);
  const L = x => layout(x.pts, x.img.naturalWidth, x.img.naturalHeight, W, H);
  const capOf = x => [ageText(ageAt(p.naissance, x.date)), pdateText(x.date), x.legende].filter(Boolean).join(' · ');

  box.insertAdjacentHTML('beforeend', `
    <div class="mph-main">
      <div class="mph-stage"><div class="mph-cv"></div><div class="mph-ed" hidden></div>
        <div class="mph-ctl">
          <button type="button" class="sm pri" data-mp="play" aria-label="Lecture">▶</button>
          <input type="range" data-mp="pos" min="0" step="0.01" aria-label="Position dans l'animation">
          <div class="seg" role="group" aria-label="Vitesse">${SPEEDS.map(([v, l]) => `<button type="button" data-mpspeed="${v}" aria-pressed="${v === 1}">${l}</button>`).join('')}</div>
          <label class="ck"><input type="checkbox" data-mp="loop" checked>En boucle</label>
          <label class="ck"><input type="checkbox" data-mp="cap" checked>Âge et date</label>
          ${typeof MediaRecorder !== 'undefined' && cv.captureStream ? '<button type="button" class="sm" data-mp="rec">Télécharger la vidéo</button>' : ''}
        </div></div>
      <div class="mph-side"><p class="note" style="margin-top:0">Du plus ancien au plus récent. Décochez un portrait pour le passer.${edit ? ' Placez les repères du visage pour que les traits se superposent : le morphing devient bien plus fluide.' : ''}</p><ol class="mph-list"></ol></div>
    </div>`);
  box.querySelector('.mph-cv').append(cv);
  const range = box.querySelector('[data-mp=pos]'), playBtn = box.querySelector('[data-mp=play]'), ed = box.querySelector('.mph-ed');

  function frame() {
    const s = seq(); if (!s.length) { ctx.clearRect(0, 0, W, H); return; }
    const { i, t } = timeline(s.length, pos), a = s[i], b = s[Math.min(i + 1, s.length - 1)];
    const la = L(a), lb = L(b), dst = t > 0 ? lerpPts(la.dst, lb.dst, t) : la.dst;
    ca.fillStyle = '#111'; ca.fillRect(0, 0, W, H); warp(ca, a.img, la.src, dst);
    ctx.globalAlpha = 1; ctx.drawImage(A, 0, 0);
    if (t > 0) { cb.fillStyle = '#111'; cb.fillRect(0, 0, W, H); warp(cb, b.img, lb.src, dst); ctx.globalAlpha = t; ctx.drawImage(B, 0, 0); ctx.globalAlpha = 1; }
    if (caption) {
      const txt = capOf(t < 0.5 ? a : b); if (txt) {
        const g = ctx.createLinearGradient(0, H - 90, 0, H); g.addColorStop(0, 'rgb(0 0 0 / 0)'); g.addColorStop(1, 'rgb(0 0 0 / .7)');
        ctx.fillStyle = g; ctx.fillRect(0, H - 90, W, 90);
        ctx.fillStyle = '#fff'; ctx.font = '600 22px Inter, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(txt.length > 46 ? txt.slice(0, 45) + '…' : txt, W / 2, H - 22, W - 30);
      }
    }
  }
  const total = () => duration(seq().length) || 0;
  function sync() { range.max = String(total()); range.value = String(pos); playBtn.textContent = playing ? '⏸' : '▶'; playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Lecture'); }
  function tick(now) {
    if (!box.isConnected) { playing = false; rec?.stop(); return; }
    if (!playing) return;
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; // l'heure du premier rafraîchissement peut précéder performance.now()
    pos += dt * speed;
    if (pos >= total()) {
      if (rec) { pos = total(); frame(); playing = false; setTimeout(() => rec?.stop(), 300); sync(); return; }
      pos = loop ? 0 : total(); if (!loop) playing = false;
    }
    frame(); sync();
    if (playing) requestAnimationFrame(tick);
  }
  const play = on => { playing = on && seq().length > 1; if (playing) { if (pos >= total()) pos = 0; last = performance.now(); requestAnimationFrame(tick); } sync(); };

  function drawList() {
    const ol = box.querySelector('.mph-list'), on = seq().length;
    ol.innerHTML = ok.map(x => `<li class="${editing === x ? 'cur' : ''}"><label class="ck"><input type="checkbox" data-mpon="${esc(x.id)}" ${x.on ? 'checked' : ''} ${x.on && on <= 2 ? 'disabled title="Au moins deux portraits"' : ''}><img src="${esc(x.img.src)}" alt=""><span>${esc(capOf(x) || 'non daté')}</span></label>
      ${edit ? `<button type="button" class="sm ${x.pts ? 'ghost' : ''}" data-mped="${esc(x.id)}">${x.pts ? '✓ Repères placés' : 'Placer les repères'}</button>` : ''}</li>`).join('');
    $('#mphst').textContent = `${plural(on, 'portrait', 'portraits')} · ${Math.round(total())} s${ok.length < all.length ? ` · ${plural(all.length - ok.length, 'image absente', 'images absentes')} de ce navigateur` : ''}`;
  }

  /* ---------- placement des repères ---------- */
  function openEditor(x) {
    play(false); editing = x;
    const pts = (x.pts || []).map(q => [...q]);
    const w = x.img.naturalWidth, h = x.img.naturalHeight;
    box.querySelector('.mph-cv').hidden = true; box.querySelector('.mph-ctl').hidden = true; ed.hidden = false;
    const draw = () => {
      const next = pts.length < MARKS.length ? MARKS[pts.length] : '';
      ed.innerHTML = `<p class="mph-help">${next ? `Cliquez sur : <b>${esc(next)}</b> <span class="note">(${pts.length + 1}/${MARKS.length}, gauche et droite vues sur la photo)</span>` : 'Repères placés. Faites glisser un point pour l\'ajuster.'}</p>
        <div class="mph-pic"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Placer les repères sur le portrait"><image href="${esc(x.img.src)}" width="${w}" height="${h}"/>
        ${pts.map(([u, v], k) => `<g class="mk" data-mk="${k}"><circle cx="${u * w}" cy="${v * h}" r="${Math.max(w, h) / 70}"/><text x="${u * w + Math.max(w, h) / 50}" y="${v * h}">${k + 1}</text></g>`).join('')}</svg></div>
        <div class="btns"><button type="button" class="sm pri" data-mpe="done" ${pts.length && pts.length < MARKS.length ? 'disabled' : ''}>Terminé</button><button type="button" class="sm" data-mpe="undo" ${pts.length ? '' : 'disabled'}>Annuler le dernier</button><button type="button" class="sm ghost" data-mpe="def">Sans repères (recadrage centré)</button></div>`;
    };
    draw();
    const svg = () => ed.querySelector('svg');
    const at = e => { const r = svg().getBoundingClientRect(), k = Math.min(r.width / w, r.height / h), ox = (r.width - w * k) / 2, oy = (r.height - h * k) / 2; return [Math.min(1, Math.max(0, (e.clientX - r.left - ox) / k / w)), Math.min(1, Math.max(0, (e.clientY - r.top - oy) / k / h))]; };
    let drag = -1;
    ed.onpointerdown = e => {
      if (!e.target.closest('svg')) return;
      const g = e.target.closest('[data-mk]');
      if (g) { drag = +g.dataset.mk; e.preventDefault(); return; }
      if (pts.length < MARKS.length) { pts.push(at(e)); draw(); }
    };
    // Écoute sur window : le SVG est redessiné pendant le glissement.
    const move = e => { if (drag < 0 || !ed.isConnected) return; pts[drag] = at(e); const c = ed.querySelector(`[data-mk="${drag}"]`); if (c) { const [u, v] = pts[drag]; c.querySelector('circle').setAttribute('cx', u * w); c.querySelector('circle').setAttribute('cy', v * h); c.querySelector('text').setAttribute('x', u * w + Math.max(w, h) / 50); c.querySelector('text').setAttribute('y', v * h); } };
    const up = () => { drag = -1; };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    const close = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      editing = null; ed.hidden = true; ed.innerHTML = ''; box.querySelector('.mph-cv').hidden = false; box.querySelector('.mph-ctl').hidden = false;
      // Montre le portrait qu'on vient de régler.
      const s = seq(), i = s.indexOf(x); if (i >= 0) pos = i * (0.8 + 1.6);
      drawList(); frame(); sync();
      box.querySelector(`[data-mped="${CSS.escape(x.id)}"]`)?.focus();
    };
    ed.onclick = e => {
      const b = e.target.closest('[data-mpe]'); if (!b) return;
      if (b.dataset.mpe === 'undo') { pts.pop(); draw(); return; }
      if (b.dataset.mpe === 'def') { x.pts = null; changed = true; close(); return; }
      if (b.dataset.mpe === 'done') { if (pts.length === MARKS.length) { x.pts = normPts(pts); changed = true; } close(); }
    };
    drawList();
  }

  /* ---------- vidéo ---------- */
  function record() {
    const types = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'], type = types.find(t => MediaRecorder.isTypeSupported?.(t)) || '';
    const chunks = [], stream = cv.captureStream(30);
    rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 4_000_000 } : undefined);
    const btn = box.querySelector('[data-mp=rec]');
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const kind = (rec.mimeType || type || 'video/webm').split(';')[0], blob = new Blob(chunks, { type: kind });
      rec = null; btn.disabled = false; btn.textContent = 'Télécharger la vidéo';
      if (!blob.size) return;
      const a = document.createElement('a'), u = URL.createObjectURL(blob);
      a.href = u; a.download = `morphing-${(p.nom || 'portraits').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').toLowerCase()}.${kind.includes('mp4') ? 'mp4' : 'webm'}`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 10_000);
    };
    btn.disabled = true; btn.textContent = 'Enregistrement…';
    pos = 0; frame(); rec.start(); play(true);
  }

  box.addEventListener('click', e => {
    const t = e.target;
    const sp = t.closest('[data-mpspeed]'), edb = t.closest('[data-mped]');
    if (t.closest('[data-mp=play]')) play(!playing);
    else if (sp) { speed = +sp.dataset.mpspeed; for (const b of box.querySelectorAll('[data-mpspeed]')) b.setAttribute('aria-pressed', b === sp); }
    else if (t.closest('[data-mp=rec]') && !rec) record();
    else if (edb && !rec) openEditor(ok.find(x => x.id === edb.dataset.mped));
  });
  box.addEventListener('input', e => { if (e.target === range) { pos = +range.value; play(false); frame(); } });
  box.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-mp=loop]')) loop = t.checked;
    else if (t.matches('[data-mp=cap]')) { caption = t.checked; frame(); }
    else if (t.matches('[data-mpon]')) { const x = ok.find(y => y.id === t.dataset.mpon); if (x) x.on = t.checked; pos = Math.min(pos, total()); drawList(); frame(); sync(); }
  });
  drawList(); frame(); sync(); play(true);
}

export { openMorph };
