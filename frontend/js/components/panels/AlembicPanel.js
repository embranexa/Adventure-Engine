import { useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../../html.js';
import { useWorkspaceStore } from '../../store.js';
import {
    DIFFICULTIES, addAction, addMember, analyze, canDecompose, difficultyRange, orEmpty, promotionTarget, removeAction, renameAction, roadmapColors,
    setDifficulty, setNotes, setSkills, setStandby, toggleDone, toggleLink,
    trace as traceChain,
} from '../../lib/roadmap.js';
import { FIRST_VERB, joinTitle, splitTitle } from '../../lib/quests.js';
import { BountyControl } from '../BountyControl.js';
import { EntityPicker } from '../EntityPicker.js';
import { VerbSelect } from '../VerbSelect.js';
import { PromoteButton } from '../PromoteButton.js';
import { focusedWindow } from '../../lib/windows.js';
import { isDormant } from '../../lifecycle.js';

const SKILL = /** @type {EntityType[]} */ (['skill']);

/**
 * The last layout of an adventure's roadmap (id -> slot), kept between edits and visits so an
 * edit moves as little as possible (roadmap.js tidy). Tidy starts it afresh.
 * @param {string} adventureId @returns {Map<string, number> | null}
 */
function loadLayout(adventureId) {
    try {
        const raw = JSON.parse(localStorage.getItem(`anvil.layout.${adventureId}`) ?? 'null');
        return raw && typeof raw === 'object' ? new Map(Object.entries(raw).filter(([, v]) => typeof v === 'number')) : null;
    } catch {
        return null;
    }
}

/** Which groups are shown opened up (view state, per adventure). @param {string | null | undefined} adventureId @returns {Set<string>} */
function loadOpen(adventureId) {
    try {
        const raw = adventureId ? JSON.parse(localStorage.getItem(`anvil.open.${adventureId}`) ?? '[]') : [];
        return new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : []);
    } catch {
        return new Set();
    }
}

/** @param {Map<string, number>} slots @param {string} adventureId */
function storeLayout(adventureId, slots) {
    const round = Object.fromEntries([...slots].map(([id, v]) => [id, Math.round(v * 1000) / 1000]));
    try { localStorage.setItem(`anvil.layout.${adventureId}`, JSON.stringify(round)); } catch { /* full: the layout just isn't kept */ }
}

/** @typedef {'ready' | 'target' | 'standby' | 'done'} QuestStatus */
const STATUS = /** @type {{ key: QuestStatus, label: string, hint: string }[]} */ ([
    { key: 'ready', label: '● Ready', hint: 'Ready: nothing in its way' },
    { key: 'target', label: '◎ Target', hint: 'Target: to the top of the Crucible. Its adventure becomes alloy' },
    { key: 'standby', label: '⧖ Standing by', hint: 'Standing by: you’ve done your part, only waiting is left (an order placed, a reply due). It still blocks what comes after until you complete it, and it is no longer a target' },
    { key: 'done', label: '✓ Done', hint: 'Done' },
]);

/**
 * Controls for the selected quest: its verb and subject, its status (ready, target, standing by, done), what it
 * waits on and holds up, link, add the next quest, delete, the skills it practices, and its notes (free text, saved
 * when you leave the box; shown in the Crucible).
 * @param {{ info: import('../../lib/roadmap.js').ActionInfo, linking: boolean, status: QuestStatus, onStatus: (s: QuestStatus) => void, waiting: string[],
 *           trace: 'up' | 'down' | null, upCount: number, downCount: number, onTrace: (way: 'up' | 'down') => void,
 *           onRename: (t: string) => void, onNotes: (t: string) => void, onSkills: (ids: string[]) => void, onLink: () => void,
 *           onAddNext: () => void, onDelete: () => void, autoFocus: boolean,
 *           onDifficulty: (level: number) => void, levels: [number, number],
 *           opened: boolean, onToggleOpen: () => void, onDecompose: (() => void) | null, onAddMember: () => void, onCloseGroup: () => void }} props
 */
