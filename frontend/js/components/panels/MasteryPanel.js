import { useMemo, useState } from 'react';
import { html } from '../../html.js';
import { useWorkspaceStore } from '../../store.js';
import { ARCHETYPES, ATTRIBUTES, PHASE_STAGES, SKILL_BRANCHES } from '../../lifecycle.js';
import { PARAGONS } from '../../lib/paragons.js';
import { skillRecord } from '../../lib/growth.js';
import { EntityPicker } from '../EntityPicker.js';
import { Field } from './AdventureEditor.js';

// Mastery: the skills as one map. Health is the root at the centre; the four orders take a
// quarter each, their skills grouped by school; attributes and spells ring the outside.
// Lines: what feeds a skill (attributes), what it builds on (prerequisites), what works it
// (spells). No levels yet: this is the topology, made and changed here.

const BRANCHES = /** @type {SkillBranch[]} */ (Object.keys(SKILL_BRANCHES));
const D = Math.PI / 180;
/** Each order's quarter (degrees, 0 = right, clockwise). @type {Record<Exclude<SkillBranch, 'root'>, number>} */
const QUARTER = { kratos: -90, logos: 0, pathos: 90, ethos: 180 };
/** Attributes round the rim, each near the orders it mostly feeds. */
const RIM = /** @type {Attribute[]} */ (['strength', 'endurance', 'intellect', 'perception', 'empathy', 'charisma', 'resolve', 'dexterity']);
const R = { root: 92, inner: 150, rows: [196, 252, 308], school: 338, order: 352, loose: 384, spell: 414, attr: 458 };
const SKILL = /** @type {EntityType[]} */ (['skill']);
const SPELL = /** @type {EntityType[]} */ (['spell']);
const on = (/** @type {number} */ r, /** @type {number} */ deg) => [Math.cos(deg * D) * r, Math.sin(deg * D) * r];

/** Where everything sits. @param {Entity[]} skills @param {Entity[]} spells */
function layout(skills, spells) {
    /** @type {Map<string, { x: number, y: number, deg: number }>} */
    const at = new Map();
    /** @type {{ key: string, label: string, deg: number, from: number, to: number }[]} */
    const schools = [];
    const byName = (/** @type {Entity} */ a, /** @type {Entity} */ b) => a.name.localeCompare(b.name);
    const root = skills.filter((s) => s.details.branch === 'root').sort(byName);
    root.forEach((s, i) => {
        const [x, y] = root.length === 1 ? [0, 0] : on(root.length < 7 ? 52 : 34 + (i % 2) * 34, -90 + (i / root.length) * 360);
        at.set(s.id, { x, y, deg: 0 });
    });
    for (const [branch, mid] of Object.entries(QUARTER)) {
        const mine = skills.filter((s) => s.details.branch === branch)
            .sort((a, b) => (a.details.school || '￿').localeCompare(b.details.school || '￿') || byName(a, b));
        const span = 80, start = mid - span / 2;
        mine.forEach((s, i) => {
            const deg = start + ((i + 0.5) / mine.length) * span, r = mine.length < 4 ? R.rows[1] : R.rows[i % 3];
            const [x, y] = on(r, deg);
            at.set(s.id, { x, y, deg });
        });
        // each school: its stretch of the quarter, named at the rim
        let i = 0;
        while (i < mine.length) {
            const name = mine[i].details.school ?? '';
            let j = i;
            while (j < mine.length && (mine[j].details.school ?? '') === name) j++;
            const from = start + (i / mine.length) * span, to = start + (j / mine.length) * span;
            if (name) schools.push({ key: `${branch}:${name}`, label: name, deg: (from + to) / 2, from, to });
            i = j;
        }
    }
    const loose = skills.filter((s) => !s.details.branch).sort(byName);
    loose.forEach((s, i) => { const deg = -90 + ((i + 0.5) / loose.length) * 360, [x, y] = on(R.loose, deg); at.set(s.id, { x, y, deg }); });
    spells.forEach((s, i) => { const deg = -84 + ((i + 0.5) / spells.length) * 360, [x, y] = on(R.spell, deg); at.set(s.id, { x, y, deg }); });
    RIM.forEach((a, i) => { const deg = -112.5 + i * 45, [x, y] = on(R.attr, deg); at.set(a, { x, y, deg }); });
    return { at, schools };
}

/** Does `from` already build on `to`, however far down? @param {Entity[]} skills @param {string} from @param {string} to */
function buildsOn(skills, from, to) {
    const seen = new Set(), stack = [from];
    while (stack.length) {
        const id = /** @type {string} */ (stack.pop());
        if (id === to) return true;
        if (seen.has(id)) continue;
        seen.add(id);
        stack.push(...(skills.find((s) => s.id === id)?.details.requires ?? []));
    }
    return false;
}

