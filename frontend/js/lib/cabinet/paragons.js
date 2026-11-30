// @ts-nocheck -- three.js models; untyped like the scenes.
// The twelve paragons (the Cohort): a robed silver figure on a pedestal, each with its own
// attributes. Built from code; origin on the shelf, about 100 units tall, facing +z. The
// magic parts glow in the paragon's colour once someone has its archetype.

import * as THREE from 'three';

const TAU = Math.PI * 2;
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const HAND = { down: [13, 46, 8], out: [20, 58, 9], up: [19, 78, 6], chest: [5, 60, 11] };

/** Flat shape, extruded and centred in depth. */
function plate(K, pts, depth, mat, parent, x = 0, y = 0, z = 0) {
    const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b)));
    return K.mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 1 }), mat, parent, x, y, z - depth / 2);
}

/** The figure: pedestal, robe, folds, head and arms. Returns where its hands are. */
function figure(K, g, { left = 'down', right = 'down', veil = false, broad = 0 }, body, trim) {
    const { mesh, lathe, ring, ball, tube } = K, w = 1 + broad;
    lathe([[0, 0], [25, 0], [25, 2.4], [21, 4], [19, 10], [22, 12], [22, 14], [0, 14]], K.M.steel, g);
    ring(25, 0.6, trim, g, 0, 1.2); ring(22, 0.6, trim, g, 0, 13);
    const robe = lathe([[0, 14], [14, 14], [13, 18], [10.5, 34], [8.4, 48], [9.4, 56], [10.4, 64], [8.6, 69], [3.2, 72], [2.6, 75]].map(([r, y]) => [r * (y > 40 ? w : 1), y]), body, g);
    robe.scale.z = 0.72;
    for (let i = 0; i < 9; i++) {   // folds down the front
        const a = -0.25 + (i / 8) * (Math.PI + 0.5), x = Math.cos(a), z = Math.sin(a) * 0.72;
        tube([V(x * 13.6, 14.5, z * 13.6), V(x * 11, 30, z * 11), V(x * 8.6, 47, z * 8.6)], 0.55, body, g, 20);
    }
    ring(8.7 * w, 0.8, trim, g, 0, 48).scale.y = 0.72;
    tube([V(-9, 67, 3), V(-3, 60, 7.6), V(6, 51, 7)], 0.9, trim, g, 24);   // a sash
    const head = ball(5.2, body, g, 0, 80.5, 0.5); head.scale.set(0.86, 1.08, 0.94);
    if (veil) { const v = mesh(new THREE.SphereGeometry(6.6, 24, 18, 0, TAU, 0, 1.9), body, g, 0, 80.5, -1.1); v.scale.set(0.92, 1.12, 0.95); v.rotation.x = -0.35; lathe([[6, 77], [8.4, 70], [9.6, 56]], body, g).scale.z = 0.8; } else { const hair = mesh(new THREE.SphereGeometry(5.6, 24, 14, 0, TAU, 0, 1.7), trim, g, 0, 81.2, -0.7); hair.rotation.x = -0.4; }
    const hands = {};
    for (const [side, pose] of [[-1, left], [1, right]]) {
        const [hx, hy, hz] = HAND[pose], h = V(side * hx, hy, hz), sx = side * 9 * w;
        tube([V(sx, 67), V((sx + h.x) / 2 + side * 3, (66 + h.y) / 2 - 3, h.z * 0.4), h], 2.1, body, g, 24);
        ball(2.4, body, g, h.x, h.y, h.z);
        hands[side < 0 ? 'left' : 'right'] = h;
    }
    return hands;
}

const rod = (K, g, x, z, y0, y1, r, mat) => K.cyl(r, r, y1 - y0, mat, g, x, (y0 + y1) / 2, z);

