// Mode serveur : comptes (API PHP + MySQL) et enregistrement des données sur le serveur.
// Sans API PHP (développement local, simple hébergement statique), l'application reste en mode navigateur.

export const COLLS = ['cercles', 'personnes', 'evenements', 'liens'];
import { privacyHTML } from './privacy.js';

export const S = { remote: false, installed: true, user: null, data: null, contact: null };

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
    Object.assign(S, { remote: true, installed: !!j.installed, user: j.user || null, contact: j.contact || null });
    return true;
  } catch { return false; }
}

/* ---------- différences entre deux états ---------- */
const prefsOf = D => JSON.stringify({ masques: D.masques || [], rejets: D.rejets || [], ignores: D.ignores || [] });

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
    for (const [id, j] of old) if (!seen.has(id)) {
      // Objet partagé par un autre utilisateur : on précise son propriétaire.
      const o = j.includes('"_o":') ? JSON.parse(j)._o : null;
      (out.delete[c] ??= []).push(o ? { id, o } : id); n++;
    }
  }
  const p = prefsOf(D);
  if (p !== snap.prefs) { out.prefs = JSON.parse(p); n++; }
  return n ? out : null;
}
/**
 * Un objet créé dans un cercle partagé en modification appartient au propriétaire de ce cercle :
 * il est marqué _o pour être enregistré chez lui (et rester visible des deux côtés).
 */
export function assignOwners(D, snap) {
  const shared = new Map(D.cercles.filter(c => c._o && c._w).map(c => [c.id, c._o]));
  if (!shared.size) return;
  const isNew = (c, o) => !o._o && !snap[c].has(o.id);
  const mark = (o, owner) => { o._o = owner; o._w = true; };
  for (const p of D.personnes) if (isNew('personnes', p) && p.cercles.length) {
    const owners = new Set(p.cercles.map(c => shared.get(c)));
    if (owners.size === 1 && !owners.has(undefined)) mark(p, [...owners][0]);
  }
  for (const e of D.evenements) if (isNew('evenements', e) && shared.has(e.cercle)) mark(e, shared.get(e.cercle));
  const P = new Map(D.personnes.map(p => [p.id, p]));
  for (const l of D.liens) if (isNew('liens', l)) {
    const a = P.get(l.a), b = P.get(l.b);
    if (a?._o && a._w && a._o === b?._o && b._w) mark(l, a._o);
  }
}
/** Après un refus du serveur : l'objet revient à la version connue du serveur (ou disparaît s'il était nouveau). */
export function revert(snap, D, refus) {
  for (const { coll, id } of refus) {
    const old = snap[coll]?.get(id), arr = D[coll]; if (!arr) continue;
    const i = arr.findIndex(o => o.id === id);
    if (old) { const o = JSON.parse(old); if (i >= 0) arr[i] = o; else arr.push(o); }
    else if (i >= 0) arr.splice(i, 1);
  }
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
    for (const d of part.delete[c] || []) snap[c].delete(typeof d === 'string' ? d : d.id);
  }
  if (part.prefs) snap.prefs = JSON.stringify(part.prefs);
}