/** The map. @param {{ skills: Entity[], spells: Entity[], grown: Map<string, number>, selected: string | null, show: Record<string, boolean>, onSelect: (id: string) => void }} props */
function MasteryMap({ skills, spells, grown, selected, show, onSelect }) {
    const { at, schools } = useMemo(() => layout(skills, spells), [skills, spells]);
    const ids = new Set(skills.map((s) => s.id));
    /** @type {{ key: string, from: string, to: string, kind: 'attr' | 'req' | 'spell' }[]} */
    const lines = [];
    for (const s of skills) {
        if (show.attr) for (const a of s.details.attributes ?? []) lines.push({ key: `${s.id}>${a}`, from: s.id, to: a, kind: 'attr' });
        if (show.req) for (const r of s.details.requires ?? []) if (ids.has(r)) lines.push({ key: `${s.id}>${r}`, from: s.id, to: r, kind: 'req' });
    }
    if (show.spell) for (const sp of spells) for (const k of sp.skills) if (ids.has(k)) lines.push({ key: `${sp.id}>${k}`, from: sp.id, to: k, kind: 'spell' });
    const near = new Set(selected ? [selected, ...lines.filter((l) => l.from === selected || l.to === selected).flatMap((l) => [l.from, l.to])] : []);
    const dim = (/** @type {string} */ id) => (selected && !near.has(id) ? ' dim' : '');
    const color = (/** @type {Entity} */ s) => (s.details.branch ? SKILL_BRANCHES[s.details.branch].color : '#8d93a0');

    return html`
        <svg className="mm-map" viewBox="-500 -500 1000 1000" role="img" aria-label="Skill map">
            <defs>
                <marker id="mm-arrow" viewBox="0 0 10 10" refX="16" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1L9 5L0 9z" fill="currentColor"></path></marker>
            </defs>
            <g className="mm-circle">
                ${[R.root, R.inner, R.order + 6, R.loose + 14, R.attr + 24].map((r) => html`<circle key=${r} r=${r}></circle>`)}
                ${[-45, 45, 135, 225].map((deg) => { const [x1, y1] = on(R.root, deg), [x2, y2] = on(R.loose + 14, deg); return html`<line key=${deg} x1=${x1} y1=${y1} x2=${x2} y2=${y2}></line>`; })}
                <g className="mm-turn">${Array.from({ length: 96 }, (_, i) => { const [x1, y1] = on(R.attr + 24, i * 3.75), [x2, y2] = on(R.attr + (i % 4 ? 30 : 38), i * 3.75); return html`<line key=${i} x1=${x1} y1=${y1} x2=${x2} y2=${y2}></line>`; })}</g>
                <g className="mm-turn back"><polygon points=${Array.from({ length: 5 }, (_, i) => on(R.inner - 10, -90 + i * 144).join(',')).join(' ')}></polygon></g>
            </g>
            ${Object.entries(QUARTER).map(([b, mid]) => { const [x, y] = on(R.order + 20, mid), o = SKILL_BRANCHES[/** @type {SkillBranch} */ (b)];
                return html`<text key=${b} className="mm-order" x=${x} y=${y} fill=${o.color} transform=${`rotate(${mid + 90} ${x} ${y})`}>${o.label.toUpperCase()} · ${o.is}</text>`; })}
            <text className="mm-order" x="0" y=${-R.root + 18} fill=${SKILL_BRANCHES.root.color}>ROOT · health</text>
            ${schools.map((sc) => { const [x, y] = on(R.school, sc.deg), [a1, b1] = on(R.school - 14, sc.from + 1), [a2, b2] = on(R.school - 14, sc.to - 1);
                return html`<g key=${sc.key} className="mm-school"><path d=${`M${a1} ${b1} A${R.school - 14} ${R.school - 14} 0 0 1 ${a2} ${b2}`}></path>
                    <text x=${x} y=${y} transform=${`rotate(${sc.deg + 90} ${x} ${y})`}>${sc.label}</text></g>`; })}
            ${lines.map((l) => { const a = at.get(l.from), b = at.get(l.to); if (!a || !b) return null;
                const hot = selected && (l.from === selected || l.to === selected);
                return html`<line key=${l.key} className=${`mm-line ${l.kind}${selected && !hot ? ' dim' : ''}${hot ? ' hot' : ''}`} x1=${a.x} y1=${a.y} x2=${b.x} y2=${b.y}
                    markerEnd=${l.kind === 'req' ? 'url(#mm-arrow)' : undefined}></line>`; })}
            ${RIM.map((a) => { const p = /** @type {{ x: number, y: number }} */ (at.get(a));
                return html`<g key=${a} className=${`mm-attr${dim(a)}`}><title>${ATTRIBUTES[a].hint}</title><circle cx=${p.x} cy=${p.y} r="15"></circle><text x=${p.x} y=${p.y + 32}>❖ ${ATTRIBUTES[a].label}</text></g>`; })}
            ${show.spell && spells.map((sp) => { const p = /** @type {{ x: number, y: number }} */ (at.get(sp.id));
                return html`<g key=${sp.id} className=${`mm-spell${dim(sp.id)}`}><title>${sp.name}: ${sp.skills.length} skill${sp.skills.length === 1 ? '' : 's'}</title>
                    <path d=${`M${p.x} ${p.y - 9}L${p.x + 7} ${p.y}L${p.x} ${p.y + 9}L${p.x - 7} ${p.y}Z`}></path><text x=${p.x} y=${p.y - 14}>${sp.name}</text></g>`; })}
            ${skills.map((s) => { const p = /** @type {{ x: number, y: number }} */ (at.get(s.id)), n = grown.get(s.id) ?? 0, r = 7 + Math.min(9, Math.sqrt(n) * 2.4);
                return html`<g key=${s.id} className=${`mm-skill${dim(s.id)}${s.id === selected ? ' sel' : ''}`} style=${{ '--c': color(s) }} onClick=${() => onSelect(s.id)}>
                    <title>${s.name}${n ? ` · grown ${n}×` : ''}</title>
                    ${s.id === selected && html`<circle className="mm-halo" cx=${p.x} cy=${p.y} r=${r + 9}></circle>`}
                    <circle cx=${p.x} cy=${p.y} r=${r}></circle><text x=${p.x} y=${p.y + r + 15}>${s.name}</text></g>`; })}
        </svg>
    `;
}

