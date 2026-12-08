// Action roadmaps (the Anvil): one dependency graph of actions per adventure.
// Pure functions shared by the Anvil panel, the quest log and the store. The server
// keeps the same rules (backend/services/roadmap.py).
//
// Script format (one statement per line, Mermaid-like):
//     # comment                      (also //)
//     A1[Buy tickets] --> A2[Book hotel] --> A3[Pack]
//     A1 --> A4[Ask Sam]             (a bare id reuses the title given elsewhere)
//     A5[Something on its own]*4     (*1–*5: difficulty; none means 3)
//     subgraph A6[Move house]*5      (A6 broken down: its members until `end`; one level only)
//       A6a[Book van]*2 --> A6b[Pack]
//     end

import { MAIN_ROUTE, PHASE_STAGES } from '../lifecycle.js';

/** @type {Roadmap} */
export const EMPTY_ROADMAP = { actions: [], edges: [], done: [] };

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const TOKEN_RE = /^([A-Za-z0-9_-]{1,40})(?:\[([^\]]*)\])?(?:\*([1-5]))?$/;
export const MAX_TITLE = 200;

/**
 * Difficulty 1–5: how much it takes, shown as the size and kind of its vessel. Unrated is 3,
 * the still every quest was before difficulty existed.
 */
export const DEFAULT_DIFFICULTY = 3;
export const DIFFICULTIES = /** @type {const} */ ([
    { level: 1, vessel: 'Vial', hint: 'Trivial: a few minutes' },
    { level: 2, vessel: 'Flask', hint: 'Easy' },
    { level: 3, vessel: 'Still', hint: 'Moderate' },
    { level: 4, vessel: 'Retort-vat', hint: 'Hard: a real effort' },
    { level: 5, vessel: 'Aludel', hint: 'A boss: daunting, worth breaking down' },
]);
/** @param {{ difficulty?: number }} action @returns {number} */
export const difficultyOf = (action) => (Number.isInteger(action.difficulty) && /** @type {number} */ (action.difficulty) >= 1 && /** @type {number} */ (action.difficulty) <= 5
    ? /** @type {number} */ (action.difficulty) : DEFAULT_DIFFICULTY);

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
 * Decomposed actions (groups): a member names its parent in `group`; a parent with members is a
 * group, done exactly when all its members are. One level only.
 * @param {Roadmap} roadmap
 * @returns {{ memberOf: Map<string, string>, members: Map<string, string[]> }}
 */
export function groupsOf(roadmap) {
    /** @type {Map<string, string>} */
    const memberOf = new Map();
    /** @type {Map<string, string[]>} */
    const members = new Map();
    const ids = new Set(roadmap.actions.map((a) => a.id));
    for (const a of roadmap.actions) {
        if (!a.group || !ids.has(a.group) || a.group === a.id) continue;
        memberOf.set(a.id, a.group);
        if (!members.has(a.group)) members.set(a.group, []);
        /** @type {string[]} */ (members.get(a.group)).push(a.id);
    }
    return { memberOf, members };
}

/** The lowest difficulty a group can have: 4, and above every member. */
export const MIN_GROUP_DIFFICULTY = 4;

/**
 * What's wrong with a roadmap's groups, or null. The rules (backend/services/roadmap.py keeps
 * the same): a member's group exists and isn't itself a member (one level); a group is
 * difficulty 4 or 5 and each member is easier than it; a link touching a member stays inside
 * its group (link the group instead).
 * @param {Roadmap} roadmap @returns {string | null}
 */
export function checkGroups(roadmap) {
    const byId = new Map(roadmap.actions.map((a) => [a.id, a]));
    for (const a of roadmap.actions) {
        if (!a.group) continue;
        const g = byId.get(a.group);
        if (a.group === a.id) return `${a.id} can't be inside itself`;
        if (!g) return `${a.id} is in ${a.group}, which doesn't exist`;
        if (g.group) return `${g.id} is inside ${g.group}: groups go one level deep`;
    }
    const { memberOf, members } = groupsOf(roadmap);
    for (const [gid, ms] of members) {
        const g = /** @type {Roadmap['actions'][number]} */ (byId.get(gid));
        if (difficultyOf(g) < MIN_GROUP_DIFFICULTY) return `${gid} needs difficulty 4 or 5 to be broken down`;
        for (const m of ms) {
            if (difficultyOf(/** @type {Roadmap['actions'][number]} */ (byId.get(m))) >= difficultyOf(g)) return `${m} must be easier than ${gid} (below ${difficultyOf(g)})`;
        }
    }
    for (const [a, b] of roadmap.edges) {
        const ga = memberOf.get(a), gb = memberOf.get(b);
        if ((ga || gb) && ga !== gb) return `${a} --> ${b}: a link to a member stays inside its group (link ${ga ?? gb} instead)`;
    }
    return null;
}

/**
 * Keep "done" true to the graph: nothing done behind an unfinished prerequisite (a member's
 * include its group's), and a group done exactly when every member is.
 * @param {Roadmap} roadmap @returns {Roadmap}
 */
function cascade(roadmap) {
    const { memberOf, members } = groupsOf(roadmap);
    /** @type {Map<string, string[]>} */
    const parents = new Map(roadmap.actions.map((a) => [a.id, []]));
    for (const [a, b] of roadmap.edges) parents.get(b)?.push(a);
    const done = new Set(roadmap.done.filter((id) => parents.has(id)));
    const clear = (/** @type {string} */ id) => (parents.get(id) ?? []).every((p) => done.has(p));
    const ready = (/** @type {string} */ id) => clear(id) && (!memberOf.has(id) || clear(/** @type {string} */ (memberOf.get(id))));
    let changed = true;
    while (changed) {
        changed = false;
        for (const id of [...done]) {
            const ms = members.get(id);
            if (!ready(id) || (ms && !ms.every((m) => done.has(m)))) { done.delete(id); changed = true; }
        }
        for (const [g, ms] of members) {
            if (!done.has(g) && ms.every((m) => done.has(m)) && ready(g)) { done.add(g); changed = true; }
        }
    }
    const out = roadmap.actions.map((a) => a.id).filter((id) => done.has(id));
    return out.length === roadmap.done.length && out.every((id) => roadmap.done.includes(id)) ? roadmap : { ...roadmap, done: out };
}