function ActionBar({ info, linking, status, onStatus, waiting, trace, upCount, downCount, onTrace, onRename, onNotes, onSkills, onLink, onAddNext, onDelete, autoFocus, onDifficulty, levels,
    opened, onToggleOpen, onDecompose, onAddMember, onCloseGroup }) {
    const isGroup = info.members.length > 0;
    const { verb, subject } = splitTitle(info.title);
    const [draft, setDraft] = useState(subject);
    const [notes, setNotesDraft] = useState(info.notes);
    useEffect(() => setNotesDraft(info.notes), [info.id, info.notes]);
    const inputRef = useRef(/** @type {HTMLInputElement | null} */ (null));
    useEffect(() => setDraft(subject), [info.id, subject]);
    useEffect(() => {
        if (autoFocus) { inputRef.current?.focus(); inputRef.current?.select(); }
    }, [info.id, autoFocus]);

    const commit = () => {
        const next = joinTitle(verb, draft);
        // no verb yet: hold what's typed until one is picked (or typed first)
        if (next && next !== info.title && !splitTitle(next).verb) return;
        if (next && next !== info.title) onRename(next);
        else setDraft(subject);
    };
    /** @param {string} next */
    const apply = (next) => {
        const title = joinTitle(next, draft);
        if (title && title !== info.title) onRename(title);
        inputRef.current?.focus();
        inputRef.current?.select();
    };
    return html`
        <div className="alm-bar" onPointerDown=${(/** @type {Event} */ e) => e.stopPropagation()}>
            <span className=${`alm-bar-id state-${info.state}${info.standby ? ' standby' : ''}`}>${info.group ? `${info.group} › ` : ''}${info.id}</span>
            <${VerbSelect} key=${info.id} kind="quest" verb=${verb} onPick=${apply} />
            <input
                ref=${inputRef}
                className="alm-bar-title"
                value=${draft}
                maxLength=${200}
                aria-label="Quest subject"
                placeholder="Subject"
                onInput=${(/** @type {any} */ e) => setDraft(e.target.value)}
                onBlur=${commit}
                onKeyDown=${(/** @type {KeyboardEvent} */ e) => {
                    if (e.key === 'Enter') /** @type {HTMLInputElement} */ (e.target).blur();
                    if (e.key === 'Escape') { setDraft(subject); /** @type {HTMLInputElement} */ (e.target).blur(); }
                }}
            />
            <span className="alm-diff" role="radiogroup" aria-label="Difficulty">
                ${DIFFICULTIES.map((d) => html`
                    <button key=${d.level} role="radio" aria-checked=${info.difficulty === d.level} className=${info.difficulty >= d.level ? 'on' : ''}
                        disabled=${d.level < levels[0] || d.level > levels[1]}
                        title=${`Difficulty ${d.level}: ${d.vessel}. ${d.hint}`} onClick=${() => d.level !== info.difficulty && onDifficulty(d.level)}>◆</button>`)}
                <span className="alm-diff-name">${DIFFICULTIES[info.difficulty - 1]?.vessel}</span>
            </span>
            ${isGroup
                ? html`<span className="alm-bar-locked" title="A broken-down quest is done when all its members are">
                    ${info.state === 'locked' ? 'Locked · ' : ''}${info.chainsBroken}/${info.chains} broken</span>`
                : info.state === 'locked'
                ? html`<span className="alm-bar-locked" title=${`Waiting on: ${waiting.join(', ')}`}>Locked</span>`
                : html`<select className=${`alm-status ${status}`} value=${status} aria-label="Quest status"
                    title=${STATUS.find((x) => x.key === status)?.hint}
                    onChange=${(/** @type {any} */ e) => onStatus(e.target.value)}>
                    ${STATUS.filter((x) => info.state !== 'done' || x.key === 'done' || x.key === 'ready').map((x) => html`
                        <option key=${x.key} value=${x.key}>${info.state === 'done' && x.key === 'ready' ? '↺ Not done' : x.label}</option>`)}
                  </select>`}
            <button className=${`btn ${trace === 'up' ? 'on' : ''}`} aria-pressed=${trace === 'up'} disabled=${!upCount} onClick=${() => onTrace('up')}
                title="Held up by: light every unfinished quest it waits on, all the way back">⇠ Blocked by${upCount ? ` ${upCount}` : ''}</button>
            <button className=${`btn ${trace === 'down' ? 'on' : ''}`} aria-pressed=${trace === 'down'} disabled=${!downCount} onClick=${() => onTrace('down')}
                title="Holds up: light every unfinished quest waiting on it, all the way forward">Holds up${downCount ? ` ${downCount}` : ''} ⇢</button>
            ${isGroup && html`
                <button className=${`btn ${opened ? 'on' : ''}`} onClick=${onToggleOpen} title=${opened ? 'Close it: one vessel again' : 'Open it: its members, on its arena'}>${opened ? '⊖ Close' : '⊕ Open'}</button>
                <button className="btn" onClick=${onAddMember} title="Add a member: one more easy piece of it">+ Member</button>`}
            ${info.group && html`<button className="btn" onClick=${onCloseGroup} title=${`Close ${info.group}: one vessel again (Esc)`}>⊖ Close ${info.group}</button>`}
            ${onDecompose && html`<button className="btn alm-decompose" onClick=${onDecompose}
                title="Break it down: a boss becomes a group of easier quests, done when they all are">⚔ Decompose</button>`}
            <button className=${`btn ${linking ? 'on' : ''}`} onClick=${onLink}
                title="Then click another quest to make it come after this one (click a linked one to unlink)">⟶ Link</button>
            <button className="btn" onClick=${onAddNext} title="Add a quest that comes after this one">+ Next</button>
            <button className="btn ghost alm-delete" onClick=${onDelete} title="Delete this quest">✕</button>
            <textarea className="alm-bar-notes" rows=${notes ? 3 : 1} maxLength=${2000} placeholder="Notes (optional)…" aria-label="Quest notes"
                value=${notes} spellCheck=${true}
                onInput=${(/** @type {any} */ e) => setNotesDraft(e.target.value)}
                onBlur=${() => { if (notes.trim() !== info.notes) onNotes(notes); }}
                onKeyDown=${(/** @type {KeyboardEvent} */ e) => {
                    if (e.key === 'Escape') { setNotesDraft(info.notes); /** @type {HTMLElement} */ (e.target).blur(); }
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) /** @type {HTMLElement} */ (e.target).blur();
                }}></textarea>
            <div className="alm-bar-skills"><${EntityPicker} key=${info.id} ids=${info.skills} types=${SKILL} placeholder="+ A skill it practices…"
                onAdd=${(/** @type {string} */ id) => onSkills([...info.skills, id])} onRemove=${(/** @type {string} */ id) => onSkills(info.skills.filter((s) => s !== id))} /></div>
        </div>
    `;
}