/* ---------- file d'enregistrement ---------- */
let snap = null, getD = null, timer = 0, busy = false, again = false, delay = 0;
const listeners = new Set();
export const sync = { state: 'ok', msg: '' };
export const onSync = fn => listeners.add(fn);
const revertListeners = new Set();
export const onRevert = fn => revertListeners.add(fn);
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
  assignOwners(getD(), snap);
  const d = diff(snap, getD());
  if (!d) { if (sync.state !== 'ok') set('ok'); return; }
  busy = true; set('saving');
  try {
    const refus = [];
    for (const part of chunks(d)) {
      const r = await api('sync', part);
      if (r.refus?.length) { revert(snap, getD(), r.refus); refus.push(...r.refus); }
      const no = new Set((r.refus || []).map(x => x.coll + '/' + x.id));
      for (const c of COLLS) {
        if (part.upsert[c]) part.upsert[c] = part.upsert[c].filter(o => !no.has(c + '/' + o.id));
        if (part.delete[c]) part.delete[c] = part.delete[c].filter(x => !no.has(c + '/' + (x.id ?? x)));
      }
      applySent(snap, part);
    }
    delay = 0; set('ok');
    if (refus.length) for (const f of revertListeners) f(refus);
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
const privacyBox = () => `<details class="privacy"><summary>Confidentialité</summary>${privacyHTML({ contact: S.contact })}</details>`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const loginBox = () => {
  let el = document.getElementById('login');
  if (!el) { el = document.createElement('div'); el.id = 'login'; document.body.append(el); }
  el.hidden = false;
  return el;
};
const remember = (checked = true) => `<label class="lcheck"><input type="checkbox" name="souvenir"${checked ? ' checked' : ''}> Rester connecté sur cet appareil (30 jours)</label>
  <p class="note lhint">Décochez sur un ordinateur partagé.</p>`;
/** Connexion réussie : l'écran disparaît et la promesse est résolue avec l'utilisateur. */
const done = (el, r, resolve) => { S.user = r.user; S.contact = r.contact || null; el.hidden = true; el.innerHTML = ''; resolve(r.user); };
const LINK_GONE = 'Ce lien n\'est plus valable (il sert une seule fois et expire vite). Demandez-en un nouveau.';
const validEmail = v => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

/**
 * Affiche l'écran de connexion et résout avec l'utilisateur connecté.
 * Deux façons d'entrer : le mot de passe, ou un code à 6 chiffres reçu par e-mail (avec un lien dans le même e-mail).
 * Le code sert surtout sur iPhone : l'app installée sur l'écran d'accueil ne partage pas sa connexion avec Safari,
 * où s'ouvrent les liens des e-mails.
 */
export function loginScreen(message = '', email = '') {
  return new Promise(resolve => {
    const el = loginBox();
    let keep = true;   // « Rester connecté », gardé d'un écran à l'autre
    const show = (msg, mail) => {
      el.innerHTML = `<form class="lbox" novalidate>
        <h1>Cercles de relations</h1>
        <p class="note">${esc(msg || 'Connectez-vous pour accéder à vos cercles.')}</p>
        <label>E-mail<input name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" required value="${esc(mail)}"></label>
        <label>Mot de passe<input name="password" type="password" autocomplete="current-password"></label>
        ${remember(keep)}
        <p class="msg" role="alert"></p>
        <button class="pri">Se connecter</button>
        <p class="lor"><span>ou, sans mot de passe</span></p>
        <button type="button" data-l="code">Recevoir un code par e-mail</button>
        <p class="llinks"><button type="button" class="link" data-l="reinit">Mot de passe oublié ?</button></p>
        ${privacyBox()}
      </form>`;
      const f = el.querySelector('form'), m = el.querySelector('.msg');
      (mail ? f.password : f.email).focus();
      f.souvenir.addEventListener('change', () => { keep = f.souvenir.checked; });
      el.querySelector('[data-l=reinit]').addEventListener('click', () => askReset(f.email.value.trim()));
      el.querySelector('[data-l=code]').addEventListener('click', () => {
        const v = f.email.value.trim();
        if (!validEmail(v)) { m.textContent = 'Indiquez d\'abord l\'adresse e-mail de votre compte.'; f.email.focus(); return; }
        sendCode(v, m, el.querySelector('[data-l=code]'));
      });
      f.addEventListener('submit', async e => {
        e.preventDefault(); m.textContent = '';
        if (!f.password.value) { m.textContent = 'Saisissez votre mot de passe, ou recevez un code par e-mail.'; f.password.focus(); return; }
        const b = f.querySelector('button.pri'); b.disabled = true;
        try { done(el, await api('login', { email: f.email.value.trim(), password: f.password.value, souvenir: f.souvenir.checked }), resolve); }
        catch (err) { m.textContent = err.message; f.password.select(); }
        b.disabled = false;
      });
    };
    /** Envoie le code (et le lien) par e-mail, puis affiche la saisie du code. */
    const sendCode = async (v, m, b) => {
      m.textContent = ''; b.disabled = true;
      try { await api('lien_email', { email: v, kind: 'connexion' }); askCode(v); }
      catch (err) { m.textContent = err.message; b.disabled = false; }
    };
    const askCode = v => {
      el.innerHTML = `<form class="lbox" novalidate>
        <h1>Regardez vos e-mails</h1>
        <p class="note">Si un compte existe pour <b>${esc(v)}</b>, un code à 6 chiffres vient de lui être envoyé (valable 15 minutes). Il peut mettre une minute à arriver : regardez aussi dans les indésirables.</p>
        <input type="email" name="email" value="${esc(v)}" autocomplete="username" hidden>
        <label>Code reçu<input name="code" class="lcode" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]*" maxlength="7" placeholder="123 456" required></label>
        ${remember(keep)}
        <p class="msg" role="alert"></p>
        <button class="pri">Me connecter</button>
        <p class="llinks"><button type="button" class="link" data-again>Renvoyer un code</button><button type="button" class="link" data-back>Retour</button></p>
      </form>`;
      const f = el.querySelector('form'), m = el.querySelector('.msg');
      f.code.focus();
      f.souvenir.addEventListener('change', () => { keep = f.souvenir.checked; });
      el.querySelector('[data-back]').addEventListener('click', () => show('', v));
      el.querySelector('[data-again]').addEventListener('click', e => sendCode(v, m, e.currentTarget));
      const go = async () => {
        m.textContent = '';
        const c = f.code.value.replace(/\D/g, '');
        if (c.length !== 6) { m.textContent = 'Le code a 6 chiffres.'; return; }
        const b = f.querySelector('button.pri'); b.disabled = true;
        try { done(el, await api('code', { email: v, code: c, souvenir: f.souvenir.checked }), resolve); }
        catch (err) { m.textContent = err.message; f.code.select(); b.disabled = false; }
      };
      // Code collé ou proposé par le clavier de l'iPhone : connexion dès qu'il est complet.
      f.code.addEventListener('input', () => { if (f.code.value.replace(/\D/g, '').length === 6) go(); });
      f.addEventListener('submit', e => { e.preventDefault(); go(); });
    };
    /** Mot de passe oublié : un lien est envoyé par e-mail pour en choisir un nouveau. */
    const askReset = mail => {
      el.innerHTML = `<form class="lbox" novalidate>
        <h1>Mot de passe oublié</h1>
        <p class="note">Indiquez l'adresse de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe (valable 1 heure).</p>
        <label>E-mail<input name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="off" required value="${esc(mail)}"></label>
        <p class="msg" role="alert"></p>
        <button class="pri">Recevoir le lien</button>
        <p class="llinks"><button type="button" class="link" data-back>Retour à la connexion</button></p>
      </form>`;
      const f = el.querySelector('form'), m = el.querySelector('.msg');
      f.email.focus();
      el.querySelector('[data-back]').addEventListener('click', () => show('', f.email.value.trim()));
      f.addEventListener('submit', async e => {
        e.preventDefault(); m.textContent = '';
        const v = f.email.value.trim();
        if (!validEmail(v)) { m.textContent = 'Adresse e-mail invalide.'; return; }
        const b = f.querySelector('button.pri'); b.disabled = true;
        try {
          await api('lien_email', { email: v, kind: 'reinit' });
          el.querySelector('.lbox').innerHTML = `<h1>Regardez vos e-mails</h1>
            <p>Si un compte existe pour <b>${esc(v)}</b>, un e-mail vient de lui être envoyé avec un lien pour choisir un nouveau mot de passe.</p>
            <p class="note">Il peut mettre quelques minutes à arriver : pensez à regarder dans les courriers indésirables. Sur iPhone, le lien s'ouvre dans Safari : une fois le mot de passe choisi, revenez dans l'app et connectez-vous avec.</p>
            <p class="llinks"><button type="button" class="link" data-back>Retour à la connexion</button></p>`;
          el.querySelector('[data-back]').addEventListener('click', () => show('', v));
        } catch (err) { m.textContent = err.message; b.disabled = false; }
      });
    };
    show(message, email);
  });
}

/** Lien reçu par e-mail : #reinit=… (nouveau mot de passe) ou #connexion=… (connexion directe). */
export async function linkScreen(kind, token) {
  const el = loginBox();
  let info;
  try { info = await api(`lien&k=${kind}&t=${encodeURIComponent(token)}`); }
  catch (e) { return loginScreen(e.status === 404 ? e.message : ''); }
  return new Promise(resolve => {
    const reinit = kind === 'reinit';
    el.innerHTML = `<form class="lbox" novalidate>
      <h1>${reinit ? 'Nouveau mot de passe' : 'Connexion'}</h1>
      <p class="note">Compte : <b>${esc(info.email)}</b></p>
      ${reinit ? `<input type="email" name="email" value="${esc(info.email)}" autocomplete="username" hidden>
      <label>Nouveau mot de passe (10 caractères minimum)<input name="p1" type="password" autocomplete="new-password" minlength="10" required></label>
      <label>Nouveau mot de passe, à nouveau<input name="p2" type="password" autocomplete="new-password" required></label>
      <p class="note">Vos autres appareils mémorisés seront déconnectés.</p>` : ''}
      ${remember()}
      <p class="msg" role="alert"></p>
      <button class="pri">${reinit ? 'Enregistrer et me connecter' : 'Me connecter'}</button>
    </form>`;
    const f = el.querySelector('form'), m = el.querySelector('.msg');
    (reinit ? f.p1 : f.querySelector('button.pri')).focus();
    f.addEventListener('submit', async e => {
      e.preventDefault(); m.textContent = '';
      if (reinit && f.p1.value.length < 10) { m.textContent = 'Le mot de passe doit faire au moins 10 caractères.'; return; }
      if (reinit && f.p1.value !== f.p2.value) { m.textContent = 'Les deux mots de passe ne sont pas identiques.'; return; }
      const b = f.querySelector('button.pri'); b.disabled = true;
      try { done(el, await api(kind, reinit ? { token, password: f.p1.value, souvenir: f.souvenir.checked } : { token, souvenir: f.souvenir.checked }), resolve); }
      catch (err) {
        if (err.status === 404) { resolve(await loginScreen(LINK_GONE, info.email)); return; }
        m.textContent = err.message; b.disabled = false;
      }
    });
  });
}

/** Pièces jointes stockées sur le serveur (branchées sur files.js). */
export const remoteFiles = {
  put: (id, blob, owner) => { const f = new FormData(); f.append('id', id); if (owner) f.append('o', owner); f.append('nom', blob.name || 'fichier'); f.append('type', blob.type || ''); f.append('fichier', blob, blob.name || 'fichier'); return api('upload', f, { form: true }); },
  get: async id => { try { return await (await api('file&id=' + encodeURIComponent(id), undefined, { raw: true })).blob(); } catch (e) { if (e.status === 404) return null; throw e; } },
  has: async () => new Set((await api('fileids')).ids || []),
  del: ids => (ids.length ? api('delfiles', { ids }) : Promise.resolve()),
  clear: () => api('clearfiles', {}),
};

/** Lien d'invitation : l'invité choisit son mot de passe, puis il est connecté. */
export async function invitationScreen(token) {
  let el = document.getElementById('login');
  if (!el) { el = document.createElement('div'); el.id = 'login'; document.body.append(el); }
  el.hidden = false;
  let info;
  try { info = await api('invitation&t=' + encodeURIComponent(token)); }
  catch (e) { return loginScreen(e.status === 404 ? e.message : 'Connectez-vous pour accéder à vos cercles.'); }
  return new Promise(resolve => {
    el.innerHTML = `<form class="lbox" novalidate>
      <h1>${info.actif ? 'Nouveau mot de passe' : 'Bienvenue'}</h1>
      <p class="note">${info.actif ? `Choisissez un nouveau mot de passe pour votre compte Cercles <b>${esc(info.email)}</b>.` : `Votre compte Cercles est prêt : <b>${esc(info.email)}</b>. Choisissez votre mot de passe pour l'activer.`}</p>
      <input type="email" name="email" value="${esc(info.email)}" autocomplete="username" hidden>
      <label>Mot de passe (10 caractères minimum)<input name="p1" type="password" autocomplete="new-password" minlength="10" required></label>
      <label>Mot de passe, à nouveau<input name="p2" type="password" autocomplete="new-password" required></label>
      <p class="msg" role="alert"></p>
      ${remember()}
      <p class="note">Votre compte sert à consulter et partager des cercles de proches. Lisez ci-dessous comment ces données sont gérées.</p>
      <button class="pri">${info.actif ? 'Enregistrer et me connecter' : 'Activer mon compte'}</button>
      ${privacyBox()}
    </form>`;
    const f = el.querySelector('form'), m = el.querySelector('.msg');
    f.p1.focus();
    f.addEventListener('submit', async e => {
      e.preventDefault(); m.textContent = '';
      if (f.p1.value.length < 10) { m.textContent = 'Le mot de passe doit faire au moins 10 caractères.'; return; }
      if (f.p1.value !== f.p2.value) { m.textContent = 'Les deux mots de passe ne sont pas identiques.'; return; }
      const b = f.querySelector('button'); b.disabled = true;
      try { done(el, await api('accept', { token, password: f.p1.value, souvenir: f.souvenir.checked }), resolve); }
      catch (err) { m.textContent = err.message; }
      b.disabled = false;
    });
  });
}

export function notInstalledScreen() {
  const el = document.createElement('div'); el.id = 'login';
  el.innerHTML = `<div class="lbox"><h1>Cercles de relations</h1><p>L'application doit être installée sur ce serveur avant la première connexion.</p><p><a class="btn pri" href="api/install.php">Lancer l'installation</a></p></div>`;
  document.body.append(el);
}