/**
 * @typedef {'done' | 'ready' | 'locked'} ActionState
 * @typedef {{ id: string, title: string, notes: string, skills: string[], parents: string[], children: string[],
 *             state: ActionState, standby: boolean, difficulty: number, layer: number, row: number, slot: number,
 *             group: string | null, members: string[], progress: number, chains?: number, chainsBroken?: number }} ActionInfo
 *   group: the decomposed action it belongs to; members: its own (a group); progress: its members' done share,
 *   by difficulty; chains / chainsBroken: a group's chains (one per member) and how many are snapped
 * @typedef {{ id: string, l0: number, l1: number, lo: number, hi: number }} Arena  an open group's floor: steps and slots it spans
 * @typedef {{ actions: ActionInfo[], byId: Map<string, ActionInfo>, visible: ActionInfo[], links: [string, string][],
 *             layers: string[][], depth: [number, number], routes: Map<string, number[]>, slots: Map<string, number>, arenas: Arena[],
 *             total: number, doneCount: number, bottlenecks: ActionInfo[], complete: boolean }} RoadmapAnalysis
 *   visible: what the Anvil shows (an open group's members in its place); links: between those (a link to an open
 *   group fans out to its first members, one from it to its last); total, doneCount: quests, not groups
 * @typedef {{ previous?: Map<string, number> | null, open?: Set<string> | null }} AnalyzeOptions
 */

const SWEEPS = 16;      // ordering passes (each down then up), keeping the order with fewest crossings
const NUDGES = 12;      // alignment passes
const GAP = 1;          // between two quests in a step (in slots)
const THIN = 0.55;      // where a passing pipe is involved
const CHAIN_GAP = 1;    // between two separate chains
const ARENA_PAD = 0.75; // an open group's floor reaches this far past its members (slots)

/**
 * Positions for items in a fixed order that want to sit at `want`, each at least `gaps[i]` after
 * the one before (gaps[0] unused): pushed apart as evenly up and down as the order allows.
 * @param {number[]} want @param {number[]} gaps @returns {number[]}
 */
function spread(want, gaps) {
    const n = want.length;
    const fwd = [...want], back = [...want];
    for (let i = 1; i < n; i++) fwd[i] = Math.max(want[i], fwd[i - 1] + gaps[i]);
    for (let i = n - 2; i >= 0; i--) back[i] = Math.min(want[i], back[i + 1] - gaps[i + 1]);
    const mix = want.map((_, i) => (fwd[i] + back[i]) / 2);
    for (let i = 1; i < n; i++) mix[i] = Math.max(mix[i], mix[i - 1] + gaps[i]);
    return mix;
}

/**
 * Like spread, for a step whose quests mostly hold their old slots: make room by pushing
 * whichever way disturbs the fewest of them (`kept`: the ones that held a slot before).
 * @param {number[]} want @param {number[]} gaps @param {boolean[]} kept @returns {number[]}
 */
function makeRoom(want, gaps, kept) {
    const n = want.length;
    const down = [...want], up = [...want];
    for (let i = 1; i < n; i++) down[i] = Math.max(want[i], down[i - 1] + gaps[i]);
    for (let i = n - 2; i >= 0; i--) up[i] = Math.min(want[i], up[i + 1] - gaps[i + 1]);
    const cost = (/** @type {number[]} */ pos) => pos.reduce((t, p, i) => t + (kept[i] && Math.abs(p - want[i]) > 0.25 ? 1 : 0) + Math.abs(p - want[i]) * 1e-3, 0);
    return [down, up, spread(want, gaps)].reduce((best, pos) => (cost(pos) < cost(best) ? pos : best));
}

/**
 * Lay the graph out (a layered, Sugiyama-style layout) and write each shown action's `layer` (its
 * step, left to right, from 0), `row` (its order in the step) and `slot` (where it sits across the
 * step, in quest widths). Built to move as little as possible between edits:
 *  1. steps: longest path from the starts; then every quest that feeds another moves right to
 *     just before the first quest it feeds, so it doesn't wait far to the left on a long pipe
 *  2. each separate chain (connected component) is laid out on its own, so an edit in one
 *     never moves another
 *  3. a link that skips steps gets a waypoint in each step it passes, ordered like a quest
 *  4. order: seeded from where each quest was last time (`previous`; a new quest: its
 *     neighbours' places); passes that put each quest at its neighbours' average place are kept
 *     only if they remove crossings
 *  5. place: a quest that was laid out before wants its old slot, a new one its neighbours';
 *     then they're pushed apart to keep the gaps. Without history (the first time, or Tidy):
 *     each quest pulled toward its neighbours, centred
 *  6. chains: ones with history keep their places (pushed apart only if they now overlap); new
 *     ones go below. Nothing is re-centred.
 * Anything left in a cycle stays in step 0 (the editors refuse cycles).
 * An open group's members (`bandOf`) stay together in each step, and nothing else stands in
 * the band of slots they span: it's their arena.
 * @param {ActionInfo[]} shown @param {[string, string][]} links between shown actions
 * @param {Map<string, number> | null} previous id -> slot, from the last layout
 * @param {Map<string, string>} [bandOf] shown member -> its open group
 * @returns {{ layers: string[][], depth: [number, number], routes: Map<string, number[]>, slots: Map<string, number>, arenas: Arena[] }}
 */
