// @ts-nocheck -- imperative three.js scene; the three ES module is untyped here.
// AlembicPanel.js is the typed boundary. Graph logic: roadmap.js.

/**
 * AlembicScene — an adventure's action roadmap as a distillery seen from above:
 * each action is a vessel (base, glass, liquid), each link a steel pipe. Its difficulty (1–5)
 * picks the vessel, bigger as it takes more: vial, flask, still, retort-vat, Aludel (TIERS).
 * Liquid fills any shape: an inner copy of the glass, clipped at the level, under a surface disc.
 *
 *   locked  near-empty glass, dim alloy       (waiting on another action)
 *   ready   half full of pulsing alloy        (a bottleneck: the next thing to do)
 *   done    full of glowing animus; its pipes carry it onward
 *
 *   standing by (a ready quest set by hand: only waiting is left): the liquid holds still and a
 *   ring sinks down the glass like sand in a timer
 *   target (chosen in the Crucible): a spotlight falls on the still
 *   trace (what the selected quest waits on, or holds up): those stills stay lit, the rest dim
 *
 *   bosses (difficulty 4–5): a magic circle turns beneath (two rings; three, crimson, for an
 *   Aludel), a shadow pools on the floor, the liquid throbs like a heartbeat and moves heavily,
 *   steam (4) or embers (5) rise. An Aludel is chained down; a decomposed boss has one chain per
 *   member, snapped as each is done. Awakening (its way clears): the circle flares, the chains
 *   go taut. Defeat (done): the chains shatter, a shockwave crosses the floor, its neighbours
 *   rock, and it stays gilded (gold cap; a crown on an Aludel) as a trophy.
 *   dormant (setDormant): circles stop, nothing rises, the glass frosts.
 *   groups (a decomposed boss): closed, it fills with its members' progress, one chain per
 *   member; opened, its members stand in a hall like a Signal Chain zone (a rounded-rectangle
 *   floor, tessellated, walled in light) with its title on a plaque in the floor.
 *   verbs: each quest's verb stands on its vessel as a small gilt-wire picture of it
 *   (verbGlyphs.js), turned to the camera.
 *
 *   Pipes run square (out of a still, along its step, a jog across between steps, on into the
 *   next) or as splines (an S-curve between steps, level where it meets a still): setPipeStyle.
 *   A link that skips steps follows the waypoints roadmap.js laid for it (analysis.routes).
 *   Tracing lights the chain's pipes in the quest colour, pulsing.
 *
 *   scene.update(analysis, { selectedId, linkFromId, targetIds, traceIds, refit })
 *   scene.celebrate()      // every still flares (the roadmap is complete)
 *   scene.dispose()
 *
 * Callbacks: onSelect(id | null), onActivate(id) (double-click), onHover(id | null).
 * Controls match the Nexus: left-drag rotates, right-drag moves, scroll zooms.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { splitTitle } from './quests.js';
import { GLYPH, glyphOf } from './verbGlyphs.js';
import { deferredResize, isResizing, viewOf } from './resizing.js';

const LAYER_X = 74;       // spacing between steps (left to right)
const ROW_Z = 58;         // spacing between actions in the same step
const COLUMN_H = 26;
const FRUSTUM = 240;      // world units shown vertically at zoom 1
const VIEW_DIR = new THREE.Vector3(0.5, 1.05, 1).normalize(); // three-quarter, mostly from the front: steps run left to right
const SPOT = 0xffd27a;                    // target gold
const SPOT_H = 150;                       // the spotlight falls from this high
const SPOT_R = 15;                        // its pool on the floor
const JOG = 5;                            // spacing between pipes that jog across in the same gap
const PIPE_Y = 2.2;
const CURVE = 12;                         // a spline's runs per gap

// An open group's hall (see _syncArenas): a rounded rectangle, like a Signal Chain zone.
const ARENA_R = 20;                       // its corners' radius
const ARENA_WALL_H = 12;                  // its wall of light (low: the vessels stay in view)
const PLAQUE_W = 100, PLAQUE_H = 20;      // the title plaque, set in the floor
const ARENA_SDF = /* glsl */ `
    uniform vec2 uHalf; uniform float uR; uniform vec3 uColor; uniform float uOpacity; uniform float uH; uniform vec4 uPlaque;
    float radius() { return min(uR, min(uHalf.x, uHalf.y)); }
    float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }`;
// the floor plane spans the hall plus a margin (so the outer rule isn't cut); its uv is turned into hall space
const ARENA_FLOOR_VERT = /* glsl */ `
    uniform vec2 uHalf; varying vec2 vP;
    void main() {
        vec2 h = uHalf + 2.0;
        vec3 p = vec3(position.x * h.x * 2.0, position.y, position.z * h.y * 2.0);
        vP = p.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`;
const ARENA_FLOOR_FRAG = /* glsl */ `${ARENA_SDF}
    varying vec2 vP;
    float rule(float d, float w) { float aa = fwidth(d); return 1.0 - smoothstep(w - aa, w + aa, abs(d)); }
    // the tessellation: hexagons, each split into three rhombi (a field of little cubes)
    const vec2 HS = vec2(1.0, 1.7320508);
    vec2 hexCell(vec2 u) {
        vec4 c = floor(vec4(u, u - vec2(0.5, 1.0)) / HS.xyxy) + 0.5;
        vec2 a = u - c.xy * HS, b = u - (c.zw + 0.5) * HS;
        return dot(a, a) < dot(b, b) ? a : b;
    }
    float spoke(vec2 p, vec2 dir) { return length(p - dir * clamp(dot(p, dir), 0.0, 0.5774)); }
    void main() {
        float d = sdRound(vP, uHalf, radius());
        if (d > 1.5) discard;
        float edge = rule(d, 0.55) * 0.95 + rule(d + 2.8, 0.25) * 0.5;      // the double rule round the hall
        vec2 h = hexCell(vP / 9.0);
        vec2 q = abs(h);
        float rim = 0.5 - max(dot(q, HS * 0.5), q.x);                        // 0 on the hexagon's edge
        float sp = min(spoke(h, vec2(0.0, 1.0)), min(spoke(h, vec2(-0.866, -0.5)), spoke(h, vec2(0.866, -0.5))));
        float line = min(rim, sp);
        float aa = fwidth(line);
        float tile = 1.0 - smoothstep(0.028 - aa, 0.028 + aa, line);
        tile *= smoothstep(-2.5, -7.0, d);                                   // stops short of the rule
        vec2 pq = abs(vP - uPlaque.xy) - uPlaque.zw;                         // and around the plaque
        tile *= smoothstep(0.0, 3.0, max(pq.x, pq.y));
        float a = (edge + tile * 0.3 + 0.04 * step(d, 0.0)) * uOpacity;
        vec3 c = uColor * (1.0 + tile * 0.6);                              // the tiles a touch brighter than the tint
        gl_FragColor = vec4(c * a, a);
    }`;
// the wall: a ribbon round the four corner arcs (aCorner: which corner, aAng: the angle on its arc)
const ARENA_WALL_VERT = /* glsl */ `${ARENA_SDF}
    attribute vec2 aCorner; attribute float aAng; varying float vY;
    void main() {
        float r = radius();
        vec3 p = vec3(aCorner.x * (uHalf.x - r) + r * cos(aAng), position.y * uH, aCorner.y * (uHalf.y - r) + r * sin(aAng));
        vY = position.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`;
const ARENA_WALL_FRAG = /* glsl */ `${ARENA_SDF}
    varying float vY;
    void main() {
        float a = 0.04 + pow(1.0 - vY, 2.0) * 0.2 + exp(-vY * 18.0) * 0.35;  // as the Signal Chain's zone walls
        a *= smoothstep(1.0, 0.55, vY) * uOpacity * 1.8;
        gl_FragColor = vec4(uColor * a, a);
    }`;

/**
 * The vessels, by difficulty. profile: (radius, height) pairs from the glass's foot up, turned on
 * a lathe with `seg` sides. base: the plinth's lathe profile. ring: the floor ring (inner, outer).
 * cap: a lid on top (cork for the vial). bands: iron hoops (heights). body: 'glass' or 'iron'
 * (an opaque body; the liquid shows through slits). vol: its volume next to the still's, which
 * sets how slowly it fills.
 */
const arc = (cx, cy, r, from, to, steps) => Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});
const TIERS = {
    1: { name: 'vial', seg: 14, vol: 0.27, body: 'glass',
        profile: [[0, 0], [2.8, 0.3], [3.8, 1.5], [4, 3], [4, 18.5], [4.6, 19.2], [4.6, 20]],
        base: [[0, 0], [6, 0], [5.2, 1.6], [0, 1.6]], ring: [6.6, 7.6],
        cap: { r: 3.5, h: 2.6, sink: 1.5, color: 0x6b4a2e, seg: 14 } },
    2: { name: 'flask', seg: 16, vol: 0.65, body: 'glass',
        profile: [...arc(0, 8, 8, -Math.PI / 2, Math.acos(2.6 / 8), 14).map(([x, y]) => [Math.abs(x), y]), [2.6, 24], [3.3, 24.6], [3.3, 25.4]],
        base: [[0, 0], [6.5, 0], [5.4, 2.2], [0, 2.2]], ring: [8.4, 9.6],
        cap: { r: 2.9, h: 2, sink: 1.2, color: 0x23262b, seg: 16 } },
    3: { name: 'still', seg: 6, vol: 1, body: 'glass',
        profile: [[6.5, 0], [6.5, 26]],
        base: [[0, 0], [11.5, 0], [10, 3], [0, 3]], ring: [11.8, 13],
        cap: { r: 7.7, h: 1.6, sink: -0.8, color: 0x23262b, seg: 6 } },
    4: { name: 'retort-vat', seg: 8, vol: 2, body: 'glass',
        profile: [[0, 0], [8.5, 0], [10.5, 1.6], [11, 4], [11, 17], [10, 20.5], [7.5, 23.5], [4, 25.5], [3.4, 26.5], [3.4, 29]],
        base: [[0, 0], [14.5, 0], [13, 4], [0, 4]], ring: [15.2, 16.6], bands: [4.5, 10.5, 16.5],
        cap: { r: 4.4, h: 1.8, sink: 0.4, color: 0x23262b, seg: 8 } },
    5: { name: 'aludel', seg: 6, vol: 3.5, body: 'iron',
        profile: [[0, 0], [7.6, 0], [10.6, 4], [10.6, 11], [7.6, 15], [10.6, 19], [10.6, 26], [7.6, 30], [10.6, 34], [10.6, 41], [7.6, 45], [5, 47], [5, 49]],
        base: [[0, 0], [17.5, 0], [16, 2.5], [15, 2.5], [14, 5], [0, 5]], ring: [18.6, 20.2], bands: [0.6, 15, 30, 45],
        cap: { r: 6.4, h: 5, sink: 0.5, color: 0x23262b, seg: 6, cone: true } },
};
const tierOf = (difficulty) => TIERS[difficulty] ?? TIERS[3];
const CRIMSON = 0xc0182a;
const GOLD = 0xe8c35a;
const CHAIN_LINKS = 12;
const MAX_CHAINS = 10;
const PARTICLES = { 4: 10, 5: 18 };       // steam / embers per boss

