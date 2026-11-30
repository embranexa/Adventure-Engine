import { useMemo, useState } from 'react';
import { html } from '../../html.js';
import { useWorkspaceStore } from '../../store.js';
import { SKILL_BRANCHES } from '../../lifecycle.js';
import { entityColor } from '../../lib/lens.js';
import { BOUND, DEPTHS, FAVOR_WINDOW_DAYS, HEALTH, TRIGGERS, WARD, WARD_DAY_FAVOR, drillsFavor, fresh, roomsOf, runXp, runsOf, sealOf, streakOf, xpOf } from '../../lib/dungeon.js';
import { SHADOWS, paragonColor } from '../../lib/paragons.js';
import { EntityPicker } from '../EntityPicker.js';
import { Field } from './AdventureEditor.js';

// The Dungeon: a room per deity (and Health), each with repeatable drills. A ladder drill's run is
// an encounter that ends at a depth and can be advanced later; a tally drill's is just done.
// A ward is a vow to abstain: its seal grows a tick per clean day, and each urge held or relapse
// is logged with a reflection on what led to it and what it did.
// Runs earn experience (a running score) and feed the room's deity for FAVOR_WINDOW_DAYS.

const DAY = 86_400_000;
const WEEKS = 16, HEAT_WEEKS = 26;
const TALLY_COLOR = '#7f9cc0';
const SKILL = /** @type {EntityType[]} */ (['skill']);
const ARCHETYPE_IDS = /** @type {Archetype[]} */ (Object.keys(SHADOWS));
const PLAYER = /** @type {EntityType[]} */ (['player']);

/** Monday 00:00 local of the week holding t. @param {number} t */
function weekStart(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }
/** Local midnight. @param {number} t */
const dayStart = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const short = (/** @type {number} */ t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
/** An ISO time as a datetime-local input's value. @param {string} iso */
const localInput = (iso) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const plural = (/** @type {number} */ n, /** @type {string} */ w) => `${n} ${w}${n === 1 ? '' : 's'}`;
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
        { key: 'tally', label: 'Tally', color: TALLY_COLOR, of: (/** @type {DungeonRun} */ r) => drills.get(r.drill_id)?.kind === 'tally' },
        ...Object.entries(WARD).map(([k, w]) => ({ key: k, label: w.label, color: w.color, of: (/** @type {DungeonRun} */ r) => drills.get(r.drill_id)?.kind === 'ward' && (r.outcome ?? 'held') === k }))];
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
    for (const r of runs) { if (r.outcome === 'broke') continue; const d = dayStart(Date.parse(r.at)); if (d >= start) per.set(d, (per.get(d) ?? 0) + 1); }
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

/** Bars of counts, biggest first. @param {{ rows: { key: string, label: string, n: number, color: string, hint?: string }[] }} props */
function Bars({ rows }) {
    const max = Math.max(1, ...rows.map((r) => r.n));
    return html`<div className="dg-funnel">${rows.map((r) => html`<div key=${r.key} className="dg-frow" title=${r.hint ?? `${r.label}: ${r.n}`}>
        <span className="dg-flabel">${r.label}</span><span className="dg-fbar"><i style=${{ width: `${(r.n / max) * 100}%`, background: r.color }}></i></span><b>${r.n}</b><small></small></div>`)}</div>`;
}

const HOURS = [['Night', 0], ['Morning', 6], ['Afternoon', 12], ['Evening', 18]];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** What a ward's urges and relapses have in common: triggers, times, shadows.
 *  @param {{ runs: DungeonRun[], drills: Map<string, Drill> }} props */
