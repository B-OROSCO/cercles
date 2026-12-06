// Mode serveur : comptes (API PHP + MySQL) et enregistrement des données sur le serveur.
// Sans API PHP (développement local, simple hébergement statique), l'application reste en mode navigateur.

export const COLLS = ['cercles', 'personnes', 'evenements', 'liens'];
export const S = { remote: false, installed: true, user: null, data: null };

export class ApiError extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

const URL_API = 'api/index.php';
export async function api(a, body, { form = false, raw = false } = {}) {
  const opt = { credentials: 'same-origin', headers: { 'X-Cercles': '1' } };
  if (body !== undefined) {
    opt.method = 'POST';
    if (form) opt.body = body;
    else { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  }
  let r;
  try { r = await fetch(`${URL_API}?a=${a}`, opt); } catch { throw new ApiError('Serveur injoignable.', 0); }
  if (raw && r.ok) return r;
  let j = null;
  try { j = await r.json(); } catch { /* réponse non JSON */ }
  if (!r.ok) throw new ApiError(j?.erreur || `Erreur ${r.status}`, r.status);
  return j;
}
export const fileHref = id => `${URL_API}?a=file&id=${encodeURIComponent(id)}`;

/** Vrai si une API Cercles répond (même non installée). */
export async function detect() {
  try {
    const r = await fetch(`${URL_API}?a=session`, { credentials: 'same-origin', headers: { 'X-Cercles': '1' } });
    if (!(r.headers.get('content-type') || '').includes('json')) return false;
    const j = await r.json();
    if (!j || !('installed' in j)) return false;
    Object.assign(S, { remote: true, installed: !!j.installed, user: j.user || null });
    return true;
  } catch { return false; }
}

/* ---------- différences entre deux états ---------- */
const prefsOf = D => JSON.stringify({ masques: D.masques || [], rejets: D.rejets || [] });

/** Photographie de ce qui est connu du serveur : { coll: Map(id → JSON) , prefs }. */
export function snapshot(D) {
  const s = { prefs: prefsOf(D) };
  for (const c of COLLS) s[c] = new Map((D[c] || []).map(o => [o.id, JSON.stringify(o)]));
  return s;
}
/** Ce qui a changé depuis la photographie, ou null si rien. */
export function diff(snap, D) {
  const out = { upsert: {}, delete: {} }; let n = 0;
  for (const c of COLLS) {
    const old = snap[c], seen = new Set();
    for (const o of D[c] || []) {
      seen.add(o.id);
      const j = JSON.stringify(o);
      if (old.get(o.id) !== j) { (out.upsert[c] ??= []).push(o); n++; }
    }
    for (const id of old.keys()) if (!seen.has(id)) { (out.delete[c] ??= []).push(id); n++; }
  }
  const p = prefsOf(D);
  if (p !== snap.prefs) { out.prefs = JSON.parse(p); n++; }
  return n ? out : null;
}
/** Découpe un envoi en paquets d'environ `max` octets (photos encodées dans les fiches). */
export function chunks(d, max = 1_500_000) {
  const out = []; let cur = { upsert: {}, delete: d.delete }, size = 0;
  if (d.prefs) cur.prefs = d.prefs;
  for (const c of COLLS) for (const o of d.upsert[c] || []) {
    const n = JSON.stringify(o).length;
    if (size && size + n > max) { out.push(cur); cur = { upsert: {}, delete: {} }; size = 0; }
    (cur.upsert[c] ??= []).push(o); size += n;
  }
  out.push(cur);
  return out;
}
/** Met la photographie à jour après un envoi réussi. */
export function applySent(snap, part) {
  for (const c of COLLS) {
    for (const o of part.upsert[c] || []) snap[c].set(o.id, JSON.stringify(o));
    for (const id of part.delete[c] || []) snap[c].delete(id);
  }
  if (part.prefs) snap.prefs = JSON.stringify(part.prefs);
}

/* ---------- file d'enregistrement ---------- */
let snap = null, getD = null, timer = 0, busy = false, again = false, delay = 0;
const listeners = new Set();
export const sync = { state: 'ok', msg: '' };
export const onSync = fn => listeners.add(fn);
const set = (state, msg = '') => { Object.assign(sync, { state, msg }); for (const f of listeners) f(sync); };
let onAuth = null;

/** base : l'état tel qu'il est sur le serveur ; fnD : l'état courant de l'application. */
export function startSync(fnD, base, needLogin) { getD = fnD; onAuth = needLogin; snap = snapshot(base); }
export const pending = () => !!(snap && getD && diff(snap, getD())) || busy;

export function schedule(ms = 400) {
  if (!snap) return;
  clearTimeout(timer);
  timer = setTimeout(flush, ms);
}
export async function flush() {
  if (!snap) return;
  if (busy) { again = true; return; }
  const d = diff(snap, getD());
  if (!d) { if (sync.state !== 'ok') set('ok'); return; }
  busy = true; set('saving');
  try {
    for (const part of chunks(d)) { await api('sync', part); applySent(snap, part); }
    delay = 0; set('ok');
  } catch (e) {
    if (e.status === 401) { set('auth', 'Session expirée : reconnectez-vous pour enregistrer.'); busy = false; onAuth?.(); return; }
    delay = Math.min(60000, (delay || 2500) * 2);
    set('error', `${e.message} Les modifications seront renvoyées automatiquement.`);
    timer = setTimeout(flush, delay);
  }
  busy = false;
  if (again) { again = false; schedule(50); }
}

/* ---------- écran de connexion ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Affiche l'écran de connexion et résout avec l'utilisateur connecté. */
export function loginScreen(message = '') {
  return new Promise(resolve => {
    let el = document.getElementById('login');
    if (!el) { el = document.createElement('div'); el.id = 'login'; document.body.append(el); }
    el.hidden = false;
    el.innerHTML = `<form class="lbox" novalidate>
      <h1>Cercles de relations</h1>
      <p class="note">${esc(message || 'Connectez-vous pour accéder à vos cercles.')}</p>
      <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
      <label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label>
      <p class="msg" role="alert"></p>
      <button class="pri">Se connecter</button>
    </form>`;
    const f = el.querySelector('form'), m = el.querySelector('.msg');
    f.email.focus();
    f.addEventListener('submit', async e => {
      e.preventDefault(); m.textContent = '';
      const b = f.querySelector('button'); b.disabled = true;
      try {
        const r = await api('login', { email: f.email.value.trim(), password: f.password.value });
        S.user = r.user; el.hidden = true; el.innerHTML = ''; resolve(r.user);
      } catch (err) { m.textContent = err.message; f.password.select(); }
      b.disabled = false;
    });
  });
}

/** Pièces jointes stockées sur le serveur (branchées sur files.js). */
export const remoteFiles = {
  put: (id, blob) => { const f = new FormData(); f.append('id', id); f.append('nom', blob.name || 'fichier'); f.append('type', blob.type || ''); f.append('fichier', blob, blob.name || 'fichier'); return api('upload', f, { form: true }); },
  get: async id => { try { return await (await api('file&id=' + encodeURIComponent(id), undefined, { raw: true })).blob(); } catch (e) { if (e.status === 404) return null; throw e; } },
  del: ids => (ids.length ? api('delfiles', { ids }) : Promise.resolve()),
  clear: () => api('clearfiles', {}),
};

export function notInstalledScreen() {
  const el = document.createElement('div'); el.id = 'login';
  el.innerHTML = `<div class="lbox"><h1>Cercles de relations</h1><p>L'application doit être installée sur ce serveur avant la première connexion.</p><p><a class="btn pri" href="api/install.php">Lancer l'installation</a></p></div>`;
  document.body.append(el);
}
