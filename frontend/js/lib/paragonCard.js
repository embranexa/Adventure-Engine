// An archetype's card (the Cohort), drawn on a canvas: an ornate frame, a magic circle, rays,
// and the paragon's emblem in gilt line. See paragons.js (what it says) and cabinet/paragons.js (the statue).

import { ARCHETYPES, ORDERS } from '../lifecycle.js';
import { sigilCanvas } from './cabinet/sigil.js';
import { magicCircleCanvases } from './magicCircle.js';
import { PARAGONS, facing, paragonColor } from './paragons.js';

export const CARD_W = 480, CARD_H = 760;
const TAU = Math.PI * 2;

/** @typedef {CanvasRenderingContext2D} G */
const path = (/** @type {G} */ g, /** @type {number[][]} */ pts, close = false, fill = false) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); if (fill) g.fill(); g.stroke(); };
const circle = (/** @type {G} */ g, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, fill = false) => { g.beginPath(); g.arc(x, y, r, 0, TAU); if (fill) g.fill(); g.stroke(); };
const curve = (/** @type {G} */ g, /** @type {string} */ d, fill = false) => { const p = new Path2D(d); if (fill) g.fill(p); g.stroke(p); };
const both = (/** @type {G} */ g, /** @type {() => void} */ f) => { f(); g.save(); g.scale(-1, 1); f(); g.restore(); };

/** Emblems, drawn within about 120 of the origin; fills are the dark ground, so parts overlap cleanly.
 *  @type {Record<Archetype, (g: G) => void>} */
