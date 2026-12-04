// Action roadmaps (the Anvil): one dependency graph of actions per adventure.
// Pure functions shared by the Anvil panel, the quest log and the store. The server
// keeps the same rules (backend/services/roadmap.py).
//
// Script format (one statement per line, Mermaid-like):
//     # comment                      (also //)
//     A1[Buy tickets] --> A2[Book hotel] --> A3[Pack]
//     A1 --> A4[Ask Sam]             (a bare id reuses the title given elsewhere)
//     A5[Something on its own]

import { MAIN_ROUTE, PHASE_STAGES } from '../lifecycle.js';

/** @type {Roadmap} */
export const EMPTY_ROADMAP = { actions: [], edges: [], done: [] };

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const TOKEN_RE = /^([A-Za-z0-9_-]{1,40})(?:\[([^\]]*)\])?$/;
export const MAX_TITLE = 200;

/** Titles can't hold square brackets (they delimit titles in the script). @param {string} title */
export function cleanTitle(title) {
    return title.replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
}

/** @param {Roadmap | null | undefined} roadmap @returns {Roadmap} */
export function orEmpty(roadmap) {
    return roadmap && Array.isArray(roadmap.actions) ? roadmap : EMPTY_ROADMAP;
}

/**
 * A cycle as a list of ids (first repeated at the end), or null.
 * @param {string[]} ids @param {[string, string][]} edges @returns {string[] | null}
 */
export function findCycle(ids, edges) {
    /** @type {Map<string, string[]>} */
    const children = new Map(ids.map((id) => [id, []]));
    for (const [a, b] of edges) children.get(a)?.push(b);
    /** @type {Map<string, number>} */
    const state = new Map(); // 1 = on the current path, 2 = finished
    /** @type {string[]} */
    const path = [];
    /** @param {string} node @returns {string[] | null} */
    const visit = (node) => {
        state.set(node, 1);
        path.push(node);
        for (const child of children.get(node) ?? []) {
            if (state.get(child) === 1) return [...path.slice(path.indexOf(child)), child];
            if (!state.has(child)) {
                const found = visit(child);
                if (found) return found;
            }
        }
        path.pop();
        state.set(node, 2);
        return null;
    };
    for (const id of ids) {
        if (!state.has(id)) {
            const found = visit(id);
            if (found) return found;
        }
    }
    return null;
}

/**
 * Drop "done" from any action behind an unfinished prerequisite.
 * @param {Roadmap} roadmap @returns {Roadmap}
 */
function cascade(roadmap) {
    const done = new Set(roadmap.done);
    let changed = true;
    while (changed) {
        changed = false;
        for (const [a, b] of roadmap.edges) {
            if (done.has(b) && !done.has(a)) { done.delete(b); changed = true; }
        }
    }
    return done.size === roadmap.done.length ? roadmap : { ...roadmap, done: roadmap.done.filter((id) => done.has(id)) };
}

/**
 * @typedef {'done' | 'ready' | 'locked'} ActionState
 * @typedef {{ id: string, title: string, notes: string, skills: string[], parents: string[], children: string[],
 *             state: ActionState, standby: boolean, layer: number, row: number, slot: number }} ActionInfo
 * @typedef {{ actions: ActionInfo[], byId: Map<string, ActionInfo>, layers: string[][], depth: [number, number],
 *             routes: Map<string, number[]>, total: number, doneCount: number, bottlenecks: ActionInfo[], complete: boolean }} RoadmapAnalysis
 */

const SWEEPS = 16;      // ordering passes (each down then up), keeping the order with fewest crossings
const NUDGES = 12;      // alignment passes
const GAP = 1;          // between two quests in a step (in slots)
const THIN = 0.55;      // where a passing pipe is involved

