// The Dungeon (pure): rooms, and what runs are worth. Experience is a running score (never
// spent); favor feeds the room's deity for FAVOR_WINDOW_DAYS. Derived, never stored
// (backend/services/dungeon.py keeps only drills and runs).

/** How long a run feeds its deity. */
export const FAVOR_WINDOW_DAYS = 30;
const DAY = 86_400_000;

/** The room with no deity: Mastery's root (backend.db.models.HEALTH_ROOM). */
export const HEALTH = 'health';

/** Where an encounter ended, shallowest first (backend.db.models.ENCOUNTER_DEPTHS). A sequential
 *  ramp: deeper is brighter. Balked earns nothing: showing up is the rep, so a rejection still pays.
 *  @type {{ key: string, label: string, hint: string, color: string, xp: number, favor: number }[]} */
export const DEPTHS = [
    { key: 'balked', label: 'Balked', hint: 'Saw the chance, didn’t take it', color: '#6b6f7d', xp: 0, favor: 0 },
    { key: 'repelled', label: 'Repelled', hint: 'Approached, rejected', color: '#8a6a2c', xp: 10, favor: 0.25 },
    { key: 'sparked', label: 'Sparked', hint: 'A short exchange', color: '#a97a2c', xp: 15, favor: 0.5 },
    { key: 'kindled', label: 'Kindled', hint: 'A real conversation', color: '#d29d3c', xp: 25, favor: 0.75 },
    { key: 'bound', label: 'Bound', hint: 'Contact exchanged', color: '#ecc46a', xp: 40, favor: 1 },
    { key: 'allied', label: 'Allied', hint: 'The follow-up happened', color: '#fbe6b0', xp: 60, favor: 1.5 },
];
/** From this depth on, the person met can become a player. */
export const BOUND = 4;

/** A tally run: a base, plus a little for the amount (a minute's worth is a tenth of a point). */
const TALLY = { xp: 10, perUnit: 0.1, favor: 0.25 };

/** A ward's runs (backend.db.models.WARD_OUTCOMES). Holding an urge pays like a tally; a relapse
 *  earns nothing and costs favor (never experience: logging it honestly is the point). On top,
 *  each clean day of the vow in the favor window feeds `perDay`.
 *  @type {Record<'held' | 'broke', { label: string, hint: string, color: string, xp: number, favor: number }>} */
export const WARD = {
    held: { label: 'Held', hint: 'The urge came, and passed', color: '#7fc6b0', xp: 10, favor: 0.25 },
    broke: { label: 'Relapse', hint: 'The vow broke', color: '#d0504a', xp: 0, favor: -2 },
};
export const WARD_DAY_FAVOR = 0.1;

/** What leads to a slip (backend.db.models.WARD_TRIGGERS). */
export const TRIGGERS = /** @type {const} */ (['hungry', 'angry', 'lonely', 'tired', 'bored', 'stressed', 'celebrating', 'offered']);

/** @param {DungeonRun} run @param {Drill} drill */
export const runXp = (run, drill) => (drill.kind === 'ladder' ? DEPTHS[run.depth ?? 0].xp
    : drill.kind === 'ward' ? WARD[run.outcome ?? 'held'].xp : Math.round(TALLY.xp + (run.amount ?? 0) * TALLY.perUnit));

/** @param {DungeonRun} run @param {Drill} drill */
export const runFavor = (run, drill) => (drill.kind === 'ladder' ? DEPTHS[run.depth ?? 0].favor : drill.kind === 'ward' ? WARD[run.outcome ?? 'held'].favor : TALLY.favor);

/** Is it a relapse? @param {DungeonRun} run */
export const broke = (run) => run.outcome === 'broke';

/** When a ward's vow began. @param {Drill} drill */
const begun = (drill) => Date.parse(drill.since ?? drill.created_at ?? '') || Date.now();

/** A ward's seal: clean days since the vow began or the last relapse, the longest run of them,
 *  and its relapses. @param {Drill} drill @param {DungeonRun[]} runs @param {number} [now] */
