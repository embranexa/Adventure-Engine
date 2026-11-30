// @ts-nocheck -- three.js, untyped like the rest of the twin.
// The Dungeon, under the floor in front of the Arena (no pipes). On the surface: a well, its
// mouth edged by a magic circle, a ring of smoked glass around it. Below: a spiral stair down
// a shaft into a round chamber, one arched door per room, each with its deity's rune and a
// torch in its colour that burns brighter the more the room was worked lately; a dormant
// room's door is dark and barred. A run sends a spark up the shaft.
//
// The floor is only light (the zones draw no depth and the canvas is clear), so nothing would
// hide what's under it: the chamber draws only where the stencil says, through the mouth
// and the glass. Descending lifts that, and the scene hides the surface.

import * as THREE from 'three';
import { magicCircleCanvases } from '../magicCircle.js';
import { deityRune } from '../cabinet/runes.js';
import { sigilCanvas } from '../cabinet/sigil.js';

const R_HOLE = 22, R_GLASS = 46;
const SHAFT = 50, CHAMBER_R = 70, CHAMBER_H = 60;
const FLOOR_Y = -(SHAFT + CHAMBER_H);
const DOOR_R = CHAMBER_R - 3;
const TAU = Math.PI * 2;

/** A soft round glow, white (tinted by the material). */
function glowTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.35, 'rgba(255,255,255,0.45)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
}