/** One skill: where it sits and what it connects to. @param {{ skill: Entity, skills: Entity[], spells: Entity[], onSelect: (id: string) => void }} props */
function SkillSheet({ skill, skills, spells, onSelect }) {
    const adventures = useWorkspaceStore((s) => s.adventures);
    const entities = useWorkspaceStore((s) => s.entities);
    const itemsById = useWorkspaceStore((s) => s.itemsById);
    const notes = useWorkspaceStore((s) => s.paragons);
    const dungeon = useWorkspaceStore((s) => s.dungeon);
    const updateEntity = useWorkspaceStore((s) => s.updateEntity);
    const selectItem = useWorkspaceStore((s) => s.selectItem);
    const showPanel = useWorkspaceStore((s) => s.showPanel);
    const [error, setError] = useState(/** @type {string | null} */ (null));
    const d = skill.details;
    /** @param {EntityChanges} changes */
    const save = async (changes) => { const err = await updateEntity(skill.id, changes); setError(err); return err; };
    const requires = (d.requires ?? []).filter((id) => skills.some((s) => s.id === id));
    const leadsTo = skills.filter((s) => s.details.requires?.includes(skill.id));
    const schoolsHere = [...new Set(skills.filter((s) => s.details.branch === d.branch && s.details.school).map((s) => /** @type {string} */ (s.details.school)))].sort();
    const casting = spells.filter((sp) => sp.skills.includes(skill.id));
    const fromPlays = casting.filter((sp) => !sp.details.skills?.includes(skill.id)).map((sp) => sp.id);
    const grown = skillRecord(skill.id, adventures, entities);
    const quests = adventures.flatMap((a) => (a.roadmap?.actions ?? []).filter((q) => q.skills?.includes(skill.id)).map((q) => ({ a, q })));
    const drills = dungeon.drills.filter((d) => d.skills.includes(skill.id)).map((d) => ({ d, n: dungeon.runs.filter((r) => r.drill_id === d.id).length }));
    const lower = skill.name.toLowerCase();
    const callers = /** @type {Archetype[]} */ (Object.keys(ARCHETYPES)).filter((id) => notes[id]?.skills?.includes(skill.id) || PARAGONS[id].skills.some((n) => n.toLowerCase() === lower));

    const addRequire = (/** @type {string} */ id) => {
        if (id === skill.id) return setError('A skill can’t build on itself');
        if (buildsOn(skills, id, skill.id)) return setError(`${skills.find((s) => s.id === id)?.name} already builds on ${skill.name}: that would be a loop`);
        save({ details: { requires: [...requires, id] } });
    };
    /** @param {string} spellId @param {boolean} add */
    const castWith = async (spellId, add) => {
        const sp = spells.find((s) => s.id === spellId);
        if (!sp) return;
        const mine = sp.details.skills ?? [];
        setError(await updateEntity(spellId, { details: { skills: add ? [...mine, skill.id] : mine.filter((x) => x !== skill.id) } }));
    };

    return html`
        <section className="nec-pane" style=${{ '--c': d.branch ? SKILL_BRANCHES[d.branch].color : '#8d93a0' }}>
            <${Field} key=${`n${skill.id}`} label="Skill" value=${skill.name} onCommit=${(/** @type {string} */ v) => (v.trim() ? save({ name: v.trim() }) : 'A skill needs a name')} />
            <${Field} key=${`d${skill.id}`} label="Description" kind="textarea" value=${skill.description ?? ''} onCommit=${(/** @type {string} */ v) => save({ description: v.trim() || null })} />
            <div className="ae-field"><span className="ae-label">Branch</span>
                <div className="cx-attrs">
                    ${BRANCHES.map((b) => html`<button key=${b} className=${`cls-layer ${d.branch === b ? 'on' : ''}`} aria-pressed=${d.branch === b} title=${SKILL_BRANCHES[b].is}
                        onClick=${() => save({ details: { branch: d.branch === b ? null : b } })}>${SKILL_BRANCHES[b].label}</button>`)}
                </div></div>
            <${Field} key=${`s${skill.id}`} label="School" value=${d.school ?? ''} placeholder="e.g. Expression, Recon, Physical craft" onCommit=${(/** @type {string} */ v) => save({ details: { school: v.trim() || null } })} />
            ${schoolsHere.filter((x) => x !== d.school).length > 0 && html`<div className="paragon-suggest"><small>In this branch</small>
                ${schoolsHere.filter((x) => x !== d.school).map((x) => html`<button key=${x} className="cls-layer" onClick=${() => save({ details: { school: x } })}>${x}</button>`)}</div>`}
            <div className="ae-field"><span className="ae-label">Fed by <em className="cx-hint">up to two attributes</em></span>
                <div className="cx-attrs">
                    ${/** @type {Attribute[]} */ (Object.keys(ATTRIBUTES)).map((id) => {
                        const has = d.attributes ?? [], lit = has.includes(id);
                        return html`<button key=${id} className=${`cls-layer ${lit ? 'on' : ''}`} aria-pressed=${lit} disabled=${!lit && has.length >= 2} title=${ATTRIBUTES[id].hint}
                            onClick=${() => save({ details: { attributes: lit ? has.filter((x) => x !== id) : [...has, id] } })}>❖ ${ATTRIBUTES[id].label}</button>`;
                    })}
                </div></div>
            <div className="ae-field"><span className="ae-label">Builds on</span>
                <${EntityPicker} ids=${requires} types=${SKILL} placeholder="+ A skill it builds on…" onAdd=${addRequire}
                    onRemove=${(/** @type {string} */ id) => save({ details: { requires: requires.filter((x) => x !== id) } })} /></div>
            ${leadsTo.length > 0 && html`<div className="ae-field"><span className="ae-label">Leads to</span>
                <div className="cx-attrs">${leadsTo.map((s) => html`<button key=${s.id} className="cls-layer" onClick=${() => onSelect(s.id)}>✧ ${s.name}</button>`)}</div></div>`}
            <div className="ae-field"><span className="ae-label">Spells <em className="cx-hint">ways of working it</em></span>
                <${EntityPicker} ids=${casting.map((s) => s.id)} types=${SPELL} placeholder="+ A spell…" fixed=${fromPlays} fixedTitle="From sealed plays: change it in the Treasury"
                    onAdd=${(/** @type {string} */ id) => castWith(id, true)} onRemove=${(/** @type {string} */ id) => castWith(id, false)} /></div>
            ${error && html`<div className="nc-error" role="alert">${error}</div>`}
        </section>
        <section className="nec-pane">
            <h4>Plays <em className="cx-hint">sealed artifacts it grew in</em></h4>
            ${!grown.length && html`<p className="nec-dim">Not practiced or proven yet</p>`}
            ${grown.map(({ a, practiced, proven }) => html`
                <div key=${a.id} className="cx-adv" style=${{ '--c': PHASE_STAGES[a.phase].color }}>
                    <button className="cx-adv-name" disabled=${!itemsById[a.id]} onClick=${() => { selectItem(a.id, 'mastery'); showPanel('treasury'); }}><i></i>${a.title}
                        <em>${[practiced && `practiced ${practiced}×`, proven && `proven ${proven}×`].filter(Boolean).join(', ')}</em></button>
                </div>`)}
            ${drills.length > 0 && html`<h4>Drills <em className="cx-hint">the Dungeon</em></h4>`}
            ${drills.map(({ d, n }) => html`<div key=${d.id} className="cx-adv" style=${{ '--c': '#e6c98a' }}>
                <button className="cx-adv-name" onClick=${() => showPanel('dungeon')}><i></i>${d.name}<em>${n} run${n === 1 ? '' : 's'}</em></button></div>`)}
            ${quests.length > 0 && html`<h4>Quests</h4>`}
            ${quests.map(({ a, q }) => html`
                <div key=${a.id + q.id} className="cx-adv" style=${{ '--c': PHASE_STAGES[a.phase].color }}>
                    <button className="cx-adv-name" disabled=${!itemsById[a.id]} onClick=${() => { selectItem(a.id, 'mastery'); showPanel('quests'); }}><i></i>${q.title}<em>${a.title}</em></button>
                </div>`)}
            ${callers.length > 0 && html`<h4>Archetypes</h4><div className="cx-attrs">${callers.map((id) => html`<span key=${id} className="paragon-attr">${ARCHETYPES[id].glyph} ${ARCHETYPES[id].label}</span>`)}</div>`}
        </section>
    `;
}

