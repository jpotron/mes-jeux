'use strict';
// QR code (octets, correction M, versions 1 à 40). Renvoie une grille de booléens, ou null si le texte est trop long.
function codeQR(texte) {
  const CORR = [0,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28];
  const BLOCS = [0,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49];
  const o = new TextEncoder().encode(texte);
  const brut = v => { let r = (16 * v + 128) * v + 64; if (v > 1) { const a = (v / 7 | 0) + 2; r -= (25 * a - 10) * a - 55; if (v > 6) r -= 36; } return r >> 3; };
  let v = 1, place; for (; v <= 40; v++) { place = brut(v) - CORR[v] * BLOCS[v]; if (4 + (v < 10 ? 8 : 16) + 8 * o.length <= 8 * place) break; }
  if (v > 40) return null;

  // Données
  const bits = [], ajoute = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >>> i & 1); };
  ajoute(4, 4); ajoute(o.length, v < 10 ? 8 : 16); o.forEach(x => ajoute(x, 8)); ajoute(0, Math.min(4, 8 * place - bits.length)); while (bits.length % 8) bits.push(0);
  const d = []; for (let i = 0; i < bits.length; i += 8) d.push(bits.slice(i, i + 8).reduce((a, b) => a << 1 | b)); for (let p = 0xec; d.length < place; p ^= 0xfd) d.push(p);

  // Correction de Reed-Solomon, bloc par bloc, puis entrelacement
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) z = z << 1 ^ (z >>> 7) * 0x11d ^ (y >>> i & 1) * x; return z; };
  const nc = CORR[v], nb = BLOCS[v], tout = brut(v), courts = nb - tout % nb, long = tout / nb | 0;
  const gen = Array(nc).fill(0); gen[nc - 1] = 1; for (let i = 0, r = 1; i < nc; i++, r = mul(r, 2)) for (let j = 0; j < nc; j++) gen[j] = mul(gen[j], r) ^ (gen[j + 1] || 0);
  const blocs = []; for (let i = 0, k = 0; i < nb; i++) {
    const b = d.slice(k, k += long - nc + (i < courts ? 0 : 1)), r = Array(nc).fill(0);
    for (const x of b) { const f = x ^ r.shift(); r.push(0); gen.forEach((g, j) => r[j] ^= mul(g, f)); }
    blocs.push([b, r]);
  }
  const mots = []; for (let i = 0; i <= long - nc; i++) for (const [b] of blocs) if (i < b.length) mots.push(b[i]); for (let i = 0; i < nc; i++) for (const [, r] of blocs) mots.push(r[i]);

  // Motifs fixes
  const n = 17 + 4 * v, G = Array.from({ length:n }, () => Array(n).fill(false)), F = Array.from({ length:n }, () => Array(n).fill(false));
  const pose = (x, y, b) => { if (x >= 0 && y >= 0 && x < n && y < n) { G[y][x] = !!b; F[y][x] = true; } };
  for (let i = 0; i < n; i++) { pose(6, i, i % 2 === 0); pose(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const e = Math.max(Math.abs(x), Math.abs(y)); pose(cx + x, cy + y, e !== 2 && e !== 4); }
  if (v > 1) {
    const na = (v / 7 | 0) + 2, P = [6];
    const p2 = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2; for (let q = n - 7; P.length < na; q -= p2) P.splice(1, 0, q);
    P.forEach((cx, i) => P.forEach((cy, j) => { if ((i || j) && !(i === 0 && j === na - 1) && !(i === na - 1 && j === 0)) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) pose(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  }
  if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >>> 11) * 0x1f25; const b = v << 12 | r; for (let i = 0; i < 18; i++) { const x = n - 11 + i % 3, y = i / 3 | 0; pose(x, y, b >>> i & 1); pose(y, x, b >>> i & 1); } }
  const format = m => {
    let r = m; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >>> 9) * 0x537; const b = (m << 10 | r) ^ 0x5412, t = i => b >>> i & 1;
    for (let i = 0; i < 6; i++) pose(8, i, t(i)); pose(8, 7, t(6)); pose(8, 8, t(7)); pose(7, 8, t(8)); for (let i = 9; i < 15; i++) pose(14 - i, 8, t(i));
    for (let i = 0; i < 8; i++) pose(n - 1 - i, 8, t(i)); for (let i = 8; i < 15; i++) pose(8, n - 15 + i, t(i)); pose(8, n - 8, 1);
  };
  format(0);

  // Pose des mots en zigzag
  let k = 0; for (let c = n - 1; c > 0; c -= 2) { if (c === 6) c = 5; for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const x = c - j, y = (c + 1 & 2) === 0 ? n - 1 - i : i; if (!F[y][x] && k < mots.length * 8) { G[y][x] = !!(mots[k >> 3] >>> 7 - (k & 7) & 1); k++; } } }

  // Masque le plus lisible
  const M = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  const masquer = m => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!F[y][x] && !M[m](x, y)) G[y][x] = !G[y][x]; };
  const note = () => {
    let s = 0, noirs = 0;
    for (const L of [G, G[0].map((_, x) => G.map(l => l[x]))]) for (const l of L) { const t = l.map(b => b ? 1 : 0).join(''); for (const r of t.match(/0{5,}|1{5,}/g) || []) s += r.length - 2; const u = '0000' + t + '0000'; for (let i = 0; i + 11 <= u.length; i++) { const w = u.substr(i, 11); if (w === '10111010000' || w === '00001011101') s += 40; } }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { noirs += G[y][x]; if (x && y && G[y][x] === G[y - 1][x] && G[y][x] === G[y][x - 1] && G[y][x] === G[y - 1][x - 1]) s += 3; }
    return s + 10 * (Math.abs(noirs * 20 - n * n * 10) / (n * n) | 0);
  };
  let mieux = 0, min = Infinity; for (let m = 0; m < 8; m++) { masquer(m); format(m); const s = note(); if (s < min) { min = s; mieux = m; } masquer(m); }
  masquer(mieux); format(mieux); return G;
}