/**
 * Lay the graph out tidily (a layered, Sugiyama-style layout) and write each action's `layer`
 * (its step, left to right), `row` (its order in the step) and `slot` (where it sits across the
 * step, in quest widths: fractional, centred on 0).
 *  1. steps: longest path from the starts; then every quest that feeds another moves right to
 *     just before the first quest it feeds, so it doesn't wait far to the left on a long pipe
 *  2. a link that skips steps gets a waypoint in each step it passes, so it is ordered (and
 *     given room) like a quest
 *  3. order: alternate passes put each quest at the average place of its neighbours in the step
 *     before (going right) or after (going left); keep the order with the fewest crossings
 *  4. place: each quest pulled toward its neighbours, never closer to the next than GAP
 * Anything left in a cycle stays in step 0 (the editors refuse cycles).
 * @param {ActionInfo[]} actions @param {Map<string, ActionInfo>} byId
 * Also returns each link's route: the slots of its waypoints, one per step it passes.
 * @returns {{ layers: string[][], depth: [number, number], routes: Map<string, number[]> }}
 */
function tidy(actions, byId) {
    const get = (/** @type {string} */ id) => /** @type {ActionInfo} */ (byId.get(id));
    // 1. steps
    /** @type {Map<string, number>} */
    const inDegree = new Map(actions.map((a) => [a.id, a.parents.length]));
    const queue = actions.filter((a) => a.parents.length === 0).map((a) => a.id);
    /** @type {string[]} */
    const topo = [];
    for (const a of actions) a.layer = 0;
    while (queue.length) {
        const node = get(/** @type {string} */ (queue.shift()));
        topo.push(node.id);
        for (const childId of node.children) {
            const child = get(childId);
            child.layer = Math.max(child.layer, node.layer + 1);
            const left = /** @type {number} */ (inDegree.get(childId)) - 1;
            inDegree.set(childId, left);
            if (left === 0) queue.push(childId);
        }
    }
    for (let i = topo.length - 1; i >= 0; i--) { // latest first, so a chain slides together
        const a = get(topo[i]);
        if (a.children.length) a.layer = Math.min(...a.children.map((c) => get(c).layer)) - 1; // never left of where it was
    }

    // 2. waypoints: the graph the layout works on (real quests plus one waypoint per skipped step)
    /** @type {Map<string, { id: string, layer: number, real: boolean, up: string[], down: string[], pos: number, slot: number }>} */
    const g = new Map(actions.map((a) => [a.id, { id: a.id, layer: a.layer, real: true, up: /** @type {string[]} */ ([]), down: /** @type {string[]} */ ([]), pos: 0, slot: 0 }]));
    const node = (/** @type {string} */ id) => /** @type {NonNullable<ReturnType<typeof g.get>>} */ (g.get(id));
    for (const a of actions) {
        for (const c of a.children) {
            let from = a.id;
            for (let l = a.layer + 1; l < get(c).layer; l++) {
                const id = `\u0000${a.id}>${c}@${l}`;
                g.set(id, { id, layer: l, real: false, up: [], down: [], pos: 0, slot: 0 });
                node(from).down.push(id);
                node(id).up.push(from);
                from = id;
            }
            node(from).down.push(c);
            node(c).up.push(from);
        }
    }
    /** @type {string[][]} */
    let order = [];
    for (const n of g.values()) (order[n.layer] ??= []).push(n.id);
    order = Array.from({ length: order.length }, (_, i) => order[i] ?? []);
    const index = (/** @type {string[][]} */ o) => o.forEach((layer) => layer.forEach((id, i) => { node(id).pos = i; }));

    // 3. order
    /** Crossings between each step and the next. @param {string[][]} o */
    const crossings = (o) => {
        index(o);
        let n = 0;
        for (let l = 0; l + 1 < o.length; l++) {
            /** @type {[number, number][]} */
            const edges = o[l].flatMap((id) => node(id).down.map((d) => /** @type {[number, number]} */ ([node(id).pos, node(d).pos])));
            for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
                if ((edges[i][0] - edges[j][0]) * (edges[i][1] - edges[j][1]) < 0) n++;
            }
        }
        return n;
    };
    /** Sort one step by its neighbours' average place; a quest with none keeps its place. */
    const sortBy = (/** @type {string[]} */ layer, /** @type {'up' | 'down'} */ side) => {
        const score = new Map(layer.map((id) => {
            const ns = node(id)[side];
            return [id, ns.length ? ns.reduce((t, n) => t + node(n).pos, 0) / ns.length : node(id).pos];
        }));
        layer.sort((a, b) => /** @type {number} */ (score.get(a)) - /** @type {number} */ (score.get(b)) || node(a).pos - node(b).pos);
        layer.forEach((id, i) => { node(id).pos = i; });
    };
    let best = order.map((l) => [...l]), fewest = crossings(order);
    for (let sweep = 0; sweep < SWEEPS && fewest > 0; sweep++) {
        index(order);
        for (let l = 1; l < order.length; l++) sortBy(order[l], 'up');
        for (let l = order.length - 2; l >= 0; l--) sortBy(order[l], 'down');
        const n = crossings(order);
        if (n < fewest) { fewest = n; best = order.map((x) => [...x]); }
    }
    order = best;
    index(order);

    // 4. place
    const gap = (/** @type {string} */ a, /** @type {string} */ b) => (node(a).real && node(b).real ? GAP : THIN);
    for (const layer of order) {
        let at = 0;
        layer.forEach((id, i) => { if (i) at += gap(layer[i - 1], id); node(id).slot = at; });
        const mid = at / 2;
        for (const id of layer) node(id).slot -= mid;
    }
    /** Pull a step toward its neighbours' slots, keeping its order and gaps. */
    const settle = (/** @type {string[]} */ layer, /** @type {('up' | 'down')[]} */ sides) => {
        const want = layer.map((id) => {
            const ns = sides.flatMap((side) => node(id)[side]);
            return ns.length ? ns.reduce((t, n) => t + node(n).slot, 0) / ns.length : node(id).slot;
        });
        const fwd = [...want], back = [...want];
        for (let i = 1; i < layer.length; i++) fwd[i] = Math.max(want[i], fwd[i - 1] + gap(layer[i - 1], layer[i]));
        for (let i = layer.length - 2; i >= 0; i--) back[i] = Math.min(want[i], back[i + 1] - gap(layer[i], layer[i + 1]));
        const mix = want.map((_, i) => (fwd[i] + back[i]) / 2);
        for (let i = 1; i < layer.length; i++) mix[i] = Math.max(mix[i], mix[i - 1] + gap(layer[i - 1], layer[i]));
        layer.forEach((id, i) => { node(id).slot = mix[i]; });
    };
    for (let pass = 0; pass < NUDGES; pass++) {
        for (let l = 1; l < order.length; l++) settle(order[l], ['up']);
        for (let l = order.length - 2; l >= 0; l--) settle(order[l], ['down']);
    }
    for (const layer of order) settle(layer, ['up', 'down']);

    // write back, centred
    const real = actions.map((a) => node(a.id).slot);
    const lo = actions.length ? Math.min(...real) : 0, hi = actions.length ? Math.max(...real) : 0, mid = (lo + hi) / 2;
    const layers = order.map((layer) => layer.filter((id) => node(id).real));
    layers.forEach((layer) => layer.forEach((id, row) => { const a = get(id); a.row = row; a.slot = node(id).slot - mid; }));
    /** @type {Map<string, number[]>} */
    const routes = new Map();
    for (const a of actions) {
        for (const c of a.children) {
            const way = [];
            for (let l = a.layer + 1; l < get(c).layer; l++) way.push(node(`\u0000${a.id}>${c}@${l}`).slot - mid);
            routes.set(`${a.id}>${c}`, way);
        }
    }
    return { layers, depth: actions.length ? [lo - mid, hi - mid] : [0, 0], routes };
}

