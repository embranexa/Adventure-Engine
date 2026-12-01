import { useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../../html.js';
import { useWorkspaceStore } from '../../store.js';
import { ARCHETYPES, ATTRIBUTES, PHASE_STAGES, SKILL_BRANCHES } from '../../lifecycle.js';
import { PARAGONS } from '../../lib/paragons.js';
import { skillRecord } from '../../lib/growth.js';
import { EntityPicker } from '../EntityPicker.js';
import { Field } from './AdventureEditor.js';

// Mastery: the skills as one constellation, in 3D over a magic circle. Nothing is placed by hand:
// what's linked pulls together (what a skill builds on, the attributes that feed it, the spells
// that work it, a shared school) and clusters form on their own; health, the root, holds the
// centre. No levels yet: this is the topology, made and changed here. The scene: lib/masteryScene.js.

const BRANCHES = /** @type {SkillBranch[]} */ (Object.keys(SKILL_BRANCHES));
const SKILL = /** @type {EntityType[]} */ (['skill']);
const SPELL = /** @type {EntityType[]} */ (['spell']);
const LOOSE = '#8d93a0';   // a skill with no branch yet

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

/**
 * The graph the scene settles: skills, and (when shown) the attributes and spells, with their links.
 * Skills sharing a school get an unseen link, so schools cluster too.
 * @param {Entity[]} skills @param {Entity[]} spells @param {Map<string, number>} grown @param {Record<string, boolean>} show
 */
function graphOf(skills, spells, grown, show) {
    const ids = new Set(skills.map((s) => s.id));
    /** @type {{ id: string, kind: 'skill' | 'attr' | 'spell', label: string, color: string, size: number, root?: boolean, title?: string }[]} */
    const nodes = skills.map((s) => {
        const n = grown.get(s.id) ?? 0, b = s.details.branch;
        const where = [b && `${SKILL_BRANCHES[b].label} (${SKILL_BRANCHES[b].is})`, s.details.school].filter(Boolean).join(' · ');
        return { id: s.id, kind: /** @type {const} */ ('skill'), label: s.name, color: b ? SKILL_BRANCHES[b].color : LOOSE,
            size: (b === 'root' ? 7 : 4.5) + Math.min(6, Math.sqrt(n) * 1.6), root: b === 'root',
            title: `${s.name}${where ? ` · ${where}` : ''}${n ? ` · grown ${n}×` : ''}` };
    });
    /** @type {{ a: string, b: string, kind: 'attr' | 'req' | 'spell' | 'school' }[]} */
    const links = [];
    for (const s of skills) {
        for (const r of s.details.requires ?? []) if (ids.has(r)) links.push({ a: s.id, b: r, kind: 'req' });
        if (show.attr) for (const a of s.details.attributes ?? []) links.push({ a: s.id, b: a, kind: 'attr' });
    }
    /** @type {Map<string, string[]>} */
    const schools = new Map();
    for (const s of skills) if (s.details.school) schools.set(s.details.school, [...(schools.get(s.details.school) ?? []), s.id]);
    for (const members of schools.values()) members.forEach((id, i) => { if (i) links.push({ a: members[i - 1], b: id, kind: 'school' }); });
    if (show.attr) for (const a of /** @type {Attribute[]} */ (Object.keys(ATTRIBUTES))) {
        nodes.push({ id: a, kind: 'attr', label: `❖ ${ATTRIBUTES[a].label}`, color: '#e6c98a', size: 5, title: ATTRIBUTES[a].hint });
    }
    if (show.spell) for (const sp of spells) {
        nodes.push({ id: sp.id, kind: 'spell', label: sp.name, color: '#b48cff', size: 4.5, title: `${sp.name}: ${sp.skills.length} skill${sp.skills.length === 1 ? '' : 's'}` });
        for (const k of sp.skills) if (ids.has(k)) links.push({ a: sp.id, b: k, kind: 'spell' });
    }
    return { nodes, links: show.req ? links : links.filter((l) => l.kind !== 'req') };
}

/** The constellation. @param {{ skills: Entity[], spells: Entity[], grown: Map<string, number>, selected: string | null, show: Record<string, boolean>, orbit: boolean, onSelect: (id: string | null) => void }} props */
function MasteryMap({ skills, spells, grown, selected, show, orbit, onSelect }) {
    const hostRef = useRef(/** @type {HTMLDivElement | null} */ (null));
    const sceneRef = useRef(/** @type {any} */ (null));
    const [status, setStatus] = useState(/** @type {'loading' | 'ready' | 'error'} */ ('loading'));
    const pick = useRef(onSelect);
    pick.current = onSelect;

    // three.js + the scene load only when this panel opens
    useEffect(() => {
        let disposed = false;
        // @ts-ignore -- the query string hides the module's path from the type checker
        import('../../lib/masteryScene.js?v=1')
            .then(({ MasteryScene }) => {
                if (disposed || !hostRef.current) return;
                sceneRef.current = new MasteryScene(hostRef.current, { onSelect: (/** @type {string | null} */ id) => pick.current(id) });
                setStatus('ready');
            })
            .catch((err) => { console.error('[mastery] failed to start', err); if (!disposed) setStatus('error'); });
        return () => { disposed = true; sceneRef.current?.dispose(); sceneRef.current = null; };
    }, []);

    const graph = useMemo(() => graphOf(skills, spells, grown, show), [skills, spells, grown, show]);
    useEffect(() => { sceneRef.current?.update(graph, { selectedId: selected }); }, [graph, selected, status]);
    useEffect(() => { sceneRef.current?.setOrbit(orbit); }, [orbit, status]);

    return html`
        <div className="mm3">
            <div className="mm3-host" ref=${hostRef}></div>
            ${status === 'ready' && html`<button className="btn view-home" title="Frame everything" onClick=${() => sceneRef.current?.fit()}>⌂</button>`}
            ${status !== 'ready' && html`<div className="map-status">${status === 'loading' ? 'Drawing the circle…' : 'Mastery failed to load (see console)'}</div>`}
            <div className="cls-hint mm3-hint">Click a skill · left-drag: orbit · right-drag: move · scroll: zoom</div>
        </div>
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
    const [orbit, setOrbit] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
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
                    <button className=${`cls-layer ${orbit ? 'on' : ''}`} aria-pressed=${orbit} title="Turn slowly when left alone" onClick=${() => setOrbit(!orbit)}>⟳ Orbit</button>
                    <span className="mm-count">${skills.length} skill${skills.length === 1 ? '' : 's'}</span>
                </div>
                ${skills.length
                    ? html`<${MasteryMap} skills=${skills} spells=${spells} grown=${grown} selected=${selected?.id ?? null} show=${show} orbit=${orbit}
                        onSelect=${(/** @type {string | null} */ id) => selectEntity(id === selected?.id ? null : id)} />`
                    : html`<div className="nc-empty">No skills yet<small>Make the first one on the right</small></div>`}
            </div>
            <div className="inv-side">
                <section className="nec-pane">
                    <${Field} key=${made} label="New skill" value="" placeholder="Name it, then Enter" onCommit=${make} />
                    ${error && html`<div className="nc-error" role="alert">${error}</div>`}
                </section>
                ${selected
                    ? html`<${SkillSheet} key=${selected.id} skill=${selected} skills=${skills} spells=${spells} onSelect=${selectEntity} />`
                    : html`<section className="nec-pane"><p className="nec-dim">Click a skill to see where it sits and what it connects to. What’s linked pulls together, so clusters form on their own; skills without a branch glow grey.</p></section>`}
            </div>
        </div></div>
    `;
}
