"""Action roadmaps (the Anvil): one dependency graph of actions per adventure.

The interface calls actions quests. A roadmap is stored on its adventure as JSON:

    {"actions": [{"id": "A1", "title": "Buy tickets", "notes": "...", "skills": [...], "standby": true,
                  "difficulty": 4}, ...],
                                         # notes, skills (ids), standby and difficulty optional; standby:
                                         # set by hand when only waiting is left (it still blocks what
                                         # follows); difficulty 1-5, 3 (the default) not stored
     "edges":   [["A1", "A2"], ...],     # A1 must be done before A2
     "done":    ["A1", ...]}

A decomposed action is a group: its members carry {"group": "<its id>"}. One level deep; the
group is difficulty 4-5 and each member easier; links touching a member stay inside its group;
a member also waits on its group's prerequisites; the group is done exactly when all its
members are, and is never itself a quest (not counted, never standing by).

An action is locked until every action pointing to it is done. Its "bottlenecks"
(incomplete actions whose prerequisites are all done) are the quests in the quest log;
the frontend works those out (frontend/js/lib/roadmap.js), the server only keeps the
graph valid: known ids, no self-links, no cycles, and nothing done behind an
unfinished prerequisite.

The roadmap also moves its adventure (the user's rule, resources/UPGRADES_PLAN.md U3), for
adventures in the Anvil or later (never queued, classifying or killed): no action done
-> armature (decomposing), or alloy if one is a target or standing by; some done -> alloy (constructing); all done -> stays where it
is (promotion to animus is the Promote button), except a armature becomes alloy. So
un-completing an action on an animus, artifact or relic sends it back to alloy. Moving an
adventure by hand to animus or later marks every action done (triage.set_phase).
"""

import re
import uuid
from typing import Any

from backend.db.base import SessionLocal
from backend.db.queries import list_adventures
from backend.services import ledger
from backend.services.hub import hub
from backend.services.targets import is_targeted, standing_by
from backend.services.triage import NotFound, _get_adventure, _leave_treasury, _set_phase

MAX_ACTIONS = 200
# phases whose adventure the roadmap moves (see phase_for)
ROADMAP_PHASES = ("decomposing", "constructing", "consuming", "completed", "decommissioned")

MAX_TITLE = 200
MAX_NOTES = 2000
MAX_SKILLS = 10
DEFAULT_DIFFICULTY = 3
ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,40}$")


class InvalidRoadmap(Exception):
    pass


def find_cycle(ids: list[str], edges: list[tuple[str, str]]) -> list[str] | None:
    """A cycle in the graph as a list of ids (first repeated at the end), or None."""
    children: dict[str, list[str]] = {i: [] for i in ids}
    for a, b in edges:
        children[a].append(b)
    state: dict[str, int] = {}  # 1 = on the current path, 2 = finished
    path: list[str] = []

    def visit(node: str) -> list[str] | None:
        state[node] = 1
        path.append(node)
        for child in children[node]:
            if state.get(child) == 1:
                return path[path.index(child):] + [child]
            if child not in state and (found := visit(child)):
                return found
        path.pop()
        state[node] = 2
        return None

    for node in ids:
        if node not in state and (found := visit(node)):
            return found
    return None


def difficulty_of(action: dict[str, Any]) -> int:
    return action.get("difficulty") or DEFAULT_DIFFICULTY


def groups_of(actions: list[dict[str, Any]]) -> dict[str, list[str]]:
    """Each group (a decomposed action) -> its members' ids."""
    members: dict[str, list[str]] = {}
    for a in actions:
        if a.get("group"):
            members.setdefault(a["group"], []).append(a["id"])
    return members


def quests(roadmap: dict[str, Any] | None) -> list[dict[str, Any]]:
    """The actions that are quests: all but groups (a group is done when its members are)."""
    actions = (roadmap or {}).get("actions") or []
    groups = groups_of(actions)
    return [a for a in actions if a["id"] not in groups]