/**
 * The unfinished quests a quest waits on ('up': all the way back) or holds up ('down': all the
 * way forward), not counting itself.
 * @param {RoadmapAnalysis} analysis @param {string} id @param {'up' | 'down'} way @returns {string[]}
 */
export function trace(analysis, id, way) {
    const seen = new Set([id]), stack = [id], out = [];
    while (stack.length) {
        const info = analysis.byId.get(/** @type {string} */ (stack.pop()));
        for (const next of (way === 'up' ? info?.parents : info?.children) ?? []) {
            if (seen.has(next)) continue;
            seen.add(next);
            stack.push(next);
            if (analysis.byId.get(next)?.state !== 'done') out.push(next);
        }
    }
    return out;
}

/**
 * Everything the views need: each action's state and grid position, the bottlenecks
 * (incomplete actions whose prerequisites are all done) and whether it's complete.
 * @param {Roadmap | null | undefined} input @returns {RoadmapAnalysis}
 */
export function analyze(input) {
    const roadmap = orEmpty(input);
    const done = new Set(roadmap.done);
    /** @type {Map<string, ActionInfo>} */
    const byId = new Map();
    for (const a of roadmap.actions) {
        byId.set(a.id, { id: a.id, title: a.title, notes: a.notes ?? '', skills: a.skills ?? [], parents: [], children: [], state: 'locked', standby: !!a.standby, layer: 0, row: 0, slot: 0 });
    }
    for (const [a, b] of roadmap.edges) {
        const src = byId.get(a), tgt = byId.get(b);
        if (!src || !tgt) continue;
        src.children.push(b);
        tgt.parents.push(a);
    }
    const actions = [...byId.values()];
    for (const info of actions) {
        info.state = done.has(info.id) ? 'done' : info.parents.every((p) => done.has(p)) ? 'ready' : 'locked';
        info.standby &&= info.state === 'ready'; // only a ready quest can be standing by
    }

    const { layers, depth, routes } = tidy(actions, byId);
    const doneCount = actions.filter((a) => a.state === 'done').length;
    return {
        actions, byId, layers, depth, routes,
        total: actions.length,
        doneCount,
        bottlenecks: actions.filter((a) => a.state === 'ready'),
        complete: actions.length > 0 && doneCount === actions.length,
    };
}