function tidy(shown, links, previous, bandOf = new Map()) {
    const byId = new Map(shown.map((a) => [a.id, a]));
    const get = (/** @type {string} */ id) => /** @type {ActionInfo} */ (byId.get(id));
    /** @type {Map<string, string[]>} */
    const down = new Map(shown.map((a) => [a.id, []]));
    /** @type {Map<string, string[]>} */
    const up = new Map(shown.map((a) => [a.id, []]));
    for (const [a, b] of links) { down.get(a)?.push(b); up.get(b)?.push(a); }
    const kids = (/** @type {string} */ id) => /** @type {string[]} */ (down.get(id));
    const prev = previous ?? new Map();

    // 1. steps
    /** @type {Map<string, number>} */
    const inDegree = new Map(shown.map((a) => [a.id, /** @type {string[]} */ (up.get(a.id)).length]));
    const queue = shown.filter((a) => !inDegree.get(a.id)).map((a) => a.id);
    /** @type {string[]} */
    const topo = [];
    for (const a of shown) a.layer = 0;
    while (queue.length) {
        const node = get(/** @type {string} */ (queue.shift()));
        topo.push(node.id);
        for (const childId of kids(node.id)) {
            const child = get(childId);
            child.layer = Math.max(child.layer, node.layer + 1);
            const left = /** @type {number} */ (inDegree.get(childId)) - 1;
            inDegree.set(childId, left);
            if (left === 0) queue.push(childId);
        }
    }
    for (let i = topo.length - 1; i >= 0; i--) { // latest first, so a chain slides together
        const a = get(topo[i]);
        if (kids(a.id).length) a.layer = Math.min(...kids(a.id).map((c) => get(c).layer)) - 1; // never left of where it was
    }

    // 2. chains: union-find over the links, each chain in order of its first action
    /** @type {Map<string, string>} */
    const root = new Map(shown.map((a) => [a.id, a.id]));
    const find = (/** @type {string} */ id) => {
        let r = id;
        while (root.get(r) !== r) r = /** @type {string} */ (root.get(r));
        root.set(id, r);
        return r;
    };
    for (const [a, b] of links) root.set(find(a), find(b));
    /** @type {Map<string, ActionInfo[]>} */
    const chains = new Map();
    for (const a of shown) {
        const r = find(a.id);
        if (!chains.has(r)) chains.set(r, []);
        /** @type {ActionInfo[]} */ (chains.get(r)).push(a);
    }

    /** @typedef {{ id: string, layer: number, real: boolean, up: string[], down: string[], pos: number, slot: number, seed: number | undefined, band?: string, from?: string, to?: string }} LayoutNode */
    /** @type {Map<string, LayoutNode>} */
    const g = new Map();
    const node = (/** @type {string} */ id) => /** @type {LayoutNode} */ (g.get(id));
    const gap = (/** @type {string} */ a, /** @type {string} */ b) => (node(a).real && node(b).real ? GAP : THIN);
    const wayId = (/** @type {string} */ a, /** @type {string} */ c, /** @type {number} */ l) => `\u0000${a}>${c}@${l}`;

    /** @type {{ ids: string[], lo: number, hi: number, anchored: boolean, shift: number }[]} */
    const placed = [];
    for (const members of chains.values()) {
        // 3. waypoints: the graph this chain is laid out on (real quests plus one per skipped step)
        /** @type {string[]} */
        const ids = [];
        for (const a of members) {
            g.set(a.id, { id: a.id, layer: a.layer, real: true, up: [], down: [], pos: 0, slot: 0, seed: prev.get(a.id), band: bandOf.get(a.id) });
            ids.push(a.id);
        }
        for (const a of members) {
            for (const c of kids(a.id)) {
                let from = a.id;
                for (let l = a.layer + 1; l < get(c).layer; l++) {
                    const id = wayId(a.id, c, l);
                    const band = bandOf.get(c) ?? bandOf.get(a.id); // a pipe into or out of an open group runs across its arena
                    g.set(id, { id, layer: l, real: false, up: [], down: [], pos: 0, slot: 0, seed: undefined, band, from: a.id, to: c });
                    ids.push(id);
                    node(from).down.push(id);
                    node(id).up.push(from);
                    from = id;
                }
                node(from).down.push(c);
                node(c).up.push(from);
            }
        }
        const anchored = members.some((a) => prev.has(a.id));
        // a new quest starts at its laid-out neighbours' places; a waypoint between its link's ends
        const realSeed = (/** @type {string} */ id) => {
            const ns = [...(up.get(id) ?? []), ...(down.get(id) ?? [])].map((n) => prev.get(n)).filter((v) => v !== undefined);
            return ns.length ? ns.reduce((t, v) => t + /** @type {number} */ (v), 0) / ns.length : undefined;
        };
        for (const a of members) if (node(a.id).seed === undefined) node(a.id).seed = realSeed(a.id);
        for (const id of ids) {
            const n = node(id);
            if (n.real) continue;
            const s = node(/** @type {string} */ (n.from)), t = node(/** @type {string} */ (n.to));
            if (s.seed !== undefined && t.seed !== undefined) n.seed = s.seed + ((t.seed - s.seed) * (n.layer - s.layer)) / (t.layer - s.layer);
            else n.seed = s.seed ?? t.seed;
        }

        /** @type {string[][]} */
        let order = [];
        for (const id of ids) (order[node(id).layer] ??= []).push(id);
        order = Array.from({ length: order.length }, (_, i) => order[i] ?? []);
        const insertion = new Map(ids.map((id, i) => [id, i]));
        for (const layer of order) {
            layer.sort((a, b) => (node(a).seed ?? Infinity) - (node(b).seed ?? Infinity)
                || /** @type {number} */ (insertion.get(a)) - /** @type {number} */ (insertion.get(b)));
        }
        const index = (/** @type {string[][]} */ o) => o.forEach((layer) => layer.forEach((id, i) => { node(id).pos = i; }));

        // 4. order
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
        // an open group's members stand together in each step (at their average place)
        for (const layer of order) {
            const at = new Map(layer.map((id, i) => [id, i]));
            /** @type {Map<string, number[]>} */
            const spots = new Map();
            for (const id of layer) {
                const b = node(id).band;
                if (b) { if (!spots.has(b)) spots.set(b, []); /** @type {number[]} */ (spots.get(b)).push(/** @type {number} */ (at.get(id))); }
            }
            if (!spots.size) continue;
            const key = (/** @type {string} */ id) => {
                const b = node(id).band, list = b ? spots.get(b) : null;
                return list ? list.reduce((t, v) => t + v, 0) / list.length : /** @type {number} */ (at.get(id));
            };
            layer.sort((a, b) => key(a) - key(b) || (node(a).band ?? '').localeCompare(node(b).band ?? '') || /** @type {number} */ (at.get(a)) - /** @type {number} */ (at.get(b)));
        }
        index(order);

        // 5. place
        const gapsOf = (/** @type {string[]} */ layer) => layer.map((id, i) => (i ? gap(layer[i - 1], id) : 0));
        const neighbourMean = (/** @type {string} */ id, /** @type {('up' | 'down')[]} */ sides) => {
            const ns = sides.flatMap((side) => node(id)[side]);
            return ns.length ? ns.reduce((t, n) => t + node(n).slot, 0) / ns.length : node(id).slot;
        };
        if (anchored) {
            // old quests hold their slots; new ones (and waypoints) find a place between their neighbours
            for (const id of ids) node(id).slot = node(id).seed ?? 0;
            const keeps = (/** @type {string} */ id) => node(id).real && prev.has(id);
            for (let pass = 0; pass < 4; pass++) {
                for (const layer of order) {
                    const want = layer.map((id) => (keeps(id) ? /** @type {number} */ (prev.get(id)) : neighbourMean(id, ['up', 'down'])));
                    makeRoom(want, gapsOf(layer), layer.map(keeps)).forEach((s, i) => { node(layer[i]).slot = s; });
                }
            }
        } else {
            for (const layer of order) {
                let at = 0;
                layer.forEach((id, i) => { if (i) at += gap(layer[i - 1], id); node(id).slot = at; });
                const mid = at / 2;
                for (const id of layer) node(id).slot -= mid;
            }
            const settle = (/** @type {string[]} */ layer, /** @type {('up' | 'down')[]} */ sides) => {
                spread(layer.map((id) => neighbourMean(id, sides)), gapsOf(layer)).forEach((s, i) => { node(layer[i]).slot = s; });
            };
            for (let pass = 0; pass < NUDGES; pass++) {
                for (let l = 1; l < order.length; l++) settle(order[l], ['up']);
                for (let l = order.length - 2; l >= 0; l--) settle(order[l], ['down']);
            }
            for (const layer of order) settle(layer, ['up', 'down']);
            const all = ids.map((id) => node(id).slot);
            const mid = (Math.min(...all) + Math.max(...all)) / 2;
            for (const id of ids) node(id).slot -= mid;
        }
        // nothing else stands in an open group's band: push the rest of each step it spans out
        for (const b of new Set(ids.map((id) => node(id).band).filter(Boolean))) {
            const inBand = ids.filter((id) => node(id).band === b);
            const lo = Math.min(...inBand.map((id) => node(id).slot)) - ARENA_PAD, hi = Math.max(...inBand.map((id) => node(id).slot)) + ARENA_PAD;
            const l0 = Math.min(...inBand.map((id) => node(id).layer)), l1 = Math.max(...inBand.map((id) => node(id).layer));
            for (let l = l0; l <= l1; l++) {
                const layer = order[l] ?? [];
                const first = layer.findIndex((id) => node(id).band === b);
                let last = -1;
                layer.forEach((id, i) => { if (node(id).band === b) last = i; });
                const mid = (lo + hi) / 2;
                const above = first >= 0 ? first - 1 : layer.reduce((at, id, i) => (node(id).slot < mid ? i : at), -1);
                const below = first >= 0 ? last + 1 : above + 1;
                let limit = lo - GAP / 2;
                for (let i = above; i >= 0; i--) {
                    const n = node(layer[i]);
                    n.slot = Math.min(n.slot, limit);
                    if (i) limit = n.slot - gap(layer[i - 1], layer[i]);
                }
                limit = hi + GAP / 2;
                for (let i = below; i < layer.length; i++) {
                    const n = node(layer[i]);
                    n.slot = Math.max(n.slot, limit);
                    if (i + 1 < layer.length) limit = n.slot + gap(layer[i], layer[i + 1]);
                }
            }
        }
        // open groups' floors never overlap one another (or anything else): a floor is one block
        // (its members move together), and whatever overlaps it, a floor or a node, goes down past it
        const bandIds = [...new Set(ids.map((id) => node(id).band).filter(Boolean))];
        if (bandIds.length) {
            const membersOf = new Map(bandIds.map((b) => [b, ids.filter((id) => node(id).band === b)]));
            for (let pass = 0; pass < 400; pass++) { // one fix a pass
                const rects = bandIds.map((b) => {
                    const ms = /** @type {string[]} */ (membersOf.get(b));
                    return { b, lo: Math.min(...ms.map((id) => node(id).slot)) - ARENA_PAD, hi: Math.max(...ms.map((id) => node(id).slot)) + ARENA_PAD,
                        l0: Math.min(...ms.map((id) => node(id).layer)), l1: Math.max(...ms.map((id) => node(id).layer)) };
                });
                let moved = false;
                for (let l = 0; l < order.length && !moved; l++) {
                    /** @type {{ lo: number, hi: number, band: string | null, id: string | null }[]} */
                    const items = rects.filter((r) => r.l0 <= l && l <= r.l1).map((r) => ({ lo: r.lo, hi: r.hi, band: r.b, id: null }));
                    for (const id of order[l] ?? []) if (!node(id).band) items.push({ lo: node(id).slot, hi: node(id).slot, band: null, id });
                    items.sort((x, y) => x.lo - y.lo || x.hi - y.hi);
                    for (let i = 1; i < items.length && !moved; i++) {
                        const p = items[i - 1], q = items[i];
                        const need = p.id && q.id ? gap(p.id, q.id) : GAP / 2;
                        const short = p.hi + need - q.lo;
                        if (short <= 1e-6) continue;
                        if (q.band) for (const id of /** @type {string[]} */ (membersOf.get(q.band))) node(id).slot += short;
                        else node(/** @type {string} */ (q.id)).slot += short;
                        moved = true; // floors changed: measure again
                    }
                }
                if (!moved) break;
            }
            for (const layer of order) layer.sort((x, y) => node(x).slot - node(y).slot);
        }
        for (const layer of order) layer.forEach((id, row) => { if (node(id).real) get(id).row = layer.filter((x, i) => i < row && node(x).real).length; });
        const pad = (/** @type {string} */ id) => (node(id).band ? ARENA_PAD : 0); // a chain reaches as far as its floors
        placed.push({ ids, lo: Math.min(...ids.map((id) => node(id).slot - pad(id))), hi: Math.max(...ids.map((id) => node(id).slot + pad(id))), anchored, shift: 0 });
    }

    // 6. chains: the laid-out ones keep their places unless they now overlap; new ones go below
    const old = placed.filter((c) => c.anchored).sort((a, b) => a.lo + a.hi - (b.lo + b.hi));
    const fresh = placed.filter((c) => !c.anchored);
    if (old.length) {
        const centres = spread(old.map((c) => (c.lo + c.hi) / 2), old.map((c, i) => (i ? (old[i - 1].hi - old[i - 1].lo + c.hi - c.lo) / 2 + CHAIN_GAP : 0)));
        old.forEach((c, i) => { c.shift = centres[i] - (c.lo + c.hi) / 2; });
    }
    let bottom = old.length ? Math.max(...old.map((c) => c.hi + c.shift)) + CHAIN_GAP : 0;
    for (const c of fresh) {
        c.shift = bottom - c.lo;
        bottom += c.hi - c.lo + CHAIN_GAP;
    }
    if (!old.length && fresh.length) { // nothing laid out before: centre the stack
        const mid = (bottom - CHAIN_GAP) / 2;
        for (const c of fresh) c.shift -= mid;
    }
    for (const c of placed) for (const id of c.ids) node(id).slot += c.shift;

    // write back
    /** @type {string[][]} */
    const layers = [];
    for (const a of shown) (layers[a.layer] ??= []).push(a.id);
    for (let i = 0; i < layers.length; i++) layers[i] = (layers[i] ?? []).sort((a, b) => node(a).slot - node(b).slot);
    /** @type {Map<string, number>} */
    const slots = new Map();
    for (const a of shown) { a.slot = node(a.id).slot; slots.set(a.id, a.slot); }
    /** @type {Map<string, number[]>} */
    const routes = new Map();
    for (const a of shown) {
        for (const c of kids(a.id)) {
            const way = [];
            for (let l = a.layer + 1; l < get(c).layer; l++) way.push(node(wayId(a.id, c, l)).slot);
            routes.set(`${a.id}>${c}`, way);
        }
    }
    /** @type {Map<string, ActionInfo[]>} */
    const banded = new Map();
    for (const a of shown) {
        const b = bandOf.get(a.id);
        if (b) { if (!banded.has(b)) banded.set(b, []); /** @type {ActionInfo[]} */ (banded.get(b)).push(a); }
    }
    /** @type {Arena[]} */
    const arenas = [...banded].map(([id, ms]) => ({
        id, l0: Math.min(...ms.map((m) => m.layer)), l1: Math.max(...ms.map((m) => m.layer)),
        lo: Math.min(...ms.map((m) => m.slot)) - ARENA_PAD, hi: Math.max(...ms.map((m) => m.slot)) + ARENA_PAD,
    }));
    const real = shown.map((a) => a.slot);
    return { layers, depth: shown.length ? [Math.min(...real), Math.max(...real)] : [0, 0], routes, slots, arenas };
}

