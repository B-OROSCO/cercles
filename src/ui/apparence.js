// Apparence : choix du skin, du thème et de l'affichage compact (dans Mon compte, et seul depuis l'onglet Données).
import { SKINS, THEMES, applySkin, compact, setCompact, setTheme, skin, theme } from '../prefs.js';
import { S, api } from '../server.js';
import { fm, modal } from './core.js';

const card = s => `<label class="skin"><input type="radio" name="skin" value="${s.id}" ${s.id === skin() ? 'checked' : ''}>
  <span class="sk-v" data-skin="${s.id}" aria-hidden="true"><span class="sk-b"><i></i><i></i><i></i></span><span class="sk-c"><em>Aa</em><i></i><u>OK</u></span></span>
  <b>${s.nom}</b><small>${s.note}</small></label>`;
const lookHTML = () => `<fieldset id="look"><legend>Apparence</legend>
  <div class="skins" role="radiogroup" aria-label="Skin">${SKINS.map(card).join('')}</div>
  <div class="look-o" role="radiogroup" aria-label="Thème">${THEMES.map(t => `<label class="ck"><input type="radio" name="theme" value="${t.id}" ${t.id === theme() ? 'checked' : ''}>${t.court}</label>`).join('')}</div>
  <label class="ck"><input type="checkbox" name="compact" ${compact() ? 'checked' : ''}>Affichage compact</label>
  <p class="note">Tout s'applique immédiatement. ${S.remote ? 'Le skin vous suit sur tous vos appareils ; le thème et l\'affichage compact restent propres à celui-ci.' : 'Ces choix sont gardés dans ce navigateur.'}</p>
  <p class="msg" id="lookmsg" role="alert"></p></fieldset>`;

// Un seul envoi à la fois : après plusieurs clics rapides, c'est le dernier choix qui est enregistré.
let saved = null, sending = false;
async function saveSkin() {
  if (!S.remote || sending) return;
  sending = true;
  try { while (saved !== skin()) { const k = skin(); await api('skin', { skin: k }); saved = k; } }
  catch (e) {
    applySkin(saved);
    const r = fm.querySelector(`[name=skin][value=${saved}]`); if (r) r.checked = true;
    const m = fm.querySelector('#lookmsg'); if (m) m.textContent = `Le skin n'a pas pu être enregistré : ${e.message}`;
  }
  sending = false;
}
function lookBind() {
  saved ??= skin();
  fm.querySelector('#look').addEventListener('change', e => {
    const { name, value, checked } = e.target;
    fm.querySelector('#lookmsg').textContent = '';
    if (name === 'skin') { applySkin(value); dispatchEvent(new Event('resize')); saveSkin(); }
    else if (name === 'theme') setTheme(value);
    else if (name === 'compact') setCompact(checked);
  });
}
function openLook() { modal(lookHTML(), null); lookBind(); }

export { lookBind, lookHTML, openLook };
