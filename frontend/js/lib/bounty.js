// Bounties (pure): what an adventure is worth in ambrosia. Same sums as
// backend/services/bounty.py; the server decides what's paid (services/ledger.py).

export const BOUNTY_RANGES = /** @type {const} */ ({ effort: [1, 5], resistance: [0, 3], ratio: [0, 60] });
export const DEFAULT_BOUNTY = { effort: 3, resistance: 1, ratio: 30 };

/** Phases in which a bounty can still be set. */
export const BEFORE_CRUCIBLE = new Set(['queued', 'classifying', 'decomposing']);

/** @param {{ effort: number, resistance: number }} b */
export const bountyTotal = (b) => b.effort * b.resistance * 10;
/** @param {{ effort: number, resistance: number, ratio: number }} b */
export const actionShare = (b) => Math.floor((bountyTotal(b) * b.ratio) / 100 + 0.5);

/** What's still to be earned from a locked bounty (0 without one). @param {AdventureRecord} a */
export function remaining(a) {
    const b = a.bounty;
    if (!b?.locked_at || a.phase === 'killed' || b.paid_seal || b.part === 'spent') return 0;
    if (b.part === 'date') return b.total - b.action_share;
    if (a.recurrence) return Math.max(0, b.action_share - b.paid_actions);   // each date pays the rest again
    return Math.max(0, b.total - b.paid_actions);
}

/** About what finishing the next action pays (groups aren't paid: their members are). @param {AdventureRecord} a */
export function nextActionPay(a) {
    const actions = a.roadmap?.actions ?? [], groups = new Set(actions.flatMap((x) => (x.group ? [x.group] : [])));
    const quests = actions.filter((x) => !groups.has(x.id)), ticked = new Set(a.roadmap?.done ?? []);
    const b = a.bounty, n = quests.length, done = quests.filter((x) => ticked.has(x.id)).length;
    if (!b || !n || done >= n) return 0;
    return Math.max(0, Math.floor((b.action_share * (done + 1)) / n + 0.5) - b.paid_actions);
}
