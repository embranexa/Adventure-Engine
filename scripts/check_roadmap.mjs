// Check the roadmap rules (frontend/js/lib/roadmap.js), no server needed:
//
//     node --experimental-default-type=module scripts/check_roadmap.mjs
//
// Groups (decompose): the cascade, states, counts, visible graph, links redirected, script
// round trips and refusals. Stability: an edit moves few quests when the last layout is passed.

import { fileURLToPath } from 'node:url';

const fe = fileURLToPath(new URL('../frontend/js/', import.meta.url));
const R = await import(`${fe}lib/roadmap.js`);

let failures = 0;
const check = (ok, msg) => { if (!ok) { failures++; console.log(`FAIL ${msg}`); } };
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);
const eq = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

// A1 --> G (a boss, broken into M1 --> M2, and M3) --> A2
const base = {
    actions: [
        { id: 'A1', title: 'Start' }, { id: 'G', title: 'Boss', difficulty: 5 }, { id: 'A2', title: 'After' },
        { id: 'M1', title: 'One', group: 'G', difficulty: 1 }, { id: 'M2', title: 'Two', group: 'G', difficulty: 2 },
        { id: 'M3', title: 'Three', group: 'G', difficulty: 1 },
    ],
    edges: [['A1', 'G'], ['G', 'A2'], ['M1', 'M2']],
    done: [],
};
check(R.checkGroups(base) === null, `valid roadmap refused: ${R.checkGroups(base)}`);
let a = R.analyze(base);
check(a.byId.get('M1').state === 'locked', 'a member waits on its group\'s prerequisites');
check(a.total === 5 && a.bottlenecks.map((q) => q.id).join() === 'A1', `quests exclude groups: ${a.total} ${a.bottlenecks.map((q) => q.id)}`);
check(R.toggleDone(base, 'G') === base, 'a group can\'t be completed by hand');
let r = R.toggleDone(base, 'A1');
a = R.analyze(r);
check(eq(a.bottlenecks.map((q) => q.id).sort(), ['M1', 'M3']), `members start once the group can: ${a.bottlenecks.map((q) => q.id)}`);
check(a.byId.get('G').state === 'ready', 'group ready');
for (const id of ['M1', 'M3', 'M2']) r = R.toggleDone(r, id);
a = R.analyze(r);
check(r.done.includes('G') && a.byId.get('A2').state === 'ready', `group done when all members are: ${r.done}`);
check(a.byId.get('G').progress === 1 && a.byId.get('G').chainsBroken === 3, 'progress and chains');
r = R.toggleDone(r, 'A1');
check(eq(r.done, []), `undoing the start undoes everything after, members and group: ${r.done}`);

// visible graph: closed shows G; open fans links out to entries (M1, M3) and from exits (M2, M3)
a = R.analyze(base);
check(eq(a.visible.map((x) => x.id), ['A1', 'G', 'A2']), `closed: ${a.visible.map((x) => x.id)}`);
a = R.analyze(base, { open: new Set(['G']) });
check(eq(a.visible.map((x) => x.id).sort(), ['A1', 'A2', 'M1', 'M2', 'M3']), `open: ${a.visible.map((x) => x.id)}`);
check(eq(a.links.map((l) => l.join('>')).sort(), ['A1>M1', 'A1>M3', 'M1>M2', 'M2>A2', 'M3>A2']), `open links: ${a.links.map((l) => l.join('>'))}`);
check(a.arenas.length === 1 && a.arenas[0].id === 'G', 'an open group has an arena');
// nothing else inside the arena's band in the steps it spans
const arena = a.arenas[0];
for (const x of a.visible) if (!x.group && x.layer >= arena.l0 && x.layer <= arena.l1) check(x.slot < arena.lo || x.slot > arena.hi, `${x.id} stands in the arena`);
check(eq(R.trace(a, 'A1', 'down').sort(), ['A2', 'M1', 'M2', 'M3']), `trace through members: ${R.trace(a, 'A1', 'down')}`);

