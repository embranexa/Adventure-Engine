import { html } from '../html.js';
import { magicCircleCanvases } from '../lib/magicCircle.js';

// The worlds outside the window, besides the Abyss (components/Abyss.js): the four elements
// and aether, biomes and natural forces, magic. Same rules as the Abyss: faint, slow, fixed
// behind the glass; animated parts carry `.bd-anim` (paused while resizing, off under reduced
// motion). Built once from a seeded random, so each world looks the same on every load.

/** A small deterministic random. @param {number} seed */
function rng(seed) {
    let s = seed;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** @param {number} seed @param {number} n @param {number} [top] lowest star, % of the height */
function starfield(seed, n, top = 100) {
    const r = rng(seed);
    return Array.from({ length: n }, () => ({ x: r() * 100, y: r() * top, s: r() < 0.9 ? 0.6 + r() * 0.8 : 1.6 + r(), tw: r() < 0.3, d: -r() * 6 }));
}

/** @param {{ stars: ReturnType<typeof starfield>, tint?: string }} props */
function Stars({ stars, tint = '#cfe3ff' }) {
    return stars.map((st, i) => html`<i key=${i} className=${`as-star ${st.tw ? 'as-twinkle bd-anim' : ''}`}
        style=${{ left: `${st.x}%`, top: `${st.y}%`, width: `${st.s * 1.6}px`, height: `${st.s * 1.6}px`, opacity: st.tw ? 0.8 : 0.45, background: tint, animationDelay: st.tw ? `${st.d}s` : undefined }}></i>`);
}

/** The magic circle's two layers as image urls, to tint as CSS masks (made once, on first use). */
let circles = /** @type {{ outer: string, inner: string } | null} */ (null);
function circleUrls() {
    if (!circles) { const c = magicCircleCanvases(1024); circles = { outer: `url(${c.outer.toDataURL()})`, inner: `url(${c.inner.toDataURL()})` }; }
    return circles;
}

/** A magic circle in one colour: its layers counter-rotate. @param {{ color: string, size: string, style?: object, className?: string }} props */
function Circle({ color, size, style = {}, className = '' }) {
    const u = circleUrls();
    return html`<div className=${`w-circle ${className}`} style=${{ width: size, height: size, ...style }}>
        <div className="w-circle-layer bd-anim" style=${{ background: color, maskImage: u.outer, WebkitMaskImage: u.outer }}></div>
        <div className="w-circle-layer back bd-anim" style=${{ background: color, maskImage: u.inner, WebkitMaskImage: u.inner }}></div>
    </div>`;
}

// --- Ignis: fire ---------------------------------------------------------------

const IG = (() => {
    const r = rng(101);
    const embers = Array.from({ length: 46 }, () => ({ x: r() * 100, s: 1.5 + r() * 3, dur: 9 + r() * 14, d: -r() * 24, sway: (r() - 0.5) * 14 }));
    const cracks = Array.from({ length: 9 }, (_, i) => {
        let x = 4 + i * 11 + r() * 6, y = 60, d = `M${x} ${y}`;
        for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 7; y -= 2 + r() * 3.5; d += ` L${x.toFixed(1)} ${y.toFixed(1)}`; }
        return { d, delay: -r() * 6 };
    });
    return { embers, cracks };
})();

function IgnisWorld() {
    return html`
        <div className="ig-glow bd-anim"></div>
        <${Circle} color="#ff7a2e" size="min(78vh, 760px)" className="ig-sigil" />
        <svg className="ig-ground" viewBox="0 0 100 60" preserveAspectRatio="none">
            <path d="M0 60 L0 50 C 10 47, 18 52, 30 49 S 50 46, 62 50 S 84 47, 100 49 L100 60 Z" fill="#120604"></path>
            ${IG.cracks.map((c, i) => html`<path key=${i} className="ig-crack bd-anim" d=${c.d} style=${{ animationDelay: `${c.delay}s` }}></path>`)}
        </svg>
        <div className="ig-haze bd-anim"></div>
        ${IG.embers.map((e, i) => html`<i key=${i} className="ig-ember bd-anim"
            style=${{ left: `${e.x}%`, width: `${e.s}px`, height: `${e.s}px`, animationDuration: `${e.dur}s`, animationDelay: `${e.d}s`, '--sway': `${e.sway}vw` }}></i>`)}
    `;
}

