'use strict';
// Même page dans l'application Android et sur le web. « Android » (Catalogue.java) n'existe que dans l'application :
// lui seul peut savoir ce qui est installé, installer un APK et ouvrir une application.
const A = window.Android || null, $ = i => document.getElementById(i), CLE = 'catalogue-1', ATTENTE = 'catalogue-attente';
const GENRES = [['enfants', 'Jeux enfants'], ['educatifs', 'Jeux éducatifs'], ['adultes', 'Jeux adultes'], ['', 'Autres jeux']]; // dans l'ordre d'affichage
const FONDS = ['#8a3324', '#24539b', '#0f6460', '#6e4415', '#4a2c8f', '#7a2456'];
let gestion = false, installes = {}, cours = {}, minuterie = 0, suite = null;

// ---- Liste enregistrée
const garder = () => { try { localStorage.setItem(CLE, JSON.stringify(E)); } catch { avis('La liste n’a pas pu être enregistrée.'); } };
function charger() {
  let e = null; try { e = JSON.parse(localStorage.getItem(CLE)); } catch {}
  if (!e || !Array.isArray(e.jeux)) e = { jeux:[], retires:[] };
  e.retires ||= [];
  // Les jeux d'office non modifiés suivent jeux.js ; les nouveaux s'ajoutent à la fin.
  e.jeux = e.jeux.map(j => { const d = JEUX.find(x => x.id === j.id); return d && !j.modifie ? { ...d, cache:!!j.cache } : j; });
  for (const d of JEUX) if (!e.jeux.some(j => j.id === d.id) && !e.retires.includes(d.id)) e.jeux.push({ ...d });
  return e;
}
const E = charger();
// Un jeu d'office modifié avant l'arrivée des catégories n'en a pas dans sa fiche : on prend celle de jeux.js.
const genre = j => { const g = j.genre ?? JEUX.find(d => d.id === j.id)?.genre; return GENRES.some(x => x[0] === g) ? g : ''; };
const jeu = id => id === MOI.id ? MOI : E.jeux.find(j => j.id === id);
// L'application du catalogue elle-même : proposée en haut de la liste quand un APK plus récent existe.
const MOI = { id:'_catalogue', nom:'Mes jeux', texte:'Une nouvelle version du catalogue est disponible.', apk:'https://github.com/jpotron/mes-jeux/releases/latest/download/Mes-jeux.apk', appli:'com.potronjm.catalogue', icone:'icones/catalogue-192.png', fond:'#3a3458' };
const SITE = 'https://jpotron.github.io/mes-jeux/';
let majs = {}; // identifiants des jeux dont l'APK en ligne est plus récent que celui du téléphone

// ---- Petits outils
function el(nom, attr = {}, ...dedans) {
  const n = document.createElement(nom);
  for (const [k, v] of Object.entries(attr)) k.startsWith('on') ? n.addEventListener(k.slice(2), v) : k in n && k !== 'role' ? n[k] = v : n.setAttribute(k, v);
  n.append(...dedans.filter(x => x != null)); return n;
}
function avis(texte, bouton, action) {
  $('avistexte').textContent = texte; $('avisbouton').hidden = !bouton; $('avisbouton').textContent = bouton || ''; $('avisbouton').onclick = () => { $('avis').hidden = true; action?.(); };
  $('avis').hidden = false; clearTimeout(minuterie); minuterie = setTimeout(() => $('avis').hidden = true, bouton ? 8000 : 5000);
}
const adresse = t => { t = (t || '').trim(); if (!t) return ''; if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t; try { const u = new URL(t); return u.protocol === 'https:' && u.hostname.includes('.') ? u.href : null; } catch { return null; } };
const nomFichier = u => { try { return decodeURIComponent(new URL(u).pathname.split('/').pop()); } catch { return ''; } };