const EMBLEMS = {
    paladin(g) {
        both(g, () => { for (let i = 5; i >= 0; i--) curve(g, `M6 ${-26 + i * 9} C40 ${-62 + i * 13} 78 ${-76 + i * 18} ${116 - i * 13} ${-70 + i * 22} C92 ${-44 + i * 17} 50 ${-20 + i * 11} 6 ${-10 + i * 8} Z`, true); });
        path(g, [[-10, -118], [26, -118], [8, -36], [34, -36], [-22, 120], [-6, 6], [-32, 6]], true, true);
        both(g, () => { for (let i = 0; i < 6; i++) { g.save(); g.translate(30 + i * 13, 102 - i * 15); g.rotate(-0.8 - i * 0.08); g.beginPath(); g.ellipse(0, 0, 15, 5.5, 0, 0, TAU); g.fill(); g.stroke(); g.restore(); } });
    },
    bard(g) {   // Bacchus's thyrsus, ivy and grapes, behind the mask
        path(g, [[-4, -70], [-4, 118], [4, 118], [4, -70]], true, true);
        curve(g, 'M0 -122 C16 -110 20 -88 12 -70 L-12 -70 C-20 -88 -16 -110 0 -122 Z', true);
        for (const y of [-108, -96, -84]) curve(g, `M-13 ${y + 8} Q0 ${y} 13 ${y + 8}`);
        both(g, () => { for (const y of [-58, 84, 104]) { g.save(); g.translate(6, y); g.rotate(-0.6); curve(g, 'M0 0 C8 -12 22 -10 26 0 C22 10 8 12 0 0 Z', true); g.restore(); } });
        both(g, () => { path(g, [[50, -52], [58, -66]]); for (const [x, y] of [[50, -42], [62, -36], [46, -30], [58, -24], [52, -12]]) circle(g, x, y, 6.5, true); });
        curve(g, 'M0 -44 C34 -46 56 -34 56 -6 C56 30 34 62 0 68 C-34 62 -56 30 -56 -6 C-56 -34 -34 -46 0 -44 Z', true);
        both(g, () => { curve(g, 'M12 -8 C18 -20 36 -20 42 -8 C36 -2 18 -2 12 -8 Z', true); curve(g, 'M10 -24 C20 -32 34 -32 44 -26'); });
        curve(g, 'M-26 28 C-14 50 14 50 26 28 C14 38 -14 38 -26 28 Z', true);
    },
    enchanter(g) {
        for (let i = 0; i < 11; i++) { const a = Math.PI + 0.16 + (i / 10) * (Math.PI - 0.32), b = a + 0.283, r = 112; g.beginPath(); g.moveTo(0, 74); g.lineTo(Math.cos(a) * r, 50 + Math.sin(a) * r * 1.35); g.quadraticCurveTo(Math.cos((a + b) / 2) * (r + 16), 50 + Math.sin((a + b) / 2) * (r + 16) * 1.35, Math.cos(b) * r, 50 + Math.sin(b) * r * 1.35); g.closePath(); if (i < 10) { g.fill(); g.stroke(); } }
        path(g, [[-30, 68], [-38, 96], [38, 96], [30, 68]], true, true);
        curve(g, 'M0 54 C-46 20 -40 -26 -14 -22 C-4 -20 0 -10 0 -4 C0 -10 4 -20 14 -22 C40 -26 46 20 0 54 Z', true);
        circle(g, 0, -62, 7, true);
    },
    vanguard(g) {
        for (const s of [1, -1]) { g.save(); g.rotate(s * 0.6); path(g, [[0, 118], [0, -92]]); path(g, [[-9, -84], [0, -122], [9, -84], [0, -74]], true, true); g.restore(); }
        circle(g, 0, 8, 66, true); circle(g, 0, 8, 56); circle(g, 0, 8, 22);
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; path(g, [[Math.cos(a) * 22, 8 + Math.sin(a) * 22], [Math.cos(a + 0.26) * 40, 8 + Math.sin(a + 0.26) * 40], [Math.cos(a) * 56, 8 + Math.sin(a) * 56]]); }
        curve(g, 'M-22 24 L-22 -2 C-22 -26 22 -26 22 -2 L22 24 L10 24 L10 8 L3 2 L3 26 L-3 26 L-3 2 L-10 8 L-10 24 Z', true);
    },
    ranger(g) {
        curve(g, 'M-34 -66 A44 44 0 1 0 34 -66 A34 34 0 1 1 -34 -66 Z', true);
        curve(g, 'M-96 60 C-70 -44 70 -44 96 60 C62 -14 -62 -14 -96 60 Z', true);
        path(g, [[-96, 60], [0, 96], [96, 60]]);
        path(g, [[0, 112], [0, -74]]); path(g, [[-10, -62], [0, -96], [10, -62], [0, -70]], true, true);
        both(g, () => { path(g, [[0, 100], [12, 112]]); path(g, [[0, 92], [12, 104]]); });
    },
    mariner(g) {
        for (let i = 0; i < 3; i++) { const y = 60 + i * 18; curve(g, `M-112 ${y} C-92 ${y - 24} -72 ${y - 24} -56 ${y} C-40 ${y + 20} -20 ${y + 20} 0 ${y} C20 ${y - 24} 40 ${y - 24} 56 ${y} C72 ${y + 20} 92 ${y + 20} 112 ${y}`); }
        path(g, [[-104, 44], [-62, -26], [-36, 12], [0, -50], [36, 12], [62, -26], [104, 44]], false);
        path(g, [[-5, 100], [-5, -66], [5, -66], [5, 100]], true, true);
        both(g, () => curve(g, 'M0 -48 C40 -48 46 -70 44 -100 L54 -84 L44 -122 L32 -86 L38 -92 C38 -72 30 -60 5 -60', true));
        path(g, [[-10, -92], [0, -126], [10, -92], [0, -80]], true, true);
    },
    cleric(g) {   // Concordia's clasped hands within the circle
        circle(g, 0, 0, 108); circle(g, 0, 0, 99);
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; circle(g, Math.cos(a) * 103.5, Math.sin(a) * 103.5, 2.5, true); }
        both(g, () => {
            path(g, [[124, 50], [40, -6], [22, 20], [108, 82]], true, true);
            for (const t of [0.42, 0.5]) path(g, [[40 + t * 84, -6 + t * 56], [22 + t * 86, 20 + t * 62]]);
        });
        curve(g, 'M-38 -8 C-24 -32 24 -32 38 -8 C44 8 30 28 0 30 C-30 28 -44 8 -38 -8 Z', true);
        for (let i = 0; i < 4; i++) curve(g, `M${-15 + i * 10} -24 C${-11 + i * 10} -10 ${-11 + i * 10} 6 ${-15 + i * 10} 20`);
        curve(g, 'M-34 -10 C-24 -28 -6 -30 6 -22');
        path(g, [[0, -76], [6, -60], [22, -56], [6, -52], [0, -36], [-6, -52], [-22, -56], [-6, -60]], true, true);
    },
    merchant(g) {
        both(g, () => { for (let i = 0; i < 4; i++) curve(g, `M6 ${-70 + i * 9} C50 ${-104 + i * 12} 84 ${-100 + i * 14} ${112 - i * 16} ${-84 + i * 14} C80 ${-70 + i * 10} 44 ${-66 + i * 10} 6 ${-62 + i * 9} Z`, true); });
        path(g, [[0, -84], [0, 118]]); circle(g, 0, -94, 12, true);
        both(g, () => curve(g, 'M0 104 C34 88 34 66 0 52 C-38 38 -38 12 0 -2 C30 -14 36 -34 14 -46 C6 -50 2 -44 6 -40'));
        both(g, () => circle(g, 12, -44, 4, true));
    },
    artificer(g) {
        for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; g.save(); g.rotate(a); path(g, [[-9, -96], [-7, -114], [7, -114], [9, -96]]); g.restore(); }
        circle(g, 0, 0, 96, false); circle(g, 0, 0, 84);
        curve(g, 'M-76 22 L-28 14 L60 14 L60 34 L26 40 L20 60 L40 78 L-34 78 L-14 60 L-20 42 C-44 42 -66 36 -76 22 Z', true);
        g.save(); g.translate(8, -16); g.rotate(0.55); path(g, [[-4, 24], [-4, -34], [4, -34], [4, 24]], true, true); path(g, [[-28, -62], [28, -62], [28, -34], [-28, -34]], true, true); path(g, [[16, -62], [16, -34]]); g.restore();
        for (const [x, y] of [[-40, -10], [-54, -28], [-26, -30], [52, -2], [66, -20]]) path(g, [[x, y - 5], [x, y + 5]]);
    },
    wizard(g) {
        both(g, () => { for (let i = 0; i < 4; i++) curve(g, `M${12 + i * 6} -6 C${62 - i * 4} -22 ${104 - i * 14} 10 ${100 - i * 16} ${72 - i * 4} C${70 - i * 8} ${58} ${40} ${40} 20 60 Z`, true); });
        curve(g, 'M-46 -92 L-30 -78 L30 -78 L46 -92 C52 -52 44 -30 34 -16 C50 40 26 84 0 92 C-26 84 -50 40 -34 -16 C-44 -30 -52 -52 -46 -92 Z', true);
        both(g, () => { circle(g, 18, -48, 17, true); circle(g, 18, -48, 8); circle(g, 18, -48, 2.5); });
        path(g, [[-6, -38], [0, -22], [6, -38]], true, true);
        for (let r = 0; r < 4; r++) for (let i = -2 + (r % 2) / 2; i <= 2; i++) curve(g, `M${i * 12 - 6} ${4 + r * 17} Q${i * 12} ${16 + r * 17} ${i * 12 + 6} ${4 + r * 17}`);
        path(g, [[-90, 100], [90, 100]]); both(g, () => { for (const x of [8, 14, 20]) path(g, [[x, 88], [x, 104]]); });
    },
    shaman(g) {   // Apollo's laurel round a healing bowl, steam rising to the sun
        both(g, () => {
            g.beginPath(); g.arc(0, 0, 102, -1.05, 1.62); g.stroke();
            for (let i = 0; i < 9; i++) { const a = -1.0 + i * 0.32; for (const k of [-1, 1]) { g.save(); g.translate(Math.cos(a) * (102 + k * 10), Math.sin(a) * (102 + k * 10)); g.rotate(a + k * 0.45); g.beginPath(); g.ellipse(0, 0, 6, 15, 0, 0, TAU); g.fill(); g.stroke(); g.restore(); } }
        });
        circle(g, 0, 104, 6, true);
        for (const x of [-24, 0, 24]) curve(g, `M${x} -6 C${x - 14} -24 ${x + 14} -38 ${x} -56 C${x - 12} -70 ${x + 8} -80 ${x} -86`);
        circle(g, 0, -100, 10, true); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; path(g, [[Math.cos(a) * 14, -100 + Math.sin(a) * 14], [Math.cos(a) * 20, -100 + Math.sin(a) * 20]]); }
        curve(g, 'M-58 6 C-54 46 -30 60 0 60 C30 60 54 46 58 6 Z', true); path(g, [[-66, 0], [66, 0], [66, 8], [-66, 8]], true, true);
        path(g, [[-14, 60], [-22, 76], [22, 76], [14, 60]], true, true);
        for (const x of [-30, 0, 30]) curve(g, `M${x - 10} 18 Q${x} 34 ${x + 10} 18`);
    },
    templar(g) {   // Fides's key, and the seal on the pact
        path(g, [[-5, -48], [-5, 114], [5, 114], [5, -48]], true, true);
        path(g, [[5, 80], [36, 80], [36, 92], [22, 92], [22, 100], [36, 100], [36, 114], [5, 114]], true, true);
        circle(g, 0, -82, 36, true); circle(g, 0, -82, 26);
        for (const [x, y] of [[0, -93], [11, -82], [0, -71], [-11, -82]]) circle(g, x, y, 9);
        both(g, () => curve(g, 'M8 40 L44 116 L30 108 L22 120 L-4 52 Z', true));
        g.beginPath(); for (let i = 0; i <= 28; i++) { const a = (i / 28) * TAU, r = 46 + (i % 2 ? 3 : -2); g.lineTo(Math.cos(a) * r, 18 + Math.sin(a) * r); } g.closePath(); g.fill(); g.stroke();
        circle(g, 0, 18, 33);
        path(g, [[0, -6], [6, 12], [24, 18], [6, 24], [0, 42], [-6, 24], [-24, 18], [-6, 12]], true, true);
    },
};

