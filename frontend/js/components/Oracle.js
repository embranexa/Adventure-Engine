import { useEffect, useMemo, useState } from 'react';
import { html } from '../html.js';
import { useWorkspaceStore } from '../store.js';
import { PHASE_STAGES, SEEKING_PHASES, isDormant } from '../lifecycle.js';
import { FAVOR_STATES, favorOf } from '../lib/favor.js';

// The Oracle: the strip under the top bar, read first. One line says how things stand; each sign
// beside it is a sector of the templum (the augur's quartered circle), lit by how much it needs
// you, and opens the panel it's about. Derived from the store; nothing is stored.

const DAY = 86_400_000;
const MOTTOS = ['Do something awesome today', 'It’s about playing, not winning'];
/** calm, needs you, urgent */
const LEVELS = ['#8a7a52', '#e9b949', '#ef4e4e'];
const STUCK_DAYS = [7, 14];          // a phase held this long is a bottleneck; this long, urgent
const STALE_DAYS = 3;                // a harvester not synced in this long is stale

/** @param {number} ms */
const span = (ms) => { const d = Math.round(ms / DAY); return d >= 1 ? `${d}d` : `${Math.max(1, Math.round(ms / 3_600_000))}h`; };

/** In words, for the signs themselves. @param {number} ms */
const long = (ms) => { const d = Math.round(ms / DAY), h = Math.max(1, Math.round(ms / 3_600_000)); return d >= 1 ? `${d} day${d === 1 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'}`; };

/** @typedef {{ key: string, glyph: string, text: string, level: number, title: string, open: () => void }} Sign */