// --- Terra: earth ---------------------------------------------------------------

const TR = (() => {
    const r = rng(202);
    const hang = Array.from({ length: 16 }, (_, i) => ({ x: i * 6.6 + r() * 4, w: 1.5 + r() * 2.5, h: 6 + r() * 16 }));
    const rise = Array.from({ length: 12 }, (_, i) => ({ x: 2 + i * 8.5 + r() * 4, w: 2 + r() * 3, h: 5 + r() * 12 }));
    const spots = /** @type {[number, number, number, string][]} */ ([[14, 58, 1.1, '#5fd0e0'], [38, 59, 0.8, '#b48cff'], [71, 58, 1.3, '#5fd0e0'], [90, 59, 0.9, '#e07ad0'], [56, 3, 0.7, '#b48cff']]);
    const clusters = spots.map(([x, y, s, c], k) => ({
        x, y, s, c, flip: y < 30, delay: -k * 1.7,
        shards: Array.from({ length: 5 }, () => ({ a: (r() - 0.5) * 70, h: 4 + r() * 6, w: 0.9 + r() * 0.9 })),
    }));
    const motes = Array.from({ length: 30 }, () => ({ x: r() * 100, y: r() * 100, dur: 30 + r() * 30, d: -r() * 40 }));
    const drips = hang.filter((_, i) => i % 3 === 1).map((h, i) => ({ x: h.x + h.w / 2, y: h.h, dur: 7 + i * 1.9, d: -i * 2.3 }));
    return { hang, rise, clusters, motes, drips };
})();

/** @param {{ x: number, y: number, s: number, c: string, flip: boolean, delay: number, shards: { a: number, h: number, w: number }[] }} c */
const cluster = (c) => html`<g className="tr-cluster bd-anim" style=${{ animationDelay: `${c.delay}s`, color: c.c }}
    transform=${`translate(${c.x} ${c.y}) scale(${c.s} ${c.flip ? -c.s : c.s})`}>
    ${c.shards.map((sh, i) => html`<path key=${i} transform=${`rotate(${sh.a})`} d=${`M${-sh.w} 0 L${-sh.w * 0.7} ${-sh.h * 0.8} L0 ${-sh.h} L${sh.w * 0.7} ${-sh.h * 0.8} L${sh.w} 0 Z`}></path>`)}
</g>`;

function TerraWorld() {
    return html`
        <svg className="tr-cave" viewBox="0 0 100 60" preserveAspectRatio="none">
            <path d="M0 0 L100 0 L100 4 C 80 7, 60 3, 40 6 S 10 3, 0 5 Z" fill="#0d0a10"></path>
            ${TR.hang.map((h, i) => html`<path key=${i} d=${`M${h.x} 3 L${h.x + h.w / 2} ${h.h} L${h.x + h.w} 3 Z`} fill="#100c14"></path>`)}
            <path d="M0 60 L0 56 C 20 53, 35 57, 55 54 S 85 56, 100 54 L100 60 Z" fill="#0d0a10"></path>
            ${TR.rise.map((h, i) => html`<path key=${i} d=${`M${h.x} 57 L${h.x + h.w / 2} ${57 - h.h} L${h.x + h.w} 57 Z`} fill="#100c14"></path>`)}
            ${TR.clusters.map((c, i) => html`<g key=${i}>${cluster(c)}</g>`)}
        </svg>
        ${TR.drips.map((d, i) => html`<i key=${i} className="tr-drip bd-anim" style=${{ left: `${d.x}%`, top: `${(d.y / 60) * 100}%`, animationDuration: `${d.dur}s`, animationDelay: `${d.d}s` }}></i>`)}
        ${TR.motes.map((m, i) => html`<i key=${i} className="tr-mote bd-anim" style=${{ left: `${m.x}%`, top: `${m.y}%`, animationDuration: `${m.dur}s`, animationDelay: `${m.d}s` }}></i>`)}
    `;
}