/**
 * The Anvil: the selected adventure's action roadmap. Follows the selection like the
 * node card. Edit in 3D (select, link, add, complete) or as text in the Scripter panel.
 */
export function AlembicPanel() {
    const item = useWorkspaceStore((s) => (s.selectedItemId ? s.itemsById[s.selectedItemId] : null));
    const saveRoadmap = useWorkspaceStore((s) => s.saveRoadmap);
    const roadmapError = useWorkspaceStore((s) => s.roadmapError);
    const showPanel = useWorkspaceStore((s) => s.showPanel);
    const verbs = useWorkspaceStore((s) => s.verbs); // quest labels show them
    const pins = useWorkspaceStore((s) => s.pins);
    const togglePin = useWorkspaceStore((s) => s.togglePin);

    const adventure = item?.kind === 'adventure' ? item : null;
    const roadmap = orEmpty(adventure?.roadmap);
    // groups shown opened up (view state, kept per adventure)
    const [openSets, setOpenSets] = useState(() => /** @type {Map<string, Set<string>>} */ (new Map()));
    const open = useMemo(() => (adventure ? openSets.get(adventure.id) ?? loadOpen(adventure.id) : new Set()), [openSets, adventure?.id]);
    /** @param {Set<string>} next */
    const setOpen = (next) => {
        if (!adventure) return;
        setOpenSets((m) => new Map(m).set(adventure.id, next));
        localStorage.setItem(`anvil.open.${adventure.id}`, JSON.stringify([...next]));
    };
    // Tidy: one layout from scratch (no history), framed afresh
    const [tidyCount, setTidyCount] = useState(0);
    const tidied = useRef({ count: 0, refit: false });
    const analysis = useMemo(() => {
        const fresh = tidied.current.count !== tidyCount;
        if (fresh) tidied.current = { count: tidyCount, refit: true };
        return analyze(roadmap, { previous: fresh || !adventure ? null : loadLayout(adventure.id), open });
    }, [roadmap, adventure?.id, tidyCount, open]);
    useEffect(() => { if (adventure && analysis.visible.length) storeLayout(adventure.id, analysis.slots); }, [analysis]);
    const titles = useMemo(() => new Map(roadmap.actions.map((a) => [a.id, a.title])), [roadmap]);

    const hostRef = useRef(/** @type {HTMLDivElement | null} */ (null));
    const sceneRef = useRef(/** @type {any} */ (null));
    const [status, setStatus] = useState(/** @type {'loading' | 'ready' | 'error'} */ ('loading'));
    const [selected, setSelected] = useState(/** @type {string | null} */ (null));
    const [linkFrom, setLinkFrom] = useState(/** @type {string | null} */ (null));
    const [notice, setNotice] = useState(/** @type {string | null} */ (null));
    const [focusTitle, setFocusTitle] = useState(false);
    const [pipes, setPipes] = useState(() => (localStorage.getItem('anvil.pipes') === 'spline' ? 'spline' : 'square'));
    useEffect(() => { localStorage.setItem('anvil.pipes', pipes); sceneRef.current?.setPipeStyle(pipes); }, [pipes, status]);
    const [trace, setTrace] = useState(/** @type {'up' | 'down' | null} */ (null));
    useEffect(() => setTrace(null), [selected, adventure?.id]);

    // a new adventure: drop the action selection, reframe the view
    const shownId = useRef(/** @type {string | null} */ (null));
    const refit = shownId.current !== (adventure?.id ?? null) || tidied.current.refit;
    useEffect(() => {
        setSelected(null);
        setLinkFrom(null);
        setNotice(null);
    }, [adventure?.id]);

    const selectedInfo = selected ? analysis.byId.get(selected) ?? null : null;

    /** @param {Roadmap} next */
    const save = (next) => { if (adventure) saveRoadmap(adventure.id, next); };
    /** @param {string} msg */
    const flash = (msg) => {
        setNotice(msg);
        clearTimeout(/** @type {any} */ (flash).t);
        /** @type {any} */ (flash).t = setTimeout(() => setNotice(null), 3200);
    };

    // The scene is created once; it calls the latest handlers through this ref.
    const handlers = useRef({
        select: (/** @type {string | null} */ id) => {},
        activate: (/** @type {string} */ id) => {},
    });
    handlers.current.select = (id) => {
        setFocusTitle(false);
        if (linkFrom && id && id !== linkFrom) {
            const { roadmap: next, error } = toggleLink(roadmap, linkFrom, id);
            if (error) flash(error);
            else save(next);
            setLinkFrom(null);
            setSelected(id);
            return;
        }
        setLinkFrom(null);
        setSelected(id);
    };
    handlers.current.activate = (id) => {
        const info = analysis.byId.get(id);
        if (!info) return;
        if (info.members.length) { toggleOpen(id); return; } // a group isn't completed by hand: it opens and closes
        if (info.state === 'locked') {
            flash(`${info.id} is locked: finish ${info.parents.filter((p) => analysis.byId.get(p)?.state !== 'done').join(', ')} first`);
            return;
        }
        save(toggleDone(roadmap, id));
    };

    // Load three.js + the scene only when this panel opens.
    useEffect(() => {
        let disposed = false;
        // ?v= forces one fresh download past a copy cached before the server sent
        // Cache-Control: no-cache (a hard reload doesn't bypass the cache for lazy imports).
        // @ts-ignore -- the query string hides the module's path from the type checker
        import('../../lib/alembicScene.js?v=15')
            .then(({ AlembicScene }) => {
                if (disposed || !hostRef.current) return;
                sceneRef.current = new AlembicScene(hostRef.current, {
                    onSelect: (/** @type {string | null} */ id) => handlers.current.select(id),
                    onActivate: (/** @type {string} */ id) => handlers.current.activate(id),
                });
                setStatus('ready');
            })
            .catch((err) => {
                console.error('[alembic] failed to start', err);
                if (!disposed) setStatus('error');
            });
        return () => {
            disposed = true;
            sceneRef.current?.dispose();
            sceneRef.current = null;
        };
    }, []);

    // targets (chosen here or in the Crucible) stand in a spotlight
    const targetIds = pins.filter((p) => p.adventure === adventure?.id).map((p) => p.action);
    const targetKey = targetIds.join('|');

    // what the selected quest waits on and holds up (unfinished only); the chosen one is lit
    const chains = useMemo(() => (selected && analysis.byId.has(selected)
        ? { up: traceChain(analysis, selected, 'up'), down: traceChain(analysis, selected, 'down') }
        : { up: [], down: [] }), [analysis, selected]);
    const traceIds = trace ? chains[trace] : null;
    const traceKey = trace ? `${trace}:${traceIds?.join('|')}` : '';

    // the actions' colours follow the adventure's matter (roadmapColors)
    const colors = roadmapColors(adventure?.phase ?? 'decomposing');
    const dormant = !!adventure && isDormant(adventure);
    useEffect(() => { sceneRef.current?.setDormant(dormant); }, [dormant, status]);
    useEffect(() => {
        if (!sceneRef.current) return;
        sceneRef.current.setColors(colors.todo, colors.done);
        sceneRef.current.update(analysis, { selectedId: selected, linkFromId: linkFrom, targetIds, traceIds, refit });
        shownId.current = adventure?.id ?? null;
        tidied.current.refit = false;
    }, [analysis, selected, linkFrom, status, adventure?.id, colors.todo, colors.done, verbs, targetKey, traceKey]);

    // finishing the last action makes every still flare
    const wasComplete = useRef({ id: /** @type {string | null} */ (null), complete: false });
    useEffect(() => {
        const prev = wasComplete.current;
        if (adventure && prev.id === adventure.id && !prev.complete && analysis.complete) sceneRef.current?.celebrate();
        wasComplete.current = { id: adventure?.id ?? null, complete: analysis.complete };
    }, [analysis.complete, adventure?.id]);

    // Esc closes the selected (or selected member's) open group
    const closable = selectedInfo ? (selectedInfo.group ?? (open.has(selectedInfo.id) ? selectedInfo.id : null)) : null;
    useEffect(() => {
        if (linkFrom || !closable) return;
        const onKey = (/** @type {KeyboardEvent} */ e) => {
            const tag = /** @type {HTMLElement | null} */ (e.target)?.tagName;
            if (e.key === 'Escape' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') toggleOpen(closable);
        };
        const win = focusedWindow();
        win.addEventListener('keydown', onKey);
        return () => win.removeEventListener('keydown', onKey);
    }, [linkFrom, closable, open, selected]);

    // Esc leaves link mode
    useEffect(() => {
        if (!linkFrom) return;
        const onKey = (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Escape') setLinkFrom(null); };
        const win = focusedWindow(); // the panel's window (it may be popped out)
        win.addEventListener('keydown', onKey);
        return () => win.removeEventListener('keydown', onKey);
    }, [linkFrom]);

    useEffect(() => { if (roadmapError) flash(roadmapError); }, [roadmapError]);

    /** Open or close a group; closing it while one of its members is selected selects the group. @param {string} id */
    const toggleOpen = (id) => {
        const next = new Set(open);
        if (next.has(id)) {
            next.delete(id);
            if (selected && analysis.byId.get(selected)?.group === id) setSelected(id);
        } else next.add(id);
        setOpen(next);
    };

    /** Break a boss down (or add to a group): a new easy member, the group opened, its title ready to type. @param {string} id */
    const addTo = (id) => {
        const { roadmap: next, id: member } = addMember(roadmap, id, joinTitle(FIRST_VERB, 'New quest'));
        if (!next || !member) return;
        save(next);
        if (!open.has(id)) setOpen(new Set([...open, id]));
        setSelected(member);
        setLinkFrom(null);
        setFocusTitle(true);
    };

    /** @param {string | null} parentId */
    const add = (parentId) => {
        const { roadmap: next, id } = addAction(roadmap, joinTitle(FIRST_VERB, 'New quest'), parentId);
        save(next);
        setSelected(id);
        setLinkFrom(null);
        setFocusTitle(true);
    };

    /**
     * Set a quest's status. Standing by takes it off the targets (its adventure stays alloy:
     * backend/services/roadmap.py); done and undone go through the roadmap like a double-click.
     * @param {import('../../lib/roadmap.js').ActionInfo} info @param {QuestStatus} next
     */
    const changeStatus = (info, next) => {
        if (!adventure) return;
        if (next === 'done' || info.state === 'done') {
            if ((next === 'done') !== (info.state === 'done')) handlers.current.activate(info.id);
            return;
        }
        if (info.standby !== (next === 'standby')) save(setStandby(roadmap, info.id, next === 'standby'));
        const pinned = pins.some((p) => p.adventure === adventure.id && p.action === info.id);
        if (pinned !== (next === 'target')) togglePin(adventure.id, info.id);
    };

    const target = adventure ? promotionTarget(adventure.phase) : null;
    const pct = analysis.total ? Math.round((analysis.doneCount / analysis.total) * 100) : 0;

    return html`
        <div className="panel-body alembic" style=${{ '--todo': colors.todo, '--done': colors.done }}>
            <div className="alm-host" ref=${hostRef}></div>
            ${status === 'ready' && analysis.actions.length > 0 && html`
                <button className="btn view-home" title="Frame everything" onClick=${() => sceneRef.current?.fit(analysis)}>⌂</button>
            `}

            ${status !== 'ready' && html`
                <div className="map-status">${status === 'loading' ? 'Raising the Anvil…' : 'Anvil failed to load (see console)'}</div>
            `}

            ${status === 'ready' && !adventure && html`
                <div className="nc-empty alm-overlay-empty">
                    ${item ? 'Raw events have no roadmap' : 'Nothing selected'}
                    <small>${item ? 'Pass it first: it becomes concentrate' : 'Select an adventure to break it into quests'}</small>
                </div>
            `}

            ${status === 'ready' && adventure && html`
                <div className="alm-hud" onPointerDown=${(/** @type {Event} */ e) => e.stopPropagation()}>
                    ${analysis.total > 0 && html`
                        <span className="alm-progress" title=${`${analysis.bottlenecks.length} ready now`}>
                            <b>${analysis.doneCount}</b> / ${analysis.total} hammered${analysis.actions.some((a) => a.standby) ? ` · ${analysis.actions.filter((a) => a.standby).length} standing by` : ''}
                            <span className="alm-meter"><i style=${{ width: `${pct}%` }}></i></span>
                        </span>
                    `}
                    <button className="cls-layer" onClick=${() => add(null)} title="Add a quest that doesn't depend on anything">+ Quest</button>
                    <button className="cls-layer" onClick=${() => showPanel('scripter')} title="Edit the roadmap as text in the Scripter">Script ⟶</button>
                    ${analysis.total > 1 && html`<button className="cls-layer" onClick=${() => setTidyCount((n) => n + 1)}
                        title="Lay the roadmap out afresh: fewest crossings, evenly spaced. Edits otherwise keep quests where they are">✧ Tidy</button>`}
                    <button className="cls-layer" onClick=${() => setPipes(pipes === 'square' ? 'spline' : 'square')}
                        title=${`Pipes run ${pipes === 'square' ? 'square' : 'as curves'}: click for ${pipes === 'square' ? 'curves' : 'square'}`}>${pipes === 'square' ? '⌐ Square' : '∿ Spline'}</button>
                    <${BountyControl} key=${adventure.id} adventure=${adventure} />
                </div>

                ${analysis.total === 0 && html`
                    <div className="alm-empty" onPointerDown=${(/** @type {Event} */ e) => e.stopPropagation()}>
                        <span>No roadmap yet</span>
                        <small>Break this adventure into quests: what has to happen, and in what order?</small>
                        <div>
                            <button className="btn" onClick=${() => add(null)}>+ First quest</button>
                            <button className="btn ghost" onClick=${() => showPanel('scripter')}>Write a script</button>
                        </div>
                    </div>
                `}

                ${linkFrom && html`<div className="alm-notice link">Click the quest that comes after ${linkFrom} · click a linked one to unlink · Esc to cancel</div>`}
                ${!linkFrom && notice && html`<div className="alm-notice">${notice}</div>`}
                ${!linkFrom && !notice && dormant && html`<div className="alm-notice dormant">❄ Dormant${adventure.dormant_until
                    ? ` until ${new Date(`${adventure.dormant_until}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}: out of the Crucible for now</div>`}

                <div className="alm-bottom">
                    ${analysis.complete && target && html`<${PromoteButton} key=${adventure.id} adventureId=${adventure.id} target=${target} />`}
                    ${selectedInfo && html`
                        <${ActionBar}
                            info=${selectedInfo}
                            waiting=${selectedInfo.parents.filter((p) => analysis.byId.get(p)?.state !== 'done').map((p) => `${p} ${titles.get(p) ?? ''}`.trim())}
                            status=${selectedInfo.state === 'done' ? 'done' : selectedInfo.standby ? 'standby'
                                : pins.some((p) => p.adventure === adventure.id && p.action === selectedInfo.id) ? 'target' : 'ready'}
                            onStatus=${(/** @type {QuestStatus} */ next) => changeStatus(selectedInfo, next)}
                            trace=${trace}
                            upCount=${chains.up.length}
                            downCount=${chains.down.length}
                            onTrace=${(/** @type {'up' | 'down'} */ way) => setTrace(trace === way ? null : way)}
                            linking=${linkFrom === selectedInfo.id}
                            autoFocus=${focusTitle}
                            onRename=${(/** @type {string} */ t) => save(renameAction(roadmap, selectedInfo.id, t))}
                            onNotes=${(/** @type {string} */ t) => save(setNotes(roadmap, selectedInfo.id, t))}
                            onSkills=${(/** @type {string[]} */ ids) => save(setSkills(roadmap, selectedInfo.id, ids))}
                            onDifficulty=${(/** @type {number} */ level) => save(setDifficulty(roadmap, selectedInfo.id, level))}
                            levels=${difficultyRange(roadmap, selectedInfo.id)}
                            opened=${open.has(selectedInfo.id)}
                            onToggleOpen=${() => toggleOpen(selectedInfo.id)}
                            onDecompose=${canDecompose(roadmap, selectedInfo.id) && !selectedInfo.members.length ? () => addTo(selectedInfo.id) : null}
                            onAddMember=${() => addTo(selectedInfo.id)}
                            onCloseGroup=${() => selectedInfo.group && toggleOpen(selectedInfo.group)}
                            onLink=${() => setLinkFrom(linkFrom === selectedInfo.id ? null : selectedInfo.id)}
                            onAddNext=${() => add(selectedInfo.id)}
                            onDelete=${() => {
                                const n = selectedInfo.members.length;
                                if (n && !focusedWindow().confirm(`Delete ${selectedInfo.id} and its ${n} ${n === 1 ? 'member' : 'members'}?`)) return;
                                save(removeAction(roadmap, selectedInfo.id));
                                setSelected(null);
                            }}
                        />
                    `}
                    ${!selectedInfo && analysis.total > 0 && html`
                        <div className="cls-hint alm-hint">Click: select · double-click: complete (a group: open / close) · left-drag: rotate · right-drag: move · scroll: zoom</div>
                    `}
                </div>
            `}
        </div>
    `;
}