export function Oracle() {
    const adventures = useWorkspaceStore((s) => s.adventures);
    const entities = useWorkspaceStore((s) => s.entities);
    const sources = useWorkspaceStore((s) => s.sources);
    const pins = useWorkspaceStore((s) => s.pins);
    const dungeon = useWorkspaceStore((s) => s.dungeon);
    const showPanel = useWorkspaceStore((s) => s.showPanel);
    const selectItem = useWorkspaceStore((s) => s.selectItem);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);

    const signs = useMemo(() => {
        /** @type {Sign[]} */
        const out = [];
        const open = (/** @type {string} */ panel, /** @type {string | null} */ id = null) => () => { if (id) selectItem(id, 'oracle'); showPanel(panel); };

        // the Pantheon: who is hungry
        const deities = entities.filter((e) => e.type === 'deity').map((d) => ({ d, ...favorOf(d, adventures, dungeon) })).sort((x, y) => x.favor - y.favor);
        const needy = deities.filter((x) => x.state === 'hungry' || x.state === 'starving');
        out.push({ key: 'pantheon', glyph: '⟁', level: needy.some((x) => x.state === 'starving') ? 2 : needy.length ? 1 : 0,
            text: needy.length ? `${needy.length} ${needy.length === 1 ? 'deity' : 'deities'} hungry` : 'Deities appeased',
            title: deities.map((x) => `${x.d.name}: ${FAVOR_STATES[x.state].label.toLowerCase()} ${x.favor}`).join('\n') || 'No deities yet', open: open('pantheon') });

        // targets: quests chosen in the Crucible, not done yet
        const live = pins.flatMap((p) => { const a = adventures.find((x) => x.id === p.adventure), q = a?.roadmap?.actions.find((x) => x.id === p.action);
            return a && q && !a.roadmap?.done.includes(q.id) ? [{ a, q }] : []; })
            .sort((x, y) => Number(!!x.q.standby) - Number(!!y.q.standby)); // lead with one you can act on
        out.push({ key: 'targets', glyph: '◎', level: live.length ? 0 : 1, text: live.length ? `${live.length} target${live.length === 1 ? '' : 's'} · ${live[0].q.title}` : 'No targets',
            title: live.map(({ a, q }) => `${q.standby ? '⧖ ' : ''}${q.title} (${a.title})`).join('\n') || 'Choose quests to work on in the Crucible', open: open('quests') });

        // bottleneck: the living adventure held longest in its phase (the Hopper's queue aside)
        const held = adventures.filter((a) => SEEKING_PHASES.includes(a.phase) && a.phase !== 'queued' && a.phase_changed_at && !isDormant(a)) // dormant: waiting is the point
            .map((a) => ({ a, ms: now - Date.parse(/** @type {string} */ (a.phase_changed_at)) })).sort((x, y) => y.ms - x.ms);
        const worst = held[0], days = worst ? worst.ms / DAY : 0;
        out.push({ key: 'bottleneck', glyph: '⧗', level: days >= STUCK_DAYS[1] ? 2 : days >= STUCK_DAYS[0] ? 1 : 0,
            text: worst ? `${worst.a.title} · stuck ${long(worst.ms)} in the ${PHASE_STAGES[worst.a.phase].module}` : 'Nothing held up',
            title: held.slice(0, 6).map((x) => `${x.a.title}: ${span(x.ms)} in the ${PHASE_STAGES[x.a.phase].module}`).join('\n') || 'No adventures under way',
            open: worst ? open('node', worst.a.id) : open('node') });

        // coming up: the next dated adventure, and how many fall in the week
        const ahead = adventures.filter((a) => SEEKING_PHASES.includes(a.phase) && a.start && Date.parse(a.start) >= now - DAY / 2)
            .sort((x, y) => Date.parse(/** @type {string} */ (x.start)) - Date.parse(/** @type {string} */ (y.start)));
        const week = ahead.filter((a) => Date.parse(/** @type {string} */ (a.start)) < now + 7 * DAY);
        const next = ahead[0];
        out.push({ key: 'ahead', glyph: '☾', level: 0,
            text: next ? `${next.title} · in ${long(Math.max(0, Date.parse(/** @type {string} */ (next.start)) - now))}${week.length > 1 ? ` · ${week.length} this week` : ''}` : 'Nothing dated ahead',
            title: ahead.slice(0, 8).map((a) => `${new Date(/** @type {string} */ (a.start)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}  ${a.title}`).join('\n') || 'No dated adventures',
            open: next ? open('calendar', next.id) : open('calendar') });

        // waiting on you: artifacts to seal, people to follow up
        const unsealed = adventures.filter((a) => a.phase === 'completed' && !a.enshrining?.sealed_at);
        const follow = adventures.filter((a) => a.phase !== 'killed').flatMap((a) => a.entities.filter((e) => e.follow_up?.trim()).map((e) => ({ a, e })));
        const waiting = unsealed.length + follow.length;
        out.push({ key: 'waiting', glyph: '✉', level: waiting ? 1 : 0, text: waiting ? `${waiting} waiting on you` : 'Nothing waiting',
            title: [...unsealed.map((a) => `Seal: ${a.title}`), ...follow.map(({ a, e }) => `Follow up: ${e.name} (${a.title})`)].join('\n') || 'All sealed, no follow-ups',
            open: unsealed.length ? open('treasury', unsealed[0].id) : follow.length ? open('complex', follow[0].a.id) : open('treasury') });

        // harvesters: how fresh the harvest is
        const srcs = Object.values(sources).filter((s) => s.name !== 'deposit');
        const stale = srcs.filter((s) => s.status === 'failed' || !s.last_sync_time || now - Date.parse(s.last_sync_time) > STALE_DAYS * DAY);
        const newest = srcs.map((s) => s.last_sync_time).filter(Boolean).sort().at(-1);
        out.push({ key: 'harvest', glyph: '⟳', level: srcs.some((s) => s.status === 'failed') ? 2 : stale.length ? 1 : 0,
            text: stale.length ? `${stale.length} harvester${stale.length === 1 ? '' : 's'} stale` : newest ? `Harvested ${long(now - Date.parse(newest))} ago` : 'Never harvested',
            title: srcs.map((s) => `${s.name}: ${s.status === 'failed' ? 'failed' : s.last_sync_time ? `${span(now - Date.parse(s.last_sync_time))} ago` : 'never'}`).join('\n'),
            open: open('signal_chain') });
        return out;
    }, [adventures, entities, sources, pins, dungeon, now, showPanel, selectItem]);

    // the bottom line: what needs you, worst first
    const urgent = signs.filter((s) => s.level > 0).sort((a, b) => b.level - a.level);
    const bluf = urgent.length ? urgent.map((s) => s.text).join(' · ') : 'All is well';
    const motto = MOTTOS[Math.floor(now / DAY) % MOTTOS.length];
    const step = 360 / signs.length;

    return html`
        <div className="oracle" aria-label="The Oracle">
            <svg className="oracle-templum" viewBox="-20 -20 40 40" aria-hidden="true">
                ${signs.map((s, i) => { const a0 = (i * step - 90) * Math.PI / 180, a1 = ((i + 1) * step - 90 - 6) * Math.PI / 180;
                    return html`<path key=${s.key} d=${`M${Math.cos(a0) * 9} ${Math.sin(a0) * 9}L${Math.cos(a0) * 17} ${Math.sin(a0) * 17}A17 17 0 0 1 ${Math.cos(a1) * 17} ${Math.sin(a1) * 17}L${Math.cos(a1) * 9} ${Math.sin(a1) * 9}A9 9 0 0 0 ${Math.cos(a0) * 9} ${Math.sin(a0) * 9}Z`}
                        fill=${LEVELS[s.level]} fillOpacity=${s.level ? 0.85 : 0.35}></path>`; })}
                <g className="oracle-turn"><circle r="19"></circle>${Array.from({ length: 12 }, (_, i) => html`<line key=${i} x1="0" y1="-19" x2="0" y2="-16.5" transform=${`rotate(${i * 30})`}></line>`)}</g>
                <circle r="5.5" className="oracle-eye"></circle>
            </svg>
            <div className="oracle-read">
                <b className=${`oracle-bluf l${urgent[0]?.level ?? 0}`} title="What needs you, worst first">${bluf}</b>
                <em className="oracle-motto">${motto}</em>
            </div>
            <div className="oracle-signs">
                ${signs.map((s) => html`<button key=${s.key} className="oracle-sign" style=${{ '--c': LEVELS[s.level] }} title=${s.title} onClick=${s.open}>
                    <i>${s.glyph}</i><span>${s.text}</span></button>`)}
            </div>
        </div>
    `;
}
