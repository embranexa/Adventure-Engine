// @ts-nocheck -- imperative three.js scene; the three ES module is untyped here.
// MasteryPanel.js is the typed boundary: it builds the graph, this only shows and settles it.

/**
 * MasteryScene — the skills as a constellation over a magic circle. Nothing is placed by hand:
 * a force simulation lets what's linked pull together (prerequisites, the attributes that feed a
 * skill, the spells that work it, a shared school) while everything pushes apart, so clusters
 * form on their own. The root (health) is held gently at the centre.
 *
 *   scene.update({ nodes, links }, { selectedId })   // reheats the layout when the graph changes
 *   scene.setOrbit(on)                               // slow auto-rotation
 *   scene.fit()
 *   scene.dispose()
 *
 * nodes: { id, kind: 'skill' | 'attr' | 'spell', label, color, size, root?, title? }
 * links: { a, b, kind: 'attr' | 'req' | 'spell' | 'school' }   (req: a builds on b; school is unseen)
 * Callbacks: onSelect(id | null) for skills. Controls: left-drag orbits, right-drag moves, scroll zooms.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { deferredResize, isResizing, viewOf } from './resizing.js';
import { magicCircleCanvases } from './magicCircle.js';

const GOLD = 0xe6c98a;
/** rest length, pull strength, colour, brightness of each kind of link */
const LINKS = {
    req: { len: 46, k: 0.06, color: 0xcfd6e4, alpha: 0.75 },
    attr: { len: 78, k: 0.025, color: GOLD, alpha: 0.32 },
    spell: { len: 58, k: 0.035, color: 0xb48cff, alpha: 0.5 },
    school: { len: 52, k: 0.02, color: 0, alpha: 0 },
};
const REPEL = 2600;      // charge between every pair
const GRAVITY = 0.0035;  // everything drifts toward the centre
const ANCHOR = 0.05;     // the root is held there
const FLOOR_GAP = 40;    // the circle lies this far below the lowest star

function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text; // names are never parsed as HTML
    return n;
}

