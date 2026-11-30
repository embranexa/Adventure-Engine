"""The Dungeon: rooms where experience is farmed by repeatable drills, not adventures.

- A room is a deity (by id) or Health (HEALTH_ROOM: Mastery's root, no deity). A room with no
  drills is dormant.
- A drill is a ladder (each run is an encounter that ends at a depth: balked, repelled, sparked,
  kindled, bound, allied) or a tally (each run is done, with an optional amount in its unit).
- A ward is a vow to abstain (its `vow`, kept `since`): each run is an urge held or a relapse
  (outcome), with an optional reflection on what led to it and what it did.
- An encounter's depth can be advanced (or corrected) later; every change is a RunStep.
- Experience and favor are derived in the frontend (js/lib/dungeon.js); nothing here scores.
Every change is broadcast as `dungeon` with the whole state (it's small).
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.db.base import SessionLocal, utcnow
from backend.db.models import (ARCHETYPES, DRILL_KINDS, ENCOUNTER_DEPTHS, HEALTH_ROOM, WARD_OUTCOMES, WARD_TEXTS, WARD_TRIGGERS, AppState, Drill, Entity, Run,
                               RunStep)
from backend.services.hub import hub


class InvalidDungeon(Exception):
    pass


class NotFound(Exception):
    pass


def _iso(d: datetime | None) -> str | None:
    return d.isoformat() if d else None


def drill_to_dict(d: Drill) -> dict[str, Any]:
    return {"id": str(d.id), "room": d.room, "name": d.name, "kind": d.kind, "unit": d.unit, "skills": d.skills or [],
            "vow": d.vow, "since": _iso(d.since), "created_at": _iso(d.created_at)}


def run_to_dict(r: Run, steps: list[RunStep]) -> dict[str, Any]:
    return {"id": str(r.id), "drill_id": str(r.drill_id), "at": _iso(r.at), "depth": r.depth, "amount": r.amount, "outcome": r.outcome, "reflection": r.reflection, "note": r.note, "player_id": r.player_id, "created_at": _iso(r.created_at),
            "steps": [{"at": _iso(s.at), "from": s.from_depth, "to": s.to_depth} for s in steps]}


async def read(session: AsyncSession) -> dict[str, Any]:
    drills = (await session.scalars(select(Drill).order_by(Drill.created_at))).all()
    runs = (await session.scalars(select(Run).order_by(Run.at))).all()
    steps: dict[uuid.UUID, list[RunStep]] = {}
    for s in (await session.scalars(select(RunStep).order_by(RunStep.id))).all():
        steps.setdefault(s.run_id, []).append(s)
    return {"drills": [drill_to_dict(d) for d in drills], "runs": [run_to_dict(r, steps.get(r.id, [])) for r in runs]}


async def _broadcast(session: AsyncSession) -> dict[str, Any]:
    state = await read(session)
    await hub.broadcast("dungeon", dungeon=state)
    return state


# --- checks ---

def _text(field: str, value: Any, limit: int, required: bool = False) -> str | None:
    text = str(value).strip() if value is not None else ""
    if not text:
        if required:
            raise InvalidDungeon(f"{field} is required")
        return None
    if len(text) > limit:
        raise InvalidDungeon(f"{field} is too long (max {limit} characters)")
    return text


def _uuid(field: str, value: Any) -> uuid.UUID:
    try:
        return uuid.UUID(str(value))
    except ValueError:
        raise InvalidDungeon(f"{field} isn't an id") from None


async def _room(session: AsyncSession, room: Any) -> str:
    if room == HEALTH_ROOM:
        return room
    deity = await session.get(Entity, _uuid("room", room))
    if deity is None or deity.type != "deity":
        raise InvalidDungeon(f"a room is a deity or {HEALTH_ROOM}")
    return str(deity.id)


def _skills(value: Any) -> list[str]:
    if value in (None, []):
        return []
    if not isinstance(value, list) or len(value) > 12:
        raise InvalidDungeon("skills is a list of up to 12 skill ids")
    return list(dict.fromkeys(str(_uuid("skill", v)) for v in value))


def _depth(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value < len(ENCOUNTER_DEPTHS):
        raise InvalidDungeon(f"depth is 0 to {len(ENCOUNTER_DEPTHS) - 1} ({', '.join(ENCOUNTER_DEPTHS)})")
    return value


def _amount(value: Any) -> float | None:
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= 100_000:
        raise InvalidDungeon("amount is a number from 0")
    return float(value)


def _when(value: Any) -> datetime:
    try:
        at = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        raise InvalidDungeon("at is a date and time") from None
    if at.tzinfo is None:
        raise InvalidDungeon("at needs a time zone")
    if at > utcnow():
        raise InvalidDungeon("a run can't be in the future")
    return at


def _outcome(value: Any) -> str:
    if value not in WARD_OUTCOMES:
        raise InvalidDungeon(f"outcome is one of {', '.join(WARD_OUTCOMES)}")
    return value


def _reflection(value: Any) -> dict[str, Any] | None:
    """Only the known fields, each checked; empty ones are dropped."""
    if value in (None, {}):
        return None
    if not isinstance(value, dict):
        raise InvalidDungeon("reflection is an object")
    out: dict[str, Any] = {}
    triggers = value.get("triggers") or []
    if not isinstance(triggers, list) or any(t not in WARD_TRIGGERS for t in triggers):
        raise InvalidDungeon(f"triggers are some of {', '.join(WARD_TRIGGERS)}")
    if triggers:
        out["triggers"] = list(dict.fromkeys(triggers))
    intensity = value.get("intensity")
    if intensity is not None:
        if isinstance(intensity, bool) or not isinstance(intensity, int) or not 1 <= intensity <= 5:
            raise InvalidDungeon("intensity is 1 to 5")
        out["intensity"] = intensity
    shadow = value.get("shadow")
    if shadow:
        if shadow not in ARCHETYPES:
            raise InvalidDungeon("shadow is an archetype")
        out["shadow"] = shadow
    for field in WARD_TEXTS:
        text = _text(field, value.get(field), 1000)
        if text:
            out[field] = text
    return out or None


async def _player(session: AsyncSession, value: Any) -> str | None:
    if value in (None, ""):
        return None
    player = await session.get(Entity, _uuid("player", value))
    if player is None or player.type != "player":
        raise InvalidDungeon("that isn't a player")
    return str(player.id)


# --- drills ---

async def create_drill(fields: dict[str, Any]) -> dict[str, Any]:
    async with SessionLocal() as session:
        kind = fields.get("kind")
        if kind not in DRILL_KINDS:
            raise InvalidDungeon(f"kind is one of {', '.join(DRILL_KINDS)}")
        drill = Drill(id=uuid.uuid4(), room=await _room(session, fields.get("room")), name=_text("name", fields.get("name"), 200, True), kind=kind,
                      unit=_text("unit", fields.get("unit"), 20) if kind == "tally" else None, skills=_skills(fields.get("skills")),
                      vow=_text("vow", fields.get("vow"), 300) if kind == "ward" else None,
                      since=_when(fields["since"]) if kind == "ward" and fields.get("since") else None)
        session.add(drill)
        await session.commit()
        return await _broadcast(session)


async def update_drill(drill_id: uuid.UUID, changes: dict[str, Any]) -> dict[str, Any]:
    async with SessionLocal() as session:
        drill = await session.get(Drill, drill_id)
        if drill is None:
            raise NotFound("no such drill")
        if "name" in changes:
            drill.name = _text("name", changes["name"], 200, True)
        if "unit" in changes and drill.kind == "tally":
            drill.unit = _text("unit", changes["unit"], 20)
        if "skills" in changes:
            drill.skills = _skills(changes["skills"])
        if "vow" in changes and drill.kind == "ward":
            drill.vow = _text("vow", changes["vow"], 300)
        if "since" in changes and drill.kind == "ward":
            drill.since = _when(changes["since"]) if changes["since"] else None
        await session.commit()
        return await _broadcast(session)


async def delete_drill(drill_id: uuid.UUID) -> dict[str, Any]:
    """With its runs."""
    async with SessionLocal() as session:
        drill = await session.get(Drill, drill_id)
        if drill is None:
            raise NotFound("no such drill")
        ids = (await session.scalars(select(Run.id).where(Run.drill_id == drill_id))).all()
        await session.execute(delete(RunStep).where(RunStep.run_id.in_(ids)))   # SQLite may not cascade
        await session.execute(delete(Run).where(Run.drill_id == drill_id))
        await session.delete(drill)
        await session.commit()
        return await _broadcast(session)


# --- runs ---

async def log_run(fields: dict[str, Any]) -> dict[str, Any]:
    async with SessionLocal() as session:
        drill = await session.get(Drill, _uuid("drill", fields.get("drill_id")))
        if drill is None:
            raise NotFound("no such drill")
        run = Run(id=uuid.uuid4(), drill_id=drill.id, at=_when(fields["at"]) if fields.get("at") else utcnow(),
                  note=_text("note", fields.get("note"), 2000), player_id=await _player(session, fields.get("player_id")))
        if drill.kind == "ladder":
            run.depth = _depth(fields.get("depth"))
            session.add(run)
            session.add(RunStep(run_id=run.id, at=run.at, from_depth=None, to_depth=run.depth))
        elif drill.kind == "ward":
            run.outcome = _outcome(fields.get("outcome"))
            run.reflection = _reflection(fields.get("reflection"))
            session.add(run)
        else:
            run.amount = _amount(fields.get("amount"))
            session.add(run)
        await session.commit()
        state = await _broadcast(session)
        return {**state, "run_id": str(run.id)}


async def update_run(run_id: uuid.UUID, changes: dict[str, Any]) -> dict[str, Any]:
    async with SessionLocal() as session:
        run = await session.get(Run, run_id)
        if run is None:
            raise NotFound("no such run")
        drill = await session.get(Drill, run.drill_id)
        if "depth" in changes and drill.kind == "ladder":
            depth = _depth(changes["depth"])
            if depth != run.depth:
                session.add(RunStep(run_id=run.id, from_depth=run.depth, to_depth=depth))
                run.depth = depth
        if "amount" in changes and drill.kind == "tally":
            run.amount = _amount(changes["amount"])
        if "outcome" in changes and drill.kind == "ward":
            run.outcome = _outcome(changes["outcome"])
        if "reflection" in changes and drill.kind == "ward":
            run.reflection = _reflection(changes["reflection"])
        if "note" in changes:
            run.note = _text("note", changes["note"], 2000)
        if "player_id" in changes:
            run.player_id = await _player(session, changes["player_id"])
        if "at" in changes:
            run.at = _when(changes["at"])
        await session.commit()
        return await _broadcast(session)


async def delete_run(run_id: uuid.UUID) -> dict[str, Any]:
    async with SessionLocal() as session:
        run = await session.get(Run, run_id)
        if run is None:
            raise NotFound("no such run")
        await session.execute(delete(RunStep).where(RunStep.run_id == run_id))
        await session.delete(run)
        await session.commit()
        return await _broadcast(session)


# --- the first drills ---

# deity name (lowercase) or HEALTH_ROOM -> its drills: (name, kind, unit)
FIRST_DRILLS: dict[str, list[tuple[str, str, str | None]]] = {
    "lexa": [("Initiate conversation", "ladder", None)],
    "career": [("Initiate conversation", "ladder", None)],
    "gym": [("Go to the gym", "tally", "minutes")],
    "embra nexa": [("Practice performance", "tally", "minutes")],
    HEALTH_ROOM: [("Meditate", "tally", "minutes")],
}


async def seed() -> None:
    """Once (2026-11-29): the first drills. Movement and Family stay dormant."""
    await _seed_wards()
    async with SessionLocal() as session:
        if await session.get(AppState, "dungeon_seeded"):
            return
        rooms = {d.name.strip().lower(): str(d.id) for d in (await session.scalars(select(Entity).where(Entity.type == "deity"))).all()}
        rooms[HEALTH_ROOM] = HEALTH_ROOM
        for name, drills in FIRST_DRILLS.items():
            if name in rooms:
                session.add_all(Drill(id=uuid.uuid4(), room=rooms[name], name=n, kind=k, unit=u, skills=[]) for n, k, u in drills)
        session.add(AppState(key="dungeon_seeded", value=True))
        await session.commit()


# deity name (lowercase) -> its wards: (name, vow)
FIRST_WARDS: dict[str, list[tuple[str, str]]] = {
    "lexa": [("Abstinence", "Abstain from drinking elixir")],
}


async def _seed_wards() -> None:
    """Once (2026-11-30): the first wards."""
    async with SessionLocal() as session:
        if await session.get(AppState, "wards_seeded"):
            return
        rooms = {d.name.strip().lower(): str(d.id) for d in (await session.scalars(select(Entity).where(Entity.type == "deity"))).all()}
        for name, wards in FIRST_WARDS.items():
            if name in rooms:
                session.add_all(Drill(id=uuid.uuid4(), room=rooms[name], name=n, kind="ward", vow=v, skills=[]) for n, v in wards)
        session.add(AppState(key="wards_seeded", value=True))
        await session.commit()