// --- Aer: air and storm ----------------------------------------------------------

const AE = (() => {
    const r = rng(303);
    const streaks = Array.from({ length: 18 }, () => ({ y: r() * 90, w: 8 + r() * 18, dur: 4 + r() * 5, d: -r() * 9 }));
    return { streaks };
})();

function AerWorld() {
    return html`
        <div className="ae-clouds far bd-anim"></div>
        <div className="ae-clouds mid bd-anim"></div>
        <div className="ae-flash bd-anim"></div>
        <svg className="ae-bolt bd-anim" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d="M63 0 L58 18 L62 19 L55 37 L59 38 L50 60 L53 61 L47 78" fill="none" stroke="#dfe8ff" stroke-width="0.35"></path>
            <path d="M58 38 L64 47 L62 48 L67 56" fill="none" stroke="#dfe8ff" stroke-width="0.2"></path>
        </svg>
        <div className="ae-clouds near bd-anim"></div>
        ${AE.streaks.map((s, i) => html`<i key=${i} className="ae-streak bd-anim" style=${{ top: `${s.y}%`, width: `${s.w}vw`, animationDuration: `${s.dur}s`, animationDelay: `${s.d}s` }}></i>`)}
    `;
}

// --- Aether: the fifth element ----------------------------------------------------

const AT = (() => {
    const r = rng(404);
    const shapes = [[[12, 18], [17, 14], [22, 17], [27, 12], [31, 16]], [[70, 12], [74, 20], [80, 18], [78, 26], [72, 27]], [[18, 70], [24, 64], [30, 68], [27, 76]], [[84, 72], [88, 64], [92, 70], [96, 66]]];
    const constellations = shapes.map((pts, i) => ({ pts, delay: -i * 6.5 + r() }));
    return { stars: starfield(404, 170), constellations };
})();

function AetherWorld() {
    return html`
        <div className="as-nebula"></div>
        <${Stars} stars=${AT.stars} />
        <svg className="at-constellations" viewBox="0 0 100 100" preserveAspectRatio="none">
            ${AT.constellations.map((c, i) => html`<g key=${i} className="at-figure bd-anim" style=${{ animationDelay: `${c.delay}s` }}>
                <polyline points=${c.pts.map((p) => p.join(',')).join(' ')}></polyline>
                ${c.pts.map(([x, y], k) => html`<circle key=${k} cx=${x} cy=${y} r="0.35"></circle>`)}
            </g>`)}
        </svg>
        <${Circle} color="#c9b7ff" size="min(120vh, 1200px)" className="at-circle" />
        <${Circle} color="#e6c98a" size="min(46vh, 460px)" className="at-circle small" />
    `;
}

// --- Grove: an enchanted forest at night -------------------------------------------

const GR = (() => {
    const r = rng(505);
    const trunks = Array.from({ length: 9 }, (_, i) => ({ x: 2 + i * 12 + r() * 5, w: 2.4 + r() * 3.4, far: i % 3 === 1 }));
    const runes = trunks.filter((t) => !t.far).map((t, i) => ({ x: t.x + t.w / 2, y: 30 + r() * 18, d: -i * 1.9, k: i % 4 }));
    const wisps = Array.from({ length: 26 }, () => ({ x: r() * 100, y: 40 + r() * 55, s: 2 + r() * 3, dur: 14 + r() * 16, d: -r() * 30, c: r() < 0.6 ? '#7ff0c8' : '#b8f27a' }));
    return { trunks, runes, wisps };
})();
const GROVE_RUNES = ['M0 -2.4 L0 2.4 M-1.4 -0.8 L1.4 -0.8', 'M-1.4 2.4 L0 -2.4 L1.4 2.4', 'M0 -2.4 L0 2.4 M0 -0.4 L1.6 -2 M0 -0.4 L-1.6 -2', 'M-1.2 -2.4 L1.2 2.4 M1.2 -2.4 L-1.2 2.4'];

