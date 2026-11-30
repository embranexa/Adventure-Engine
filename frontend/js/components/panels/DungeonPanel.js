import { useMemo, useState } from 'react';
import { html } from '../../html.js';
import { useWorkspaceStore } from '../../store.js';
import { SKILL_BRANCHES } from '../../lifecycle.js';
import { entityColor } from '../../lib/lens.js';
import { BOUND, DEPTHS, FAVOR_WINDOW_DAYS, HEALTH, fresh, roomsOf, runFavor, runXp, runsOf, streakOf, xpOf } from '../../lib/dungeon.js';
import { EntityPicker } from '../EntityPicker.js';
import { Field } from './AdventureEditor.js';

// The Dungeon: a room per deity (and Health), each with repeatable drills. A ladder drill's run is
// an encounter that ends at a depth and can be advanced later; a tally drill's is just done.
// Runs earn experience (a running score) and feed the room's deity for FAVOR_WINDOW_DAYS.

const DAY = 86_400_000;
const WEEKS = 16, HEAT_WEEKS = 26;
const TALLY_COLOR = '#7f9cc0';
const SKILL = /** @type {EntityType[]} */ (['skill']);
const PLAYER = /** @type {EntityType[]} */ (['player']);

/** Monday 00:00 local of the week holding t. @param {number} t */
function weekStart(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }
/** Local midnight. @param {number} t */
const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const short = (/** @type {number} */ t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const when = (/** @type {string} */ iso) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** @param {import('../../lib/dungeon.js').Room} room */
const roomColor = (room) => (room.deity ? entityColor(room.deity.id) : SKILL_BRANCHES.root.color);

// --- analytics ---

/** Encounters by how deep they went, and the share that reached each depth or deeper. @param {{ runs: DungeonRun[], drills: Map<string, Drill> }} props */
function DepthFunnel({ runs, drills }) {
    const enc = runs.filter((r) => drills.get(r.drill_id)?.kind === 'ladder');
    if (!enc.length) return null;
    const counts = DEPTHS.map((_, i) => enc.filter((r) => r.depth === i).length), max = Math.max(1, ...counts);
    const reached = DEPTHS.map((_, i) => enc.filter((r) => (r.depth ?? 0) >= i).length);
    return html`<figure className="dg-fig"><figcaption>How deep encounters go <small>${enc.length} encounters</small></figcaption>
        <div className="dg-funnel">${DEPTHS.map((d, i) => html`<div key=${d.key} className="dg-frow" title=${`${d.label}: ${counts[i]} ended here · ${Math.round((reached[i] / enc.length) * 100)}% reached ${d.label.toLowerCase()} or deeper`}>
            <span className="dg-flabel">${d.label}</span>
            <span className="dg-fbar"><i style=${{ width: `${(counts[i] / max) * 100}%`, background: d.color }}></i></span>
            <b>${counts[i]}</b><small>${i ? `${Math.round((reached[i] / enc.length) * 100)}% ≥` : ''}</small></div>`)}</div></figure>`;
}

/** Runs per week, stacked: encounters by depth, tallies as one band. @param {{ runs: DungeonRun[], drills: Map<string, Drill>, now: number }} props */
function WeeklyRuns({ runs, drills, now }) {
    const first = weekStart(now) - (WEEKS - 1) * 7 * DAY;
    const weeks = Array.from({ length: WEEKS }, (_, i) => first + i * 7 * DAY);
    const bands = [...DEPTHS.map((d, i) => ({ key: d.key, label: d.label, color: d.color, of: (/** @type {DungeonRun} */ r) => drills.get(r.drill_id)?.kind === 'ladder' && r.depth === i })),
        { key: 'tally', label: 'Tally', color: TALLY_COLOR, of: (/** @type {DungeonRun} */ r) => drills.get(r.drill_id)?.kind === 'tally' }];
    const cells = weeks.map((w) => { const mine = runs.filter((r) => { const t = Date.parse(r.at); return t >= w && t < w + 7 * DAY; }); return bands.map((b) => mine.filter(b.of).length); });
    const used = bands.map((_, k) => cells.some((c) => c[k] > 0));
    const max = Math.max(1, ...cells.map((c) => c.reduce((a, b) => a + b, 0)));
    const W = 560, H = 150, bw = W / WEEKS;
    return html`<figure className="dg-fig"><figcaption>Runs per week <small>last ${WEEKS} weeks</small></figcaption>
        <svg viewBox=${`0 0 ${W} ${H + 18}`} className="dg-chart" role="img" aria-label="Runs per week">
            <line x1="0" y1=${H} x2=${W} y2=${H} className="dg-axis"></line>
            ${cells.map((c, i) => { let y = H; const total = c.reduce((a, b) => a + b, 0);
                return html`<g key=${i}><title>${`Week of ${short(weeks[i])}: ${total} run${total === 1 ? '' : 's'}${c.map((n, k) => (n ? `\n${bands[k].label}: ${n}` : '')).join('')}`}</title>
                    <rect x=${i * bw} y="0" width=${bw} height=${H} fill="transparent"></rect>
                    ${c.map((n, k) => { if (!n) return null; const h = (n / max) * (H - 6); y -= h; return html`<rect key=${k} x=${i * bw + 3} y=${y + 1} width=${bw - 6} height=${Math.max(1, h - 2)} rx="2" fill=${bands[k].color}></rect>`; })}
                    ${i % 4 === 0 && html`<text x=${i * bw + bw / 2} y=${H + 14} className="dg-tick">${short(weeks[i])}</text>`}</g>`; })}
        </svg>
        <div className="dg-legend">${bands.filter((_, k) => used[k]).map((b) => html`<span key=${b.key}><i style=${{ background: b.color }}></i>${b.label}</span>`)}</div></figure>`;
}

/** Experience gathered, cumulative, week by week. @param {{ runs: DungeonRun[], drills: Map<string, Drill>, now: number }} props */
function XpLine({ runs, drills, now }) {
    const first = weekStart(now) - (WEEKS - 1) * 7 * DAY;
    const before = xpOf(runs.filter((r) => Date.parse(r.at) < first), drills);
    const pts = Array.from({ length: WEEKS }, (_, i) => { const end = first + (i + 1) * 7 * DAY; return { t: first + i * 7 * DAY, xp: xpOf(runs.filter((r) => Date.parse(r.at) < end), drills) }; });
    const max = Math.max(1, ...pts.map((p) => p.xp)), min = Math.min(before, pts[0].xp);
    const W = 560, H = 110, x = (/** @type {number} */ i) => (i + 0.5) * (W / WEEKS), y = (/** @type {number} */ v) => H - 6 - ((v - min) / Math.max(1, max - min)) * (H - 14);
    return html`<figure className="dg-fig"><figcaption>Experience <small>${pts.at(-1)?.xp ?? 0} in all</small></figcaption>
        <svg viewBox=${`0 0 ${W} ${H + 4}`} className="dg-chart" role="img" aria-label="Cumulative experience by week">
            <line x1="0" y1=${H} x2=${W} y2=${H} className="dg-axis"></line>
            <polyline className="dg-line" points=${pts.map((p, i) => `${x(i)},${y(p.xp)}`).join(' ')}></polyline>
            ${pts.map((p, i) => html`<g key=${i}><title>${`Week of ${short(p.t)}: ${p.xp} experience`}</title><rect x=${x(i) - W / WEEKS / 2} y="0" width=${W / WEEKS} height=${H} fill="transparent"></rect>
                <circle cx=${x(i)} cy=${y(p.xp)} r="3.5" className="dg-dot"></circle></g>`)}
        </svg></figure>`;
}

/** Each day's runs over half a year. @param {{ runs: DungeonRun[], now: number }} props */
function Heat({ runs, now }) {
    const start = weekStart(now) - (HEAT_WEEKS - 1) * 7 * DAY, today = dayStart(now);
    /** @type {Map<number, number>} */
    const per = new Map();
    for (const r of runs) { const d = dayStart(Date.parse(r.at)); if (d >= start) per.set(d, (per.get(d) ?? 0) + 1); }
    const max = Math.max(1, ...per.values());
    const streak = streakOf(runs, now);
    const S = 14;
    return html`<figure className="dg-fig"><figcaption>Every day <small>${streak ? `${streak}-day streak` : 'no streak'}</small></figcaption>
        <svg viewBox=${`0 0 ${HEAT_WEEKS * S} ${7 * S}`} className="dg-chart dg-heat" role="img" aria-label="Runs per day">
            ${Array.from({ length: HEAT_WEEKS * 7 }, (_, k) => { const d = start + k * DAY; if (d > today) return null; const n = per.get(dayStart(d)) ?? 0;
                return html`<rect key=${k} x=${Math.floor(k / 7) * S + 1} y=${(k % 7) * S + 1} width=${S - 2} height=${S - 2} rx="2"
                    fill=${n ? '#ecc46a' : '#20232a'} fillOpacity=${n ? 0.25 + 0.75 * (n / max) : 1}><title>${`${short(d)}: ${n} run${n === 1 ? '' : 's'}`}</title></rect>`; })}
        </svg></figure>`;
}

/** Weekly counts as a table (the charts' plain view). @param {{ runs: DungeonRun[], drills: Map<string, Drill>, now: number }} props */
function WeekTable({ runs, drills, now }) {
    const first = weekStart(now) - (WEEKS - 1) * 7 * DAY;
    const rows = Array.from({ length: WEEKS }, (_, i) => first + i * 7 * DAY).reverse().map((w) => {
        const mine = runs.filter((r) => { const t = Date.parse(r.at); return t >= w && t < w + 7 * DAY; });
        return { w, n: mine.length, xp: xpOf(mine, drills), deep: mine.filter((r) => (r.depth ?? -1) >= BOUND).length };
    });
    return html`<table className="dg-table"><thead><tr><th>Week of</th><th>Runs</th><th>Bound or deeper</th><th>Experience</th></tr></thead>
        <tbody>${rows.map((r) => html`<tr key=${r.w}><td>${short(r.w)}</td><td>${r.n}</td><td>${r.deep}</td><td>${r.xp}</td></tr>`)}</tbody></table>`;
}

// --- logging ---

/** One drill: log a run, and its settings. @param {{ drill: Drill, runs: DungeonRun[], onLogged: (id: string) => void }} props */
function DrillCard({ drill, runs, onLogged }) {
    const dungeonCall = useWorkspaceStore((s) => s.dungeonCall);
    const [amount, setAmount] = useState('');
    const [open, setOpen] = useState(false);
    const [sure, setSure] = useState(false);
    const [error, setError] = useState(/** @type {string | null} */ (null));
    const log = async (/** @type {Record<string, any>} */ body) => {
        const res = await dungeonCall('POST', '/runs', { drill_id: drill.id, ...body });
        if (typeof res === 'string') return setError(res);
        setError(null); setAmount('');
        if (res.run_id) onLogged(res.run_id);
    };
    const change = async (/** @type {Record<string, any>} */ c) => { const res = await dungeonCall('PATCH', `/drills/${drill.id}`, c); setError(typeof res === 'string' ? res : null); return typeof res === 'string' ? res : null; };
    const mine = runs.filter((r) => r.drill_id === drill.id);
    return html`<div className="dg-drill">
        <div className="dg-drill-head"><b>${drill.name}</b><small>${mine.length} run${mine.length === 1 ? '' : 's'}</small>
            <button className="cls-layer" onClick=${() => { setOpen(!open); setSure(false); }} aria-expanded=${open}>${open ? 'Done' : 'Edit'}</button></div>
        ${drill.kind === 'ladder'
            ? html`<div className="dg-depths" role="group" aria-label="Log an encounter that ended at">
                ${DEPTHS.map((d, i) => html`<button key=${d.key} className="dg-depth" style=${{ '--c': d.color }} title=${`${d.hint} · +${d.xp} experience`} onClick=${() => log({ depth: i })}>${d.label}</button>`)}</div>`
            : html`<form className="dg-tally" onSubmit=${(/** @type {any} */ e) => { e.preventDefault(); log({ amount: amount === '' ? null : Number(amount) }); }}>
                <input className="pl-select" type="number" min="0" step="any" placeholder=${drill.unit ? `${drill.unit} (optional)` : 'amount (optional)'} value=${amount} onInput=${(/** @type {any} */ e) => setAmount(e.target.value)} />
                <button className="btn" type="submit">Log ${drill.name.toLowerCase()}</button></form>`}
        ${open && html`<div className="dg-drill-edit">
            <${Field} label="Name" value=${drill.name} onCommit=${(/** @type {string} */ v) => change({ name: v })} />
            ${drill.kind === 'tally' && html`<${Field} label="Unit" value=${drill.unit ?? ''} placeholder="minutes, reps…" onCommit=${(/** @type {string} */ v) => change({ unit: v })} />`}
            <div className="ae-field"><span className="ae-label">Trains</span>
                <${EntityPicker} ids=${drill.skills} types=${SKILL} placeholder="+ A skill it trains…" onAdd=${(/** @type {string} */ id) => change({ skills: [...drill.skills, id] })}
                    onRemove=${(/** @type {string} */ id) => change({ skills: drill.skills.filter((x) => x !== id) })} /></div>
            <button className=${`cls-layer ${sure ? 'danger' : ''}`} onClick=${async () => { if (!sure) return setSure(true); const res = await dungeonCall('DELETE', `/drills/${drill.id}`); if (typeof res === 'string') setError(res); }}>
                ${sure ? `Delete it and its ${mine.length} run${mine.length === 1 ? '' : 's'}?` : 'Delete drill'}</button></div>`}
        ${error && html`<div className="nc-error" role="alert">${error}</div>`}
    </div>`;
}

/** A new drill for a room. @param {{ room: string }} props */
function NewDrill({ room }) {
    const dungeonCall = useWorkspaceStore((s) => s.dungeonCall);
    const [kind, setKind] = useState(/** @type {'ladder' | 'tally'} */ ('tally'));
    const [made, setMade] = useState(0);
    const [error, setError] = useState(/** @type {string | null} */ (null));
    return html`<div className="dg-new">
        <div className="cx-attrs">${/** @type {const} */ ([['tally', 'Tally: done, with an amount'], ['ladder', 'Ladder: an encounter with a depth']]).map(([k, label]) =>
            html`<button key=${k} className=${`cls-layer ${kind === k ? 'on' : ''}`} aria-pressed=${kind === k} onClick=${() => setKind(k)}>${label}</button>`)}</div>
        <${Field} key=${made} label="New drill" value="" placeholder="Name it, then Enter" onCommit=${async (/** @type {string} */ v) => {
            if (!v.trim()) return null;
            const res = await dungeonCall('POST', '/drills', { room, name: v.trim(), kind, unit: kind === 'tally' ? 'minutes' : null });
            if (typeof res === 'string') { setError(res); return res; }
            setError(null); setMade(made + 1); return null;
        }} />
        ${error && html`<div className="nc-error" role="alert">${error}</div>`}
    </div>`;
}

/** One run in the list: an encounter can go deeper, gain a person and a note. @param {{ run: DungeonRun, drill: Drill, open: boolean, onToggle: () => void }} props */
function RunRow({ run, drill, open, onToggle }) {
    const entities = useWorkspaceStore((s) => s.entities);
    const dungeonCall = useWorkspaceStore((s) => s.dungeonCall);
    const createEntity = useWorkspaceStore((s) => s.createEntity);
    const selectEntity = useWorkspaceStore((s) => s.selectEntity);
    const showPanel = useWorkspaceStore((s) => s.showPanel);
    const [error, setError] = useState(/** @type {string | null} */ (null));
    const player = entities.find((e) => e.id === run.player_id && e.type === 'player');
    const d = drill.kind === 'ladder' ? DEPTHS[run.depth ?? 0] : null;
    const change = async (/** @type {Record<string, any>} */ c) => { const res = await dungeonCall('PATCH', `/runs/${run.id}`, c); const err = typeof res === 'string' ? res : null; setError(err); return err; };
    const befriend = async (/** @type {string} */ name) => {
        if (!name.trim()) return null;
        const res = await createEntity('player', { name: name.trim(), description: run.note || null });
        if (typeof res === 'string') { setError(res); return res; }
        return change({ player_id: res.id });
    };
    return html`<div className="dg-run" style=${{ '--c': d?.color ?? TALLY_COLOR }}>
        <button className="dg-run-head" onClick=${onToggle} aria-expanded=${open}>
            <i></i><span>${drill.name}</span><em>${d ? d.label : run.amount != null ? `${run.amount} ${drill.unit ?? ''}` : 'Done'}</em>
            ${player && html`<b>${player.name}</b>`}<small>${when(run.at)} · +${runXp(run, drill)}</small></button>
        ${open && html`<div className="dg-run-body">
            ${d && html`<div className="dg-depths small" role="group" aria-label="How deep it went">${DEPTHS.map((x, i) => html`<button key=${x.key} className=${`dg-depth ${run.depth === i ? 'on' : ''}`} style=${{ '--c': x.color }}
                aria-pressed=${run.depth === i} title=${x.hint} onClick=${() => change({ depth: i })}>${x.label}</button>`)}</div>`}
            ${run.steps.length > 1 && html`<small className="nec-dim">${run.steps.map((s) => `${s.from == null ? '' : `${DEPTHS[s.from].label} → `}${DEPTHS[s.to].label} (${short(Date.parse(s.at))})`).join(' · ')}</small>`}
            ${drill.kind === 'tally' && html`<${Field} label=${`Amount${drill.unit ? ` (${drill.unit})` : ''}`} value=${run.amount == null ? '' : String(run.amount)} onCommit=${(/** @type {string} */ v) => change({ amount: v.trim() === '' ? null : Number(v) })} />`}
            <${Field} label="Note" kind="textarea" value=${run.note ?? ''} onCommit=${(/** @type {string} */ v) => change({ note: v })} />
            ${drill.kind === 'ladder' && html`<div className="ae-field"><span className="ae-label">Who</span>
                ${player
                    ? html`<div className="cx-attrs"><button className="cls-layer on" onClick=${() => { selectEntity(player.id); showPanel('codex'); }}>☉ ${player.name}</button>
                        <button className="cls-layer" onClick=${() => change({ player_id: null })}>Unlink</button></div>`
                    : html`<${EntityPicker} ids=${[]} types=${PLAYER} placeholder="Someone you know…" onAdd=${(/** @type {string} */ id) => change({ player_id: id })} />
                        ${(run.depth ?? 0) >= BOUND && html`<${Field} label="Or make them a player" value="" placeholder="Their name, then Enter" onCommit=${befriend} />`}`}</div>`}
            <button className="cls-layer" onClick=${() => dungeonCall('DELETE', `/runs/${run.id}`)}>Delete run</button>
            ${error && html`<div className="nc-error" role="alert">${error}</div>`}</div>`}
    </div>`;
}

/** The Dungeon panel. */
export function DungeonPanel() {
    const entities = useWorkspaceStore((s) => s.entities);
    const dungeon = useWorkspaceStore((s) => s.dungeon);
    const roomId = useWorkspaceStore((s) => s.dungeonRoomId);   // null: all rooms (the twin's doors set it too)
    const setRoomId = useWorkspaceStore((s) => s.setDungeonRoom);
    const [openRun, setOpenRun] = useState(/** @type {string | null} */ (null));
    const [table, setTable] = useState(false);
    const now = Date.now();
    const rooms = useMemo(() => roomsOf(entities, dungeon), [entities, dungeon]);
    const drillMap = useMemo(() => new Map(dungeon.drills.map((d) => [d.id, d])), [dungeon.drills]);
    const room = rooms.find((r) => r.id === roomId) ?? null;
    const scope = room ? room.drills : dungeon.drills;
    const runs = runsOf(dungeon, scope);
    const recent = runs.filter((r) => fresh(r, now));
    const favor = Math.round(recent.reduce((n, r) => { const d = drillMap.get(r.drill_id); return n + (d && d.room !== HEALTH ? runFavor(r, d) : 0); }, 0) * 100) / 100;

    return html`
        <div className="panel-body dungeon">
            <div className="dg-rooms" role="tablist" aria-label="Rooms">
                <button role="tab" aria-selected=${!room} className=${`dg-room ${!room ? 'on' : ''}`} style=${{ '--c': '#e6c98a' }} onClick=${() => setRoomId(null)}>
                    <i></i>All rooms<b>${xpOf(dungeon.runs, drillMap)}</b></button>
                ${rooms.map((r) => html`<button key=${r.id} role="tab" aria-selected=${room?.id === r.id} className=${`dg-room ${room?.id === r.id ? 'on' : ''} ${r.dormant ? 'dormant' : ''}`}
                    style=${{ '--c': roomColor(r) }} title=${r.dormant ? 'Dormant: give it a drill to wake it' : `${r.drills.length} drill${r.drills.length === 1 ? '' : 's'}`} onClick=${() => setRoomId(r.id)}>
                    <i></i>${r.name}${r.dormant ? html`<small>dormant</small>` : html`<b>${xpOf(runsOf(dungeon, r.drills), drillMap)}</b>`}</button>`)}
            </div>
            <div className="dg-grid">
                <div className="dg-side">
                    <section className="nec-pane" style=${{ '--c': room ? roomColor(room) : '#e6c98a' }}>
                        <h3>${room ? room.name : 'The Dungeon'}</h3>
                        <div className="dg-tiles">
                            <div><small>Experience</small><b>${xpOf(runs, drillMap)}</b></div>
                            <div><small>Runs, ${FAVOR_WINDOW_DAYS} days</small><b>${recent.length}</b></div>
                            ${(!room || room.deity) && html`<div title=${`Favor fed to ${room ? room.name : 'the deities'} by runs in the last ${FAVOR_WINDOW_DAYS} days`}><small>Favor fed</small><b>${favor}</b></div>`}
                        </div>
                        ${room && room.dormant && html`<p className="nec-dim">Dormant. Give it a drill to wake it.</p>`}
                        ${room && room.drills.map((d) => html`<${DrillCard} key=${d.id} drill=${d} runs=${runs} onLogged=${setOpenRun} />`)}
                        ${room && html`<${NewDrill} room=${room.id} />`}
                        ${!room && html`<p className="nec-dim">Pick a room to log a run. Encounters (ladder drills) can be taken deeper later: open one below.</p>`}
                    </section>
                    <section className="nec-pane">
                        <h4>Runs <em className="cx-hint">${runs.length ? 'newest first' : ''}</em></h4>
                        ${!runs.length && html`<p className="nec-dim">None yet</p>`}
                        ${runs.slice(0, 60).map((r) => html`<${RunRow} key=${r.id} run=${r} drill=${/** @type {Drill} */ (drillMap.get(r.drill_id))} open=${openRun === r.id} onToggle=${() => setOpenRun(openRun === r.id ? null : r.id)} />`)}
                    </section>
                </div>
                <div className="dg-side dg-charts">
                    <section className="nec-pane">
                        <div className="dg-charts-head"><h4>Progress</h4><button className=${`cls-layer ${table ? 'on' : ''}`} aria-pressed=${table} onClick=${() => setTable(!table)}>Table</button></div>
                        ${table ? html`<${WeekTable} runs=${runs} drills=${drillMap} now=${now} />` : html`
                            <${DepthFunnel} runs=${runs} drills=${drillMap} />
                            <${WeeklyRuns} runs=${runs} drills=${drillMap} now=${now} />
                            <${XpLine} runs=${runs} drills=${drillMap} now=${now} />
                            <${Heat} runs=${runs} now=${now} />`}
                    </section>
                </div>
            </div>
        </div>
    `;
}