// ---- Feuille du bas (formulaires et questions)
let focusAvant = null;
function feuille(titre, ...corps) { if ($('voile').hidden) focusAvant = document.activeElement; $('ftitre').textContent = titre; $('fcorps').replaceChildren(...corps.filter(Boolean)); $('avis').hidden = true; $('voile').hidden = false; $('feuille').scrollTop = 0; $('feuille').focus(); }
function fermer() { $('voile').hidden = true; suite = null; focusAvant?.isConnected && focusAvant.focus(); }
$('voile').addEventListener('click', e => { if (e.target === $('voile') && !$('fcorps').querySelector('input')) fermer(); });
addEventListener('keydown', e => { if (e.key === 'Escape') retour(); });
// Touche retour du téléphone : renvoie false quand il n'y a plus rien à fermer.
function retour() { if (!$('voile').hidden) { fermer(); return true; } if (gestion) { basculer(); return true; } return false; }
window.retour = retour;

// ---- Affichage
function etat() { if (A) try { installes = JSON.parse(A.etat(JSON.stringify(E.jeux.map(j => j.appli).filter(Boolean)))); } catch {} }
function image(j) { const n = el('div', { className:'image', 'aria-hidden':'true' }); if (j.icone) n.style.backgroundImage = `url("${j.icone.replace(/["\\\n]/g, '')}")`; else n.textContent = (j.nom[0] || '?').toUpperCase(); return n; }
const boutonMaj = j => el('button', { className:'neuf', textContent:'Mettre à jour', onclick:() => installer(j) });
function carte(j) {
  const c = el('article', { className:'jeu', id:'jeu-' + j.id }, image(j)); c.style.setProperty('--fond', j.fond || FONDS[0]);
  const la = !!installes[j.appli], b = el('div', { className:'boutons' }), n = cours[j.id];
  if (n) b.append(el('div', { className:'piste', id:'piste-' + j.id }, el('i'), el('span')), A ? el('button', { className:'doux', textContent:'Annuler', hidden:!!n.fini, onclick:() => A.annuler(j.id) }) : null);
  else {
    if (j === MOI) b.append(boutonMaj(j));
    else if (la) b.append(el('button', { className:'plein', textContent:'Ouvrir', onclick:() => A.ouvrir(j.appli) || (avis('Impossible d’ouvrir ce jeu.'), rafraichir()) }));
    else if (j.apk || (A && j.appli)) b.append(el('button', { className:A || !j.web ? 'plein' : 'doux', textContent:A ? 'Installer' : 'APK', onclick:() => installer(j) }));
    if (la && majs[j.id]) b.append(boutonMaj(j));
    else if (j.web) { const w = el('button', { className:la || (A && (j.apk || j.appli)) ? 'doux' : 'plein', textContent:'Navigateur', onclick:() => naviguer(j.web) }); A ? b.append(w) : b.prepend(w); }
  }
  const part = j !== MOI && (j.web || j.apk) ? el('button', { className:'part', 'aria-label':'Partager ' + j.nom, title:'Partager', onclick:() => partager(j) }) : null;
  if (part) part.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M8.6 10.7l6.8-3.9M8.6 13.3l6.8 3.9"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5.5" r="3"/><circle cx="18" cy="18.5" r="3"/></svg>';
  c.append(el('div', { className:'corps' }, el('div', { className:'rang' }, el('h3', { textContent:j.nom }), part), el('p', { textContent:(j === MOI ? '' : la && majs[j.id] ? 'Mise à jour disponible. ' : la ? 'Installé. ' : '') + (j.texte || '') }), b)); return c;
}
function ligne(j, i, l) {
  const c = el('article', { className:'jeu' + (j.cache ? ' cache' : ''), id:'jeu-' + j.id }, image(j)); c.style.setProperty('--fond', j.fond || FONDS[0]);
  c.append(el('div', { className:'corps' },
    el('div', { className:'rang' }, el('h3', { textContent:j.nom }), el('button', { className:'inter', role:'switch', 'aria-checked':String(!j.cache), 'aria-label':'Montrer ' + j.nom, onclick:() => { j.cache = !j.cache; garder(); rafraichir(); } }, el('i'))),
    el('div', { className:'boutons' },
      el('button', { className:'doux', textContent:'Modifier', onclick:() => fiche(j) }), el('button', { className:'doux', textContent:'Supprimer', onclick:() => supprimer(j) }),
      el('button', { className:'doux fl', textContent:'↑', 'aria-label':'Monter ' + j.nom, disabled:!i, onclick:() => echanger(j, l[i - 1]) }), el('button', { className:'doux fl', textContent:'↓', 'aria-label':'Descendre ' + j.nom, disabled:i === l.length - 1, onclick:() => echanger(j, l[i + 1]) }))));
  return c;
}
function rafraichir() {
  etat(); document.body.classList.toggle('gestion', gestion); document.body.classList.toggle('avecpied', gestion);
  $('titre').textContent = gestion ? 'Gérer mes jeux' : 'Mes jeux'; $('gerer').textContent = gestion ? 'Terminé' : 'Gérer'; $('partage').hidden = gestion; $('aide').hidden = !gestion; $('pied').hidden = !gestion;
  const v = gestion ? E.jeux : E.jeux.filter(j => !j.cache);
  $('liste').replaceChildren(...GENRES.flatMap(([g, titre]) => { const l = v.filter(j => genre(j) === g); return l.length ? [el('h2', { className:'genre', textContent:titre }), ...l.map(gestion ? ligne : carte)] : []; }));
  if (!gestion && (majs[MOI.id] || cours[MOI.id])) $('liste').prepend(carte(MOI));
  if (!v.length) $('liste').append(el('p', { className:'vide', textContent:gestion ? 'Aucun jeu. Ajoute le premier avec le bouton du bas.' : 'Aucun jeu à montrer. Appuie sur « Gérer » pour en choisir.' }));
  for (const id in cours) avancer(id);
}
function basculer() { gestion = !gestion; rafraichir(); scrollTo(0, 0); }
$('gerer').onclick = basculer; $('partage').onclick = () => partager(MOI); $('ajouter').onclick = () => ajout();
function echanger(a, b) { const i = E.jeux.indexOf(a), k = E.jeux.indexOf(b); E.jeux[i] = b; E.jeux[k] = a; garder(); rafraichir(); }
function supprimer(j) {
  const i = E.jeux.indexOf(j); E.jeux.splice(i, 1); const office = JEUX.some(d => d.id === j.id); if (office) E.retires.push(j.id);
  garder(); rafraichir();
  avis(j.nom + ' est retiré du catalogue.' + (installes[j.appli] ? ' Il reste installé sur le téléphone.' : ''), 'Annuler', () => { E.retires = E.retires.filter(x => x !== j.id); E.jeux.splice(i, 0, j); garder(); rafraichir(); });
}