function GroveWorld() {
    return html`
        <div className="gr-moon"></div>
        <svg className="gr-wood" viewBox="0 0 100 60" preserveAspectRatio="none">
            ${GR.trunks.filter((t) => t.far).map((t, i) => html`<path key=${i} d=${`M${t.x} 0 L${t.x + t.w * 0.7} 0 L${t.x + t.w * 0.8} 56 L${t.x - 0.4} 56 Z`} fill="#0a140e"></path>`)}
            <path d="M0 60 L0 54 C 14 51, 28 55, 42 53 S 70 50, 84 54 S 96 52, 100 53 L100 60 Z" fill="#06100a"></path>
            ${GR.trunks.filter((t) => !t.far).map((t, i) => html`<path key=${i} d=${`M${t.x} 0 L${t.x + t.w} 0 C ${t.x + t.w} 30, ${t.x + t.w * 1.1} 48, ${t.x + t.w + 2} 57 L${t.x - 2} 57 C ${t.x - 0.1 * t.w} 48, ${t.x} 30, ${t.x} 0 Z`} fill="#040a06"></path>`)}
            ${GR.runes.map((u, i) => html`<path key=${i} className="gr-rune bd-anim" style=${{ animationDelay: `${u.d}s` }} transform=${`translate(${u.x} ${u.y}) scale(0.5 0.5)`} d=${GROVE_RUNES[u.k]}></path>`)}
        </svg>
        <div className="gr-mist bd-anim"></div>
        ${GR.wisps.map((w, i) => html`<i key=${i} className="gr-wisp bd-anim" style=${{ left: `${w.x}%`, top: `${w.y}%`, width: `${w.s}px`, height: `${w.s}px`, background: w.c, color: w.c, animationDuration: `${w.dur}s, ${3 + (i % 5)}s`, animationDelay: `${w.d}s, ${-i * 0.6}s` }}></i>`)}
    `;
}

// --- Aurora: the tundra under the northern lights ----------------------------------

const AU = (() => {
    const r = rng(606);
    const snow = Array.from({ length: 60 }, () => ({ x: r() * 100, s: 1.5 + r() * 2.5, dur: 18 + r() * 22, d: -r() * 40, sway: (r() - 0.5) * 8 }));
    return { stars: starfield(606, 110, 60), snow };
})();

function AuroraWorld() {
    return html`
        <${Stars} stars=${AU.stars} />
        <svg className="au-lights" viewBox="0 0 100 50" preserveAspectRatio="none">
            <defs>
                <linearGradient id="au-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a5cff" stop-opacity="0"></stop><stop offset="0.45" stop-color="#5cffb0" stop-opacity="0.5"></stop><stop offset="1" stop-color="#5cffb0" stop-opacity="0"></stop></linearGradient>
                <linearGradient id="au-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5ca8" stop-opacity="0"></stop><stop offset="0.5" stop-color="#9a7aff" stop-opacity="0.4"></stop><stop offset="1" stop-color="#5cffd8" stop-opacity="0"></stop></linearGradient>
            </defs>
            <path className="au-ribbon bd-anim" d="M-10 22 C 10 8, 25 30, 45 16 S 80 6, 110 18 L110 34 C 80 22, 62 34, 45 30 S 10 26, -10 38 Z" fill="url(#au-a)"></path>
            <path className="au-ribbon two bd-anim" d="M-10 12 C 15 20, 30 4, 55 12 S 90 22, 110 8 L110 22 C 88 34, 70 20, 55 26 S 18 30, -10 26 Z" fill="url(#au-b)"></path>
            <path className="au-ribbon three bd-anim" d="M-10 30 C 20 22, 40 36, 60 26 S 95 20, 110 30 L110 40 C 90 32, 72 42, 58 36 S 20 34, -10 44 Z" fill="url(#au-a)"></path>
        </svg>
        <svg className="au-ridges" viewBox="0 0 100 60" preserveAspectRatio="none">
            <path d="M0 60 L0 44 L10 38 L18 42 L28 33 L36 40 L46 35 L58 43 L68 34 L80 41 L90 36 L100 40 L100 60 Z" fill="#1a2433"></path>
            <path d="M0 60 L0 50 L14 45 L26 49 L40 44 L54 50 L66 46 L82 51 L100 47 L100 60 Z" fill="#232f40"></path>
            <path d="M0 60 L0 55 C 20 52, 40 56, 60 53 S 88 55, 100 53 L100 60 Z" fill="#2e3b4e"></path>
        </svg>
        ${AU.snow.map((f, i) => html`<i key=${i} className="au-flake bd-anim" style=${{ left: `${f.x}%`, width: `${f.s}px`, height: `${f.s}px`, animationDuration: `${f.dur}s`, animationDelay: `${f.d}s`, '--sway': `${f.sway}vw` }}></i>`)}
    `;
}