// --- edits (each returns a new roadmap) ---

/** @param {Roadmap} roadmap */
export function nextActionId(roadmap) {
    const used = new Set(roadmap.actions.map((a) => a.id));
    let n = roadmap.actions.length + 1;
    while (used.has(`A${n}`)) n++;
    return `A${n}`;
}

/**
 * Complete a ready action, or undo a done one (which re-locks everything after it).
 * Locked actions are left alone.
 * @param {Roadmap} roadmap @param {string} id @returns {Roadmap}
 */
export function toggleDone(roadmap, id) {
    const info = analyze(roadmap).byId.get(id);
    if (!info || info.state === 'locked') return roadmap;
    if (info.state === 'done') return cascade({ ...roadmap, done: roadmap.done.filter((d) => d !== id) });
    return cascade({ ...setStandby(roadmap, id, false), done: [...roadmap.done, id] }); // done: no longer standing by
}

/**
 * Add an action, after `parentId` when given.
 * @param {Roadmap} roadmap @param {string} title @param {string | null} [parentId]
 * @returns {{ roadmap: Roadmap, id: string }}
 */
export function addAction(roadmap, title, parentId = null) {
    const id = nextActionId(roadmap);
    const next = {
        ...roadmap,
        actions: [...roadmap.actions, { id, title: cleanTitle(title) || id }],
        edges: parentId ? [...roadmap.edges, /** @type {[string, string]} */ ([parentId, id])] : roadmap.edges,
    };
    return { roadmap: next, id };
}