const SIGIL_R = 4.4;                      // a glyph's half height (world units)
const SIGIL_WIRE = 0.1;                   // its wire's radius, in glyph units

/** A heartbeat (lub-dub) in 0..1, period 1.5 s. */
function heartbeat(t) {
    const x = ((t % 1.5) + 1.5) % 1.5;
    const g = (c, w) => Math.exp(-(((x - c) / w) ** 2));
    return Math.max(g(0.12, 0.07), 0.65 * g(0.42, 0.08));
}

/** A small seeded random (the runes of a circle are the same every time). */
function seeded(seed) {
    let a = seed >>> 0;
    return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
}

// Action colours follow the adventure's matter (roadmapColors in roadmap.js, set through
// setColors): incomplete actions burn in `todo`, complete ones in `done`. Default: alloy
// and animus.
const ALLOY = 0xf28a2e;
const ANIMUS = 0xef3e4a;
const SHADE = 0x5d6070;
const STEEL = 0x23262b;
const STEEL_EDGE = 0x7a808a;

/**
 * The three looks of a still from the two colours. liquid: the dark body colour; light:
 * the energy it glows with (carries the hue); locked stills are a dim, nearly empty todo.
 */
function looks(todo, done) {
    const t = new THREE.Color(todo), d = new THREE.Color(done), white = new THREE.Color(0xffffff);
    const ash = t.clone().lerp(new THREE.Color(SHADE), 0.7); // standing by: the todo colour, mostly greyed out
    const hex = (c) => c.getHex();
    return {
        locked: { fill: 0.05, liquid: hex(t.clone().multiplyScalar(0.16)), light: hex(t.clone().multiplyScalar(0.5)), emissive: 0.5, ring: hex(t.clone().multiplyScalar(0.38)), ringOpacity: 0.55, glow: 0 },
        // standing by: muted so the eye passes over it to what needs you, still visibly there
        standby: { fill: 0.45, liquid: hex(ash.clone().multiplyScalar(0.35)), light: hex(ash.clone().multiplyScalar(0.6)), emissive: 0.4, ring: hex(ash.clone().multiplyScalar(0.55)), ringOpacity: 0.45, glow: 0.05 },
        ready: { fill: 0.45, liquid: hex(t.clone().multiplyScalar(0.5)), light: hex(t), emissive: 0.85, ring: hex(t), ringOpacity: 0.9, glow: 0.38 },
        done: { fill: 1, liquid: hex(d.clone().multiplyScalar(0.5)), light: hex(d), emissive: 1, ring: hex(d.clone().lerp(white, 0.35)), ringOpacity: 1, glow: 0.5 },
    };
}

function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text; // titles are never parsed as HTML
    return n;
}

/** One geometry from several (positions and normals; the parts are disposed). */
function mergeParts(parts) {
    const flat = parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; if (n !== g) g.dispose(); return n; });
    const count = flat.reduce((sum, g) => sum + g.attributes.position.count, 0);
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
    let at = 0;
    for (const g of flat) {
        pos.set(g.attributes.position.array, at);
        nor.set(g.attributes.normal.array, at);
        at += g.attributes.position.array.length;
        g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.computeBoundingSphere();
    return out;
}

export class AlembicScene {
    /** @param {HTMLElement} parent @param {any} [callbacks] */
    constructor(parent, { onSelect = () => {}, onActivate = () => {}, onHover = () => {} } = {}) {
        this.onSelect = onSelect;
        this.onActivate = onActivate;
        this.onHover = onHover;

        // the window this scene is shown in (a popped-out panel lives in its own window)
        this.view = viewOf(parent);
        this.container = el('div', 'alm-root');
        parent.appendChild(this.container);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setPixelRatio(Math.min(this.view.devicePixelRatio || 1, 2));
        this.renderer.setClearColor(0x000000, 0); // the panel's glass shows through
        this.renderer.localClippingEnabled = true; // liquid is cut at its level
        this.container.appendChild(this.renderer.domElement);

        this.labels = el('div', 'alm-labels');
        this.container.appendChild(this.labels);

        this.scene = new THREE.Scene();
        this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -3000, 3000);
        this.camera.position.copy(VIEW_DIR).multiplyScalar(500);
        this.camera.lookAt(0, 0, 0);

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.08;
        this.controls.minZoom = 0.3;
        this.controls.maxZoom = 4;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.08; // stay above the floor
        // Same convention as the Nexus and the map: left-drag rotates, right-drag moves.
        this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

        this.scene.add(new THREE.AmbientLight(0xffffff, 0.55));
        const key = new THREE.DirectionalLight(0xffffff, 1.1);
        key.position.set(120, 260, 160);
        this.scene.add(key);
        const rim = new THREE.DirectionalLight(0x9fb4c8, 0.4);
        rim.position.set(-180, 90, -140);
        this.scene.add(rim);

        this.shared = this._sharedAssets();
        this.floor = this._buildFloor();
        this.scene.add(this.floor);

        this.nodeGroup = new THREE.Group();
        this.edgeGroup = new THREE.Group();
        this.fxGroup = new THREE.Group();
        this.scene.add(this.nodeGroup, this.edgeGroup, this.fxGroup);

        /** id -> node record (see _addNode) */
        this.nodes = new Map();
        /** open group id -> arena record (see _syncArenas) */
        this.arenas = new Map();
        this.edges = [];
        this.sparks = [];
        this.selectedId = null;
        this.pipeStyle = 'square';
        this.linkFromId = null;
        this.hoverId = null;
        this._fitted = false;
        this.time = 0;

        this.raycaster = new THREE.Raycaster();
        this._ndc = new THREE.Vector2();
        this._v = new THREE.Vector3();
        this._bindEvents();

        this._ro = new this.view.ResizeObserver(deferredResize(() => this._resize(), this.view));
        this._ro.observe(this.container);
        this._resize();