// --- Dunes: the desert at night ------------------------------------------------------

const DU = (() => {
    const r = rng(707);
    const sand = Array.from({ length: 34 }, () => ({ y: 58 + r() * 34, w: 2 + r() * 6, dur: 5 + r() * 7, d: -r() * 12 }));
    return { stars: starfield(707, 160, 62), sand };
})();

function DunesWorld() {
    return html`
        <${Stars} stars=${DU.stars} tint="#fff1d6" />
        <div className="du-moon"></div>
        <svg className="du-dunes" viewBox="0 0 100 60" preserveAspectRatio="none">
            <path d="M0 60 L0 40 C 14 34, 24 34, 36 39 S 58 31, 72 35 S 92 38, 100 33 L100 60 Z" fill="#1c1626"></path>
            <path d="M0 60 L0 47 C 18 41, 30 44, 44 46 S 68 40, 82 44 S 96 46, 100 44 L100 60 Z" fill="#251d2c"></path>
            <path d="M0 60 L0 53 C 22 49, 38 54, 56 51 S 84 50, 100 52 L100 60 Z" fill="#2f2531"></path>
        </svg>
        <div className="du-haze bd-anim"></div>
        ${DU.sand.map((s, i) => html`<i key=${i} className="du-sand bd-anim" style=${{ top: `${s.y}%`, width: `${s.w}vw`, animationDuration: `${s.dur}s`, animationDelay: `${s.d}s` }}></i>`)}
    `;
}

// --- Arcanum: runes drifting, spell circles blooming ----------------------------------

const ARC_GLYPHS = ['M0 -8 L0 8 M-5 -3 L5 -3', 'M-5 8 L0 -8 L5 8 M-3 2 L3 2', 'M-4 -8 L-4 8 M-4 0 L4 -8 M-4 0 L4 8', 'M0 -8 L0 8 M0 -2 L5 -7 M0 -2 L-5 -7',
    'M-5 -8 L5 -8 L-5 8 L5 8', 'M-4 -8 L-4 8 M-4 -8 L4 -3 L-4 2', 'M0 -8 L0 8 M-5 3 L5 3 M-5 -3 L5 -3', 'M-5 -8 L5 8 M5 -8 L-5 8', 'M-5 0 A5 5 0 1 0 5 0 A5 5 0 1 0 -5 0 M0 -8 L0 8'];
const AR = (() => {
    const r = rng(808);
    const runes = Array.from({ length: 34 }, (_, i) => ({ x: r() * 100, g: i % ARC_GLYPHS.length, s: 0.8 + r() * 1.4, dur: 40 + r() * 50, d: -r() * 90, spin: r() < 0.5 ? 1 : -1 }));
    const blooms = [[18, 28, 0], [72, 22, 7], [44, 64, 14], [86, 70, 21], [12, 78, 28]].map(([x, y, d], i) => ({ x, y, d, size: 220 + (i % 3) * 90, c: ['#b48cff', '#7fd8ff', '#ffb36b'][i % 3] }));
    return { runes, blooms };
})();