/** @param {{ at: THREE.Vector3 }} opts */
export function buildDungeon({ at }) {
    const owned = [];
    const own = (x) => { owned.push(x); return x; };
    const group = new THREE.Group(); group.position.copy(at);
    const surface = new THREE.Group(); group.add(surface);
    const below = new THREE.Group(); group.add(below);
    /** materials that see only through the mouth (until descended) */
    const portal = [];
    const seen = (m) => { Object.assign(m, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.KeepStencilOp }); portal.push(m); return own(m); };
    const mesh = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(own(geo), mat); m.position.set(x, y, z); m.renderOrder = 1; parent.add(m); return m; };
    const glow = own(glowTexture());
    const circles = magicCircleCanvases(512);
    const outerTex = own(new THREE.CanvasTexture(circles.outer)), innerTex = own(new THREE.CanvasTexture(circles.inner));

    // --- the surface ---
    // the stencil: where the chamber may show (mouth and glass), written first, invisible
    const mouth = new THREE.Mesh(own(new THREE.CircleGeometry(R_GLASS, 64)), own(new THREE.MeshBasicMaterial({
        colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    })));
    mouth.rotation.x = -Math.PI / 2; mouth.position.y = 0.02; mouth.renderOrder = -10; surface.add(mouth);
    // smoked glass round the mouth: the chamber shows through it, dim
    const glass = new THREE.Mesh(own(new THREE.RingGeometry(R_HOLE, R_GLASS, 64)), own(new THREE.MeshBasicMaterial({ color: 0x07080b, transparent: true, opacity: 0.8, depthWrite: false })));
    glass.rotation.x = -Math.PI / 2; glass.position.y = 0.06; glass.renderOrder = 5; surface.add(glass);
    // the rim: brass, and the magic circle edging it, turning
    const brass = own(new THREE.MeshStandardMaterial({ color: 0xb8954e, metalness: 0.9, roughness: 0.32 }));
    const rim = new THREE.Mesh(own(new THREE.TorusGeometry(R_HOLE, 1.6, 10, 64)), brass);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.8; rim.userData.well = true; surface.add(rim);
    const rim2 = new THREE.Mesh(own(new THREE.TorusGeometry(R_GLASS, 0.7, 8, 96)), brass);
    rim2.rotation.x = Math.PI / 2; rim2.position.y = 0.3; rim2.userData.well = true; surface.add(rim2);
    const edgeMat = own(new THREE.MeshBasicMaterial({ map: outerTex, color: 0xe6c98a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    const edge = new THREE.Mesh(own(new THREE.PlaneGeometry(R_GLASS * 2.3, R_GLASS * 2.3)), edgeMat);
    edge.rotation.x = -Math.PI / 2; edge.position.y = 0.1; edge.renderOrder = 6; surface.add(edge);
    // a big, flat, invisible disc: the well's click target
    const hit = new THREE.Mesh(own(new THREE.CircleGeometry(R_GLASS, 32)), own(new THREE.MeshBasicMaterial({ visible: false })));
    hit.rotation.x = -Math.PI / 2; hit.position.y = 0.5; hit.userData.well = true; surface.add(hit);

    // --- below ---
    const stone = seen(new THREE.MeshStandardMaterial({ color: 0x2a2630, roughness: 0.92, metalness: 0.05, side: THREE.BackSide }));
    const stoneFloor = seen(new THREE.MeshStandardMaterial({ color: 0x1c1a21, roughness: 0.95 }));
    const step = seen(new THREE.MeshStandardMaterial({ color: 0x4a4452, roughness: 0.8 }));
    const iron = seen(new THREE.MeshStandardMaterial({ color: 0x3a3c42, metalness: 0.8, roughness: 0.45 }));
    const gilt = seen(new THREE.MeshStandardMaterial({ color: 0xb8954e, metalness: 0.85, roughness: 0.35 }));
    // the shaft, and the chamber (inner faces only: the near wall never hides the room)
    mesh(new THREE.CylinderGeometry(R_HOLE, R_HOLE, SHAFT, 40, 1, true), stone, below, 0, -SHAFT / 2, 0);
    mesh(new THREE.CylinderGeometry(CHAMBER_R, CHAMBER_R, CHAMBER_H, 64, 1, true), stone, below, 0, -SHAFT - CHAMBER_H / 2, 0);
    const ceiling = mesh(new THREE.RingGeometry(R_HOLE, CHAMBER_R, 64), stone, below, 0, -SHAFT, 0); ceiling.rotation.x = -Math.PI / 2;
    const floor = mesh(new THREE.CircleGeometry(CHAMBER_R, 64), stoneFloor, below, 0, FLOOR_Y, 0); floor.rotation.x = -Math.PI / 2;
    // the spiral stair, down the shaft and on to the floor
    const steps = 34;
    for (let i = 0; i < steps; i++) {
        const a = i * 0.46, y = -3 - (i / (steps - 1)) * (SHAFT + CHAMBER_H - 6);
        const s = mesh(new THREE.BoxGeometry(11, 1.6, 5), step, below, Math.cos(a) * 14, y, Math.sin(a) * 14);
        s.rotation.y = -a;
    }
    mesh(new THREE.CylinderGeometry(2.2, 2.2, SHAFT + CHAMBER_H, 12), iron, below, 0, FLOOR_Y / 2, 0);
    // the circle on the chamber floor
    const floorCircle = (tex, size, color, opacity) => {
        const m = seen(new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        const c = mesh(new THREE.PlaneGeometry(size, size), m, below, 0, FLOOR_Y + 0.2, 0); c.rotation.x = -Math.PI / 2; c.renderOrder = 2; return c;
    };
    const fc1 = floorCircle(outerTex, CHAMBER_R * 1.7, 0xe6c98a, 0.45), fc2 = floorCircle(innerTex, CHAMBER_R * 1.1, 0xc9b7ff, 0.4);
    const light = new THREE.PointLight(0xffd9a0, 1.2, 200, 1.4); light.position.set(0, FLOOR_Y + 30, 0); below.add(light);

    // the doors: rebuilt when the rooms change
    const doors = new THREE.Group(); below.add(doors);
    let doorOwned = [], doorPortal = [], torches = [], roomKey = '';
    /** each door's click target and its label's anchor (world space), by room id */
    const doorPicks = [], anchors = new Map();
    const doorOwn = (x) => { doorOwned.push(x); return x; };
    /** a door's material, seen only through the mouth like the rest below */
    const doorSeen = (m) => { Object.assign(m, { stencilWrite: true, stencilRef: 1, stencilFunc: descended ? THREE.AlwaysStencilFunc : THREE.EqualStencilFunc, stencilZPass: THREE.KeepStencilOp }); doorPortal.push(m); return doorOwn(m); };
    function setRooms(rooms) {
        const key = rooms.map((r) => `${r.id}:${r.dormant}:${r.color}:${r.form ?? ''}`).join('|');
        if (key !== roomKey) {
            roomKey = key;
            doors.clear(); doorOwned.forEach((x) => x.dispose()); doorOwned = []; doorPortal = []; torches = []; doorPicks.length = 0; anchors.clear();
            rooms.forEach((r, i) => {
                const a = (i / rooms.length) * TAU - Math.PI / 2, color = new THREE.Color(r.color);
                const d = new THREE.Group(); d.position.set(Math.cos(a) * DOOR_R, FLOOR_Y, Math.sin(a) * DOOR_R); d.lookAt(0, FLOOR_Y, 0); doors.add(d);
                const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(doorOwn(geo), mat); m.position.set(x, y, z); m.renderOrder = 1; d.add(m); return m; };
                // the arch: posts and a half ring, gilt
                part(new THREE.BoxGeometry(2, 22, 2.4), gilt, -8, 11, 0); part(new THREE.BoxGeometry(2, 22, 2.4), gilt, 8, 11, 0);
                part(new THREE.TorusGeometry(8, 1.1, 8, 24, Math.PI), gilt, 0, 22, 0);
                const panel = doorSeen((new THREE.MeshStandardMaterial({ color: r.dormant ? 0x0c0c10 : color.clone().multiplyScalar(0.18), emissive: r.dormant ? 0x000000 : color, emissiveIntensity: r.dormant ? 0 : 0.12, roughness: 0.7, side: THREE.DoubleSide })));
                const shape = new THREE.Shape(); shape.moveTo(-7, 0); shape.lineTo(-7, 22); shape.absarc(0, 22, 7, Math.PI, 0, true); shape.lineTo(7, 0); shape.lineTo(-7, 0);
                part(new THREE.ShapeGeometry(shape), panel, 0, 0, -0.6).userData.room = r.id;
                const pick = part(new THREE.BoxGeometry(20, 44, 4), doorOwn(new THREE.MeshBasicMaterial({ visible: false })), 0, 22, 0); pick.userData.room = r.id; doorPicks.push(pick);
                anchors.set(r.id, at.clone().add(new THREE.Vector3(Math.cos(a) * (DOOR_R - 6), FLOOR_Y + 46, Math.sin(a) * (DOOR_R - 6))));
                // the rune over the arch
                const tex = doorOwn(new THREE.CanvasTexture(r.form ? deityRune(r.form, 128) : sigilCanvas({ seed: r.id, points: 3 + (i % 5), rings: 1, size: 128 })));
                const runeMat = doorSeen((new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: r.dormant ? 0.25 : 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
                part(new THREE.PlaneGeometry(9, 9), runeMat, 0, 37, 0.4).renderOrder = 3;
                if (r.dormant) {   // barred
                    for (const s of [-1, 1]) part(new THREE.BoxGeometry(1, 26, 1), iron, 0, 13, 0.6).rotation.z = s * 0.55;
                    part(new THREE.TorusGeometry(2.4, 0.6, 6, 16), iron, 0, 13, 1);
                    return;
                }
                // the torch: a bracket, a flame and its glow; brighter with the room's heat
                part(new THREE.CylinderGeometry(0.6, 0.4, 6, 8), iron, 12, 18, 1.5).rotation.z = -0.3;
                const flameMat = doorSeen((new THREE.MeshBasicMaterial({ color: color.clone().lerp(new THREE.Color(0xffffff), 0.35), toneMapped: false })));
                const flame = part(new THREE.ConeGeometry(1.2, 3.6, 8), flameMat, 12.9, 22.4, 1.5);
                const haloMat = doorSeen((new THREE.MeshBasicMaterial({ map: glow, color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
                const halo = part(new THREE.PlaneGeometry(16, 16), haloMat, 12.9, 22.4, 2.2); halo.renderOrder = 4;
                torches.push({ room: r.id, flame, halo, haloMat, heat: r.heat, phase: i * 1.7 });
            });
        }
        for (const t of torches) t.heat = rooms.find((r) => r.id === t.room)?.heat ?? 0;
    }

    // sparks: one up the shaft per new run
    const sparks = [];
    function spark(color) {
        const m = own(new THREE.MeshBasicMaterial({ map: glow, color: new THREE.Color(color), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        const s = new THREE.Sprite(m); s.scale.setScalar(10); s.position.set(0, -SHAFT + 6, 0); s.renderOrder = 7; group.add(s);
        sparks.push({ s, m, t: 0 });
    }

    let descended = false;
    function setDescended(on) {
        descended = on;
        for (const m of [...portal, ...doorPortal]) { m.stencilFunc = on ? THREE.AlwaysStencilFunc : THREE.EqualStencilFunc; m.needsUpdate = true; }
        surface.visible = !on;
    }

    return {
        group,
        /** what a click on the well hits */
        pickables: [rim, rim2, hit],
        /** the doors' click targets (each `userData.room`), and where each door's label goes */
        doorPicks,
        anchors,
        /** where the floor's plaque goes: on the circle, toward the camera */
        plaqueAt: at.clone().add(new THREE.Vector3(0, FLOOR_Y + 1, 38)),
        /** the point to look at when descended, in world space */
        depths: at.clone().add(new THREE.Vector3(0, FLOOR_Y + 22, 0)),
        setRooms,
        spark,
        setDescended,
        get descended() { return descended; },
        frame(dt, time) {
            edge.rotation.z += dt * 0.05; fc1.rotation.z -= dt * 0.03; fc2.rotation.z += dt * 0.05;
            for (const t of torches) {
                const flick = 0.85 + 0.15 * Math.sin(time * 9 + t.phase) * Math.sin(time * 5.3 + t.phase * 2);
                const h = 0.25 + 0.75 * (t.heat ?? 0);
                t.flame.scale.set(0.7 + h * 0.5, (0.6 + h * 0.8) * flick, 0.7 + h * 0.5);
                t.halo.scale.setScalar((0.6 + h * 1.1) * flick);
                t.haloMat.opacity = (0.2 + h * 0.65) * flick;
            }
            for (let i = sparks.length - 1; i >= 0; i--) {
                const sp = sparks[i]; sp.t += dt / 2.2;
                sp.s.position.y = -SHAFT + 6 + sp.t * (SHAFT + 50);
                sp.s.position.x = Math.sin(sp.t * 9) * 3;
                sp.m.opacity = Math.max(0, 1 - Math.max(0, sp.t - 0.6) / 0.4);
                if (sp.t >= 1) { group.remove(sp.s); sp.m.dispose(); owned.splice(owned.indexOf(sp.m), 1); sparks.splice(i, 1); }
            }
        },
        dispose() { doorOwned.forEach((x) => x.dispose()); owned.forEach((x) => x.dispose()); },
    };
}