export class MasteryScene {
    /** @param {HTMLElement} parent @param {any} [callbacks] */
    constructor(parent, { onSelect = () => {} } = {}) {
        this.onSelect = onSelect;
        this.view = viewOf(parent);
        this.container = el('div', 'mm3-root');
        parent.appendChild(this.container);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setPixelRatio(Math.min(this.view.devicePixelRatio || 1, 2));
        this.renderer.setClearColor(0x000000, 0);
        this.container.appendChild(this.renderer.domElement);
        this.labels = el('div', 'mm3-labels');
        this.container.appendChild(this.labels);

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(42, 1, 1, 6000);
        this.camera.position.set(0, 260, 520);

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.08;
        this.controls.minDistance = 60;
        this.controls.maxDistance = 2400;
        this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
        this.controls.autoRotateSpeed = 0.5;
        this.orbit = !this.view.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        this._idleAt = 0;
        this.controls.addEventListener('start', () => { this._touching = true; this._focus = null; });
        this.controls.addEventListener('end', () => { this._touching = false; this._idleAt = this.time; });

        this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
        const key = new THREE.DirectionalLight(0xffffff, 1.0);
        key.position.set(160, 300, 220);
        this.scene.add(key);
        const rim = new THREE.DirectionalLight(0xb9a6ff, 0.45);
        rim.position.set(-220, -60, -180);
        this.scene.add(rim);

        this.shared = this._sharedAssets();
        this.floor = this._buildFloor();
        this.scene.add(this.floor);

        this.nodeGroup = new THREE.Group();
        this.scene.add(this.nodeGroup);
        this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
            vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        this.lines.frustumCulled = false;
        this.scene.add(this.lines);
        this.arrows = new THREE.InstancedMesh(this.shared.cone, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }), 512);
        this.arrows.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(512 * 3), 3);
        this.arrows.count = 0;
        this.arrows.frustumCulled = false;
        this.scene.add(this.arrows);

        /** id -> node record */
        this.nodes = new Map();
        this.links = [];
        this.selectedId = null;
        this.hoverId = null;
        this.alpha = 1;
        this.time = 0;
        this._fitted = false;

        this.raycaster = new THREE.Raycaster();
        this._ndc = new THREE.Vector2();
        this._v = new THREE.Vector3();
        this._m = new THREE.Matrix4();
        this._q = new THREE.Quaternion();
        this._bindEvents();

        this._ro = new this.view.ResizeObserver(deferredResize(() => this._resize(), this.view));
        this._ro.observe(this.container);
        this._resize();

        this._last = this.view.performance.now();
        const loop = (t) => {
            this._raf = this.view.requestAnimationFrame(loop);
            if (isResizing()) { this._last = t; return; }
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
        grad.addColorStop(0.25, 'rgba(255,255,255,.45)');
        grad.addColorStop(0.6, 'rgba(255,255,255,.05)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
        const glow = new THREE.CanvasTexture(c);
        glow.colorSpace = THREE.SRGBColorSpace;
        const cone = new THREE.ConeGeometry(1.8, 5, 6);
        cone.translate(0, -2.5, 0); // tip at the origin
        return {
            glow,
            cone,
            skill: new THREE.IcosahedronGeometry(1, 1),
            attr: new THREE.OctahedronGeometry(1, 0),
            spell: new THREE.TetrahedronGeometry(1, 0),
            ring: new THREE.RingGeometry(1.35, 1.5, 48),
        };
    }

    _buildFloor() {
        // a magic circle under the constellation; its layers turn against each other
        const floor = new THREE.Group();
        const { outer, inner } = magicCircleCanvases(1024);
        const layer = (canvas, opacity) => {
            const map = new THREE.CanvasTexture(canvas);
            map.colorSpace = THREE.SRGBColorSpace;
            const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({
                map, color: GOLD, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
            }));
            m.rotation.x = -Math.PI / 2;
            return m;
        };
        this.floorOuter = layer(outer, 0.22);
        this.floorInner = layer(inner, 0.3);
        this.floorInner.scale.setScalar(0.74);
        this.floorInner.position.y = 0.5;
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.shared.glow, color: GOLD, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false }));
        glow.scale.setScalar(1.6);
        floor.add(this.floorOuter, this.floorInner, glow);
        floor.scale.setScalar(260);
        floor.position.y = -160;
        return floor;
    }

    /* ------------------------------------------------------------------ */
    /*  Data                                                               */
    /* ------------------------------------------------------------------ */

    /**
     * @param {{ nodes: any[], links: any[] }} graph
     * @param {{ selectedId?: string | null }} [opts]
     */
    update({ nodes, links }, { selectedId = null } = {}) {
        if (selectedId !== this.selectedId && selectedId) this._focus = { id: selectedId, until: this.time + 1.2 };
        this.selectedId = selectedId;

        const ids = new Set(nodes.map((n) => n.id));
        const shape = `${nodes.map((n) => n.id).join(',')}|${links.map((l) => `${l.a}>${l.b}:${l.kind}`).join(',')}`;
        for (const [id, node] of this.nodes) if (!ids.has(id)) this._removeNode(id, node);

        // links first, so a newcomer can be born beside something it's linked to
        this.links = links.filter((l) => ids.has(l.a) && ids.has(l.b));
        for (const n of nodes) {
            let node = this.nodes.get(n.id);
            if (!node) node = this._addNode(n);
            this._style(node, n);
        }

        if (shape !== this._shape) {
            this._shape = shape;
            this.alpha = Math.max(this.alpha, this._fitted ? 0.6 : 1); // reheat: let it find its new shape
        }
        this._restyle();
    }

    _addNode(n) {
        const S = this.shared;
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.3, metalness: 0.2, roughness: 0.45, transparent: true, flatShading: n.kind !== 'skill' });
        const mesh = new THREE.Mesh(S[n.kind], mat);
        mesh.userData.id = n.id;
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: S.glow, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
        const halo = new THREE.Mesh(S.ring, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
        const group = new THREE.Group();
        group.add(mesh, glow, halo);
        group.scale.setScalar(0.01);
        this.nodeGroup.add(group);

        // born beside a linked star when there is one, else somewhere in the cloud
        const friend = this.links.map((l) => (l.a === n.id ? l.b : l.b === n.id ? l.a : null)).map((id) => id && this.nodes.get(id)).find(Boolean);
        const pos = friend ? friend.pos.clone() : new THREE.Vector3();
        const spread = friend ? 30 : n.root ? 10 : 160;
        pos.add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread * 0.6, (Math.random() - 0.5) * spread));
        group.position.copy(pos);

        const label = el('div', `mm3-label ${n.kind}`);
        label.addEventListener('click', (e) => { e.stopPropagation(); if (n.kind === 'skill') this.onSelect(n.id); });
        label.addEventListener('pointerenter', () => this._setHover(n.id));
        label.addEventListener('pointerleave', () => this._setHover(null));
        this.labels.appendChild(label);

        const node = { id: n.id, kind: n.kind, group, mesh, glow, halo, label, pos, vel: new THREE.Vector3(), size: 5, root: false, spin: Math.random() * Math.PI * 2 };
        this.nodes.set(n.id, node);
        return node;
    }

    _style(node, n) {
        node.size = n.size;
        node.root = !!n.root;
        node.color = new THREE.Color(n.color);
        node.mesh.material.color.copy(node.color).multiplyScalar(n.kind === 'skill' ? 0.55 : 0.4);
        node.mesh.material.emissive.copy(node.color);
        node.glow.material.color.copy(node.color);
        node.halo.material.color.copy(node.color).lerp(new THREE.Color(0xffffff), 0.4);
        node.label.textContent = n.label;
        node.label.title = n.title ?? n.label;
        node.label.style.setProperty('--c', n.color);
    }

    _removeNode(id, node) {
        this.nodeGroup.remove(node.group);
        node.group.traverse((o) => { if (o.material) o.material.dispose(); });
        node.label.remove();
        this.nodes.delete(id);
        if (this.hoverId === id) this._setHover(null);
    }

    /** Who's lit: the selection and its neighbours; everything else dims. */
    _restyle() {
        const sel = this.selectedId && this.nodes.has(this.selectedId) ? this.selectedId : null;
        const near = new Set(sel ? [sel] : []);
        if (sel) for (const l of this.links) if (l.kind !== 'school' && (l.a === sel || l.b === sel)) { near.add(l.a); near.add(l.b); }
        for (const node of this.nodes.values()) {
            node.dim = !!sel && !near.has(node.id);
            node.label.classList.toggle('dim', node.dim);
            node.label.classList.toggle('selected', node.id === sel);
        }
        this._near = near;
        this._sel = sel;
    }

    setOrbit(on) { this.orbit = on; }

    /** Frame every star. */
    fit() {
        if (!this.nodes.size) return;
        const box = new THREE.Box3();
        for (const n of this.nodes.values()) box.expandByPoint(n.pos);
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        const r = Math.max(80, sphere.radius + 30);
        const dist = r / Math.sin((this.camera.fov * Math.PI) / 360) * (this.camera.aspect < 1 ? 1.25 / this.camera.aspect : 1.05);
        const dir = this.camera.position.clone().sub(this.controls.target).normalize();
        if (dir.lengthSq() < 0.5) dir.set(0, 0.45, 1).normalize();
        this.controls.target.copy(sphere.center);
        this.camera.position.copy(sphere.center).addScaledVector(dir, dist);
        this.controls.update();
        this._focus = null;
    }

    /* ------------------------------------------------------------------ */
    /*  Layout                                                             */
    /* ------------------------------------------------------------------ */

    _simulate() {
        const list = [...this.nodes.values()];
        const a = this.alpha, d = new THREE.Vector3();
        for (let i = 0; i < list.length; i++) {
            const p = list[i];
            for (let j = i + 1; j < list.length; j++) {
                const q = list[j];
                d.subVectors(p.pos, q.pos);
                let dist2 = d.lengthSq();
                if (dist2 < 1) { d.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5); dist2 = 1; }
                if (dist2 > 250000) continue; // far enough apart not to matter
                d.multiplyScalar((REPEL * a) / (dist2 * Math.sqrt(dist2)));
                p.vel.add(d);
                q.vel.sub(d);
            }
        }
        for (const l of this.links) {
            const p = this.nodes.get(l.a), q = this.nodes.get(l.b), spec = LINKS[l.kind];
            d.subVectors(q.pos, p.pos);
            const dist = Math.max(0.1, d.length());
            d.multiplyScalar(((dist - spec.len) / dist) * spec.k * a);
            p.vel.add(d);
            q.vel.sub(d);
        }
        for (const n of list) {
            n.vel.addScaledVector(n.pos, -(n.root ? ANCHOR : GRAVITY) * a);
            n.vel.multiplyScalar(0.82);
            n.pos.add(n.vel);
        }
        this.alpha = Math.max(0, this.alpha * 0.992 - 0.0004);
    }

    /* ------------------------------------------------------------------ */
    /*  Interaction                                                        */
    /* ------------------------------------------------------------------ */

    _pick(ev) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this._ndc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
        this.raycaster.setFromCamera(this._ndc, this.camera);
        const meshes = [...this.nodes.values()].map((n) => n.mesh);
        const hit = this.raycaster.intersectObjects(meshes, false)[0];
        return hit ? hit.object.userData.id : null;
    }

    _setHover(id) {
        if (id === this.hoverId) return;
        this.hoverId = id;
        const kind = id && this.nodes.get(id)?.kind;
        this.renderer.domElement.style.cursor = kind === 'skill' ? 'pointer' : '';
        for (const node of this.nodes.values()) node.label.classList.toggle('hover', node.id === id);
    }

    _bindEvents() {
        const canvas = this.renderer.domElement;
        this._onDown = (ev) => { this._down = [ev.clientX, ev.clientY]; };
        this._onUp = (ev) => {
            if (ev.button !== 0 || !this._down) return;
            if (Math.hypot(ev.clientX - this._down[0], ev.clientY - this._down[1]) > 5) return; // a drag
            const id = this._pick(ev);
            if (!id) this.onSelect(null);
            else if (this.nodes.get(id)?.kind === 'skill') this.onSelect(id);
        };
        this._onMove = (ev) => { if (!ev.buttons) this._setHover(this._pick(ev)); };
        this._onLeave = () => this._setHover(null);
        this._onContext = (ev) => ev.preventDefault();
        canvas.addEventListener('pointerdown', this._onDown);
        canvas.addEventListener('pointerup', this._onUp);
        canvas.addEventListener('pointermove', this._onMove);
        canvas.addEventListener('pointerleave', this._onLeave);
        canvas.addEventListener('contextmenu', this._onContext);
    }

    _resize() {
        const w = this.container.clientWidth, h = this.container.clientHeight;
        if (!w || !h) return;
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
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

        if (this.alpha > 0) this._simulate();
        if (!this._fitted && this.nodes.size && this.alpha < 0.35) { this.fit(); this._fitted = true; }
        if (!this.nodes.size) this._fitted = false;

        // glide toward a newly selected star
        if (this._focus) {
            const f = this.nodes.get(this._focus.id);
            if (!f || this.time > this._focus.until) this._focus = null;
            else {
                const shift = f.pos.clone().sub(this.controls.target).multiplyScalar(k * 0.6);
                this.controls.target.add(shift);
                this.camera.position.add(shift);
            }
        }
        this.controls.autoRotate = this.orbit && !this._touching && this.time - this._idleAt > 4;
        this.controls.update();

        // the floor follows the constellation: centred under it, a little wider than it
        let minY = Infinity, cx = 0, cz = 0, r = 0;
        for (const n of this.nodes.values()) { minY = Math.min(minY, n.pos.y); cx += n.pos.x; cz += n.pos.z; }
        if (this.nodes.size) {
            cx /= this.nodes.size; cz /= this.nodes.size;
            for (const n of this.nodes.values()) r = Math.max(r, Math.hypot(n.pos.x - cx, n.pos.z - cz));
            this.floor.position.lerp(this._v.set(cx, minY - FLOOR_GAP, cz), k * 0.4);
            this.floor.scale.setScalar(THREE.MathUtils.lerp(this.floor.scale.x, Math.max(140, r * 1.25), k * 0.4));
        }
        this.floorOuter.rotation.z = this.time * 0.03;
        this.floorInner.rotation.z = -this.time * 0.05;

        const camQ = this.camera.quaternion;
        for (const node of this.nodes.values()) {
            node.group.position.copy(node.pos);
            const grow = node.group.scale.x + (1 - node.group.scale.x) * k;
            node.group.scale.setScalar(grow);
            const sel = node.id === this._sel, hover = node.id === this.hoverId;
            const s = node.size * (sel ? 1.25 : hover ? 1.12 : 1);
            node.mesh.scale.setScalar(node.mesh.scale.x + (s - node.mesh.scale.x) * k);
            node.spin += dt * (node.kind === 'skill' ? 0.3 : 0.6);
            node.mesh.rotation.set(node.spin * 0.6, node.spin, 0);
            const fade = node.dim ? 0.22 : 1;
            node.mesh.material.opacity += (fade - node.mesh.material.opacity) * k;
            node.mesh.material.emissiveIntensity = (node.kind === 'skill' ? 0.35 : 0.5) * (node.dim ? 0.4 : 1) + (sel ? 0.4 : hover ? 0.2 : 0);
            node.glow.scale.setScalar(node.size * (node.root ? 9 : 6));
            node.glow.material.opacity = (node.dim ? 0.04 : node.root ? 0.4 : 0.22) + (sel ? 0.25 : 0);
            // the selection's halo faces the camera and turns
            node.halo.visible = sel;
            if (sel) {
                node.halo.quaternion.copy(camQ);
                node.halo.rotateZ(this.time * 0.8);
                node.halo.scale.setScalar(node.size * 1.6);
                node.halo.material.opacity = 0.65 + 0.25 * Math.sin(this.time * 3);
            }
        }

        this._drawLinks();
        this.renderer.render(this.scene, this.camera);
        this._placeLabels();
    }

    _drawLinks() {
        const seen = this.links.filter((l) => l.kind !== 'school');
        const pos = new Float32Array(seen.length * 6), col = new Float32Array(seen.length * 6);
        const c = new THREE.Color(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        let arrows = 0;
        seen.forEach((l, i) => {
            const p = this.nodes.get(l.a), q = this.nodes.get(l.b), spec = LINKS[l.kind];
            pos.set([p.pos.x, p.pos.y, p.pos.z, q.pos.x, q.pos.y, q.pos.z], i * 6);
            const hot = this._sel && (l.a === this._sel || l.b === this._sel);
            const lum = spec.alpha * (this._sel ? (hot ? 1.8 : 0.18) : 1);
            c.setHex(spec.color).multiplyScalar(lum);
            col.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6);
            // builds on: an arrowhead at the skill it builds on
            if (l.kind === 'req' && arrows < this.arrows.instanceMatrix.count) {
                dir.subVectors(q.pos, p.pos);
                const len = dir.length();
                if (len > q.size + 6) {
                    dir.divideScalar(len);
                    this._v.copy(q.pos).addScaledVector(dir, -(q.size + 1.5));
                    this._q.setFromUnitVectors(up, dir);
                    this._m.compose(this._v, this._q, new THREE.Vector3(1, 1, 1));
                    this.arrows.setMatrixAt(arrows, this._m);
                    this.arrows.setColorAt(arrows, c);
                    arrows++;
                }
            }
        });
        const g = this.lines.geometry;
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        this.arrows.count = arrows;
        this.arrows.instanceMatrix.needsUpdate = true;
        if (this.arrows.instanceColor) this.arrows.instanceColor.needsUpdate = true;
    }

    _placeLabels() {
        const w = this.container.clientWidth, h = this.container.clientHeight;
        const dist = this.camera.position.distanceTo(this.controls.target);
        for (const node of this.nodes.values()) {
            this._v.copy(node.pos);
            this._v.y -= node.size + 3;
            this._v.project(this.camera);
            const off = this._v.z > 1 || Math.abs(this._v.x) > 1.1 || Math.abs(this._v.y) > 1.1;
            node.label.style.display = off ? 'none' : '';
            if (off) continue;
            const x = (this._v.x * 0.5 + 0.5) * w, y = (-this._v.y * 0.5 + 0.5) * h;
            // nearer stars read larger; far ones fade back
            const depth = this.camera.position.distanceTo(node.pos) / dist;
            const scale = THREE.MathUtils.clamp(1.25 - depth * 0.35, 0.7, 1.15);
            node.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 0) scale(${scale.toFixed(2)})`;
            node.label.style.zIndex = String(1000 - Math.round(this._v.z * 500));
            node.label.style.opacity = node.dim ? '' : String(THREE.MathUtils.clamp(1.6 - depth * 0.7, 0.35, 1));
        }
    }

    dispose() {
        this.view.cancelAnimationFrame(this._raf);
        this._ro?.disconnect();
        const canvas = this.renderer.domElement;
        canvas.removeEventListener('pointerdown', this._onDown);
        canvas.removeEventListener('pointerup', this._onUp);
        canvas.removeEventListener('pointermove', this._onMove);
        canvas.removeEventListener('pointerleave', this._onLeave);
        canvas.removeEventListener('contextmenu', this._onContext);
        this.controls.dispose();
        this.scene.traverse((o) => {
            o.geometry?.dispose();
            if (o.material) {
                for (const m of Array.isArray(o.material) ? o.material : [o.material]) { m.map?.dispose(); m.dispose(); }
            }
        });
        for (const v of Object.values(this.shared)) v?.dispose?.();
        this.renderer.dispose();
        this.container.remove();
    }
}