/** The panel: the map, and the selected skill's sheet. */
export function MasteryPanel() {
    const entities = useWorkspaceStore((s) => s.entities);
    const adventures = useWorkspaceStore((s) => s.adventures);
    const selectedEntityId = useWorkspaceStore((s) => s.selectedEntityId);
    const selectEntity = useWorkspaceStore((s) => s.selectEntity);
    const createEntity = useWorkspaceStore((s) => s.createEntity);
    const [show, setShow] = useState({ attr: true, req: true, spell: true });
    const [error, setError] = useState(/** @type {string | null} */ (null));
    const [made, setMade] = useState(0);   // a new name box after each skill
    const skills = useMemo(() => entities.filter((e) => e.type === 'skill'), [entities]);
    const spells = useMemo(() => entities.filter((e) => e.type === 'spell'), [entities]);
    const grown = useMemo(() => new Map(skills.map((s) => [s.id, skillRecord(s.id, adventures, entities).reduce((n, r) => n + r.practiced + r.proven, 0)])), [skills, adventures, entities]);
    const selected = skills.find((s) => s.id === selectedEntityId) ?? null;   // shared with the Codex

    const make = async (/** @type {string} */ name) => {
        if (!name.trim()) return null;
        const res = await createEntity('skill', { name: name.trim() });
        if (typeof res === 'string') { setError(res); return res; }
        setError(null); setMade(made + 1); selectEntity(res.id); return null;
    };
    const TOGGLES = /** @type {const} */ ([['attr', '❖ Attributes'], ['req', '➝ Builds on'], ['spell', '◆ Spells']]);

    return html`
        <div className="panel-body inventory mastery"><div className="inv-grid">
            <div className="inv-cab mm-wrap">
                <div className="mm-tools">
                    ${TOGGLES.map(([k, label]) => html`<button key=${k} className=${`cls-layer ${show[k] ? 'on' : ''}`} aria-pressed=${show[k]} onClick=${() => setShow({ ...show, [k]: !show[k] })}>${label}</button>`)}
                    <span className="mm-count">${skills.length} skill${skills.length === 1 ? '' : 's'}</span>
                </div>
                ${skills.length
                    ? html`<${MasteryMap} skills=${skills} spells=${spells} grown=${grown} selected=${selected?.id ?? null} show=${show} onSelect=${(/** @type {string} */ id) => selectEntity(id === selected?.id ? null : id)} />`
                    : html`<div className="nc-empty">No skills yet<small>Make the first one on the right</small></div>`}
            </div>
            <div className="inv-side">
                <section className="nec-pane">
                    <${Field} key=${made} label="New skill" value="" placeholder="Name it, then Enter" onCommit=${make} />
                    ${error && html`<div className="nc-error" role="alert">${error}</div>`}
                </section>
                ${selected
                    ? html`<${SkillSheet} key=${selected.id} skill=${selected} skills=${skills} spells=${spells} onSelect=${selectEntity} />`
                    : html`<section className="nec-pane"><p className="nec-dim">Click a skill on the map to see where it sits and what it connects to. Skills without a branch wait on the outer ring.</p></section>`}
            </div>
        </div></div>
    `;
}