        this._last = this.view.performance.now();
        const loop = (t) => {
            this._raf = this.view.requestAnimationFrame(loop);
            if (isResizing()) { this._last = t; return; } // hold still while a splitter is dragged
            this._frame(t);
        };
        this._raf = this.view.requestAnimationFrame(loop);
    }

    /* ------------------------------------------------------------------ */
    /*  Assets                                                             */
    /* ------------------------------------------------------------------ */

    _sharedAssets() {
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const g = c.getContext('2d');
        const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(0.22, 'rgba(255,255,255,.5)');
        grad.addColorStop(0.6, 'rgba(255,255,255,.06)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
        const glow = new THREE.CanvasTexture(c);
        glow.colorSpace = THREE.SRGBColorSpace;

        const pipe = new THREE.CylinderGeometry(0.75, 0.75, 1, 8);
        pipe.rotateX(Math.PI / 2); // along +Z, scaled to length
        const cone = new THREE.ConeGeometry(2.4, 6, 6);
        cone.rotateX(Math.PI / 2);
        // the spotlight: an open cone, narrow at the top, fading as it rises
        const beam = new THREE.CylinderGeometry(2.5, SPOT_R, SPOT_H, 24, 1, true);
        beam.translate(0, SPOT_H / 2, 0);
        const pool = new THREE.CircleGeometry(SPOT_R * 1.5, 32);
        pool.rotateX(-Math.PI / 2);

        // an open group's hall: its floor (scaled in its shader), its wall ribbon, the plaque and its glow
        const arenaFloor = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        const arenaWall = (() => {
            const pos = [], corner = [], ang = [], index = [], N = 10;
            [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sz], c) => {
                for (let i = 0; i <= N; i++) {
                    const a = ((c + i / N) * Math.PI) / 2;
                    for (const y of [0, 1]) { pos.push(0, y, 0); corner.push(sx, sz); ang.push(a); }
                }
            });
            const n = pos.length / 6; // posts round the ribbon (two vertices each)
            for (let i = 0; i < n; i++) {
                const j = (i + 1) % n;
                index.push(i * 2, j * 2, i * 2 + 1, j * 2, j * 2 + 1, i * 2 + 1);
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
            g.setAttribute('aAng', new THREE.Float32BufferAttribute(ang, 1));
            g.setIndex(index);
            return g;
        })();
        const plaque = new THREE.PlaneGeometry(PLAQUE_W, PLAQUE_H).rotateX(-Math.PI / 2);
        const plaqueHalo = new THREE.PlaneGeometry(PLAQUE_W * 1.35, PLAQUE_H * 2.4).rotateX(-Math.PI / 2);
        const haloTex = (() => { // a blurred rounded bar, brightest in the middle
            const cv = document.createElement('canvas');
            cv.width = 256; cv.height = 96;
            const hg = cv.getContext('2d');
            hg.filter = 'blur(14px)'; hg.fillStyle = '#fff';
            hg.beginPath(); hg.roundRect(34, 30, 188, 36, 18); hg.fill();
            const t = new THREE.CanvasTexture(cv);
            t.colorSpace = THREE.SRGBColorSpace;
            return t;
        })();

        return {
            arenaFloor, arenaWall, plaque, plaqueHalo, haloTex,
            glow,
            pipe,
            cone,
            beam,
            pool,
            joint: new THREE.SphereGeometry(0.95, 8, 6),
            pipeTraced: new THREE.MeshStandardMaterial({ color: 0x5a3010, emissive: ALLOY, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.4 }), // recoloured by setColors
            pipeDim: new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.6, roughness: 0.5, transparent: true, opacity: 0.3 }),
            sand: new THREE.TorusGeometry(1, 0.055, 6, 24), // scaled to the glass where it passes
            disc: new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), // a liquid's surface, scaled to the glass
            iron: new THREE.MeshStandardMaterial({ color: 0x15171b, metalness: 0.85, roughness: 0.38 }),
            gold: new THREE.MeshStandardMaterial({ color: 0xc9992e, emissive: 0x3a2806, emissiveIntensity: 1, metalness: 1, roughness: 0.28 }),
            chain: new THREE.MeshStandardMaterial({ color: 0x4a4e56, metalness: 0.9, roughness: 0.35 }),
            link: new THREE.TorusGeometry(0.85, 0.26, 4, 8).scale(1.45, 1, 1),
            post: new THREE.CylinderGeometry(0.7, 0.95, 3.2, 6).translate(0, 1.6, 0),
            plane: new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
            wave: new THREE.RingGeometry(0.92, 1, 64).rotateX(-Math.PI / 2),
            crown: (() => { // a gold crown for a defeated Aludel: a band and six points
                const parts = [new THREE.TorusGeometry(4.2, 0.6, 5, 18).rotateX(Math.PI / 2)];
                for (let i = 0; i < 6; i++) {
                    const a = (i / 6) * Math.PI * 2;
                    parts.push(new THREE.ConeGeometry(0.9, 3.4, 5).translate(Math.cos(a) * 4.2, 1.9, Math.sin(a) * 4.2));
                }
                return parts;
            })(),
            steel: new THREE.MeshStandardMaterial({ color: STEEL, metalness: 0.75, roughness: 0.42 }),
            pipeIdle: new THREE.MeshStandardMaterial({ color: 0x3a3e45, metalness: 0.7, roughness: 0.45 }),
            pipeLit: new THREE.MeshStandardMaterial({ color: 0x6b1a20, emissive: ANIMUS, emissiveIntensity: 0.55, metalness: 0.4, roughness: 0.4 }),  // recoloured by setColors
            edgeLine: new THREE.LineBasicMaterial({ color: STEEL_EDGE, transparent: true, opacity: 0.4 }),
            packet: new THREE.SpriteMaterial({ map: glow, color: 0xff7a84, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
            spark: new THREE.SpriteMaterial({ map: glow, color: 0xff7a84, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }),
        };
    }

    /** A spotlight beam's material (each still fades its own). */
    _beamMaterial() {
        return new THREE.ShaderMaterial({
            uniforms: { color: { value: new THREE.Color(SPOT) }, opacity: { value: 0 }, time: { value: 0 } },
            vertexShader: `
                varying vec2 vUv; varying vec3 vNormal;
                void main() { vUv = uv; vNormal = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
            fragmentShader: `
                uniform vec3 color; uniform float opacity; uniform float time;
                varying vec2 vUv; varying vec3 vNormal;
                void main() {
                    float rise = pow(1.0 - vUv.y, 1.6);                 // bright at the floor, gone at the top
                    float core = pow(abs(vNormal.z), 1.4);              // brighter through the middle of the cone
                    float drift = 0.85 + 0.15 * sin(vUv.y * 26.0 + time * 2.2); // dust drifting down the light
                    gl_FragColor = vec4(color, opacity * rise * (0.25 + 0.75 * core) * drift * 0.55);
                }`,
            transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        });
    }

    /** One vessel's shared geometry (built once per tier). */
    _tier(level) {
        this._tiers ??= new Map();
        if (this._tiers.has(level)) return this._tiers.get(level);
        const T = tierOf(level);
        const v2 = (pts) => pts.map(([r, y]) => new THREE.Vector2(r, y));
        const baseH = T.base[T.base.length - 1][1];
        const top = T.profile[T.profile.length - 1][1];
        // the liquid: the glass drawn in, closed at the bottom, lifted off the foot
        const inset = T.body === 'iron' ? 1.4 : 0.9;
        const inner = T.profile.map(([r, y]) => [Math.max(0, r - inset), y + 0.4]);
        if (inner[0][0] > 0) inner.unshift([0, inner[0][1]]);
        const glass = new THREE.LatheGeometry(v2(T.profile), T.seg);
        const bands = (T.bands ?? []).map((y) => {
            const g = new THREE.TorusGeometry(this._radiusAt(T.profile, y) + 0.35, 0.55, 5, T.seg);
            g.rotateX(Math.PI / 2);
            g.rotateY(Math.PI / T.seg);
            g.translate(0, baseH + y, 0);
            return g;
        });
        const cap = T.cap.cone ? new THREE.ConeGeometry(T.cap.r, T.cap.h, T.cap.seg) : new THREE.CylinderGeometry(T.cap.r, T.cap.r, T.cap.h, T.cap.seg);
        const t = {
            T, baseH, top, inner, glassTop: baseH + top,
            capTop: baseH + top - T.cap.sink + T.cap.h,
            fillFrom: baseH + inner[0][1], fillTo: baseH + top - 0.9,
            base: new THREE.LatheGeometry(v2(T.base), T.base.length > 4 ? T.seg : T.seg),
            ring: new THREE.RingGeometry(T.ring[0], T.ring[1], Math.max(T.seg, 6)),
            glass,
            glassEdges: T.body === 'glass' ? new THREE.EdgesGeometry(glass, 24) : null,
            liquid: new THREE.LatheGeometry(v2(inner), T.seg),
            cap,
            bands,
            reach: T.ring[1], // pipes stop at the floor ring
        };
        this._tiers.set(level, t);
        return t;
    }

    /** The radius of a profile at height y (linear between its points). */
    _radiusAt(profile, y) {
        if (y <= profile[0][1]) return profile[0][0];
        for (let i = 1; i < profile.length; i++) {
            const [r0, y0] = profile[i - 1], [r1, y1] = profile[i];
            if (y <= y1) return y1 === y0 ? Math.max(r0, r1) : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
        }
        return profile[profile.length - 1][0];
    }

    /** The Aludel's iron skin: opaque, with a narrow slit down the middle of each face. */
    _slitTexture() {
        if (this._slits) return this._slits;
        const c = document.createElement('canvas');
        c.width = 256; c.height = 64;
        const g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 256, 64);
        g.fillStyle = '#000';
        for (let i = 0; i < 6; i++) g.fillRect(((i + 0.5) / 6) * 256 - 2, 4, 4, 54);
        this._slits = new THREE.CanvasTexture(c);
        return this._slits;
    }

    /**
     * A boss's magic circle, three layers drawn white (tinted by their materials): the outer
     * band of runes, the inscribed star (a hexagram; a heptagram for an Aludel), and an inner
     * ring of ticks.
     */
    _circleTextures(level) {
        this._circles ??= new Map();
        if (this._circles.has(level)) return this._circles.get(level);
        const N = 512, C = N / 2;
        const make = (draw) => {
            const c = document.createElement('canvas');
            c.width = c.height = N;
            const g = c.getContext('2d');
            g.strokeStyle = g.fillStyle = '#fff';
            g.lineCap = 'round';
            g.shadowColor = '#fff';
            g.shadowBlur = 6;
            draw(g);
            const tex = new THREE.CanvasTexture(c);
            tex.colorSpace = THREE.SRGBColorSpace;
            return tex;
        };
        const ring = (g, r, w) => { g.lineWidth = w; g.beginPath(); g.arc(C, C, r * C, 0, Math.PI * 2); g.stroke(); };
        const rand = seeded(level * 7919);
        const outer = make((g) => {
            ring(g, 0.97, 4);
            ring(g, 0.86, 2.5);
            const n = level === 5 ? 32 : 22;
            g.lineWidth = 2.2;
            for (let i = 0; i < n; i++) { // a rune: a few strokes on a 3x3 grid
                const a = (i / n) * Math.PI * 2;
                g.save();
                g.translate(C + Math.cos(a) * 0.915 * C, C + Math.sin(a) * 0.915 * C);
                g.rotate(a + Math.PI / 2);
                const s = 7;
                g.beginPath();
                for (let k = 0; k < 2 + Math.floor(rand() * 3); k++) {
                    const p = () => [(Math.floor(rand() * 3) - 1) * s, (Math.floor(rand() * 3) - 1) * s];
                    const [x0, y0] = p(), [x1, y1] = p();
                    g.moveTo(x0, y0);
                    g.lineTo(x1, y1);
                }
                g.stroke();
                g.restore();
            }
        });
        const inner = make((g) => {
            ring(g, 0.74, 3);
            const pts = level === 5 ? 7 : 6, step = level === 5 ? 3 : 2;
            g.lineWidth = 2.5;
            g.beginPath();
            for (let k = 0; k <= pts; k++) {
                const a = ((k * step) / pts) * Math.PI * 2 - Math.PI / 2;
                const x = C + Math.cos(a) * 0.74 * C, y = C + Math.sin(a) * 0.74 * C;
                if (k) g.lineTo(x, y); else g.moveTo(x, y);
            }
            if (level !== 5) { // a hexagram is two triangles
                for (let k = 0; k <= 3; k++) {
                    const a = ((k * 2 + 1) / 6) * Math.PI * 2 - Math.PI / 2;
                    const x = C + Math.cos(a) * 0.74 * C, y = C + Math.sin(a) * 0.74 * C;
                    if (k) g.lineTo(x, y); else g.moveTo(x, y);
                }
            }
            g.stroke();
            ring(g, 0.3, 2);
        });
        const core = make((g) => {
            ring(g, 0.56, 2);
            ring(g, 0.5, 1.5);
            g.lineWidth = 2;
            for (let i = 0; i < 48; i++) {
                const a = (i / 48) * Math.PI * 2, r0 = i % 4 ? 0.51 : 0.47;
                g.beginPath();
                g.moveTo(C + Math.cos(a) * r0 * C, C + Math.sin(a) * r0 * C);
                g.lineTo(C + Math.cos(a) * 0.555 * C, C + Math.sin(a) * 0.555 * C);
                g.stroke();
            }
        });
        const out = level === 5 ? [outer, inner, core] : [outer, inner];
        this._circles.set(level, out);
        return out;
    }

    /** The boss parts of a vessel (difficulty 4–5): circle, shadow, chains, particles, crown. */
    _addBoss(node) {
        const S = this.shared, t = node.t, level = node.tier;
        const R = t.T.ring[1] * 1.45;
        const boss = { R, layers: [], tension: 0.35, snap: [], chainCount: 0, snapped: 0, awaken: 0, spin: Math.random() * 6 };
        const shadow = new THREE.Mesh(S.plane, new THREE.MeshBasicMaterial({ map: S.glow, color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
        shadow.scale.setScalar(R * 1.25);
        shadow.position.y = 0.08;
        shadow.renderOrder = -1;
        node.group.add(shadow);
        this._circleTextures(level).forEach((map, i) => {
            const m = new THREE.Mesh(S.plane, new THREE.MeshBasicMaterial({ map, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
            m.scale.setScalar(R);
            m.position.y = 0.2 + i * 0.05;
            node.group.add(m);
            boss.layers.push({ mesh: m, speed: [0.12, -0.2, 0.32][i] * (level === 5 ? 1.2 : 1) });
        });
        boss.shadow = shadow;
        // chains: links and posts, instanced; laid out by _layChains
        boss.links = new THREE.InstancedMesh(S.link, S.chain, MAX_CHAINS * CHAIN_LINKS);
        boss.posts = new THREE.InstancedMesh(S.post, S.steel, MAX_CHAINS);
        boss.links.count = boss.posts.count = 0;
        boss.links.frustumCulled = boss.posts.frustumCulled = false;
        node.group.add(boss.links, boss.posts);
        // steam (4) or embers (5)
        const n = PARTICLES[level];
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        const pts = new THREE.Points(geo, new THREE.PointsMaterial({
            map: S.glow, size: level === 5 ? 2.6 : 6, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        pts.frustumCulled = false;
        node.group.add(pts);
        boss.points = pts;
        boss.motes = Array.from({ length: n }, () => ({ age: 1, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
        if (level === 5) {
            boss.crown = new THREE.Group();
            for (const g of S.crown) boss.crown.add(new THREE.Mesh(g, S.gold));
            boss.crown.position.y = t.capTop + 0.6;
            boss.crown.visible = false;
            node.group.add(boss.crown);
        }
        node.boss = boss;
    }

    /** Where a boss's chains run: from the vessel's flank to posts in its circle. */
    _layChains(node) {
        const b = node.boss, t = node.t, n = b.chainCount;
        b.links.count = n * CHAIN_LINKS;
        b.posts.count = n;
        if (!n) return;
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), roll = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
        const X = new THREE.Vector3(1, 0, 0), A = new THREE.Vector3(), P = new THREE.Vector3(), p = new THREE.Vector3(), d = new THREE.Vector3(), prev = new THREE.Vector3();
        const ay = t.baseH + (t.top * 0.55);
        const ar = this._radiusAt(t.T.profile, t.top * 0.55) + 0.4;
        const sag = 0.6 + (1 - b.tension) * 7;
        for (let i = 0; i < n; i++) {
            const a = ((i + 0.5) / n) * Math.PI * 2 + Math.PI / 12;
            A.set(Math.cos(a) * ar, ay, Math.sin(a) * ar);
            P.set(Math.cos(a) * b.R * 0.92, 3.1, Math.sin(a) * b.R * 0.92);
            m.makeTranslation(P.x, 0, P.z);
            b.posts.setMatrixAt(i, m);
            const snap = b.snap[i] ?? 0;
            for (let j = 0; j < CHAIN_LINKS; j++) {
                const u = (j + 0.5) / CHAIN_LINKS;
                // whole: a hanging curve from the flank to the post
                p.lerpVectors(A, P, u);
                p.y -= sag * 4 * u * (1 - u);
                if (snap > 0) { // broken: the post's half lies on the floor, the rest hangs from the flank
                    const fallen = new THREE.Vector3();
                    if (u > 0.5) {
                        fallen.lerpVectors(P, A, (1 - u) * 1.1).setY(0.45);
                        fallen.x += Math.sin(j * 12.9 + i) * 0.8;
                        fallen.z += Math.cos(j * 7.3 + i) * 0.8;
                    } else {
                        fallen.copy(A).add(new THREE.Vector3(Math.cos(a) * 0.6, -u * 2 * Math.min(ay - 1, CHAIN_LINKS * 1.1), Math.sin(a) * 0.6));
                    }
                    p.lerp(fallen, snap);
                }
                // facing the next link (or the post), every other one turned a quarter
                const nu = Math.min(1, u + 1 / CHAIN_LINKS);
                prev.lerpVectors(A, P, nu);
                prev.y -= sag * 4 * nu * (1 - nu);
                d.subVectors(prev, p);
                if (snap > 0.5) d.set(Math.cos(a + j), 0.05, Math.sin(a + j));
                q.setFromUnitVectors(X, d.lengthSq() > 1e-6 ? d.normalize() : X);
                roll.setFromAxisAngle(X, (j % 2) * Math.PI / 2);
                q.multiply(roll);
                m.compose(p, q, sc);
                b.links.setMatrixAt(i * CHAIN_LINKS + j, m);
            }
        }
        b.links.instanceMatrix.needsUpdate = true;
        b.posts.instanceMatrix.needsUpdate = true;
    }

    /** Freeze the bosses and frost the glass: the adventure is dormant. */
    setDormant(on) {
        this.dormant = !!on;
        for (const node of this.nodes.values()) if (node.t.T.body === 'glass') node.glass.material.color.setHex(this.dormant ? 0x9fc4ff : 0xcfd8e3);
    }

    /** A boss falls: chains shatter, a shockwave runs out across the floor, its neighbours rock. */
    _defeat(node) {
        const b = node.boss;
        const at = node.group.position;
        for (let i = 0; i < b.chainCount; i++) {
            const a = ((i + 0.5) / b.chainCount) * Math.PI * 2;
            for (let k = 0; k < 6; k++) this._spark(at.x + Math.cos(a) * b.R * 0.5, node.t.baseH + node.t.top * 0.35, at.z + Math.sin(a) * b.R * 0.5, 30);
        }
        const wave = new THREE.Mesh(this.shared.wave, new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        wave.position.set(at.x, 0.4, at.z);
        wave.userData = { age: 0, life: 1.4, reach: ROW_Z * 3 };
        this.fxGroup.add(wave);
        (this.waves ??= []).push(wave);
        for (const other of this.nodes.values()) {
            const dist = other.group.position.distanceTo(at);
            if (other !== node && dist < ROW_Z * 3) other.rock = Math.max(other.rock ?? 0, 1 - dist / (ROW_Z * 3));
        }
        node.flare = 1.6;
    }

    _spark(x, y, z, spread) {
        const s = new THREE.Sprite(this.shared.spark.clone());
        s.scale.setScalar(2.5 + Math.random() * 3);
        s.position.set(x, y, z);
        const a = Math.random() * Math.PI * 2, r = spread * (0.4 + Math.random());
        s.userData = { v: new THREE.Vector3(Math.cos(a) * r, 20 + Math.random() * 40, Math.sin(a) * r), life: 0.8 + Math.random() * 0.8, age: 0 };
        this.fxGroup.add(s);
        this.sparks.push(s);
    }

    /** Animate a boss for one frame. */
    _frameBoss(node, dt, k, look, fade) {
        const b = node.boss, level = node.tier;
        const frozen = this.dormant;
        if (!frozen) b.spin += dt;
        const awake = node.state === 'ready' || node.state === 'standby';
        const done = node.state === 'done';
        b.awaken = Math.max(0, b.awaken - dt * 0.8);
        // the circle: faint while locked, bright awake, gold once defeated
        const base = done ? 0.4 : awake ? (node.state === 'standby' ? 0.35 : 0.7) : 0.18;
        const beat = frozen ? 0 : heartbeat(this.time + node.phase);
        b.layers.forEach((L, i) => {
            L.mesh.rotation.y = b.spin * L.speed;
            L.mesh.material.opacity = Math.min(1, (base * (0.85 + 0.15 * beat) + b.awaken * 0.9) * fade);
            L.mesh.material.color.setHex(done ? GOLD : b.tint);
        });
        b.shadow.material.opacity = (done ? 0.35 : 0.6) * fade;
        // chains: taut once awake, slack while it waits; snapped ones fall
        const wantTension = awake ? 1 : 0.3;
        let moved = Math.abs(b.tension - wantTension) > 0.002;
        b.tension += (wantTension - b.tension) * (b.awaken > 0 ? 1 - Math.exp(-dt * 14) : k * 0.4);
        for (let i = 0; i < b.chainCount; i++) {
            const want = i < b.snapped ? 1 : 0;
            const cur = b.snap[i] ?? 0;
            if (Math.abs(cur - want) > 0.002) { b.snap[i] = cur + (want - cur) * (1 - Math.exp(-dt * 5)); moved = true; }
        }
        if (moved || b.dirty) { this._layChains(node); b.dirty = false; }
        // steam or embers, more while it's awake
        const rate = frozen || done ? 0 : awake ? 1 : 0.2;
        const pos = b.points.geometry.attributes.position, col = b.points.geometry.attributes.color;
        const tint = new THREE.Color(level === 5 ? 0xff6a2a : 0xb8c0cc).multiplyScalar(fade);
        const top = node.t.capTop;
        b.motes.forEach((m, i) => {
            m.age += frozen ? 0 : dt;
            if (m.age >= m.life && Math.random() < rate * dt * 3) {
                const a = Math.random() * Math.PI * 2, r = Math.random() * (level === 5 ? 6 : 3);
                Object.assign(m, { age: 0, life: level === 5 ? 1.4 + Math.random() : 2.4 + Math.random() * 1.5,
                    x: Math.cos(a) * r, y: top - 1, z: Math.sin(a) * r, vx: (Math.random() - 0.5) * 3, vy: level === 5 ? 9 + Math.random() * 8 : 4 + Math.random() * 3, vz: (Math.random() - 0.5) * 3 });
            }
            const alive = m.age < m.life;
            if (alive && !frozen) { m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt; m.vx += Math.sin(this.time * 2 + i) * dt * 2; }
            pos.setXYZ(i, m.x, m.y, m.z);
            const f = alive ? Math.sin(Math.PI * (m.age / m.life)) * (level === 5 ? 1 : 0.35) : 0;
            col.setXYZ(i, tint.r * f, tint.g * f, tint.b * f);
        });
        pos.needsUpdate = col.needsUpdate = true;
        if (b.crown) b.crown.visible = done;
        return beat;
    }

    /**
     * Open groups' arenas, built like a Signal Chain zone: a rounded-rectangle floor with a double
     * rule round its edge and a faint tessellation inside, a low wall of light along that edge, and
     * a plaque with its title set into the near side (click: select the group; double-click: close
     * it). Floor and wall are drawn from uniforms, so the hall can grow or shrink without stretching.
     */
    _syncArenas(analysis) {
        const want = new Map((analysis.arenas ?? []).map((a) => [a.id, a]));
        for (const [id, ar] of this.arenas) {
            if (want.has(id)) continue;
            this.fxGroup.remove(ar.group);
            for (const m of [ar.floor, ar.wall, ar.plaque, ar.halo]) m.material.dispose();
            ar.plaque.material.map.dispose();
            this.arenas.delete(id);
        }
        for (const [id, a] of want) {
            const info = analysis.byId.get(id);
            let ar = this.arenas.get(id);
            if (!ar) {
                const S = this.shared;
                const group = new THREE.Group();
                const half = new THREE.Vector2(10, 10);
                const color = new THREE.Color(ALLOY);
                const uniforms = { uHalf: { value: half }, uR: { value: ARENA_R }, uColor: { value: color }, uOpacity: { value: 0 }, uH: { value: ARENA_WALL_H }, uPlaque: { value: new THREE.Vector4() } };
                const floor = new THREE.Mesh(S.arenaFloor, new THREE.ShaderMaterial({ uniforms, vertexShader: ARENA_FLOOR_VERT, fragmentShader: ARENA_FLOOR_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
                floor.position.y = 0.1;
                floor.frustumCulled = false; // sized by its shader: its own bounds are a unit square at the centre
                const wall = new THREE.Mesh(S.arenaWall, new THREE.ShaderMaterial({ uniforms, vertexShader: ARENA_WALL_VERT, fragmentShader: ARENA_WALL_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
                wall.frustumCulled = false; // placed by its shader
                const halo = new THREE.Mesh(S.plaqueHalo, new THREE.MeshBasicMaterial({ map: S.haloTex, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
                halo.position.y = 0.2;
                const canvas = document.createElement('canvas');
                canvas.width = 1024; canvas.height = 204;
                const map = new THREE.CanvasTexture(canvas);
                map.colorSpace = THREE.SRGBColorSpace;
                map.anisotropy = 8;
                const plaque = new THREE.Mesh(S.plaque, new THREE.MeshBasicMaterial({ map, color: color.clone(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
                plaque.position.y = 0.3;
                plaque.userData.id = id; // picked like a vessel (see _pick)
                group.add(floor, wall, halo, plaque);
                this.fxGroup.add(group);
                ar = { id, group, floor, wall, halo, plaque, canvas, uniforms, half, want: new THREE.Vector2(), on: 0, text: null, placed: false };
                this.arenas.set(id, ar);
            }
            const centre = new THREE.Vector3(((a.l0 + a.l1) / 2) * LAYER_X, 0, ((a.lo + a.hi) / 2) * ROW_Z);
            ar.want.set(((a.l1 - a.l0) / 2 + 0.45) * LAYER_X, ((a.hi - a.lo) / 2) * ROW_Z);
            if (!ar.placed) { ar.group.position.copy(centre); ar.half.copy(ar.want).multiplyScalar(0.3); ar.placed = true; }
            ar.centre = centre;
            ar.done = info?.state === 'done';
            ar.tint = (this._todo ?? new THREE.Color(ALLOY)).clone().lerp(new THREE.Color(CRIMSON), info?.difficulty === 5 ? 0.6 : 0.15).getHex();
            const text = `${id} \u00b7 ${info?.title ?? ''} \u00b7 ${info?.chainsBroken ?? 0}/${info?.chains ?? 0}`;
            if (text !== ar.text) {
                ar.text = text;
                this._drawPlaque(ar.canvas, text);
                ar.plaque.material.map.needsUpdate = true;
                document.fonts?.ready.then(() => { // drawn again in the display font, once it's in
                    if (ar.text !== text || !this.arenas.has(id)) return;
                    this._drawPlaque(ar.canvas, text);
                    ar.plaque.material.map.needsUpdate = true;
                });
            }
        }
    }

    /** A group's plaque: its title in a double rounded frame, white (tinted by the material). */
    _drawPlaque(canvas, text) {
        const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
        g.clearRect(0, 0, W, H);
        g.strokeStyle = g.fillStyle = '#fff';
        g.lineWidth = 4; g.beginPath(); g.roundRect(6, 6, W - 12, H - 12, 22); g.stroke();
        g.lineWidth = 1.8; g.beginPath(); g.roundRect(22, 22, W - 44, H - 44, 12); g.stroke();
        for (const x of [70, W - 70]) { // a small diamond each end
            g.beginPath(); g.moveTo(x, H / 2 - 16); g.lineTo(x + 12, H / 2); g.lineTo(x, H / 2 + 16); g.lineTo(x - 12, H / 2); g.closePath(); g.fill();
        }
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const label = text.toUpperCase();
        let size = 84;
        const fit = () => { g.font = `600 ${size}px "Saira Condensed", "Arial Narrow", sans-serif`; g.letterSpacing = `${Math.round(size * 0.18)}px`; return g.measureText(label).width; };
        while (size > 30 && fit() > W - 220) size -= 4;
        g.fillText(label, W / 2, H / 2 + 4, W - 200);
    }

    _frameArenas(dt, k) {
        for (const ar of this.arenas.values()) {
            ar.group.position.lerp(ar.centre, k);
            ar.half.lerp(ar.want, k);
            ar.on += (1 - ar.on) * k * 0.5;
            const tint = ar.done ? GOLD : ar.tint;
            ar.uniforms.uColor.value.setHex(tint);
            ar.uniforms.uOpacity.value = ar.on;
            // the plaque lies just inside the near edge (toward the camera), shrunk to fit a narrow hall
            const fit = Math.min(1, (ar.half.x * 2 - 14) / PLAQUE_W);
            const pz = ar.half.y - PLAQUE_H * fit / 2 - 5;
            ar.plaque.position.z = ar.halo.position.z = pz;
            ar.plaque.scale.setScalar(fit);
            ar.halo.scale.setScalar(fit);
            ar.uniforms.uPlaque.value.set(0, pz, (PLAQUE_W / 2) * fit + 3, (PLAQUE_H / 2) * fit + 3);
            const lit = ar.id === this.selectedId ? 1 : ar.id === this.hoverId ? 0.6 : 0;
            ar.plaque.material.color.setHex(tint).multiplyScalar(1.3 + lit * 0.5);
            ar.plaque.material.opacity = ar.on * 0.95;
            ar.halo.material.opacity = ar.on * (0.3 + lit * 0.25);
        }
    }

    _glow(color, scale, opacity) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
            map: this.shared.glow, color: new THREE.Color(color), transparent: true, opacity,
            blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        s.scale.setScalar(scale);
        return s;
    }

    _buildFloor() {
        // A faint workshop floor: a fine grid and a ritual hexagon, scaled to the roadmap.
        const floor = new THREE.Group();
        const grid = new THREE.GridHelper(1, 24, 0x2a2e35, 0x16181c);
        grid.material.transparent = true;
        grid.material.opacity = 0.55;
        floor.add(grid);
        const mat = new THREE.LineBasicMaterial({ color: 0x9aa0aa, transparent: true, opacity: 0.08 });
        const hex = (r, rot = 0) => new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(
            Array.from({ length: 6 }, (_, i) => {
                const a = rot + (i / 6) * Math.PI * 2;
                return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
            })), mat);
        floor.add(hex(0.36), hex(0.44, Math.PI / 6), hex(0.5));
        floor.position.y = -0.2;
        floor.scale.setScalar(300);
        return floor;
    }

    /* ------------------------------------------------------------------ */
    /*  Data                                                               */
    /* ------------------------------------------------------------------ */

    /**
     * @param {import('./roadmap.js').RoadmapAnalysis} analysis
     * @param {{ selectedId?: string | null, linkFromId?: string | null, targetIds?: string[], traceIds?: string[] | null, refit?: boolean }} [opts]
     */
    update(analysis, { selectedId = null, linkFromId = null, targetIds = [], traceIds = null, refit = false } = {}) {
        this.selectedId = selectedId;
        this.linkFromId = linkFromId;
        const targets = new Set(targetIds);
        // tracing: the selected quest and its chain stay lit
        this.focus = traceIds ? new Set([...traceIds, ...(selectedId ? [selectedId] : [])]) : null;
        const ids = new Set(analysis.visible.map((a) => a.id));
        for (const [id, node] of this.nodes) {
            if (!ids.has(id)) this._removeNode(id, node);
        }

        const L = analysis.layers.length;
        for (const info of analysis.visible) {
            const x = info.layer * LAYER_X; // step 0 at x = 0: growing to the right moves nothing already there
            const z = info.slot * ROW_Z; // roadmap.js lays it out (tidy)
            let node = this.nodes.get(info.id);
            if (node && node.tier !== info.difficulty) { // another vessel: swap it where it stands
                const at = node.group.position.clone();
                this._removeNode(info.id, node);
                node = this._addNode(info, at.x, at.z);
                node.group.scale.setScalar(0.6);
            }
            if (!node) node = this._addNode(info, x, z);
            node.target.set(x, 0, z);
            if (node.title !== info.title) node.measured = false; // its label's size changed
            node.title = info.title;
            const { verb, subject } = splitTitle(info.title);
            node.labelId.textContent = verb ? `${info.id} · ${verb}` : info.id;
            node.labelTitle.textContent = subject || verb;
            node.label.classList.toggle('noverb', !verb);
            const glyph = verb ? glyphOf(verb) : null; // follows your verb list too
            if (glyph !== node.glyph) this._setSigil(node, glyph);
            node.labelPips.textContent = '◆'.repeat(info.difficulty) + (info.members?.length ? `  ${info.chainsBroken}/${info.chains}` : '');
            node.fillWant = info.members?.length ? (info.state === 'done' ? 1 : info.state === 'locked' ? 0.05 : 0.08 + 0.84 * info.progress) : null;
            node.label.classList.toggle('group', !!info.members?.length);
            node.label.dataset.tier = String(info.difficulty);
            node.label.title = `${info.id} · ${info.title}`;
            if (node.boss) {
                const chains = Math.min(MAX_CHAINS, info.chains ?? (info.difficulty === 5 ? 4 : 0));
                const snapped = Math.min(chains, info.chainsBroken ?? (info.state === 'done' ? chains : 0));
                if (chains !== node.boss.chainCount) { node.boss.chainCount = chains; node.boss.dirty = true; }
                node.boss.snapped = snapped;
            }
            this._setState(node, info.standby ? 'standby' : info.state);
            node.standby = info.standby;
            // a closed group takes the spotlight of any member that's a target
            const aimed = targets.has(info.id) || (info.members ?? []).some((m) => targets.has(m) && analysis.byId.get(m)?.state !== 'done');
            node.targeted = aimed && info.state !== 'done';
            node.label.dataset.target = node.targeted ? '1' : '';
            node.label.title = `${info.id} · ${info.title}${info.standby ? ' · standing by' : ''}${node.targeted ? ' · target' : ''}`;
            node.dimmed = !!this.focus && !this.focus.has(info.id);
            node.label.classList.toggle('dimmed', node.dimmed);
            node.label.classList.toggle('traced', !!this.focus && this.focus.has(info.id) && info.id !== selectedId);
        }

        this._rebuildEdges(analysis);
        this._syncArenas(analysis);

        // floor follows the roadmap's size, under its middle
        const span = Math.max(L * LAYER_X, (analysis.depth[1] - analysis.depth[0] + 1) * ROW_Z);
        const mid = this._middle(analysis);
        this.floor.position.set(mid.x, -0.2, mid.z);
        this.floor.scale.setScalar(Math.max(300, span * 1.6));

        if (analysis.visible.length && (refit || !this._fitted)) {
            this.fit(analysis);
            this._fitted = true;
        }
        if (!analysis.visible.length) this._fitted = false;
    }

    _addNode(info, x, z) {
        const S = this.shared;
        const t = this._tier(info.difficulty);
        const T = t.T;
        const group = new THREE.Group();
        group.position.set(x, 0, z);
        group.scale.setScalar(0.01); // grows in

        const base = new THREE.Mesh(t.base, T.body === 'iron' ? S.iron : S.steel);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x3a3e45, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
        const ring = new THREE.Mesh(t.ring, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.15;

        const glassMat = T.body === 'iron'
            ? new THREE.MeshStandardMaterial({ color: 0x15171b, metalness: 0.85, roughness: 0.38, alphaMap: this._slitTexture(), alphaTest: 0.5, side: THREE.DoubleSide })
            : new THREE.MeshStandardMaterial({
                color: 0xcfd8e3, transparent: true, opacity: 0.1, metalness: 0.1, roughness: 0.08,
                side: THREE.DoubleSide, depthWrite: false,
            });
        const glass = new THREE.Mesh(t.glass, glassMat);
        glass.position.y = t.baseH;
        const edges = t.glassEdges ? new THREE.LineSegments(t.glassEdges, S.edgeLine) : new THREE.Group();
        edges.position.y = t.baseH;

        // the liquid: clipped at its level (a plane in world space, moved every frame)
        const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
        const liquidMat = new THREE.MeshStandardMaterial({
            color: SHADE, emissive: ALLOY, emissiveIntensity: 0, transparent: true, opacity: 0.9,
            metalness: 0, roughness: 0.65, // matte, so white highlights don't wash the hue out
            clippingPlanes: [clip], side: THREE.DoubleSide,
        });
        const liquid = new THREE.Mesh(t.liquid, liquidMat);
        liquid.position.y = t.baseH;
        const surface = new THREE.Mesh(S.disc, liquidMat.clone());
        surface.material.clippingPlanes = null;
        surface.material.side = THREE.FrontSide;

        const cap = new THREE.Mesh(t.cap, T.cap.color === 0x23262b ? S.steel : new THREE.MeshStandardMaterial({ color: T.cap.color, roughness: 0.9, metalness: 0 }));
        cap.position.y = t.glassTop - T.cap.sink + T.cap.h / 2;
        const bands = t.bands.map((g) => new THREE.Mesh(g, S.steel));

        const glow = this._glow(ALLOY, 34 * Math.cbrt(T.vol), 0);
        glow.position.y = t.capTop + 2;
        const halo = this._glow(0xffffff, 40 * Math.cbrt(T.vol), 0); // selection / link-source halo at the base
        halo.position.y = 2;

        // standing by: a ring that sinks down the glass, like sand in a timer
        const sand = new THREE.Mesh(S.sand, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
        sand.rotation.x = Math.PI / 2;
        sand.visible = false;

        // target: a spotlight from above, and the pool of light it makes on the floor
        const spot = new THREE.Group();
        const beam = new THREE.Mesh(S.beam, this._beamMaterial());
        beam.renderOrder = 2;
        const poolMat = new THREE.MeshBasicMaterial({ map: S.glow, color: SPOT, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
        const pool = new THREE.Mesh(S.pool, poolMat);
        pool.position.y = 0.3;
        spot.add(beam, pool);
        spot.scale.setScalar(Math.max(1, T.ring[1] / 13));
        spot.visible = false;

        for (const m of [base, glass, liquid, surface, cap, ...bands]) m.userData.id = info.id;
        group.add(base, ring, glass, edges, liquid, surface, cap, ...bands, glow, halo, sand, spot);
        this.nodeGroup.add(group);

        const label = el('div', 'alm-label');
        const labelId = el('b', '', info.id);
        const labelTitle = el('span', '', info.title);
        const labelPips = el('i', 'alm-pips');
        label.append(labelId, labelTitle, labelPips);
        label.addEventListener('click', (e) => { e.stopPropagation(); this.onSelect(info.id); });
        label.addEventListener('dblclick', (e) => { e.stopPropagation(); this.onActivate(info.id); });
        label.addEventListener('pointerenter', () => this._setHover(info.id));
        label.addEventListener('pointerleave', () => this._setHover(null));
        this.labels.appendChild(label);

        const node = {
            id: info.id, tier: info.difficulty, t, group, ring, glass, liquid, surface, clip, glow, halo, label, labelId, labelTitle, labelPips,
            sand, spot, beam, pool, cap, bands, standby: false, targeted: false, spotOn: 0, sandOn: 0, dimmed: false, dim: 0, rock: 0,
            target: new THREE.Vector3(x, 0, z), fill: 0, state: null, flare: 0, phase: Math.random() * Math.PI * 2, boss: null,
        };
        if (info.difficulty >= 4) this._addBoss(node);
        if (this.dormant && T.body === 'glass') glassMat.color.setHex(0x9fc4ff);
        this.nodes.set(info.id, node);
        return node;
    }

    /** A glyph's wire, built once (see GLYPH). */
    _sigilGeometry(name) {
        this._sigils ??= new Map();
        if (this._sigils.has(name)) return this._sigils.get(name);
        const arc = (cx, cy, r, a0, a1) => {
            const n = Math.max(6, Math.round((Math.abs(a1 - a0) / (Math.PI * 2)) * 32));
            return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
        };
        /** @type {{ pts: number[][], corners: boolean }[]} */
        const strokes = [];
        const dots = [];
        for (const [kind, ...v] of GLYPH[name]) {
            if (kind === 'l') strokes.push({ pts: [[v[0], v[1]], [v[2], v[3]]], corners: true });
            else if (kind === 'p') { const [closed, ...pts] = v; strokes.push({ pts: closed ? [...pts, pts[0]] : pts, corners: true }); }
            else if (kind === 'a') strokes.push({ pts: arc(...v), corners: false });
            else if (kind === 'c') strokes.push({ pts: arc(v[0], v[1], v[2], 0, Math.PI * 2), corners: false });
            else if (kind === 'd') dots.push(v);
        }
        const w = SIGIL_WIRE, up = new THREE.Vector3(0, 1, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
        const parts = [];
        for (const { pts, corners } of strokes) {
            pts.forEach(([x, y], i) => {
                // round joints where a stroke turns, and at its ends; an arc is smooth enough without
                if (corners || i === 0 || i === pts.length - 1) parts.push(new THREE.SphereGeometry(w, 8, 6).translate(x, y, 0));
                if (!i) return;
                const a = new THREE.Vector3(pts[i - 1][0], pts[i - 1][1], 0), b = new THREE.Vector3(x, y, 0);
                q.setFromUnitVectors(up, b.clone().sub(a).normalize());
                m.compose(a.clone().add(b).multiplyScalar(0.5), q, one);
                parts.push(new THREE.CylinderGeometry(w, w, a.distanceTo(b), 8, 1, true).applyMatrix4(m));
            });
        }
        for (const [x, y] of dots) parts.push(new THREE.SphereGeometry(w * 2.4, 12, 8).translate(x, y, 0));
        const geo = mergeParts(parts).scale(SIGIL_R, SIGIL_R, SIGIL_R);
        this._sigils.set(name, geo);
        return geo;
    }

    /** Stand a glyph (GLYPH's name) on the vessel; null takes it away. */
    _setSigil(node, glyph) {
        node.glyph = glyph;
        if (node.sigil) { node.group.remove(node.sigil); node.sigil.material.dispose(); node.sigil = null; }
        if (!glyph) return;
        const mat = new THREE.MeshStandardMaterial({ color: 0xc9992e, metalness: 0.9, roughness: 0.3, emissive: this._sigilTint(node), emissiveIntensity: 0.5 });
        const sigil = new THREE.Mesh(this._sigilGeometry(glyph), mat);
        node.sigilY = node.t.capTop + SIGIL_R + (node.tier === 5 ? 5.5 : 1.4); // an Aludel's crown sits under it
        sigil.position.y = node.sigilY;
        sigil.userData.id = node.id;
        node.group.add(sigil);
        node.sigil = sigil;
    }

    /** A glyph glows in its vessel's light; gold once the quest is done. */
    _sigilTint(node) {
        return node.state === 'done' ? GOLD : node.look?.light ?? ALLOY;
    }

    _removeNode(id, node) {
        this.nodeGroup.remove(node.group);
        node.group.traverse((o) => {
            // shared geometries/materials stay; per-node materials go
            if (o.material && ![this.shared.steel, this.shared.iron, this.shared.gold, this.shared.chain, this.shared.edgeLine].includes(o.material)) o.material.dispose();
        });
        if (node.boss) { node.boss.points.geometry.dispose(); node.boss.links.dispose(); node.boss.posts.dispose(); }
        node.label.remove();
        this.nodes.delete(id);
        if (this.hoverId === id) this._setHover(null);
    }

    /** The colours of incomplete and complete actions (the adventure's matter); restyles every still. */
    setColors(todo, done) {
        const key = `${todo}|${done}`;
        if (key === this._colorKey) return;
        this._colorKey = key;
        this.looks = looks(todo, done);
        const d = new THREE.Color(done);
        this.shared.pipeLit.color.copy(d).multiplyScalar(0.45);
        this.shared.pipeLit.emissive.copy(d);
        const t = new THREE.Color(todo);
        this.shared.pipeTraced.color.copy(t).multiplyScalar(0.45);
        this.shared.pipeTraced.emissive.copy(t);
        this.shared.packet.color.copy(d).lerp(new THREE.Color(0xffffff), 0.3);
        this.shared.spark.color.copy(this.shared.packet.color);
        this._todo = t;
        for (const node of this.nodes.values()) {
            const state = node.state;
            node.state = null;
            this._setState(node, state, true);
        }
    }

    _setState(node, state, quiet = false) {
        if (node.boss) node.boss.tint = (this._todo ?? new THREE.Color(ALLOY)).clone().lerp(new THREE.Color(CRIMSON), node.tier === 5 ? 0.6 : 0.15).getHex();
        if (node.state === state) return;
        const wasDone = node.state === 'done', was = node.state;
        node.state = state;
        if (node.boss && !quiet) {
            if (was === 'locked' && (state === 'ready' || state === 'standby')) node.boss.awaken = 1; // its way is clear
            if (state === 'done' && was && !wasDone && node.fill > 0) this._defeat(node);
        }
        if (node.boss) { // a defeated boss stays gilded
            const mat = state === 'done' ? this.shared.gold : this.shared.steel;
            node.cap.material = mat;
            for (const b of node.bands) b.material = mat;
        }
        this.looks ??= looks(ALLOY, ANIMUS);
        const look = this.looks[state];
        node.look = look;
        for (const m of [node.liquid.material, node.surface.material]) {
            m.color.setHex(look.liquid);
            m.emissive.setHex(look.light);
        }
        node.glow.material.color.setHex(look.light);
        node.ring.material.color.setHex(look.ring);
        node.sigil?.material.emissive.setHex(this._sigilTint(node));
        if (node.t.T.body === 'glass') node.glass.material.opacity = state === 'locked' || state === 'standby' ? 0.06 : 0.12;
        node.label.dataset.state = state;
        if (state === 'done' && !wasDone && !quiet && node.fill > 0) node.flare = 1; // just completed: flare
    }

    /**
     * One record per link: its waypoints (x, z of each step it passes), the sideways offset of
     * its jog in each gap it crosses, and the meshes of a square pipe (segments, joints, cone).
     */
    _rebuildEdges(analysis) {
        for (const e of this.edges) this.edgeGroup.remove(...e.segs, ...e.joints, e.cone, e.packet);
        this.edges = [];
        const xOf = (layer) => layer * LAYER_X;
        // jogs crossing the same gap spread out so their upright runs don't lie on one another;
        // a still's outgoing pipes share one jog, so they branch like a manifold
        /** @type {Map<number, Set<string>>} */
        const gaps = new Map();
        const plans = [];
        for (const [fromId, childId] of analysis.links) {
            {
                const info = analysis.byId.get(fromId);
                const child = analysis.byId.get(childId);
                const slots = analysis.routes?.get(`${info.id}>${childId}`) ?? [];
                const way = slots.map((slot, i) => new THREE.Vector3(xOf(info.layer + i + 1), PIPE_Y, slot * ROW_Z));
                const zs = [info.slot, ...slots, child?.slot ?? info.slot];
                const keys = zs.slice(0, -1).map((z, i) => {
                    const gap = info.layer + i;
                    if (Math.abs(z - zs[i + 1]) < 1e-3) return null; // runs straight through this gap
                    const key = i === 0 ? `s:${info.id}` : `w:${info.id}>${childId}@${i}`;
                    if (!gaps.has(gap)) gaps.set(gap, new Set());
                    gaps.get(gap).add(key);
                    return key;
                });
                plans.push({ info, child, childId, way, keys });
            }
        }
        const jogOf = (gap, key) => {
            if (!key) return 0;
            const list = [...gaps.get(gap)];
            const max = (LAYER_X / 2 - 20) / JOG;
            return THREE.MathUtils.clamp(list.indexOf(key) - (list.length - 1) / 2, -max, max) * JOG;
        };
        for (const { info, child, childId, way, keys } of plans) {
            const lit = info.state === 'done';
            const traced = !!this.focus && this.focus.has(info.id) && this.focus.has(childId);
            const faded = !!this.focus && !traced;
            const mat = faded ? this.shared.pipeDim : traced ? this.shared.pipeTraced : lit ? this.shared.pipeLit : this.shared.pipeIdle;
            const n = CURVE * (way.length + 1); // runs per gap: three when square, CURVE as a spline
            const segs = Array.from({ length: n }, () => new THREE.Mesh(this.shared.pipe, mat));
            const joints = Array.from({ length: n - 1 }, () => new THREE.Mesh(this.shared.joint, mat));
            const cone = new THREE.Mesh(this.shared.cone, mat);
            const packet = new THREE.Sprite(this.shared.packet);
            packet.scale.setScalar(7);
            packet.visible = false;
            this.edgeGroup.add(...segs, ...joints, cone, packet);
            this.edges.push({
                from: info.id, to: childId, way, jogs: keys.map((k, i) => jogOf(info.layer + i, k)),
                width: (child?.difficulty ?? 3) >= 4 ? 1 + 0.35 * ((child?.difficulty ?? 3) - 3) : 1, // heavier into a boss
                segs, joints, cone, packet, lit: lit && !faded, offset: Math.random(),
            });
        }
    }

    /** 'square' or 'spline': how pipes run between steps. */
    setPipeStyle(style) {
        this.pipeStyle = style === 'spline' ? 'spline' : 'square';
    }

    /** The path of a link, from its source still to its target, as points on the floor. */
    _route(e, a, b) {
        const stops = [a, ...e.way, b];
        const pts = [a.clone()];
        const spline = this.pipeStyle === 'spline';
        for (let i = 0; i + 1 < stops.length; i++) {
            const p = stops[i], q = stops[i + 1];
            if (spline && Math.abs(p.z - q.z) > 0.5) {
                // a cubic Bézier, level at both ends: it leaves and meets each still head-on
                const h = (q.x - p.x) / 2;
                for (let j = 1; j < CURVE; j++) {
                    const t = j / CURVE, u = 1 - t;
                    const x = u * u * u * p.x + 3 * u * u * t * (p.x + h) + 3 * u * t * t * (q.x - h) + t * t * t * q.x;
                    const z = (u * u * u + 3 * u * u * t) * p.z + (3 * u * t * t + t * t * t) * q.z;
                    pts.push(new THREE.Vector3(x, PIPE_Y, z));
                }
            } else if (Math.abs(p.z - q.z) > 0.5) {
                const x = (p.x + q.x) / 2 + (e.jogs[i] ?? 0);
                pts.push(new THREE.Vector3(x, PIPE_Y, p.z), new THREE.Vector3(x, PIPE_Y, q.z));
            }
            pts.push(q.clone());
        }
        // drop repeats and the middle of straight runs
        const out = [];
        for (const p of pts) {
            if (out.length && out[out.length - 1].distanceTo(p) < 0.01) continue;
            if (out.length >= 2) {
                const u = out[out.length - 1].clone().sub(out[out.length - 2]), v = p.clone().sub(out[out.length - 1]);
                if (u.cross(v).lengthSq() < 1e-6 && u.dot(v) > 0) out.pop();
            }
            out.push(p);
        }
        return out;
    }

    /** Trim a path by `from` at its start and `to` at its end (null when nothing is left). */
    _trim(pts, from, to) {
        const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]));
        const total = lens.reduce((t, l) => t + l, 0);
        if (total - from - to < 4) return null;
        const at = (d) => { // the point d along the path, and which run it's on
            for (let i = 0; i < lens.length; i++) {
                if (d <= lens[i] || i === lens.length - 1) return { p: pts[i].clone().lerp(pts[i + 1], Math.min(1, d / lens[i])), i };
                d -= lens[i];
            }
        };
        const s = at(from), t = at(total - to);
        return [s.p, ...pts.slice(s.i + 1, t.i + 1), t.p];
    }

    /** The middle of the roadmap on the floor (steps run from x = 0; slots aren't centred). */
    _middle(analysis) {
        const L = Math.max(1, analysis.layers.length);
        return { x: ((L - 1) * LAYER_X) / 2, z: ((analysis.depth[0] + analysis.depth[1]) / 2) * ROW_Z };
    }

    /** Frame the whole roadmap. */
    fit(analysis) {
        const L = Math.max(1, analysis.layers.length);
        const w = L * LAYER_X + 40, d = (analysis.depth[1] - analysis.depth[0] + 1) * ROW_Z + 40;
        const diag = Math.hypot(w, d);
        const rect = this.container.getBoundingClientRect();
        const aspect = rect.width && rect.height ? rect.width / rect.height : 1.6;
        const zoom = Math.min(FRUSTUM / (diag * 0.62 + 40), (FRUSTUM * aspect) / (diag * 1.05 + 40));
        const mid = this._middle(analysis);
        this.controls.target.set(mid.x, COLUMN_H / 3, mid.z);
        this.camera.position.copy(VIEW_DIR).multiplyScalar(500).add(this.controls.target);
        this.camera.zoom = THREE.MathUtils.clamp(zoom, 0.35, 2.4);
        this.camera.updateProjectionMatrix();
        this.controls.update();
    }

    /** Every still flares and throws sparks: the roadmap is complete. */
    celebrate() {
        for (const node of this.nodes.values()) {
            node.flare = 1.4;
            for (let i = 0; i < 12; i++) {
                const s = new THREE.Sprite(this.shared.spark.clone());
                s.scale.setScalar(3 + Math.random() * 3);
                s.position.set(node.group.position.x, node.t.capTop + 2, node.group.position.z);
                const a = Math.random() * Math.PI * 2, r = 10 + Math.random() * 22;
                s.userData = { v: new THREE.Vector3(Math.cos(a) * r, 34 + Math.random() * 40, Math.sin(a) * r), life: 1 + Math.random() * 0.8, age: 0 };
                this.fxGroup.add(s);
                this.sparks.push(s);
            }
        }
    }

    /* ------------------------------------------------------------------ */
    /*  Interaction                                                        */
    /* ------------------------------------------------------------------ */

    _pick(ev) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this._ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
        this.raycaster.setFromCamera(this._ndc, this.camera);
        const plaques = [...this.arenas.values()].map((ar) => ar.plaque); // an open group's title plaque picks the group
        const hit = this.raycaster.intersectObjects([...this.nodeGroup.children, ...plaques], true).find((h) => h.object.userData.id);
        return hit ? hit.object.userData.id : null;
    }

    _setHover(id) {
        if (id === this.hoverId) return;
        this.hoverId = id;
        this.renderer.domElement.style.cursor = id ? 'pointer' : '';
        for (const node of this.nodes.values()) node.label.classList.toggle('hover', node.id === id);
        this.onHover(id);
    }

    _bindEvents() {
        const canvas = this.renderer.domElement;
        this._onDown = (ev) => { this._down = [ev.clientX, ev.clientY]; };
        this._onUp = (ev) => {
            if (ev.button !== 0 || !this._down) return;
            if (Math.hypot(ev.clientX - this._down[0], ev.clientY - this._down[1]) > 5) return; // that was a drag
            this.onSelect(this._pick(ev));
        };
        this._onDbl = (ev) => {
            const id = this._pick(ev);
            if (id) this.onActivate(id);
        };
        this._onMove = (ev) => { if (!ev.buttons) this._setHover(this._pick(ev)); };
        this._onLeave = () => this._setHover(null);
        this._onContext = (ev) => ev.preventDefault();
        canvas.addEventListener('pointerdown', this._onDown);
        canvas.addEventListener('pointerup', this._onUp);
        canvas.addEventListener('dblclick', this._onDbl);
        canvas.addEventListener('pointermove', this._onMove);
        canvas.addEventListener('pointerleave', this._onLeave);
        canvas.addEventListener('contextmenu', this._onContext);
    }

    _resize() {
        const w = this.container.clientWidth, h = this.container.clientHeight;
        if (!w || !h) return;
        this.renderer.setSize(w, h, false);
        const aspect = w / h;
        this.camera.left = (-FRUSTUM * aspect) / 2;
        this.camera.right = (FRUSTUM * aspect) / 2;
        this.camera.top = FRUSTUM / 2;
        this.camera.bottom = -FRUSTUM / 2;
        this.camera.updateProjectionMatrix();
    }

    /* ------------------------------------------------------------------ */
    /*  Frame                                                              */
    /* ------------------------------------------------------------------ */

    _frame(now) {
        const dt = Math.min((now - this._last) / 1000, 0.1);
        this._last = now;
        this.time += dt;
        const k = 1 - Math.exp(-dt * 8);
        this.controls.update();

        // glyphs turn to face the camera (it's orthographic: one heading for all)
        const az = Math.atan2(this.camera.position.x - this.controls.target.x, this.camera.position.z - this.controls.target.z);
        for (const node of this.nodes.values()) {
            const look = node.look ?? (this.looks ??= looks(ALLOY, ANIMUS)).locked;
            node.group.position.lerp(node.target, k);
            if (node.rock > 0.001) { // a boss fell nearby
                node.rock = Math.max(0, node.rock - dt * 0.9);
                node.group.rotation.z = Math.sin(this.time * 17 + node.phase) * 0.07 * node.rock;
                node.group.rotation.x = Math.cos(this.time * 13 + node.phase) * 0.05 * node.rock;
            } else if (node.rock) { node.rock = 0; node.group.rotation.set(0, 0, 0); }
            const s = node.group.scale.x + (1 - node.group.scale.x) * k;
            node.group.scale.setScalar(s);

            // liquid rises/falls, slower the more the vessel holds
            node.fill += ((node.fillWant ?? look.fill) - node.fill) * (1 - Math.exp((-dt * 3) / Math.sqrt(node.t.T.vol)));
            const level = this._level(node);
            node.clip.constant = level * node.group.scale.y; // world height (the group stands on the floor)
            const r = this._radiusAt(node.t.inner, level - node.t.baseH);
            const wobble = node.boss && !this.dormant ? Math.sin(this.time * 1.1 + node.phase) * 0.35 : 0; // heavy liquid sways
            node.surface.position.y = level - 0.02 + wobble;
            node.clip.constant += wobble * node.group.scale.y;
            node.surface.scale.set(r, 1, r);
            node.surface.visible = node.fill > 0.012 && r > 0.2;
            node.flare = Math.max(0, node.flare - dt * 0.9);

            // ready pulses (a boss throbs like a heart); standing by holds still (nothing for you to do but wait)
            const fade = 1 - 0.75 * node.dim;
            const beat = node.boss ? this._frameBoss(node, dt, k, look, fade) : 0;
            const pulsing = node.state === 'ready' && !this.dormant;
            const pulse = pulsing ? (node.boss ? beat : 0.5 + 0.5 * Math.sin(this.time * 3 + node.phase)) : 1;
            const held = node.state === 'standby';
            // capped: past ~1.1 the red channel clips and the hue drifts toward yellow-white
            node.liquid.material.emissiveIntensity = Math.min(1.1, look.emissive * (pulsing ? 0.6 + 0.4 * pulse : 1) + node.flare * 0.3) * fade;
            node.surface.material.emissiveIntensity = node.liquid.material.emissiveIntensity;
            node.glow.material.opacity = (look.glow * (pulsing ? 0.45 + 0.55 * pulse : 1) + node.flare * 0.8) * fade;

            // the sand ring: sinks from the cap to the liquid, over and over
            node.sandOn += ((held ? 1 : 0) - node.sandOn) * k;
            node.sand.visible = node.sandOn > 0.01;
            if (node.sand.visible) {
                const t = ((this.time * 0.12 + node.phase) % 1); // slow: nothing to hurry
                const top = node.t.fillTo, bottom = this._level(node) + 0.6;
                node.sand.position.y = top + (bottom - top) * t;
                const sr = this._radiusAt(node.t.T.profile, node.sand.position.y - node.t.baseH) + 0.5;
                node.sand.scale.set(sr, sr, sr);
                node.sand.material.color.setHex(look.light);
                node.sand.material.opacity = node.sandOn * 0.45 * Math.sin(Math.PI * t); // faint: a reminder, not a call
            }

            // tracing: what isn't in the chain sinks back
            node.dim += ((node.dimmed ? 1 : 0) - node.dim) * k;
            const lift = 1 - 0.75 * node.dim;

            // the target's spotlight: fades in, breathes
            node.spotOn += ((node.targeted ? 1 : 0) - node.spotOn) * k * 0.6;
            node.spot.visible = node.spotOn > 0.01;
            if (node.spot.visible) {
                const breathe = 0.5 + 0.5 * Math.sin(this.time * 1.6 + node.phase);
                node.beam.material.uniforms.opacity.value = node.spotOn * (0.85 + 0.15 * breathe) * lift;
                node.beam.material.uniforms.time.value = this.time + node.phase;
                node.pool.material.opacity = node.spotOn * (0.5 + 0.12 * breathe) * lift;
            }
            if (node.sigil) { // the verb's glyph: bobs a little, glows with its vessel
                node.sigil.rotation.y = az;
                node.sigil.position.y = node.sigilY + (this.dormant ? 0 : Math.sin(this.time * 1.3 + node.phase) * 0.35);
                const glow = { locked: 0.15, standby: 0.25 }[node.state] ?? 0.55;
                node.sigil.material.emissiveIntensity = (glow + node.flare * 0.6) * lift;
            }
            const size = Math.cbrt(node.t.T.vol);
            node.glow.scale.setScalar((34 + node.flare * 30) * size);
            node.glow.position.y = Math.max(node.t.fillFrom + 4, this._level(node)) + 2;

            const selected = node.id === this.selectedId;
            const linking = node.id === this.linkFromId;
            const hover = node.id === this.hoverId;
            node.ring.material.opacity = Math.min(1, look.ringOpacity + (hover ? 0.3 : 0)) * lift;
            if (selected || linking) node.ring.material.color.setHex(0xffffff);
            else node.ring.material.color.setHex(look.ring);
            const traced = this.focus && !node.dimmed && !selected;
            node.halo.material.opacity = linking ? 0.35 + 0.25 * Math.sin(this.time * 6) : selected ? 0.32 : hover ? 0.12 : traced ? 0.16 : 0;
        }

        this._frameArenas(dt, k);

        // pipes follow their stills (through their waypoints); lit ones carry a packet of armature
        this.shared.pipeTraced.emissiveIntensity = 0.7 + 0.35 * Math.sin(this.time * 3.5);
        const a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3();
        for (const e of this.edges) {
            const src = this.nodes.get(e.from), tgt = this.nodes.get(e.to);
            if (!src || !tgt) continue;
            a.copy(src.group.position).setY(PIPE_Y);
            b.copy(tgt.group.position).setY(PIPE_Y);
            const path = this._trim(this._route(e, a, b), src.t.reach, tgt.t.reach + 3);
            for (const m of e.segs) m.visible = false;
            for (const m of e.joints) m.visible = false;
            if (!path) { e.cone.visible = e.packet.visible = false; continue; }
            const runs = Math.min(path.length - 1, e.segs.length);
            let total = 0;
            for (let i = 0; i < runs; i++) {
                const p = path[i], q = path[i + 1], seg = e.segs[i], len = p.distanceTo(q);
                total += len;
                seg.visible = len > 0.01;
                seg.position.addVectors(p, q).multiplyScalar(0.5);
                seg.scale.set(e.width, e.width, len);
                seg.lookAt(q);
                if (i > 0 && e.joints[i - 1] && this.pipeStyle === 'square') { e.joints[i - 1].visible = true; e.joints[i - 1].position.copy(p); e.joints[i - 1].scale.setScalar(e.width); }
            }
            const end = path[runs], before = path[runs - 1];
            dir.subVectors(end, before).normalize();
            e.cone.visible = true;
            e.cone.position.copy(end).addScaledVector(dir, 3);
            e.cone.lookAt(end.clone().addScaledVector(dir, 10));
            e.packet.visible = e.lit;
            if (e.lit) {
                let d = ((this.time * 0.45 + e.offset) % 1) * total;
                for (let i = 0; i < runs; i++) {
                    const len = path[i].distanceTo(path[i + 1]);
                    if (d <= len || i === runs - 1) { e.packet.position.lerpVectors(path[i], path[i + 1], Math.min(1, d / len)).setY(3); break; }
                    d -= len;
                }
            }
        }

        for (let i = this.sparks.length - 1; i >= 0; i--) {
            const s = this.sparks[i];
            const u = s.userData;
            u.age += dt;
            u.v.y -= 60 * dt;
            s.position.addScaledVector(u.v, dt);
            s.material.opacity = Math.max(0, 1 - u.age / u.life);
            if (u.age >= u.life) {
                this.fxGroup.remove(s);
                s.material.dispose();
                this.sparks.splice(i, 1);
            }
        }

        for (let i = (this.waves ?? []).length - 1; i >= 0; i--) {
            const w = this.waves[i], u = w.userData;
            u.age += dt;
            const p = u.age / u.life;
            w.scale.setScalar(2 + u.reach * (1 - (1 - p) ** 2));
            w.material.opacity = 0.9 * (1 - p);
            if (p >= 1) { this.fxGroup.remove(w); w.material.dispose(); this.waves.splice(i, 1); }
        }

        this.renderer.render(this.scene, this.camera);
        this._placeLabels();
    }

    /** The liquid's height in the vessel (group space). */
    _level(node) {
        return node.t.fillFrom + node.fill * (node.t.fillTo - node.t.fillFrom);
    }

    /** Who keeps a full label when labels collide: what needs you first, locked last. */
    _rank(node) {
        if (node.id === this.selectedId || node.id === this.hoverId || node.id === this.linkFromId) return 0;
        // while linking, every quest is a possible target: keep them all readable
        if (this.linkFromId && node.state !== 'done') return 2;
        if (node.targeted) return 1;
        return { ready: 2, standby: 3, done: 4, locked: 5 }[node.state] ?? 5;
    }

    _placeLabels() {
        const w = this.container.clientWidth, h = this.container.clientHeight;
        /** @type {{ node: any, x: number, y: number, z: number }[]} */
        const shown = [];
        for (const node of this.nodes.values()) {
            this._v.copy(node.group.position);
            this._v.y = node.sigil ? node.sigilY + SIGIL_R + 4 : node.t.capTop + 9; // above the glyph
            this._v.project(this.camera);
            const off = this._v.z > 1 || Math.abs(this._v.x) > 1.2 || Math.abs(this._v.y) > 1.2;
            node.label.style.display = off ? 'none' : '';
            if (off) continue;
            const x = (this._v.x * 0.5 + 0.5) * w, y = (-this._v.y * 0.5 + 0.5) * h;
            node.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
            node.label.style.zIndex = String(1000 - Math.round(this._v.z * 500) + (6 - this._rank(node)) * 1000);
            node.label.classList.toggle('selected', node.id === this.selectedId);
            node.label.classList.toggle('linking', node.id === this.linkFromId);
            shown.push({ node, x, y, z: this._v.z });
        }
        this._declutter(shown);
    }

    /**
     * Labels that would cover one another: the more urgent keeps its full label, the other
     * shrinks to its id chip (hover or select it to read it). Nearer wins a tie.
     */
    _declutter(shown) {
        for (const s of shown) {
            const n = s.node;
            if (!n.measured) { // full size, read once per title
                n.label.classList.remove('crowded');
                n.fullW = n.label.offsetWidth;
                n.fullH = n.label.offsetHeight;
                n.label.classList.add('crowded');
                n.chipW = n.label.offsetWidth;
                n.chipH = n.label.offsetHeight;
                n.label.classList.toggle('crowded', !!n.crowded);
                n.measured = true;
            }
        }
        shown.sort((a, b) => this._rank(a.node) - this._rank(b.node) || a.z - b.z);
        /** @type {number[][]} */
        const taken = [];
        const hits = (r) => taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]);
        const box = (s, W, H) => [s.x - W / 2 - 2, s.y - H - 2, s.x + W / 2 + 2, s.y + 2];
        for (const s of shown) {
            const n = s.node, full = box(s, n.fullW, n.fullH), rank = this._rank(n);
            const crowded = rank > 0 && hits(full);
            const chip = box(s, n.chipW, n.chipH);
            // done and locked chips that still collide step aside entirely (hover the still to read)
            const hidden = crowded && rank >= 4 && hits(chip);
            if (crowded !== !!n.crowded) { n.crowded = crowded; n.label.classList.toggle('crowded', crowded); }
            if (hidden !== !!n.hidden) { n.hidden = hidden; n.label.classList.toggle('hidden', hidden); }
            if (!hidden) taken.push(crowded ? chip : full);
        }
    }

    dispose() {
        this.view.cancelAnimationFrame(this._raf);
        this._ro?.disconnect();
        const canvas = this.renderer.domElement;
        canvas.removeEventListener('pointerdown', this._onDown);
        canvas.removeEventListener('pointerup', this._onUp);
        canvas.removeEventListener('dblclick', this._onDbl);
        canvas.removeEventListener('pointermove', this._onMove);
        canvas.removeEventListener('pointerleave', this._onLeave);
        canvas.removeEventListener('contextmenu', this._onContext);
        this.controls.dispose();
        this.scene.traverse((o) => {
            o.geometry?.dispose();
            if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        });
        for (const v of Object.values(this.shared)) v?.dispose?.();
        for (const t of this._tiers?.values() ?? []) {
            for (const g of [t.base, t.ring, t.glass, t.glassEdges, t.liquid, t.cap, ...t.bands]) g?.dispose();
        }
        this._slits?.dispose();
        for (const g of this._sigils?.values() ?? []) g.dispose();
        for (const list of this._circles?.values() ?? []) for (const t of list) t.dispose();
        for (const ar of this.arenas.values()) ar.plaque.material.map.dispose();
        for (const g of this.shared.crown ?? []) g.dispose?.();
        this.renderer.dispose();
        this.container.remove();
    }
}