function ArcanumWorld() {
    return html`
        <div className="ar-veil"></div>
        ${AR.blooms.map((b, i) => html`<div key=${i} className="ar-bloom bd-anim" style=${{ left: `${b.x}%`, top: `${b.y}%`, animationDelay: `${-b.d}s` }}>
            <${Circle} color=${b.c} size=${`${b.size}px`} /></div>`)}
        ${AR.runes.map((u, i) => html`<svg key=${i} className="ar-rune bd-anim" viewBox="-10 -10 20 20"
            style=${{ left: `${u.x}%`, width: `${18 * u.s}px`, height: `${18 * u.s}px`, animationDuration: `${u.dur}s`, animationDelay: `${u.d}s`, '--spin': `${u.spin * 200}deg` }}>
            <path d=${ARC_GLYPHS[u.g]}></path></svg>`)}
    `;
}

// --- Leylines: lines of power across a dark land ----------------------------------------

const LL = (() => {
    const r = rng(909);
    const nodes = Array.from({ length: 11 }, () => [8 + r() * 84, 10 + r() * 80]);
    /** @type {[number, number][]} */
    const pairs = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [8, 4], [1, 6], [2, 7], [5, 9], [9, 10], [10, 8], [3, 10], [6, 9]];
    const lines = pairs.map(([a, b], i) => {
        const [x1, y1] = nodes[a], [x2, y2] = nodes[b], mx = (x1 + x2) / 2 + (r() - 0.5) * 14, my = (y1 + y2) / 2 + (r() - 0.5) * 14;
        return { d: `M${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`, dur: 6 + r() * 8, d0: -r() * 14, rev: i % 2 === 1 };
    });
    return { nodes, lines };
})();

function LeylinesWorld() {
    return html`
        <div className="ll-plane">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                <g className="ll-grid">${Array.from({ length: 11 }, (_, i) => html`<g key=${i}><line x1=${i * 10} y1="0" x2=${i * 10} y2="100"></line><line x1="0" y1=${i * 10} x2="100" y2=${i * 10}></line></g>`)}</g>
                ${LL.lines.map((l, i) => html`<g key=${i}><path className="ll-line" d=${l.d}></path>
                    <path className="ll-pulse bd-anim" d=${l.d} pathLength="100" style=${{ animationDuration: `${l.dur}s`, animationDelay: `${l.d0}s`, animationDirection: l.rev ? 'reverse' : 'normal' }}></path></g>`)}
                ${LL.nodes.map(([x, y], i) => html`<g key=${i}><circle className="ll-node bd-anim" cx=${x} cy=${y} r="0.9" style=${{ animationDelay: `${-i * 1.3}s` }}></circle>
                    <circle className="ll-ring" cx=${x} cy=${y} r="2.2"></circle></g>`)}
            </svg>
            ${[0, 6].map((i) => html`<${Circle} key=${i} color="#7fb2ff" size="18%" className="ll-circle" style=${{ left: `${LL.nodes[i][0]}%`, top: `${LL.nodes[i][1]}%` }} />`)}
        </div>
    `;
}

// --- Singularity: gravity, a black hole bending the light ----------------------------------

const SI = { stars: starfield(1010, 190) };

function SingularityWorld() {
    return html`
        <div className="si-swirl bd-anim"><${Stars} stars=${SI.stars} /></div>
        <div className="si-hole">
            <div className="si-disk bd-anim"></div>
            <div className="si-lens bd-anim"></div>
            <div className="si-core"></div>
            <div className="si-photon"></div>
        </div>
    `;
}

/** @type {Record<string, () => any>} */
export const WORLD_SCENES = {
    ignis: IgnisWorld, terra: TerraWorld, aer: AerWorld, aether: AetherWorld,
    grove: GroveWorld, aurora: AuroraWorld, dunes: DunesWorld,
    arcanum: ArcanumWorld, leylines: LeylinesWorld, singularity: SingularityWorld,
};