/** @param {Roadmap} roadmap @param {string} id @param {string} title @returns {Roadmap} */
export function renameAction(roadmap, id, title) {
    const clean = cleanTitle(title) || id;
    return { ...roadmap, actions: roadmap.actions.map((a) => (a.id === id ? { ...a, title: clean } : a)) };
}

/** Set (or with '', clear) an action's notes. @param {Roadmap} roadmap @param {string} id @param {string} notes */
export function setNotes(roadmap, id, notes) {
    const clean = notes.trim().slice(0, 2000);
    return {
        ...roadmap,
        actions: roadmap.actions.map((a) => {
            if (a.id !== id) return a;
            const { notes: _old, ...rest } = a;
            return clean ? { ...rest, notes: clean } : rest;
        }),
    };
}

/**
 * Stand by (or stop): you've done your part and only waiting is left (an order placed, a reply
 * due). Set by hand; the quest still blocks the ones after it until it's completed.
 * @param {Roadmap} roadmap @param {string} id @param {boolean} on @returns {Roadmap}
 */
export function setStandby(roadmap, id, on) {
    return {
        ...roadmap,
        actions: roadmap.actions.map((a) => {
            if (a.id !== id) return a;
            const { standby: _old, ...rest } = a;
            return on ? { ...rest, standby: true } : rest;
        }),
    };
}

/** Set the skills an action practices. @param {Roadmap} roadmap @param {string} id @param {string[]} skills @returns {Roadmap} */
export function setSkills(roadmap, id, skills) {
    return {
        ...roadmap,
        actions: roadmap.actions.map((a) => {
            if (a.id !== id) return a;
            const { skills: _old, ...rest } = a;
            return skills.length ? { ...rest, skills: skills.slice(0, 10) } : rest;
        }),
    };
}

/** Remove an action and its links. @param {Roadmap} roadmap @param {string} id @returns {Roadmap} */
export function removeAction(roadmap, id) {
    return cascade({
        actions: roadmap.actions.filter((a) => a.id !== id),
        edges: roadmap.edges.filter(([a, b]) => a !== id && b !== id),
        done: roadmap.done.filter((d) => d !== id),
    });
}

/**
 * Link `from` --> `to`, or unlink if they're already linked. Refuses a link that
 * would make a cycle.
 * @param {Roadmap} roadmap @param {string} from @param {string} to
 * @returns {{ roadmap: Roadmap, error: string | null }}
 */
export function toggleLink(roadmap, from, to) {
    if (from === to) return { roadmap, error: null };
    const has = roadmap.edges.some(([a, b]) => a === from && b === to);
    if (has) return { roadmap: { ...roadmap, edges: roadmap.edges.filter(([a, b]) => !(a === from && b === to)) }, error: null };
    /** @type {[string, string][]} */
    const edges = [...roadmap.edges, [from, to]];
    const cycle = findCycle(roadmap.actions.map((a) => a.id), edges);
    if (cycle) return { roadmap, error: `That would loop: ${cycle.join(' → ')}` };
    return { roadmap: cascade({ ...roadmap, edges }), error: null };
}

// --- script ---

/**
 * The roadmap as script text: each link on its own line, titles on first mention.
 * @param {Roadmap | null | undefined} input
 */
export function toScript(input) {
    const roadmap = orEmpty(input);
    const titles = new Map(roadmap.actions.map((a) => [a.id, a.title]));
    const named = new Set();
    const token = (/** @type {string} */ id) => {
        if (named.has(id)) return id;
        named.add(id);
        return `${id}[${titles.get(id) ?? id}]`;
    };
    /** @type {string[]} */
    const lines = [];
    for (const action of roadmap.actions) {
        const out = roadmap.edges.filter(([a]) => a === action.id);
        const linked = out.length || roadmap.edges.some(([, b]) => b === action.id);
        if (!linked) lines.push(token(action.id));
        for (const [a, b] of out) lines.push(`${token(a)} --> ${token(b)}`);
    }
    return lines.join('\n');
}