// rules
check(R.checkGroups({ ...base, edges: [...base.edges, ['M1', 'A2']] })?.includes('stays inside'), 'a member linked outside is refused');
check(R.checkGroups({ ...base, actions: base.actions.map((x) => (x.id === 'G' ? { ...x, difficulty: 3 } : x)) })?.includes('4 or 5'), 'group below 4 refused');
check(R.checkGroups({ ...base, actions: base.actions.map((x) => (x.id === 'M2' ? { ...x, difficulty: 5 } : x)) })?.includes('easier'), 'member as hard as its group refused');
check(R.checkGroups({ ...base, actions: [...base.actions, { id: 'X', title: 'x', group: 'M1' }] })?.includes('one level'), 'nesting refused');
const linked = R.toggleLink(base, 'M2', 'A2'); // redirected to G --> A2, which exists: unlink
check(!linked.roadmap.edges.some(([x, y]) => x === 'G' && y === 'A2'), 'a member linked outside links its group');
check(eq(R.difficultyRange(base, 'G'), [4, 5]) && eq(R.difficultyRange(base, 'M1'), [1, 4]), 'difficulty ranges');
check(R.setDifficulty(base, 'G', 3) === base, 'setDifficulty keeps a group at 4+');
check(R.canDecompose(base, 'A1') === false && R.canDecompose({ ...base, actions: [...base.actions, { id: 'B', title: 'b', difficulty: 4 }] }, 'B'), 'canDecompose');
const dec = R.addMember({ ...base, actions: [...base.actions, { id: 'B', title: 'b', difficulty: 4, standby: true }] }, 'B', 'first');
check(dec.roadmap && dec.roadmap.actions.find((x) => x.id === dec.id)?.group === 'B' && !dec.roadmap.actions.find((x) => x.id === 'B').standby, 'decompose adds a member, ends standing by');
const after = R.addAction(base, 'next', 'M1');
check(after.roadmap.actions.find((x) => x.id === after.id).group === 'G', '+ Next after a member joins its group');
const gone = R.removeAction(base, 'G');
check(gone.actions.length === 2 && !gone.edges.length, 'a group goes with its members');

// script round trip
const text = R.toScript(base);
const back = R.parseScript(text, base);
check(back.roadmap && eq(back.roadmap.actions, base.actions) && eq(back.roadmap.edges.slice().sort(), base.edges.slice().sort()), `script round trip:\n${text}\n${back.error ?? ''}`);
check(R.parseScript('subgraph G[x]*5\n  subgraph H\nend').error?.includes('one level'), 'nested subgraph refused');
check(R.parseScript('subgraph G[x]*5\n  M[y]\n').error?.includes('end'), 'missing end refused');
check(R.parseScript('subgraph G[x]*3\n  M[y]*1\nend').error?.includes('4 or 5'), 'script group below 4 refused');
check(R.parseScript('A[a]*2 --> B[b]*5').roadmap?.actions.map((x) => x.difficulty ?? 3).join() === '2,5', 'difficulty in script');

// stability: the slots of untouched quests barely move on an edit
const big = { actions: Array.from({ length: 14 }, (_, i) => ({ id: `Q${i}`, title: `q${i}` })), edges: [], done: [] };
for (let i = 1; i < 14; i++) big.edges.push([`Q${Math.floor((i - 1) / 2)}`, `Q${i}`]);
const first = R.analyze(big);
const edited = R.addAction(big, 'new', 'Q3').roadmap;
const second = R.analyze(edited, { previous: first.slots });
const moved = [...first.slots].filter(([id, s]) => Math.abs(second.slots.get(id) - s) > 0.3).length;
check(moved <= 3, `adding one quest moved ${moved} of 14`);

// open groups' floors overlap neither one another nor other quests (side by side and in sequence)
const halls = { actions: [{ id: 'S', title: 'Start' }], edges: [], done: [] };
for (const g of ['G1', 'G2', 'G3', 'G4']) {
    halls.actions.push({ id: g, title: g, difficulty: 5 });
    for (let i = 0; i < 3; i++) halls.actions.push({ id: `${g}m${i}`, title: `${g} ${i}`, group: g, difficulty: 1 });
    halls.edges.push([`${g}m0`, `${g}m1`]);
}
halls.edges.push(['S', 'G1'], ['S', 'G2'], ['S', 'G3'], ['G1', 'G4'], ['S', 'G4']);
for (let i = 0; i < 4; i++) halls.actions.push({ id: `X${i}`, title: `x${i}` }), halls.edges.push(['S', `X${i}`]);
const allOpen = new Set(['G1', 'G2', 'G3', 'G4']);
for (const [name, h] of [['fresh', R.analyze(halls, { open: allOpen })], ['from a layout', R.analyze(halls, { open: allOpen, previous: R.analyze(halls).slots })]]) {
    const shares = (p, q) => p.l0 <= q.l1 && q.l0 <= p.l1;
    for (const p of h.arenas) for (const q of h.arenas) {
        if (p.id < q.id && shares(p, q)) check(p.hi <= q.lo || q.hi <= p.lo, `${name}: floors of ${p.id} and ${q.id} overlap`);
    }
    for (const p of h.arenas) for (const n of h.visible) {
        if (n.group === p.id || n.layer < p.l0 || n.layer > p.l1) continue;
        check(n.slot <= p.lo || n.slot >= p.hi, `${name}: ${n.id} stands on ${p.id}'s floor`);
    }
}

console.log(failures ? `${failures} failure(s)` : 'all roadmap checks pass');
process.exit(failures ? 1 : 0);