/** Each: poses, and what it carries. `c`: { K, g, h (hands), body, trim, lit } ; may return a frame(t). */
const MAKE = {
    paladin: [{ left: 'out', right: 'up', broad: 0.1 }, ({ K, g, h, trim, lit }) => {
        for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; const s = K.mesh(new THREE.ConeGeometry(0.9, 4.4, 5), trim, g, Math.cos(a) * 4.8, 87, Math.sin(a) * 4.8); s.rotation.z = -Math.cos(a) * 0.3; }
        K.ring(4.8, 0.7, trim, g, 0, 85);
        const bolt = plate(K, [[-1, 15], [5, 15], [2, 4], [6, 4], [-3, -16], [-0.5, -2], [-5, -2]], 1.4, lit(), g, h.right.x, h.right.y + 4, h.right.z);
        for (const s of [-1, 1]) plate(K, [[0, 0], [s * 11, 6], [s * 9, 2], [s * 11, 0], [s * 8, -2], [s * 8, -5], [0, -4]], 0.8, trim, g, h.left.x, h.left.y + 7, h.left.z);   // an eagle
        K.ball(2.2, trim, g, h.left.x, h.left.y + 9.5, h.left.z + 1); const beak = K.mesh(new THREE.ConeGeometry(0.7, 2.4, 6), lit(), g, h.left.x, h.left.y + 9.6, h.left.z + 3.8); beak.rotation.x = Math.PI / 2;
        return (t) => { bolt.material.emissiveIntensity = 1.1 + 0.5 * Math.sin(t / 130) * Math.sin(t / 410); };
    }],
    bard: [{ left: 'out', right: 'chest' }, ({ K, g, h, trim, lit }) => {
        // Bacchus: the thyrsus, a staff crowned with a pinecone and wound with ivy
        const x = h.left.x, z = h.left.z; rod(K, g, x, z, 15, 90, 0.8, trim);
        const cone = K.lathe([[0, 0], [2.6, 1.5], [3, 4.5], [2.2, 7.5], [0, 9.5]], lit(), g); cone.position.set(x, 89, z);
        const ivy = []; for (let i = 0; i <= 40; i++) { const u = i / 40; ivy.push(V(x + Math.cos(u * TAU * 4) * 1.5, 30 + u * 56, z + Math.sin(u * TAU * 4) * 1.5)); }
        K.tube(ivy, 0.35, trim, g, 120);
        // the mask, held at the chest
        const mask = K.mesh(new THREE.SphereGeometry(5, 20, 12, 0, TAU, 0, Math.PI / 2), trim, g, h.right.x, h.right.y + 4, h.right.z + 1.5);
        mask.rotation.x = Math.PI / 2; mask.scale.set(1, 0.6, 1.25);
        for (const s of [-1, 1]) K.ball(0.9, lit(), g, h.right.x + s * 1.8, h.right.y + 5.4, h.right.z + 4.6);
        // a crown of ivy and grapes
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; K.ball(i % 2 ? 1.2 : 1, i % 2 ? lit() : trim, g, Math.cos(a) * 4.8, 85.4, Math.sin(a) * 4.8 - 0.4); }
        for (const [dx, dy] of [[0, 0], [1.4, -1], [-1.2, -1], [0.2, -2.2]]) K.ball(1, lit(), g, 5.4 + dx, 83 + dy, 1);
        return (t) => { cone.rotation.y = t / 2000; };
    }],
    enchanter: [{ left: 'down', right: 'chest' }, ({ K, g, h, body, trim, lit }) => {
        for (let i = 0; i < 11; i++) { const a = 0.2 + (i / 10) * (Math.PI - 0.4), x = Math.cos(a), y = Math.sin(a); K.tube([V(x * 3, 46, -9), V(x * 17, 46 + y * 24, -11), V(x * 25, 47 + y * 43, -8)], 1.7 - Math.abs(i - 5) * 0.08, body, g, 22); K.ball(1.5, trim, g, x * 25.2, 47.4 + y * 43.4, -7.6); }
        const heart = plate(K, [[0, -5], [5, 0.5], [5, 3.6], [2.6, 5], [0, 3], [-2.6, 5], [-5, 3.6], [-5, 0.5]], 2, lit(), g, h.right.x, h.right.y + 5, h.right.z + 2);
        for (let i = 0; i < 3; i++) K.ball(1.3, lit(), g, h.left.x - 1 + i * 1.6, h.left.y - 4 + (i % 2) * 1.4, h.left.z + 1);
        return (t) => heart.scale.setScalar(1 + 0.08 * Math.max(0, Math.sin(t / 260)));
    }],
    vanguard: [{ left: 'out', right: 'out', broad: 0.28 }, ({ K, g, h, body, trim, lit }) => {
        K.mesh(new THREE.SphereGeometry(6.2, 24, 14, 0, TAU, 0, 1.75), trim, g, 0, 81, 0);
        plate(K, [[-7, -1], [-8, 8], [-3, 12], [4, 11], [7, 5], [5, 4], [0, 7], [-4, 5], [-5, -1]], 1.4, lit(), g, 0, 85, 0).rotation.y = Math.PI / 2;
        rod(K, g, h.right.x, h.right.z, 16, 92, 0.8, trim); const tip = K.gem(3, lit(), g, h.right.x, 95, h.right.z, 2.2); tip.scale.z = 0.4;
        const shield = K.mesh(new THREE.SphereGeometry(15, 32, 12, 0, TAU, 0, 0.95), body, g, h.left.x + 1, h.left.y - 4, h.left.z - 6); shield.rotation.x = Math.PI / 2; shield.scale.y = 0.75;
        const sh = new THREE.Group(); sh.position.set(h.left.x + 1, h.left.y - 4, h.left.z + 1.8); g.add(sh);
        K.ring(12, 0.9, trim, sh, 0, 0, 0, false); K.ring(7, 0.5, lit(), sh, 0, 0, 2, false); K.gem(2, lit(), sh, 0, 0, 4, 1);
        for (const s of [-1, 1]) K.ball(4.6, trim, g, s * 11.6, 67.5, 0);
    }],
    ranger: [{ left: 'out', right: 'chest' }, ({ K, g, h, trim, lit }) => {
        const moon = K.mesh(new THREE.TorusGeometry(4.4, 0.8, 8, 30, Math.PI), lit(), g, 0, 92, 0); moon.rotation.z = Math.PI;
        const x = h.left.x - 1, y = h.left.y, z = h.left.z;
        K.tube([V(x + 5, y + 25, z), V(x - 3, y + 15, z), V(x - 5, y, z), V(x - 3, y - 15, z), V(x + 5, y - 25, z)], 0.9, trim, g, 40);
        K.tube([V(x + 5, y + 25, z), V(x + 8, y, z), V(x + 5, y - 25, z)], 0.2, lit(), g, 10);
        const arrow = K.cyl(0.4, 0.4, 30, trim, g, x + 4, y, z); arrow.rotation.z = Math.PI / 2; const tip = K.mesh(new THREE.ConeGeometry(1.4, 4, 6), lit(), g, x - 12, y, z); tip.rotation.z = Math.PI / 2;
        const q = K.cyl(2.6, 2, 18, trim, g, 6, 66, -8); q.rotation.z = -0.45; for (let i = 0; i < 4; i++) K.tube([V(8 + i, 73, -8), V(11 + i * 1.2, 82, -8)], 0.3, K.M.bright, g, 4);
    }],
    mariner: [{ left: 'out', right: 'out', broad: 0.24 }, ({ K, g, h, body, trim, lit }) => {
        const x = h.right.x, z = h.right.z; rod(K, g, x, z, 15, 86, 0.9, trim);
        K.tube([V(x - 6, 98, z), V(x - 5.6, 88, z), V(x, 84, z), V(x + 5.6, 88, z), V(x + 6, 98, z)], 0.9, trim, g, 30); rod(K, g, x, z, 84, 99, 0.9, trim);
        for (const s of [-1, 0, 1]) K.mesh(new THREE.ConeGeometry(1.5, 5, 6), lit(), g, x + s * 6, 101, z);
        const wheel = new THREE.Group(); wheel.position.set(h.left.x - 1, h.left.y - 12, h.left.z); g.add(wheel);   // a cart wheel
        K.ring(10.5, 1.2, trim, wheel, 0, 0, 0, false); K.ring(2.4, 0.9, lit(), wheel, 0, 0, 0, false);
        for (let i = 0; i < 8; i++) { const s = K.cyl(0.45, 0.45, 8.4, body, wheel); s.position.set(Math.cos((i / 8) * TAU) * 6, Math.sin((i / 8) * TAU) * 6, 0); s.rotation.z = (i / 8) * TAU - Math.PI / 2; }
        for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.4; K.gem(4.4 - (i % 2), K.M.stone, g, Math.cos(a) * 19, 15.5, Math.sin(a) * 15, 1.6); }   // raised ground
        for (let i = 0; i < 7; i++) K.mesh(new THREE.ConeGeometry(0.8, 4 + (i % 2) * 2, 5), trim, g, Math.cos((i / 7) * TAU) * 4.4, 87.4, Math.sin((i / 7) * TAU) * 4.4); K.ring(4.6, 0.7, trim, g, 0, 85);
        K.tube([V(-3, 76, 4), V(-2, 70, 6.4), V(0, 65, 7), V(2, 70, 6.4), V(3, 76, 4)], 1.3, body, g, 24);   // a beard
        return (t) => { wheel.rotation.z = -t / 1800; };
    }],
    cleric: [{ left: 'out', right: 'out' }, ({ K, g, h, trim, lit }) => {
        // Concordia: the cornucopia, spilling light, and the dish of offering
        const [x, y, z] = [h.left.x, h.left.y, h.left.z];
        for (let i = 0; i < 16; i++) { const u = i / 15; K.ball(0.5 + u * 3.6, trim, g, x + 5 * Math.cos(u * Math.PI) - 1, y - 11 + u * 19, z + 1); }
        K.ring(4.2, 0.5, lit(), g, x - 6, y + 8.4, z + 1);
        for (const [dx, dz] of [[0, 0], [1.8, 1.2], [-1.6, 1], [0.4, -1.6]]) K.ball(1.3, lit(), g, x - 6 + dx, y + 9.6, z + 1 + dz);
        const dish = K.lathe([[0, 0], [4.5, 0.6], [5.4, 1.8]], trim, g); dish.position.set(h.right.x, h.right.y + 1.5, h.right.z);
        K.ball(1.4, lit(), g, h.right.x, h.right.y + 2.6, h.right.z);
        // behind: two rings, linked, turning
        const pair = new THREE.Group(); pair.position.set(0, 60, -10); g.add(pair);
        K.ring(13, 0.7, trim, pair, -7, 0, 0, false); K.ring(13, 0.7, lit(), pair, 7, 0, 0, false).rotation.y = 1.1;
        K.ring(5, 0.8, trim, g, 0, 85); K.gem(1.8, lit(), g, 0, 87.5, 4.6);
        return (t) => { pair.rotation.z = t / 6000; };
    }],
    merchant: [{ left: 'out', right: 'out' }, ({ K, g, h, trim, lit }) => {
        K.mesh(new THREE.SphereGeometry(6, 24, 10, 0, TAU, 0, 1.4), trim, g, 0, 82, 0); K.ring(7, 0.9, trim, g, 0, 82.4);
        const wing = (s, x, y, z, k) => { for (let i = 0; i < 3; i++) plate(K, [[0, 0], [s * (9 - i * 2) * k, (6 - i * 2.4) * k], [s * (7 - i * 2) * k, (2 - i * 2.4) * k]], 0.5, trim, g, x, y - i * 1.2 * k, z); };
        for (const s of [-1, 1]) wing(s, s * 5.6, 83, 0, 1);
        const x = h.right.x, z = h.right.z; rod(K, g, x, z, 34, 84, 0.7, trim); K.ball(2, lit(), g, x, 86, z);
        for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= 24; i++) { const u = i / 24; pts.push(V(x + s * Math.sin(u * 3 * Math.PI) * (2 + u * 4.4), 40 + u * 38, z + Math.cos(u * 3 * Math.PI) * 2)); } K.tube(pts, 0.7, lit(), g, 60); wing(s, x + s, 82, z, 0.8); }
        const purse = K.lathe([[0, 0], [4, 1], [4.8, 4], [3, 7.5], [1.4, 8.6], [2.2, 10]], K.M.steel, g); purse.position.set(h.left.x, h.left.y - 10, h.left.z);
    }],
    artificer: [{ left: 'down', right: 'up', broad: 0.16 }, ({ K, g, h, trim, lit }) => {
        const x = h.right.x, y = h.right.y, z = h.right.z; const ham = new THREE.Group(); ham.position.set(x, y, z); ham.rotation.z = -0.3; g.add(ham);
        K.cyl(0.9, 0.9, 24, trim, ham, 0, 3); K.mesh(new THREE.BoxGeometry(13, 6.4, 6.4), K.M.bright, ham, 0, 14.4); K.mesh(new THREE.BoxGeometry(0.8, 6.8, 6.8), lit(), ham, 6.6, 14.4);
        const an = new THREE.Group(); an.position.set(-17, 14, 9); g.add(an);
        K.mesh(new THREE.BoxGeometry(9, 4, 8), K.M.steel, an, 0, 2); K.mesh(new THREE.BoxGeometry(5, 7, 5), K.M.steel, an, 0, 7); K.mesh(new THREE.BoxGeometry(13, 4.6, 7.4), trim, an, 0, 12.4);
        const horn = K.mesh(new THREE.ConeGeometry(2.4, 7, 10), trim, an, -9.4, 12.6); horn.rotation.z = Math.PI / 2;
        K.mesh(new THREE.BoxGeometry(8, 1, 2), lit(), an, 1, 15.2);
        const gear = new THREE.Group(); gear.position.set(0, 80, -8); g.add(gear);
        K.ring(13, 1.1, trim, gear, 0, 0, 0, false); K.ring(9, 0.4, lit(), gear, 0, 0, 0, false);
        for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, tooth = K.mesh(new THREE.BoxGeometry(3, 3, 1.8), trim, gear, Math.cos(a) * 14.6, Math.sin(a) * 14.6); tooth.rotation.z = a; }
        return (t) => { gear.rotation.z = t / 5000; ham.rotation.z = -0.3 - Math.max(0, Math.sin(t / 900)) * 0.16; };
    }],
    wizard: [{ left: 'out', right: 'out' }, ({ K, g, h, body, trim, lit }) => {
        K.lathe([[0, 100], [1, 98], [4, 89], [6, 85], [10, 84], [10.4, 83.4], [0, 83.4]], trim, g);
        rod(K, g, h.right.x, h.right.z, 15, 86, 0.8, trim); const orb = K.ball(3.4, lit(), g, h.right.x, 90, h.right.z);
        for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; K.tube([V(h.right.x, 85, h.right.z), V(h.right.x + Math.cos(a) * 4.6, 88, h.right.z + Math.sin(a) * 4.6), V(h.right.x + Math.cos(a) * 2, 94, h.right.z + Math.sin(a) * 2)], 0.4, trim, g, 14); }
        const [x, y, z] = [h.left.x, h.left.y + 2, h.left.z];   // the owl
        const o = K.ball(4.6, body, g, x, y + 5, z); o.scale.set(0.9, 1.25, 0.85); K.ball(3.8, body, g, x, y + 11.6, z + 0.4);
        for (const s of [-1, 1]) { K.ring(1.5, 0.35, trim, g, x + s * 1.6, y + 12, z + 3.7, false); K.ball(0.8, lit(), g, x + s * 1.6, y + 12, z + 3.8); K.mesh(new THREE.ConeGeometry(0.9, 3, 5), body, g, x + s * 2.2, y + 15.6, z); }
        const beak = K.mesh(new THREE.ConeGeometry(0.6, 1.6, 5), trim, g, x, y + 10.6, z + 4.2); beak.rotation.x = Math.PI;
        return (t) => { orb.material.emissiveIntensity = 1 + 0.4 * Math.sin(t / 800); };
    }],
    shaman: [{ left: 'chest', right: 'chest', veil: true }, ({ K, g, h, trim, lit, glowOf }) => {
        // Apollo: the healing bowl, its steam rising, and a laurel on the veil
        const bowl = K.lathe([[0, 0], [2.4, 0.4], [6.4, 4], [7.4, 7], [6.8, 7.2], [5.4, 4.8], [0, 3.6]], trim, g); bowl.position.set(0, h.left.y - 1, 15);
        const wisps = [0, 1, 2].map((i) => K.ball(1.3, lit(), g, (i - 1) * 2.4, h.left.y + 8, 15));
        K.mesh(new THREE.PlaneGeometry(38, 38), K.light(K.tex.haze, glowOf, 0.5), g, 0, h.left.y + 10, 16);
        for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, leaf = K.mesh(new THREE.SphereGeometry(1, 8, 6), trim, g, Math.cos(a) * 5.2, 85.2, Math.sin(a) * 5.2 - 1); leaf.scale.set(0.7, 0.5, 2); leaf.rotation.y = -a; }
        K.ring(12, 0.5, lit(), g, 0, 84, -5, false); K.ring(13.6, 0.3, trim, g, 0, 84, -5, false);
        return (t) => wisps.forEach((w, i) => { const u = (t / 1600 + i / 3) % 1; w.position.y = h.left.y + 7 + u * 16; w.position.x = (i - 1) * 2.4 + Math.sin(t / 300 + i * 2) * 1.2; w.scale.setScalar(1 - u * 0.7); });
    }],
    templar: [{ left: 'up', right: 'out', broad: 0.06 }, ({ K, g, h, body, trim, lit }) => {
        for (const s of [-1, 1]) { rod(K, g, s * 15, -10, 14, 84, 1.5, body); K.gem(2.6, lit(), g, s * 15, 88, -10); }
        plate(K, [[-15, 0], [15, 0], [15, 30], [8, 34], [0, 42], [-8, 34], [-15, 30]], 1.6, K.M.steel, g, 0, 46, -11);
        // Fides: the key
        const x = h.right.x, z = h.right.z; rod(K, g, x, z, 18, 86, 0.8, trim); K.ring(4, 0.9, trim, g, x, 90, z, false); K.ring(1.6, 0.5, lit(), g, x, 90, z, false);
        K.mesh(new THREE.BoxGeometry(4.4, 1.6, 1.2), trim, g, x + 2.2, 20, z); K.mesh(new THREE.BoxGeometry(3, 1.6, 1.2), trim, g, x + 1.5, 24, z);
        // the seal, held up
        const seal = new THREE.Group(); seal.position.set(h.left.x, h.left.y + 4, h.left.z + 2); g.add(seal);
        K.cyl(6, 6, 1.2, K.M.wax, seal).rotation.x = Math.PI / 2; K.ring(4.4, 0.4, lit(), seal, 0, 0, 0.8, false); K.gem(1.6, lit(), seal, 0, 0, 1.2, 1);
        // the pact: a sealed scroll at the belt, and the chain that binds
        const scroll = K.cyl(1.6, 1.6, 12, K.M.wax, g, 3, 47, 9.4); scroll.rotation.z = 1.2; K.cyl(1.9, 1.9, 1.4, lit(), g, 3, 47, 9.4).rotation.z = 1.2;
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, l = K.ring(1.5, 0.4, trim, g, Math.cos(a) * 12, 30 + Math.sin(a * 2) * 2, Math.sin(a) * 9, false); l.rotation.set(i % 2 ? 1.2 : 0, -a, 0); }
        for (let i = 0; i < 5; i++) K.mesh(new THREE.ConeGeometry(0.9, 5, 5), trim, g, -4.4 + i * 2.2, 88.6 - Math.abs(i - 2) * 0.9, 2); K.ring(4.9, 0.8, trim, g, 0, 85.4);
        return (t) => { seal.rotation.y = Math.sin(t / 1500) * 0.3; };
    }],
};