export function sealOf(drill, runs, now = Date.now()) {
    const slips = runs.filter((r) => r.drill_id === drill.id && broke(r)).map((r) => Date.parse(r.at)).sort((a, b) => a - b);
    const start = begun(drill);
    let from = start, longest = 0;
    for (const t of slips) { if (t >= from) longest = Math.max(longest, t - from); from = Math.max(from, t); }
    const days = Math.floor(Math.max(0, now - from) / DAY);
    return { days, longest: Math.max(days, Math.floor(longest / DAY)), relapses: slips.length, since: from, began: start, last: slips.at(-1) ?? null };
}

/** A ward's clean days in the favor window: days after the vow began with no relapse on them. @param {Drill} drill @param {DungeonRun[]} runs @param {number} now */
function cleanDays(drill, runs, now) {
    const slipDays = new Set(runs.filter((r) => r.drill_id === drill.id && broke(r)).map((r) => midnight(Date.parse(r.at))));
    const first = Math.max(midnight(begun(drill)), midnight(now - (FAVOR_WINDOW_DAYS - 1) * DAY));
    let n = 0;
    for (let d = first; d <= midnight(now); d = midnight(d + DAY * 1.5)) if (!slipDays.has(d)) n++;
    return n;
}

/** Favor some drills feed now: their runs in the window, and their wards' clean days.
 *  @param {Drill[]} drills @param {DungeonState} dungeon @param {number} [now] */
export function drillsFavor(drills, dungeon, now = Date.now()) {
    const byId = new Map(drills.map((d) => [d.id, d]));
    let n = 0;
    for (const r of dungeon.runs) { const d = byId.get(r.drill_id); if (d && fresh(r, now)) n += runFavor(r, d); }
    for (const d of drills) if (d.kind === 'ward') n += cleanDays(d, dungeon.runs, now) * WARD_DAY_FAVOR;
    return Math.round(n * 100) / 100;
}

/** Is it inside the favor window? @param {DungeonRun} run @param {number} now */
export const fresh = (run, now) => now - Date.parse(run.at) < FAVOR_WINDOW_DAYS * DAY;

/** A deity's favor from the Dungeon: its rooms' runs in the window. @param {string} deityId @param {DungeonState} dungeon @param {number} [now] */
export const practiceFavor = (deityId, dungeon, now = Date.now()) => drillsFavor(dungeon.drills.filter((d) => d.room === deityId), dungeon, now);

/** @typedef {{ id: string, name: string, deity: Entity | null, drills: Drill[], dormant: boolean }} Room */

/** Every room: each deity's, and Health. Live rooms first (as made), dormant ones last.
 *  @param {Entity[]} entities @param {DungeonState} dungeon @returns {Room[]} */
export function roomsOf(entities, dungeon) {
    const deities = entities.filter((e) => e.type === 'deity');
    const rooms = [...deities.map((d) => ({ id: d.id, name: d.name, deity: d })), { id: HEALTH, name: 'Health', deity: null }]
        .map((r) => { const drills = dungeon.drills.filter((d) => d.room === r.id); return { ...r, drills, dormant: !drills.length }; });
    const first = (/** @type {Room} */ r) => Math.min(...r.drills.map((d) => Date.parse(d.created_at ?? '') || 0), Infinity);
    return rooms.sort((a, b) => Number(a.dormant) - Number(b.dormant) || first(a) - first(b) || a.name.localeCompare(b.name));
}

/** The runs of some drills, newest first. @param {DungeonState} dungeon @param {Drill[]} drills */
export const runsOf = (dungeon, drills) => {
    const ids = new Set(drills.map((d) => d.id));
    return dungeon.runs.filter((r) => ids.has(r.drill_id)).sort((a, b) => b.at.localeCompare(a.at));
};

/** Local midnight. @param {number} t */
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Days in a row with a run (relapses aren't), ending today (or yesterday, if today has none yet). @param {DungeonRun[]} runs @param {number} [now] */
export function streakOf(runs, now = Date.now()) {
    const days = new Set(runs.filter((r) => !broke(r)).map((r) => midnight(Date.parse(r.at))));
    let streak = 0;
    for (let d = days.has(midnight(now)) ? midnight(now) : midnight(now - DAY); days.has(d); d = midnight(d - DAY / 2)) streak++;
    return streak;
}

/** Total experience of some runs. @param {DungeonRun[]} runs @param {Map<string, Drill>} drills */
export const xpOf = (runs, drills) => runs.reduce((n, r) => { const d = drills.get(r.drill_id); return n + (d ? runXp(r, d) : 0); }, 0);