/**
 * Parse script text. Actions that keep their id keep their done mark from `previous`.
 * @param {string} text @param {Roadmap | null} [previous]
 * @returns {{ roadmap: Roadmap, error: null } | { roadmap: null, error: string }}
 */
export function parseScript(text, previous = null) {
    /** @type {Map<string, string>} */
    const titles = new Map();
    /** @type {[string, string][]} */
    const edges = [];
    const lines = text.split('\n');
    for (let n = 0; n < lines.length; n++) {
        const line = lines[n].trim();
        if (!line || line.startsWith('#') || line.startsWith('//')) continue;
        const parts = line.split('-->').map((p) => p.trim());
        /** @type {string[]} */
        const ids = [];
        for (const part of parts) {
            const m = part.match(TOKEN_RE);
            if (!m) {
                return { roadmap: null, error: `Line ${n + 1}: "${part.slice(0, 40)}" — write an id, optionally with a [title], e.g. A1[Buy tickets]` };
            }
            const [, id, title] = m;
            if (title !== undefined && cleanTitle(title)) titles.set(id, cleanTitle(title));
            else if (!titles.has(id)) titles.set(id, '');
            ids.push(id);
        }
        for (let i = 0; i < ids.length - 1; i++) {
            if (ids[i] === ids[i + 1]) return { roadmap: null, error: `Line ${n + 1}: ${ids[i]} can't depend on itself` };
            if (!edges.some(([a, b]) => a === ids[i] && b === ids[i + 1])) edges.push([ids[i], ids[i + 1]]);
        }
    }
    // keep the previous order (so stills don't jump around); new actions go last
    const order = new Map((previous?.actions ?? []).map((a, i) => [a.id, i]));
    const before = new Map((previous?.actions ?? []).map((a) => [a.id, a])); // notes and skills aren't in the script: kept by id
    const actions = [...titles]
        .map(([id, title]) => ({ ...before.get(id), id, title: title || id }))
        .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
    if (actions.length > 200) return { roadmap: null, error: 'At most 200 quests' };
    const cycle = findCycle(actions.map((a) => a.id), edges);
    if (cycle) return { roadmap: null, error: `Cycle: ${cycle.join(' --> ')}` };
    const keep = new Set(previous?.done ?? []);
    return { roadmap: cascade({ actions, edges, done: actions.map((a) => a.id).filter((id) => keep.has(id)) }), error: null };
}

/** @param {string} id */
export function isValidId(id) {
    return ID_RE.test(id);
}

// --- lifecycle ---

/**
 * The colours of a roadmap's actions, from its adventure's matter (the user's rule):
 * armature (still distilling actions): everything yellow; alloy (building): incomplete
 * actions orange, complete ones red; animus, artifact, relic (and the rest): every action
 * in that matter's colour. The server moves the phase as actions are completed
 * (backend/services/roadmap.py), so the colours follow.
 * @param {Phase} phase @returns {{ todo: string, done: string }}
 */
export function roadmapColors(phase) {
    if (phase === 'constructing') return { todo: PHASE_STAGES.constructing.color, done: PHASE_STAGES.consuming.color };
    if (phase === 'consuming' || phase === 'completed') return { todo: PHASE_STAGES[phase].color, done: PHASE_STAGES[phase].color };
    if (phase === 'decommissioned' || phase === 'killed') return { todo: PHASE_STAGES[phase].light, done: PHASE_STAGES[phase].light };
    return { todo: PHASE_STAGES.decomposing.color, done: PHASE_STAGES.decomposing.color };
}

/**
 * The phase a completed roadmap promotes its adventure to (next on the main route),
 * or null when there is none (already in the Treasury, killed, archived).
 * @param {Phase} phase @returns {Phase | null}
 */
export function promotionTarget(phase) {
    const i = MAIN_ROUTE.indexOf(phase);
    return i >= 0 && i < MAIN_ROUTE.length - 1 ? MAIN_ROUTE[i + 1] : null;
}