// ---- Ouvrir, télécharger, installer
function naviguer(u) { if (A) { A.navigateur(u) || avis('Aucun navigateur n’a pu ouvrir cette adresse.'); } else open(u, '_blank', 'noopener'); }
// ---- Partager : le site ou l'APK, au choix, par QR code ou par message
function dessinQR(u) {
  const g = codeQR(u); if (!g) return null; const n = g.length + 8, s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
  let d = ''; g.forEach((l, y) => l.forEach((b, x) => { if (b) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  s.setAttribute('viewBox', `0 0 ${n} ${n}`); s.setAttribute('shape-rendering', 'crispEdges'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'QR code vers ' + u); p.setAttribute('d', d); p.setAttribute('fill', '#000'); s.append(p); return s;
}
function partager(j) {
  const liens = (j === MOI
    ? [['L’application', j.apk, 'Scanne ce code pour installer « Mes jeux » sur un téléphone Android. Tous les jeux s’installent ensuite depuis l’application.'], ['Le site', SITE, 'Scanne ce code pour ouvrir le catalogue dans le navigateur, sur n’importe quel téléphone.']]
    : [['Lien du site', j.web, 'Scanne ce code pour jouer tout de suite, sur n’importe quel téléphone.'], ['Lien de l’APK', j.apk, 'Scanne ce code pour installer le jeu sur un téléphone Android.']]).filter(l => l[1]);
  const cadre = el('div', { className:'qr' }), aide = el('p', { className:'qraide' }); let choisi;
  const choix = liens.map(l => el('button', { textContent:l[0], onclick:() => montrer(l) }));
  function montrer(l) { choisi = l[1]; choix.forEach((b, i) => b.setAttribute('aria-pressed', String(liens[i] === l))); const q = dessinQR(l[1]); cadre.hidden = !q; cadre.replaceChildren(...(q ? [q] : [])); aide.textContent = q ? l[2] : 'Ce lien est trop long pour un QR code. Envoie-le plutôt.'; }
  montrer(liens[0]);
  feuille('Partager ' + j.nom, el('div', { className:'onglets', role:'group', 'aria-label':'Lien à partager' }, ...choix), cadre, aide,
    el('div', { className:'colonne' }, el('button', { className:'plein', textContent:A || navigator.share ? 'Envoyer le lien' : 'Copier le lien', onclick:() => { fermer(); envoyer(j.nom, choisi); } }), el('button', { className:'doux', textContent:'Fermer', onclick:fermer })));
}
async function envoyer(nom, u) {
  if (A) return void (A.partager(nom, u) || avis('Le partage n’a pas pu s’ouvrir.'));
  if (navigator.share) try { return await navigator.share({ title:nom, text:nom, url:u }); } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(u); avis('Lien copié.'); } catch { avis('Lien : ' + u); }
}
function installer(j) {
  if (!A) return void (location.href = j.apk);
  if (!j.apk) return void (A.boutique(j.appli) || avis('Le Play Store n’a pas pu s’ouvrir.'));
  if (Object.keys(cours).length) return avis('Une installation est déjà en cours.');
  if (!A.peutInstaller()) {
    suite = j.id;
    feuille('Autoriser l’installation', el('p', { textContent:'Android demande ton accord une seule fois. Dans l’écran suivant, active « Autoriser cette source », puis reviens ici : l’installation continuera toute seule.' }),
      el('div', { className:'colonne' }, el('button', { className:'plein', textContent:'Ouvrir le réglage', onclick:() => { try { localStorage.setItem(ATTENTE, JSON.stringify({ id:j.id, t:Date.now() })); } catch {} A.autoriser(); } }), el('button', { className:'doux', textContent:'Annuler', onclick:() => { oublier(); fermer(); } })));
    return;
  }
  cours[j.id] = { recu:0, total:0 }; rafraichir(); A.installer(j.apk, j.id, j.nom);
}
const oublier = () => { try { localStorage.removeItem(ATTENTE); } catch {} };
// Retour du réglage (Android peut avoir relancé l'application entre-temps).
function reprendre() {
  rafraichir(); if (!A) return;
  let a = null; try { a = JSON.parse(localStorage.getItem(ATTENTE)); } catch {}
  if (!a) return; if (Date.now() - a.t > 6e5) return oublier();
  if (A.peutInstaller()) { oublier(); fermer(); const j = jeu(a.id); if (j) installer(j); }
}
function avancer(id) {
  const n = cours[id], p = $('piste-' + id); if (!n || !p) return; const mo = x => (x / 1048576).toFixed(x < 1e7 ? 1 : 0).replace('.', ',');
  p.firstChild.style.width = n.fini ? '100%' : n.total > 0 ? 100 * n.recu / n.total + '%' : '0';
  p.lastChild.textContent = n.fini ? 'Installation…' : n.total > 0 ? `${mo(n.recu)} / ${mo(n.total)} Mo` : n.recu ? mo(n.recu) + ' Mo' : 'Connexion…';
}
const MESSAGES = {
  absent:'L’APK n’est pas en ligne à cette adresse. Tu peux jouer dans le navigateur.', reseau:'Le téléchargement a échoué. Vérifie la connexion, puis réessaie.', format:'Ce lien ne mène pas à un fichier APK.',
  annule:'Installation annulée.', place:'Pas assez de place sur le téléphone.', conflit:'Une autre version de ce jeu, signée autrement, est déjà installée. Désinstalle-la d’abord.', incompatible:'Ce jeu n’est pas compatible avec ce téléphone.', bloque:'Android a bloqué cette installation.', invalide:'Cet APK est abîmé ou refusé par Android.', echec:'L’installation a échoué.'
};
// ---- Versions : l'APK du téléphone est-il celui qui est en ligne ? (dernière version publiée sur GitHub, empreinte SHA-256)
const VUES = 'catalogue-versions', DEPOT = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/releases\/latest\/download\/([^/?#]+)$/;
function chercherVersions() {
  if (!A || !A.versions) return; const l = [MOI, ...E.jeux].filter(j => j.appli && DEPOT.test(j.apk) && (j === MOI || installes[j.appli])).map(j => j.appli);
  A.versions(JSON.stringify(l));
}
async function comparer(liste) {
  let vues = {}; try { vues = JSON.parse(localStorage.getItem(VUES)) || {}; } catch {}
  const neuves = {};
  await Promise.all([MOI, ...E.jeux].map(async j => {
    const ici = liste[j.appli], d = DEPOT.exec(j.apk || ''); if (!ici || !d) return; let v = vues[j.apk];
    if (!v || Date.now() - v.t > 9e5) try {
      const r = await fetch(`https://api.github.com/repos/${d[1]}/releases/latest`); if (!r.ok) throw 0;
      const a = (await r.json()).assets?.find(x => x.name === decodeURIComponent(d[2])); v = vues[j.apk] = { t:Date.now(), sha:(a?.digest || '').replace('sha256:', ''), date:Date.parse(a?.updated_at) || 0 };
    } catch { /* hors ligne ou limite GitHub : on garde ce qu'on savait */ }
    if (v?.sha && v.sha !== ici.sha && v.date > ici.date) neuves[j.id] = true;
  }));
  try { localStorage.setItem(VUES, JSON.stringify(vues)); } catch {}
  if (JSON.stringify(neuves) !== JSON.stringify(majs)) { majs = neuves; rafraichir(); }
}
window.natif = m => {
  if (m.type === 'retour-ecran') { reprendre(); return chercherVersions(); }
  if (m.type === 'versions') return void comparer(m.liste);
  if (m.type === 'page-neuve') { if ($('voile').hidden && !gestion && !Object.keys(cours).length) location.reload(); return; }
  const j = jeu(m.id);
  if (m.type === 'avance') { if (cours[m.id]) { Object.assign(cours[m.id], m); avancer(m.id); } }
  else if (m.type === 'confirmer') { if (cours[m.id]) { cours[m.id].fini = true; rafraichir(); } }
  else if (m.type === 'installe') {
    delete cours[m.id]; delete majs[m.id]; if (j && m.appli && j.appli !== m.appli) { j.appli = m.appli; j.modifie = true; if (!j.icone) j.icone = A.icone(m.appli); garder(); }
    rafraichir(); avis((j ? j.nom : 'Le jeu') + ' est installé.', j ? 'Ouvrir' : '', () => A.ouvrir(j.appli));
  } else if (m.type === 'erreur') { delete cours[m.id]; rafraichir(); avis(MESSAGES[m.code] || MESSAGES.echec); }
  else if (m.type === 'lu') { lectures[m.id]?.(m); delete lectures[m.id]; }
  else if (m.type === 'applis') choisir(m.liste);
};

// ---- Remplissage automatique à partir de l'adresse du jeu
const lectures = {}; let nl = 0;
async function lire(url) { // renvoie { url, mime, b64 }
  if (A) { const r = await new Promise(ok => { const id = 'l' + ++nl; lectures[id] = ok; A.lire(url, id); }); if (!r.b64) throw 0; return r; }
  const r = await fetch(url); if (!r.ok) throw 0; const o = new Uint8Array(await r.arrayBuffer()); if (o.length > 2e6) throw 0;
  let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.subarray(i, i + 8192)); return { url:r.url, mime:(r.headers.get('content-type') || '').split(';')[0], b64:btoa(s) };
}
const texte = r => new TextDecoder().decode(Uint8Array.from(atob(r.b64), c => c.charCodeAt(0)));
async function vignette(url) { // réduite à 192 px pour rester légère dans la liste enregistrée
  const r = await lire(url), i = new Image(); i.src = `data:${/^image\/[\w.+-]+$/.test(r.mime) ? r.mime : 'image/png'};base64,${r.b64}`; await i.decode();
  const c = el('canvas', { width:192, height:192 }); c.getContext('2d').drawImage(i, 0, 0, 192, 192); return c.toDataURL('image/webp', .85);
}
async function depuisGithub(u) { // https://github.com/x/y… ou https://x.github.io/y/ : APK de la dernière version publiée
  const h = new URL(u), p = h.pathname.split('/').filter(Boolean); let d;
  if (h.hostname === 'github.com' && p[1]) d = [p[0], p[1]]; else if (h.hostname.endsWith('.github.io') && p[0]) d = [h.hostname.split('.')[0], p[0]]; else return null;
  const v = JSON.parse(texte(await lire(`https://api.github.com/repos/${d[0]}/${d[1]}/releases/latest`))), a = v.assets?.find(x => /\.apk$/i.test(x.name));
  return a ? `https://github.com/${d[0]}/${d[1]}/releases/latest/download/${encodeURIComponent(a.name)}` : null;
}
async function fichePage(u) {
  const page = await lire(u), doc = new DOMParser().parseFromString(texte(page), 'text/html'), f = { nom:(doc.title || '').split(/ [—–|-] /)[0].trim() };
  let ic = doc.querySelector('link[rel="apple-touch-icon"],link[rel~="icon"]')?.getAttribute('href'), base = page.url;
  const lm = doc.querySelector('link[rel="manifest"]')?.getAttribute('href');
  if (lm) try { const r = await lire(new URL(lm, base).href), m = JSON.parse(texte(r)); f.nom = m.short_name || m.name || f.nom; f.texte = m.description; if (/^#[0-9a-f]{6}$/i.test(m.theme_color || '')) f.fond = foncer(m.theme_color); const k = m.icons?.find(x => /192/.test(x.sizes)) || m.icons?.[0]; if (k) { ic = k.src; base = r.url; } } catch {}
  if (ic) try { f.icone = await vignette(new URL(ic, base).href); } catch {}
  return f;
}
function foncer(h) { let c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const l = c[0] * .3 + c[1] * .59 + c[2] * .11; if (l > 85) c = c.map(x => x * 85 / l); if (l < 30) c = c.map(x => x + 30); return '#' + c.map(x => Math.min(255, Math.round(x)).toString(16).padStart(2, '0')).join(''); }

// ---- Ajouter, modifier
function ajout() {
  const r = JEUX.filter(d => !jeu(d.id));
  feuille('Ajouter un jeu', el('div', { className:'colonne' },
    el('button', { className:'plein', textContent:'Avec un lien (web ou APK)', onclick:() => fiche() }),
    A ? el('button', { className:'doux', textContent:'Déjà installé sur ce téléphone', onclick:() => { feuille('Applications installées', el('p', { textContent:'Recherche en cours…' })); A.applis(); } }) : null,
    ...r.map(d => el('button', { className:'doux', textContent:'Remettre ' + d.nom, onclick:() => { E.retires = E.retires.filter(x => x !== d.id); E.jeux.push({ ...d }); garder(); fermer(); rafraichir(); avis(d.nom + ' est de retour.'); } })),
    el('button', { textContent:'Annuler', onclick:fermer })));
}
function choisir(liste) {
  const zone = el('div', { className:'applis' }), dessiner = q => zone.replaceChildren(...liste.filter(a => a.nom.toLowerCase().includes(q.toLowerCase())).map(a => el('button', { onclick:() => {
    if (E.jeux.some(j => j.appli === a.appli)) return avis(a.nom + ' est déjà dans le catalogue.');
    nouveau({ nom:a.nom, texte:'', web:'', apk:'', appli:a.appli, icone:A.icone(a.appli) }); } }, el('img', { src:'icone-appli/' + encodeURIComponent(a.appli), alt:'', loading:'lazy' }), el('span', { textContent:a.nom }))));
  dessiner('');
  feuille('Applications installées', el('label', {}, 'Chercher', el('input', { type:'search', oninput:e => dessiner(e.target.value) })), zone, el('button', { className:'doux', textContent:'Annuler', onclick:fermer }));
}
function nouveau(f) { const j = { id:'p' + Date.now().toString(36), fond:FONDS[E.jeux.length % FONDS.length], ...f }; E.jeux.push(j); garder(); fermer(); rafraichir(); avis(j.nom + ' est ajouté.'); $('jeu-' + j.id)?.scrollIntoView({ block:'center' }); }
function fiche(j) {
  let trouve = {}; const v = j || {};
  const champ = (k, t, aide, type) => el('label', {}, t, aide ? el('small', { textContent:aide }) : null, el('input', { id:'c-' + k, value:v[k] || '', type:type || 'text', autocomplete:'off', autocapitalize:type ? 'none' : 'sentences', inputMode:type || 'text', spellcheck:false }));
  const rayon = el('select', { id:'c-genre' }, ...GENRES.map(([g, titre]) => el('option', { value:g, textContent:titre, selected:g === genre(v) })));
  const err = el('p', { className:'erreur', role:'alert', hidden:true }), dire = t => { err.textContent = t; err.hidden = !t; };
  const remplir = el('button', { type:'button', className:'doux', textContent:'Remplir le reste tout seul', onclick:async () => {
    let u = adresse($('c-web').value) || adresse($('c-apk').value); if (!u) return dire('Écris d’abord une adresse web, par exemple jpotron.github.io/envol.');
    dire(''); remplir.disabled = true; remplir.textContent = 'Recherche…'; const h = new URL(u), depot = h.hostname === 'github.com';
    const [p, a] = await Promise.all([depot || /\.apk$/i.test(h.pathname) ? null : fichePage(u).catch(() => null), depuisGithub(u).catch(() => null)]);
    if (!remplir.isConnected) return; remplir.disabled = false; remplir.textContent = 'Remplir le reste tout seul';
    if (p) { trouve = p; if (p.nom) $('c-nom').value = p.nom; if (p.texte) $('c-texte').value = p.texte; }
    if (a) { $('c-apk').value = a; if (!$('c-nom').value) $('c-nom').value = nomFichier(a).replace(/\.apk$/i, '').replace(/[-_]/g, ' '); if (depot) $('c-web').value = ''; }
    dire(!p && !a ? 'Rien trouvé à cette adresse. Tu peux remplir à la main.' : a || $('c-apk').value ? '' : 'Pas d’APK trouvé : le jeu s’ouvrira dans le navigateur.');
  } });
  const f = el('form', { noValidate:true, onsubmit:e => {
    e.preventDefault(); const nom = $('c-nom').value.trim(), web = adresse($('c-web').value), apk = adresse($('c-apk').value), appli = $('c-appli').value.trim();
    if (web === null || apk === null) return dire('Une adresse n’est pas valable : elle doit commencer par https://');
    if (appli && !/^[a-z]\w*(\.[a-z]\w*)+$/i.test(appli)) return dire('L’identifiant Android ressemble à com.exemple.jeu.');
    if (!nom) return dire('Donne un nom au jeu.'); if (!web && !apk && !appli) return dire('Indique au moins une adresse web ou un lien APK.');
    const n = { nom, texte:$('c-texte').value.trim(), genre:rayon.value, web, apk, appli, ...(trouve.icone && { icone:trouve.icone }), ...(trouve.fond && { fond:trouve.fond }) };
    if (!j) return nouveau(n); Object.assign(j, n, { modifie:true }); garder(); fermer(); rafraichir(); avis(nom + ' est modifié.');
  } },
    champ('web', 'Adresse web', 'Pour jouer dans le navigateur', 'url'), el('div', { className:'colonne' }, remplir), champ('nom', 'Nom'), champ('texte', 'Description'), el('label', {}, 'Catégorie', rayon), champ('apk', 'Lien de l’APK', 'Pour l’installer sur le téléphone', 'url'),
    champ('appli', 'Identifiant Android', A ? 'Facultatif : trouvé tout seul après l’installation' : 'Facultatif, par exemple com.exemple.jeu', 'url'), err,
    el('div', { className:'colonne' }, el('button', { className:'plein', textContent:j ? 'Enregistrer' : 'Ajouter au catalogue' }), el('button', { type:'button', className:'doux', textContent:'Annuler', onclick:fermer })));
  feuille(j ? 'Modifier ' + j.nom : 'Ajouter un jeu', f);
}
reprendre(); garder(); chercherVersions();