def normalize(raw: dict[str, Any]) -> dict[str, Any]:
    """Check a roadmap and return its clean form; raises InvalidRoadmap.

    Duplicate edges are dropped, `done` keeps only known ids, and an action marked done
    while one of its prerequisites isn't loses its mark (the same cascade as the UI); a group
    is done exactly when all its members are.
    """
    actions = raw.get("actions") or []
    if len(actions) > MAX_ACTIONS:
        raise InvalidRoadmap(f"at most {MAX_ACTIONS} quests")
    clean_actions: list[dict[str, Any]] = []
    seen: set[str] = set()
    for action in actions:
        action_id = str(action.get("id", ""))
        title = str(action.get("title", "")).strip()
        if not ID_PATTERN.match(action_id):
            raise InvalidRoadmap(f"bad quest id {action_id!r} (letters, digits, - and _ only)")
        if action_id in seen:
            raise InvalidRoadmap(f"quest {action_id} appears twice")
        seen.add(action_id)
        clean: dict[str, Any] = {"id": action_id, "title": (title or action_id)[:MAX_TITLE]}
        notes = str(action.get("notes") or "").strip()
        if notes:
            clean["notes"] = notes[:MAX_NOTES]
        skills = list(dict.fromkeys(str(s) for s in action.get("skills") or []))
        if any(not ID_PATTERN.match(s) for s in skills):
            raise InvalidRoadmap(f"quest {action_id} has a bad skill id")
        if skills:
            clean["skills"] = skills[:MAX_SKILLS]
        if action.get("standby") is True:
            clean["standby"] = True
        difficulty = action.get("difficulty")
        if difficulty is not None:
            if not isinstance(difficulty, int) or isinstance(difficulty, bool) or not 1 <= difficulty <= 5:
                raise InvalidRoadmap(f"quest {action_id}: difficulty goes from 1 to 5")
            if difficulty != DEFAULT_DIFFICULTY:
                clean["difficulty"] = difficulty
        group = action.get("group")
        if group is not None and group != "":
            clean["group"] = str(group)
        clean_actions.append(clean)

    by_id = {a["id"]: a for a in clean_actions}
    for a in clean_actions:
        if "group" not in a:
            continue
        g = by_id.get(a["group"])
        if a["group"] == a["id"]:
            raise InvalidRoadmap(f"{a['id']} can't be inside itself")
        if g is None:
            raise InvalidRoadmap(f"{a['id']} is in {a['group']}, which doesn't exist")
        if "group" in g:
            raise InvalidRoadmap(f"{g['id']} is inside {g['group']}: groups go one level deep")
    members = groups_of(clean_actions)
    for gid, ms in members.items():
        if difficulty_of(by_id[gid]) < 4:
            raise InvalidRoadmap(f"{gid} needs difficulty 4 or 5 to be broken down")
        for m in ms:
            if difficulty_of(by_id[m]) >= difficulty_of(by_id[gid]):
                raise InvalidRoadmap(f"{m} must be easier than {gid}")
    member_of = {m: g for g, ms in members.items() for m in ms}

    ids = [a["id"] for a in clean_actions]
    edges: list[tuple[str, str]] = []
    for edge in raw.get("edges") or []:
        if len(edge) != 2:
            raise InvalidRoadmap("each link needs a source and a target")
        a, b = str(edge[0]), str(edge[1])
        if a not in seen or b not in seen:
            raise InvalidRoadmap(f"link {a} --> {b} names an unknown quest")
        if a == b:
            raise InvalidRoadmap(f"quest {a} can't depend on itself")
        if (a in member_of or b in member_of) and member_of.get(a) != member_of.get(b):
            raise InvalidRoadmap(f"{a} --> {b}: a link to a member stays inside its group")
        if (a, b) not in edges:
            edges.append((a, b))
    if cycle := find_cycle(ids, edges):
        raise InvalidRoadmap("cycle: " + " --> ".join(cycle))

    parents: dict[str, list[str]] = {i: [] for i in ids}
    for a, b in edges:
        parents[b].append(a)
    done = {str(d) for d in raw.get("done") or []} & seen

    def ready(action_id: str) -> bool:  # a member also waits on its group's prerequisites
        own = all(p in done for p in parents[action_id])
        group = member_of.get(action_id)
        return own and (group is None or all(p in done for p in parents[group]))

    changed = True
    while changed:  # nothing done behind an unfinished prerequisite; a group done iff its members are
        changed = False
        for action_id in list(done):
            if not ready(action_id) or (action_id in members and not all(m in done for m in members[action_id])):
                done.discard(action_id)
                changed = True
        for gid, ms in members.items():
            if gid not in done and all(m in done for m in ms) and ready(gid):
                done.add(gid)
                changed = True

    for action in clean_actions:  # standing by only means something before it's done, and never for a group
        if action["id"] in done or action["id"] in members:
            action.pop("standby", None)

    return {
        "actions": clean_actions,
        "edges": [list(e) for e in edges],
        "done": [i for i in ids if i in done],  # in action order
    }


def phase_for(phase: str, roadmap: dict[str, Any] | None, targeted: bool = False) -> str:
    """The phase an adventure belongs in given its roadmap (see the module docstring).
    `targeted`: one of its quests is a target, so building has begun (services/targets.py); so
    has it when one is standing by (you've done your part, only waiting is left)."""
    if phase not in ROADMAP_PHASES or not roadmap or not roadmap.get("actions"):
        return phase
    ticked = set(roadmap.get("done") or [])
    todo = quests(roadmap)  # groups aren't quests
    total, done = len(todo), sum(1 for a in todo if a["id"] in ticked)
    if done == 0:
        return "constructing" if targeted or standing_by(roadmap) else "decomposing"
    if done < total:
        return "constructing"
    return "constructing" if phase == "decomposing" else phase


async def save_roadmap(adventure_id: uuid.UUID, raw: dict[str, Any] | None) -> dict[str, Any] | None:
    """Replace an adventure's roadmap (None or no actions clears it), move the adventure
    if the roadmap says so (phase_for), then broadcast."""
    roadmap = normalize(raw) if raw else None
    if roadmap is not None and not roadmap["actions"]:
        roadmap = None
    async with SessionLocal() as session:
        adventure = await _get_adventure(session, adventure_id)
        adventure.roadmap = roadmap
        target = phase_for(adventure.phase, roadmap, await is_targeted(session, adventure))
        if target != adventure.phase:
            await _leave_treasury(session, adventure, target)
            _set_phase(adventure, target)  # logged as a transition like any phase change
        paid = await ledger.settle(session, adventure)
        await session.commit()
        adventures = await list_adventures(session)
    await hub.broadcast("adventures", adventures=adventures)
    if paid:
        await ledger.broadcast()
    return roadmap


__all__ = ["InvalidRoadmap", "NotFound", "find_cycle", "groups_of", "normalize", "phase_for", "quests", "save_roadmap"]