/**
 * The unfinished quests a quest waits on ('up': all the way back) or holds up ('down': all the
 * way forward), not counting itself: along the links as shown (through open groups' members).
 * @param {RoadmapAnalysis} analysis @param {string} id @param {'up' | 'down'} way @returns {string[]}
 */
export function trace(analysis, id, way) {
    /** @type {Map<string, string[]>} */
    const step = new Map();
    for (const [a, b] of analysis.links) {
        const [from, to] = way === 'up' ? [b, a] : [a, b];
        if (!step.has(from)) step.set(from, []);
        /** @type {string[]} */ (step.get(from)).push(to);
    }
    const seen = new Set([id]), stack = [id], out = [];
    while (stack.length) {
        for (const next of step.get(/** @type {string} */ (stack.pop())) ?? []) {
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
 * (incomplete quests whose prerequisites are all done) and whether it's complete.
 * `previous`: the slots of the last layout (the Anvil keeps them), so an edit moves little.
 * `open`: the groups shown opened up (their members in their place).
 * A member waits on its group's prerequisites as well as its own; a group is ready when its
 * members can start, done when they all are, and is never itself a quest.
 * @param {Roadmap | null | undefined} input @param {AnalyzeOptions} [options] @returns {RoadmapAnalysis}
 */
export function analyze(input, { previous = null, open = null } = {}) {
    const roadmap = orEmpty(input);
    const done = new Set(roadmap.done);
    const { memberOf, members } = groupsOf(roadmap);
    /** @type {Map<string, ActionInfo>} */
    const byId = new Map();
    for (const a of roadmap.actions) {
        byId.set(a.id, { id: a.id, title: a.title, notes: a.notes ?? '', skills: a.skills ?? [], parents: [], children: [], state: 'locked', standby: !!a.standby,
            difficulty: difficultyOf(a), layer: 0, row: 0, slot: 0, group: memberOf.get(a.id) ?? null, members: members.get(a.id) ?? [], progress: 0 });
    }
    for (const [a, b] of roadmap.edges) {
        const src = byId.get(a), tgt = byId.get(b);
        if (!src || !tgt) continue;
        src.children.push(b);
        tgt.parents.push(a);
    }
    const actions = [...byId.values()];
    const clear = (/** @type {ActionInfo} */ info) => info.parents.every((p) => done.has(p));
    for (const info of actions) {
        const group = info.group ? byId.get(info.group) : null;
        info.state = done.has(info.id) ? 'done' : clear(info) && (!group || clear(group)) ? 'ready' : 'locked';
        info.standby &&= info.state === 'ready' && !info.members.length; // only a ready quest can be standing by
    }
    for (const info of actions) {
        if (!info.members.length) continue;
        const ms = info.members.map((m) => /** @type {ActionInfo} */ (byId.get(m)));
        const weight = ms.reduce((t, m) => t + m.difficulty, 0);
        info.progress = weight ? ms.filter((m) => m.state === 'done').reduce((t, m) => t + m.difficulty, 0) / weight : 0;
        info.chains = ms.length;
        info.chainsBroken = ms.filter((m) => m.state === 'done').length;
    }

    // what the Anvil shows: an open group's members stand in for it
    const opened = (/** @type {string} */ id) => members.has(id) && !!open?.has(id);
    const visible = actions.filter((a) => (a.group ? opened(a.group) : !opened(a.id)));
    const entries = (/** @type {string} */ g) => /** @type {string[]} */ (members.get(g)).filter((m) => !/** @type {ActionInfo} */ (byId.get(m)).parents.length);
    const exits = (/** @type {string} */ g) => /** @type {string[]} */ (members.get(g)).filter((m) => !/** @type {ActionInfo} */ (byId.get(m)).children.length);
    /** @type {[string, string][]} */
    const links = [];
    const seen = new Set();
    for (const [a, b] of roadmap.edges) {
        if (!byId.has(a) || !byId.has(b)) continue;
        const inside = memberOf.has(a);
        if (inside && !opened(/** @type {string} */ (memberOf.get(a)))) continue; // inside a closed group
        for (const x of !inside && opened(a) ? exits(a) : [a]) {
            for (const y of !inside && opened(b) ? entries(b) : [b]) {
                const key = `${x}>${y}`;
                if (!seen.has(key)) { seen.add(key); links.push([x, y]); }
            }
        }
    }
    /** @type {Map<string, string>} */
    const bandOf = new Map(visible.filter((a) => a.group).map((a) => [a.id, /** @type {string} */ (a.group)]));
    // history for what just opened or closed: members start where their group stood, a group where its members did
    const prev = new Map(previous ?? []);
    if (previous) {
        for (const [g, ms] of members) {
            if (opened(g) && prev.has(g)) ms.forEach((m, i) => { if (!prev.has(m)) prev.set(m, /** @type {number} */ (prev.get(g)) + i * 1e-3); });
            const known = ms.filter((m) => prev.has(m));
            if (!opened(g) && !prev.has(g) && known.length) prev.set(g, known.reduce((t, m) => t + /** @type {number} */ (prev.get(m)), 0) / known.length);
        }
    }

    const { layers, depth, routes, slots, arenas } = tidy(visible, links, previous ? prev : null, bandOf);
    const quests = actions.filter((a) => !a.members.length);
    const doneCount = quests.filter((a) => a.state === 'done').length;
    return {
        actions, byId, visible, links, layers, depth, routes, slots, arenas,
        total: quests.length,
        doneCount,
        bottlenecks: quests.filter((a) => a.state === 'ready'),
        complete: quests.length > 0 && doneCount === quests.length,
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
 * Locked actions are left alone, and so are groups (done when their members are).
 * @param {Roadmap} roadmap @param {string} id @returns {Roadmap}
 */
export function toggleDone(roadmap, id) {
    const info = analyze(roadmap).byId.get(id);
    if (!info || info.state === 'locked' || info.members.length) return roadmap;
    if (info.state === 'done') return cascade({ ...roadmap, done: roadmap.done.filter((d) => d !== id) });
    return cascade({ ...setStandby(roadmap, id, false), done: [...roadmap.done, id] }); // done: no longer standing by
}

/**
 * Add an action, after `parentId` when given. After a member, it joins the same group (as
 * easy as can be: difficulty 1).
 * @param {Roadmap} roadmap @param {string} title @param {string | null} [parentId]
 * @returns {{ roadmap: Roadmap, id: string }}
 */
export function addAction(roadmap, title, parentId = null) {
    const id = nextActionId(roadmap);
    const group = parentId ? roadmap.actions.find((a) => a.id === parentId)?.group : undefined;
    const next = cascade({
        ...roadmap,
        actions: [...roadmap.actions, { id, title: cleanTitle(title) || id, ...(group ? { group, difficulty: 1 } : {}) }],
        edges: parentId ? [...roadmap.edges, /** @type {[string, string]} */ ([parentId, id])] : roadmap.edges,
    });
    return { roadmap: next, id };
}

/**
 * Whether an action can be broken down: difficulty 4 or 5, not done, not itself a member.
 * @param {Roadmap} roadmap @param {string} id
 */
export function canDecompose(roadmap, id) {
    const a = roadmap.actions.find((x) => x.id === id);
    return !!a && !a.group && difficultyOf(a) >= MIN_GROUP_DIFFICULTY && !roadmap.done.includes(id);
}

/**
 * Add a member to a group, or break an action down by giving it its first (difficulty 1, no
 * links: it starts as soon as the group can). Breaking down ends standing by.
 * @param {Roadmap} roadmap @param {string} groupId @param {string} title
 * @returns {{ roadmap: Roadmap, id: string } | { roadmap: null, id: null }}
 */
export function addMember(roadmap, groupId, title) {
    const g = roadmap.actions.find((a) => a.id === groupId);
    const isGroup = roadmap.actions.some((a) => a.group === groupId);
    if (!g || g.group || (!isGroup && !canDecompose(roadmap, groupId))) return { roadmap: null, id: null };
    const id = nextActionId(roadmap);
    const next = cascade({
        ...setStandby(roadmap, groupId, false),
        actions: [...setStandby(roadmap, groupId, false).actions, { id, title: cleanTitle(title) || id, group: groupId, difficulty: 1 }],
    });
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
 * due). Set by hand; the quest still blocks the ones after it until it's completed. A group
 * can't: its members stand by.
 * @param {Roadmap} roadmap @param {string} id @param {boolean} on @returns {Roadmap}
 */
export function setStandby(roadmap, id, on) {
    if (on && roadmap.actions.some((a) => a.group === id)) return roadmap;
    return {
        ...roadmap,
        actions: roadmap.actions.map((a) => {
            if (a.id !== id) return a;
            const { standby: _old, ...rest } = a;
            return on ? { ...rest, standby: true } : rest;
        }),
    };
}

/**
 * The difficulties an action may take: a group stays 4–5 and above its members; a member
 * stays below its group.
 * @param {Roadmap} roadmap @param {string} id @returns {[number, number]}
 */
export function difficultyRange(roadmap, id) {
    const a = roadmap.actions.find((x) => x.id === id);
    if (!a) return [1, 5];
    if (a.group) {
        const g = roadmap.actions.find((x) => x.id === a.group);
        return [1, g ? difficultyOf(g) - 1 : 5];
    }
    const ms = roadmap.actions.filter((x) => x.group === id);
    return ms.length ? [Math.max(MIN_GROUP_DIFFICULTY, ...ms.map((m) => difficultyOf(m) + 1)), 5] : [1, 5];
}

/** Set an action's difficulty (1–5; 3, the default, isn't stored), within difficultyRange. @param {Roadmap} roadmap @param {string} id @param {number} level @returns {Roadmap} */
export function setDifficulty(roadmap, id, level) {
    const [lo, hi] = difficultyRange(roadmap, id);
    if (!Number.isInteger(level) || level < lo || level > hi) return roadmap;
    return {
        ...roadmap,
        actions: roadmap.actions.map((a) => {
            if (a.id !== id) return a;
            const { difficulty: _old, ...rest } = a;
            return level === DEFAULT_DIFFICULTY ? rest : { ...rest, difficulty: level };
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

/**
 * Remove an action and its links; a group goes with its members. The last member gone, its
 * group is a plain quest again.
 * @param {Roadmap} roadmap @param {string} id @returns {Roadmap}
 */
export function removeAction(roadmap, id) {
    const gone = new Set([id, ...roadmap.actions.filter((a) => a.group === id).map((a) => a.id)]);
    return cascade({
        actions: roadmap.actions.filter((a) => !gone.has(a.id)),
        edges: roadmap.edges.filter(([a, b]) => !gone.has(a) && !gone.has(b)),
        done: roadmap.done.filter((d) => !gone.has(d)),
    });
}

/**
 * Link `from` --> `to`, or unlink if they're already linked. Refuses a link that
 * would make a cycle. A member linked to anything outside its group links its group instead.
 * @param {Roadmap} roadmap @param {string} from @param {string} to
 * @returns {{ roadmap: Roadmap, error: string | null }}
 */
export function toggleLink(roadmap, from, to) {
    const { memberOf } = groupsOf(roadmap);
    if (memberOf.get(from) !== memberOf.get(to)) {
        from = memberOf.get(from) ?? from;
        to = memberOf.get(to) ?? to;
    }
    if (from === to) return { roadmap, error: memberOf.size ? 'A member already belongs to its group: no link needed' : null };
    const has = roadmap.edges.some(([a, b]) => a === from && b === to);
    if (has) return { roadmap: cascade({ ...roadmap, edges: roadmap.edges.filter(([a, b]) => !(a === from && b === to)) }), error: null };
    /** @type {[string, string][]} */
    const edges = [...roadmap.edges, [from, to]];
    const cycle = findCycle(roadmap.actions.map((a) => a.id), edges);
    if (cycle) return { roadmap, error: `That would loop: ${cycle.join(' → ')}` };
    return { roadmap: cascade({ ...roadmap, edges }), error: null };
}

// --- script ---

/**
 * The roadmap as script text: each link on its own line, titles on first mention, each group's
 * members in a subgraph block after the rest.
 * @param {Roadmap | null | undefined} input
 */
export function toScript(input) {
    const roadmap = orEmpty(input);
    const { memberOf, members } = groupsOf(roadmap);
    const titles = new Map(roadmap.actions.map((a) => [a.id, a.title]));
    const levels = new Map(roadmap.actions.map((a) => [a.id, difficultyOf(a)]));
    const named = new Set();
    const token = (/** @type {string} */ id) => {
        if (named.has(id)) return id;
        named.add(id);
        const level = levels.get(id) ?? DEFAULT_DIFFICULTY;
        return `${id}[${titles.get(id) ?? id}]${level === DEFAULT_DIFFICULTY ? '' : `*${level}`}`;
    };
    /** @param {string} id @param {string} pad @param {string[]} lines */
    const statements = (id, pad, lines) => {
        const out = roadmap.edges.filter(([a]) => a === id);
        const linked = out.length || roadmap.edges.some(([, b]) => b === id);
        if (!linked && !(members.has(id) && !pad)) lines.push(pad + token(id)); // a lone group is named by its block
        for (const [a, b] of out) lines.push(`${pad}${token(a)} --> ${token(b)}`);
    };
    /** @type {string[]} */
    const lines = [];
    for (const action of roadmap.actions) if (!memberOf.has(action.id)) statements(action.id, '', lines);
    for (const [g, ms] of members) {
        lines.push(`subgraph ${token(g)}`);
        for (const m of ms) statements(m, '  ', lines);
        lines.push('end');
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
    /** @type {Map<string, number>} */
    const levels = new Map();
    /** @type {Map<string, string>} */
    const groupOf = new Map();
    /** @type {[string, string][]} */
    const edges = [];
    /** @type {string | null} */
    let block = null;
    const lines = text.split('\n');
    /** @param {string} part @param {number} n @returns {string | { error: string }} */
    const read = (part, n) => {
        const m = part.match(TOKEN_RE);
        if (!m) return { error: `Line ${n + 1}: "${part.slice(0, 40)}" — write an id, optionally with a [title] and a *difficulty (1–5), e.g. A1[Buy tickets]*2` };
        const [, id, title, level] = m;
        if (level !== undefined) {
            if (levels.has(id) && levels.get(id) !== Number(level)) return { error: `Line ${n + 1}: ${id} is given two difficulties` };
            levels.set(id, Number(level));
        }
        if (title !== undefined && cleanTitle(title)) titles.set(id, cleanTitle(title));
        else if (!titles.has(id)) titles.set(id, '');
        return id;
    };
    for (let n = 0; n < lines.length; n++) {
        const line = lines[n].trim();
        if (!line || line.startsWith('#') || line.startsWith('//')) continue;
        if (/^subgraph\s/.test(line)) {
            if (block) return { roadmap: null, error: `Line ${n + 1}: ${block} is still open (end it first): groups go one level deep` };
            const id = read(line.replace(/^subgraph\s+/, '').trim(), n);
            if (typeof id !== 'string') return { roadmap: null, error: id.error };
            if (groupOf.has(id)) return { roadmap: null, error: `Line ${n + 1}: ${id} is a member of ${groupOf.get(id)}: groups go one level deep` };
            block = id;
            continue;
        }
        if (line === 'end') {
            if (!block) return { roadmap: null, error: `Line ${n + 1}: end without a subgraph` };
            block = null;
            continue;
        }
        /** @type {string[]} */
        const ids = [];
        for (const part of line.split('-->').map((p) => p.trim())) {
            const id = read(part, n);
            if (typeof id !== 'string') return { roadmap: null, error: id.error };
            if (block) {
                if (id === block) return { roadmap: null, error: `Line ${n + 1}: ${id} can't be inside itself` };
                if (groupOf.has(id) && groupOf.get(id) !== block) return { roadmap: null, error: `Line ${n + 1}: ${id} is already in ${groupOf.get(id)}` };
                groupOf.set(id, block);
            }
            ids.push(id);
        }
        for (let i = 0; i < ids.length - 1; i++) {
            if (ids[i] === ids[i + 1]) return { roadmap: null, error: `Line ${n + 1}: ${ids[i]} can't depend on itself` };
            if (!edges.some(([a, b]) => a === ids[i] && b === ids[i + 1])) edges.push([ids[i], ids[i + 1]]);
        }
    }
    if (block) return { roadmap: null, error: `subgraph ${block} needs an end` };
    // keep the previous order (so stills don't jump around); new actions go last
    const order = new Map((previous?.actions ?? []).map((a, i) => [a.id, i]));
    const before = new Map((previous?.actions ?? []).map((a) => [a.id, a])); // notes and skills aren't in the script: kept by id
    const actions = [...titles]
        .map(([id, title]) => {
            const { difficulty: _old, group: _was, ...kept } = before.get(id) ?? { id };
            const level = levels.get(id) ?? DEFAULT_DIFFICULTY;
            const group = groupOf.get(id);
            return { ...kept, id, title: title || id, ...(level === DEFAULT_DIFFICULTY ? {} : { difficulty: level }), ...(group ? { group } : {}) };
        })
        .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
    if (actions.length > 200) return { roadmap: null, error: 'At most 200 quests' };
    const cycle = findCycle(actions.map((a) => a.id), edges);
    if (cycle) return { roadmap: null, error: `Cycle: ${cycle.join(' --> ')}` };
    const keep = new Set(previous?.done ?? []);
    const roadmap = { actions, edges, done: actions.map((a) => a.id).filter((id) => keep.has(id)) };
    const wrong = checkGroups(roadmap);
    if (wrong) return { roadmap: null, error: wrong };
    for (const a of actions) if (actions.some((x) => x.group === a.id)) delete /** @type {{ standby?: boolean }} */ (a).standby; // a group never stands by (its members do)
    return { roadmap: cascade(roadmap), error: null };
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