function WardPatterns({ runs, drills }) {
    const ward = runs.filter((r) => drills.get(r.drill_id)?.kind === 'ward');
    if (!ward.length) return null;
    const slips = ward.filter((r) => r.outcome === 'broke'), held = ward.filter((r) => r.outcome !== 'broke');
    /** Held and relapsed counts for a test, as two bars' worth. @param {(r: DungeonRun) => boolean} test */
    const split = (test) => ({ broke: slips.filter(test).length, held: held.filter(test).length });
    // the listed triggers, and each different "other" (same words, any case, count together)
    const otherOf = (/** @type {DungeonRun} */ r) => r.reflection?.other?.trim().toLowerCase() ?? '';
    const others = [...new Set(ward.map(otherOf).filter(Boolean))];
    const triggers = [...TRIGGERS.map((t) => ({ t, ...split((r) => Boolean(r.reflection?.triggers?.includes(t))) })), ...others.map((t) => ({ t, ...split((r) => otherOf(r) === t) }))]
        .filter((x) => x.broke + x.held).sort((a, b) => b.broke - a.broke || b.held - a.held);
    const hour = (/** @type {DungeonRun} */ r) => new Date(r.at).getHours(), day = (/** @type {DungeonRun} */ r) => (new Date(r.at).getDay() + 6) % 7;
    const shadows = ARCHETYPE_IDS.map((id) => ({ id, n: ward.filter((r) => r.reflection?.shadow === id).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
    const intense = ward.filter((r) => r.reflection?.intensity);
    const mean = (/** @type {DungeonRun[]} */ rs) => { const xs = rs.filter((r) => r.reflection?.intensity); return xs.length ? (xs.reduce((n, r) => n + (r.reflection?.intensity ?? 0), 0) / xs.length).toFixed(1) : '–'; };
    /** Two bars per row: relapses over held. @param {{ rows: { key: string, label: string, broke: number, held: number }[] }} p */
    const Pair = ({ rows }) => { const max = Math.max(1, ...rows.map((r) => r.broke + r.held));
        return html`<div className="dg-funnel">${rows.map((r) => html`<div key=${r.key} className="dg-frow" title=${`${r.label}: ${plural(r.broke, 'relapse')}, ${r.held} held`}>
            <span className="dg-flabel">${r.label}</span><span className="dg-fbar dg-pair"><i style=${{ width: `${(r.broke / max) * 100}%`, background: WARD.broke.color }}></i><i style=${{ width: `${(r.held / max) * 100}%`, background: WARD.held.color }}></i></span>
            <b>${r.broke}</b><small>${r.held ? `${r.held} held` : ''}</small></div>`)}</div>`; };
    return html`<figure className="dg-fig"><figcaption>What leads to it <small>${plural(slips.length, 'relapse')}, ${held.length} held${intense.length ? ` · urge ${mean(slips)} when relapsed, ${mean(held)} when held` : ''}</small></figcaption>
        ${triggers.length ? html`<${Pair} rows=${triggers.map((x) => ({ key: x.t, label: x.t[0].toUpperCase() + x.t.slice(1), broke: x.broke, held: x.held }))} />` : html`<p className="nec-dim">No triggers noted yet: open a run below to reflect on it.</p>`}
        <div className="dg-legend"><span><i style=${{ background: WARD.broke.color }}></i>Relapse</span><span><i style=${{ background: WARD.held.color }}></i>Held</span></div></figure>
        <figure className="dg-fig"><figcaption>When</figcaption>
            <${Pair} rows=${HOURS.map(([label, h], i) => ({ key: String(label), label: String(label), ...split((r) => hour(r) >= Number(h) && hour(r) < (Number(HOURS[i + 1]?.[1]) || 24)) }))} />
            <${Pair} rows=${WEEKDAYS.map((label, i) => ({ key: label, label, ...split((r) => day(r) === i) }))} /></figure>
        ${shadows.length > 0 && html`<figure className="dg-fig"><figcaption>Whose shadow</figcaption>
            <${Bars} rows=${shadows.map((x) => ({ key: x.id, label: SHADOWS[x.id].label, n: x.n, color: paragonColor(x.id, 'exploitative'), hint: `${SHADOWS[x.id].label}: ${SHADOWS[x.id].description}` }))} /></figure>`}`;
}

/** A ward's seal, a magic circle: a tick per clean day around a lunar month, a ring per month
 *  kept, a hexagram once a week holds; cracked on the day of a relapse. @param {{ days: number, cracked: boolean, color: string }} props */
function Seal({ days, cracked, color }) {
    const R = 46, months = Math.min(5, Math.floor(days / 30)), lit = days >= 30 && days % 30 === 0 ? 30 : days % 30;
    const pt = (/** @type {number} */ a, /** @type {number} */ r) => `${50 + r * Math.sin(a)},${50 - r * Math.cos(a)}`;
    const tri = (/** @type {number} */ off) => [0, 1, 2].map((k) => pt(off + (k * 2 * Math.PI) / 3, 26)).join(' ');
    return html`<svg viewBox="0 0 100 100" className=${`dg-seal ${cracked ? 'cracked' : ''}`} style=${{ '--c': color }} role="img" aria-label=${`${plural(days, 'clean day')}${cracked ? ', cracked' : ''}`}>
        <circle cx="50" cy="50" r=${R} className="dg-seal-rim"></circle>
        ${Array.from({ length: 30 }, (_, i) => { const a = (i * 2 * Math.PI) / 30; const [x1, y1] = pt(a, R - 2).split(','), [x2, y2] = pt(a, R - 8).split(',');
            return html`<line key=${i} x1=${x1} y1=${y1} x2=${x2} y2=${y2} className=${i < lit ? 'on' : ''}></line>`; })}
        ${Array.from({ length: months }, (_, i) => html`<circle key=${i} cx="50" cy="50" r=${R - 12 - i * 3} className="dg-seal-ring"></circle>`)}
        ${days >= 7 && html`<polygon points=${tri(0)} className="dg-seal-star"></polygon><polygon points=${tri(Math.PI)} className="dg-seal-star"></polygon>`}
        <text x="50" y="54" className="dg-seal-n">${days}</text>
        ${cracked && html`<polyline points="22,14 38,34 31,44 52,58 46,70 63,88" className="dg-seal-crack"></polyline>`}
    </svg>`;
}

/** A ward: its seal, and logging an urge held or a relapse. @param {{ drill: Drill, runs: DungeonRun[], color: string, onLogged: (id: string) => void }} props */
function WardCard({ drill, runs, color, onLogged }) {
    const dungeonCall = useWorkspaceStore((s) => s.dungeonCall);
    const [open, setOpen] = useState(false);
    const [sure, setSure] = useState(/** @type {'relapse' | 'delete' | null} */ (null));
    const [error, setError] = useState(/** @type {string | null} */ (null));
    const now = Date.now();
    const seal = sealOf(drill, runs, now);
    const mine = runs.filter((r) => r.drill_id === drill.id);
    const log = async (/** @type {'held' | 'broke'} */ outcome) => {
        setSure(null);
        const res = await dungeonCall('POST', '/runs', { drill_id: drill.id, outcome });
        if (typeof res === 'string') return setError(res);
        setError(null);
        if (res.run_id) onLogged(res.run_id);
    };
    const change = async (/** @type {Record<string, any>} */ c) => { const res = await dungeonCall('PATCH', `/drills/${drill.id}`, c); const err = typeof res === 'string' ? res : null; setError(err); return err; };
    const cracked = seal.last != null && dayStart(seal.last) === dayStart(now);
    return html`<div className="dg-drill dg-ward">
        <div className="dg-drill-head"><b>${drill.name}</b><small>ward · ${plural(mine.length, 'run')}</small>
            <button className="cls-layer" onClick=${() => { setOpen(!open); setSure(null); }} aria-expanded=${open}>${open ? 'Done' : 'Edit'}</button></div>
        <div className="dg-ward-body">
            <${Seal} days=${seal.days} cracked=${cracked} color=${color} />
            <div className="dg-ward-side">
                ${drill.vow && html`<p className="dg-vow">${drill.vow}</p>`}
                <div className="dg-tiles">
                    <div><small>Clean days</small><b>${seal.days}</b></div>
                    <div><small>Longest</small><b>${seal.longest}</b></div>
                    <div><small>Relapses</small><b>${seal.relapses}</b></div>
                </div>
                <small className="nec-dim">${seal.last ? `Since the relapse on ${short(seal.last)}` : `Kept since ${short(seal.began)}`} · each clean day feeds +${WARD_DAY_FAVOR} favor for ${FAVOR_WINDOW_DAYS} days</small>
                <div className="cx-attrs">
                    <button className="dg-depth" style=${{ '--c': WARD.held.color }} title=${`${WARD.held.hint} · +${WARD.held.xp} experience, +${WARD.held.favor} favor`} onClick=${() => log('held')}>Held an urge</button>
                    <button className=${`dg-depth ${sure === 'relapse' ? 'on' : ''}`} style=${{ '--c': WARD.broke.color }} title=${WARD.broke.hint}
                        onClick=${() => (sure === 'relapse' ? log('broke') : setSure('relapse'))}>${sure === 'relapse' ? `Log it? Breaks the seal, ${WARD.broke.favor} favor` : 'Relapse'}</button>
                    ${sure === 'relapse' && html`<button className="cls-layer" onClick=${() => setSure(null)}>Cancel</button>`}
                </div>
            </div>
        </div>
        ${open && html`<div className="dg-drill-edit">
            <${Field} label="Name" value=${drill.name} onCommit=${(/** @type {string} */ v) => change({ name: v })} />
            <${Field} label="Vow" value=${drill.vow ?? ''} placeholder="What it abstains from" onCommit=${(/** @type {string} */ v) => change({ vow: v })} />
            <${Field} label="Kept since" kind="date" value=${localInput(drill.since ?? drill.created_at ?? new Date().toISOString()).slice(0, 10)}
                onCommit=${(/** @type {string} */ v) => change({ since: v ? new Date(`${v}T00:00`).toISOString() : null })} />
            <div className="ae-field"><span className="ae-label">Trains</span>
                <${EntityPicker} ids=${drill.skills} types=${SKILL} placeholder="+ A skill it trains…" onAdd=${(/** @type {string} */ id) => change({ skills: [...drill.skills, id] })}
                    onRemove=${(/** @type {string} */ id) => change({ skills: drill.skills.filter((x) => x !== id) })} /></div>
            <button className=${`cls-layer ${sure === 'delete' ? 'danger' : ''}`} onClick=${async () => { if (sure !== 'delete') return setSure('delete'); const res = await dungeonCall('DELETE', `/drills/${drill.id}`); if (typeof res === 'string') setError(res); }}>
                ${sure === 'delete' ? `Delete it and its ${plural(mine.length, 'run')}?` : 'Delete ward'}</button></div>`}
        ${error && html`<div className="nc-error" role="alert">${error}</div>`}
    </div>`;
}

/** A ward run's reflection: what led to it, and what it did. @param {{ run: DungeonRun, change: (c: Record<string, any>) => Promise<string | null> }} props */
function Reflection({ run, change }) {
    const r = run.reflection ?? {};
    const set = (/** @type {Partial<WardReflection>} */ c) => change({ reflection: { ...r, ...c } });
    const slip = run.outcome === 'broke';
    const text = (/** @type {keyof WardReflection} */ k, /** @type {string} */ label, /** @type {string} */ placeholder, textarea = false) =>
        html`<${Field} label=${label} kind=${textarea ? 'textarea' : 'text'} value=${String(r[k] ?? '')} placeholder=${placeholder} onCommit=${(/** @type {string} */ v) => set({ [k]: v })} />`;
    return html`<div className="dg-reflect">
        <div className="ae-field"><span className="ae-label">Trigger</span><div className="cx-attrs">${TRIGGERS.map((t) => { const on = Boolean(r.triggers?.includes(t));
            return html`<button key=${t} className=${`cls-layer ${on ? 'on' : ''}`} aria-pressed=${on} onClick=${() => set({ triggers: on ? (r.triggers ?? []).filter((x) => x !== t) : [...(r.triggers ?? []), t] })}>${t}</button>`; })}</div></div>
        ${text('other', 'Other trigger', 'Anything else that set it off')}
        <div className="ae-field"><span className="ae-label">Urge</span><div className="cx-attrs" role="group" aria-label="How strong the urge was, 1 to 5">${[1, 2, 3, 4, 5].map((n) =>
            html`<button key=${n} className=${`cls-layer ${r.intensity === n ? 'on' : ''}`} aria-pressed=${r.intensity === n} onClick=${() => set({ intensity: r.intensity === n ? undefined : n })}>${n}</button>`)}</div></div>
        ${text('where', 'Where', 'Home, a bar, a friend’s…')}
        ${text('with', 'With', 'Alone, or who')}
        ${text('before', 'Before', 'What led up to it', true)}
        ${text('after', slip ? 'What it did' : 'How it felt to hold', slip ? 'The next hours and day: mood, money, time, people' : 'What you did instead', true)}
        ${text('next', 'Next time', 'One thing to try when it comes again')}
        <div className="ae-field"><span className="ae-label">Whose shadow</span><div className="cx-attrs">${ARCHETYPE_IDS.map((id) => { const on = r.shadow === id;
            return html`<button key=${id} className=${`cls-layer ${on ? 'on' : ''}`} aria-pressed=${on} style=${{ '--c': paragonColor(id, 'exploitative') }} title=${SHADOWS[id].description}
                onClick=${() => set({ shadow: on ? undefined : id })}>${SHADOWS[id].label}</button>`; })}</div></div>
    </div>`;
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
    const [kind, setKind] = useState(/** @type {'ladder' | 'tally' | 'ward'} */ ('tally'));
    const [made, setMade] = useState(0);
    const [error, setError] = useState(/** @type {string | null} */ (null));
    return html`<div className="dg-new">
        <div className="cx-attrs">${/** @type {const} */ ([['tally', 'Tally: done, with an amount'], ['ladder', 'Ladder: an encounter with a depth'], ['ward', 'Ward: a vow to abstain']]).map(([k, label]) =>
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
    const d = drill.kind === 'ladder' ? DEPTHS[run.depth ?? 0] : drill.kind === 'ward' ? WARD[run.outcome ?? 'held'] : null;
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
            ${player && html`<b>${player.name}</b>`}<small>${when(run.at)}${drill.kind === 'ward' && run.outcome === 'broke' ? ` · ${WARD.broke.favor} favor` : ` · +${runXp(run, drill)}`}</small></button>
        ${open && html`<div className="dg-run-body">
            ${drill.kind === 'ward' && html`
                <${Field} label="When" kind="datetime-local" value=${localInput(run.at)} onCommit=${(/** @type {string} */ v) => (v ? change({ at: new Date(v).toISOString() }) : null)} />
                <${Reflection} run=${run} change=${change} />`}
            ${drill.kind === 'ladder' && d && html`<div className="dg-depths small" role="group" aria-label="How deep it went">${DEPTHS.map((x, i) => html`<button key=${x.key} className=${`dg-depth ${run.depth === i ? 'on' : ''}`} style=${{ '--c': x.color }}
                aria-pressed=${run.depth === i} title=${x.hint} onClick=${() => change({ depth: i })}>${x.label}</button>`)}</div>`}
            ${drill.kind === 'ladder' && run.steps.length > 1 && html`<small className="nec-dim">${run.steps.map((s) => `${s.from == null ? '' : `${DEPTHS[s.from].label} → `}${DEPTHS[s.to].label} (${short(Date.parse(s.at))})`).join(' · ')}</small>`}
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
    const favor = drillsFavor(scope.filter((d) => d.room !== HEALTH), dungeon, now);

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
                        ${room && room.drills.map((d) => (d.kind === 'ward' ? html`<${WardCard} key=${d.id} drill=${d} runs=${runs} color=${roomColor(room)} onLogged=${setOpenRun} />`
                            : html`<${DrillCard} key=${d.id} drill=${d} runs=${runs} onLogged=${setOpenRun} />`))}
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
                            <${WardPatterns} runs=${runs} drills=${drillMap} />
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