/** Virtue: a thin halo behind the head. Vice: horns, and eyes alight. */
function mark(K, g, m, lit) {
    if (!m.dark) {
        const halo = new THREE.Group(); halo.position.set(0, 81, -8); g.add(halo);
        const ring = K.ring(13, 0.5, m.on ? K.glow('#f0d490', 1.2) : K.M.trim, halo, 0, 0, 0, false);
        K.mesh(new THREE.PlaneGeometry(44, 44), K.light(K.tex.haze, '#ffe2a0', m.on ? 0.4 : 0.1), halo, 0, 0, -1);
        return () => { ring.rotation.z += 0.002; };
    }
    const horn = K.std({ color: '#0d0a0b', metalness: 0.9, roughness: 0.3 });
    for (const s of [-1, 1]) {
        for (const [pts, r] of [[[[4, 84], [9, 88], [11, 93]], 1.4], [[[11, 93], [11, 97], [8.6, 101]], 0.8]]) K.tube(pts.map(([x, y]) => V(s * x, y, -1)), r, horn, g, 14);
        K.ball(0.75, lit(), g, s * 1.8, 81.2, 5.2);
    }
    const haze = K.mesh(new THREE.PlaneGeometry(40, 40), K.light(K.tex.haze, '#ff2a2a', 0.2), g, 0, 82, -9);
    return (t) => { haze.material.opacity = (m.on ? 0.34 : 0.14) * (0.8 + 0.2 * Math.sin(t / 260) * Math.sin(t / 730)); };
}

/** @param m  { paragon, color, on, dark } */
export function paragon(K, group, m) {
    const [pose, adorn] = MAKE[m.paragon], body = m.dark ? K.std({ color: m.on ? '#3a3234' : '#2a2627', metalness: 0.95, roughness: 0.28, envMapIntensity: 1.1 }) : m.on ? K.M.bright : K.M.trim, trim = m.on ? K.M.trim : K.M.steel;
    const g = new THREE.Group(); group.add(g);
    const lit = () => (m.on ? K.glow(m.color, 1.15) : K.glow(m.color, 0.28));
    const h = figure(K, g, pose, body, trim);
    const extra = adorn({ K, g, h, body, trim, lit, glowOf: m.color });
    const marked = mark(K, g, m, lit);
    return { frame(t, hover) {
        marked(t);
        g.rotation.y = Math.sin(t / 2400) * 0.42 * (1 - 0.6 * hover);
        extra?.(t);
    } };
}