/** A picture tinted one colour. @param {HTMLCanvasElement} c @param {string} color */
function tinted(c, color) {
    const out = document.createElement('canvas');
    out.width = c.width; out.height = c.height;
    const g = /** @type {G} */ (out.getContext('2d'));
    g.drawImage(c, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, out.width, out.height);
    return out;
}

/** @param {HTMLCanvasElement} canvas @param {Archetype} id @param {Aspect} [aspect]  exploitative: reversed like a tarot card, blood on iron */
export function drawParagonCard(canvas, id, aspect) {
    const W = CARD_W, H = CARD_H, a = ARCHETYPES[id], dark = aspect === 'exploitative', name = facing(id, aspect);
    const d = dark ? { ...PARAGONS[id], color: paragonColor(id, aspect) } : PARAGONS[id], gold = dark ? '#9aa0ab' : '#e6c98a';
    canvas.width = W; canvas.height = H;
    const g = /** @type {G} */ (canvas.getContext('2d'));
    const cx = W / 2, cy = 330;
    g.fillStyle = '#07080b'; g.beginPath(); g.roundRect(0, 0, W, H, 26); g.fill(); g.save(); g.clip();
    const glow = g.createRadialGradient(cx, cy, 10, cx, cy, 420);
    glow.addColorStop(0, `${d.color}66`); glow.addColorStop(0.5, `${d.color}1c`); glow.addColorStop(1, '#0000');
    g.fillStyle = glow; g.fillRect(0, 0, W, H);
    // rays, stars and the circles
    g.strokeStyle = `${d.color}2e`; g.lineWidth = 1.2;
    for (let i = 0; i < 72; i++) { const t = (i / 72) * TAU, r0 = i % 2 ? 214 : 200; g.beginPath(); g.moveTo(cx + Math.cos(t) * r0, cy + Math.sin(t) * r0); g.lineTo(cx + Math.cos(t) * 620, cy + Math.sin(t) * 620); g.stroke(); }
    let seed = d.numeral.length * 977 + id.charCodeAt(0) * 31; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.1 + rnd() * 0.5})`; g.beginPath(); g.arc(rnd() * W, rnd() * H, 0.5 + rnd() * 1.2, 0, TAU); g.fill(); }
    const circles = magicCircleCanvases(800);
    g.globalAlpha = 0.8; g.drawImage(tinted(circles.outer, d.color), cx - 198, cy - 198, 396, 396);
    g.globalAlpha = 0.16; g.drawImage(tinted(sigilCanvas({ seed: id, points: Object.keys(ARCHETYPES).indexOf(id) + 3, rings: 2, size: 700 }), d.color), cx - 150, cy - 150, 300, 300);
    g.globalAlpha = 1;
    g.restore();
    // the emblem: gilt line over dark fills, with a glow
    g.save(); g.translate(cx, cy); g.scale(1.12, 1.12); if (dark) g.rotate(Math.PI);
    g.lineJoin = g.lineCap = 'round'; g.lineWidth = 2.6; g.fillStyle = 'rgba(9,10,14,0.94)';
    const ink = g.createLinearGradient(0, -120, 0, 120); const inks = dark ? ['#6b1f24', '#c9ccd2', '#f0f1f4'] : ['#fff3d6', gold, '#a8834a']; inks.forEach((c, i) => ink.addColorStop(i / 2, c));
    g.strokeStyle = ink; g.shadowColor = d.color; g.shadowBlur = 14;
    EMBLEMS[id](g);
    g.restore();
    // the frame: double rule, corner curls, an arch over the circle
    g.strokeStyle = gold; g.lineWidth = 2.5; g.beginPath(); g.roundRect(14, 14, W - 28, H - 28, 18); g.stroke();
    g.lineWidth = 1; g.beginPath(); g.roundRect(23, 23, W - 46, H - 46, 12); g.stroke();
    for (const [x, y, sx, sy] of [[23, 23, 1, 1], [W - 23, 23, -1, 1], [23, H - 23, 1, -1], [W - 23, H - 23, -1, -1]]) {
        g.save(); g.translate(x, y); g.scale(sx, sy); g.lineWidth = 1.6;
        curve(g, 'M0 74 C2 30 30 2 74 0'); curve(g, 'M0 58 C22 56 30 44 26 32 C22 22 10 26 14 34'); curve(g, 'M58 0 C56 22 44 30 32 26 C22 22 26 10 34 14'); circle(g, 12, 12, 4);
        g.restore();
    }
    g.lineWidth = 1.4; curve(g, `M40 560 L40 300 C40 160 130 96 ${cx} 84 C${W - 130} 96 ${W - 40} 160 ${W - 40} 300 L${W - 40} 560`);
    // words
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = gold;
    g.font = '600 25px "Saira Condensed", sans-serif'; g.fillText(d.numeral, cx, 56);
    g.beginPath(); g.moveTo(44, 566); g.lineTo(W - 44, 566); g.moveTo(44, 570); g.lineTo(W - 44, 570); g.stroke();
    g.fillStyle = '#f6efe0'; g.font = '600 52px "Saira Condensed", sans-serif'; g.letterSpacing = '8px'; g.fillText(name.label.toUpperCase(), cx + 4, 612);
    g.fillStyle = '#e9dcc0'; g.font = 'italic 500 27px "Saira Condensed", sans-serif'; g.letterSpacing = '3px'; g.fillText(name.verb, cx + 2, 654);
    g.fillStyle = d.color; g.font = '500 20px "Saira Condensed", sans-serif'; g.letterSpacing = '3px'; g.fillText(`${a.patron.toUpperCase()}  ·  ${ORDERS[a.order].label.toUpperCase()}`, cx + 2, 688);
    g.fillStyle = '#a9a496'; g.letterSpacing = '1px'; g.font = '500 17px "Saira Condensed", sans-serif'; g.fillText(`${a.organ}  ·  ${a.medium}`, cx, 716);
    g.letterSpacing = '0px';
}
