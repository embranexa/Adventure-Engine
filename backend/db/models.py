"""Database tables.

    event_sources  one row per harvester (luma, ...) with its sync status
    events         raw harvested events, unique per (source, api_id), each with a review state
    adventures     the events you kept and hand-made ones, each with a lifecycle phase
                   and an optional action roadmap
    entities        entities (deities, sites, players, organizations, skills, spells) that adventures link to (the Codex)
    adventure_entities  links between adventures and entities; a player's link is its place in the party
    entity_links   links between entities: a player's affinities, a site's wardens
    stewards       heralds and commissioners of an adventure
    party_log      every change of a player's status in a party
    enshrinings    the analysis of a completed adventure (the Treasury), sealed or draft
    moves          the moves of an enshrining, graded like a chess game's
    ambrosia       the Agora's ledger: every amount earned or taken back
    item_sheets    an adventure's 3D model; an item's purpose and effects (the Inventory)
    epitaphs       why a killed adventure died (the Necropolis)
    deposit_links  links dropped into the Deposit
    app_state      small JSON settings that must survive restarts (filters)
    geocache       place lookups (address / venue / city -> coordinates), so each is asked once
    transitions    log of every move between nodes of the signal chain (the twin's packets)

Stage names (Harvester, Centrifuge, Hopper, ...) are only for display: see
resources/classifier.md. The database stores the plain values below. Node ids (for the
transitions log) are in PHASE_NODES and the *_NODE constants.
"""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import JSON, Boolean, Date, Float, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from backend.db.base import Base, UTCDateTime, utcnow

# Raw event review states:
#   harvested (in its Harvester) | new (in the Centrifuge: Discovery shows these); in both, a
#   specimen or ore by what it lacks (services/grade.py)
#   assaying (a specimen in the Assayer)
#   passed (became an adventure)       | ignored (tailings, in the Sump)
REVIEW_STATES = ("harvested", "new", "assaying", "passed", "ignored")

# Adventure phases, in lifecycle order (display names in frontend/js/lifecycle.js)
PHASES = (
    "queued",          # Hopper      / concentrate
    "classifying",     # Athanor     / essence
    "decomposing",     # Anvil     / armature
    "constructing",    # Crucible    / alloy
    "consuming",       # Arena       / animus
    "completed",       # Treasury    / artifact
    "killed",          # Necropolis  / vestige
    "decommissioned",  # Archive     / relic
)
# Signal chain nodes (the twin): where each phase sits, and the other node ids. Same map in
# frontend/js/lifecycle.js. Harvesters are "harvester:<source name>".
PHASE_NODES = {
    "queued": "hopper",
    "classifying": "athanor",
    "decomposing": "anvil",
    "constructing": "crucible",
    "consuming": "arena",
    "completed": "treasury",
    "killed": "necropolis",
    "decommissioned": "archive",
}
OUTSIDE_NODE = "outside"        # where harvested events come from
CENTRIFUGE_NODE = "centrifuge"  # events "new"
ASSAYER_NODE = "assayer"        # events "assaying"
SUMP_NODE = "sump"              # events "ignored" that have no adventure
LODE_NODE = "lode"              # hand-made adventures enter here
CODEX_NODE = "codex"            # entities; links travel codex <-> athanor


def harvester_node(source_name: str) -> str:
    return f"harvester:{source_name}"

# Adventure types. Items have no when/where. Events do; a performance or battle may (a gig, not
# a song): without one it's exempt from the calendar, map, date/proximity filters and sweeper.
ADVENTURE_TYPES = ("event", "item", "performance", "battle")
WHEN_WHERE_TYPES = ("event", "performance", "battle")
# Flags an adventure can carry (any number), set by hand; display in frontend/js/lifecycle.js
ADVENTURE_FLAGS = ("important", "urgent", "favorite", "maybe", "dormant")  # dormant: out of the Crucible for now (was "waiting")

# Phases set by hand from the node card; "killed" only via kill, "decommissioned" only from "completed".
MANUAL_PHASES = ("queued", "classifying", "decomposing", "constructing", "consuming", "completed")
# An adventure still in one of these when its event ends was missed (-> killed automatically).
PRE_ARENA_PHASES = ("queued", "classifying", "decomposing", "constructing")


class EventSource(Base):
    __tablename__ = "event_sources"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    url: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="idle")  # idle | syncing | failed
    last_sync_time: Mapped[datetime | None] = mapped_column(UTCDateTime)
    last_error: Mapped[str | None] = mapped_column(Text)


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (UniqueConstraint("source_id", "api_id", name="uq_events_source_api"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    source_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("event_sources.id", ondelete="CASCADE"))
    api_id: Mapped[str] = mapped_column(String(500))  # the source's own id for the event
    title: Mapped[str] = mapped_column(String(500))
    start_time: Mapped[datetime] = mapped_column(UTCDateTime)
    end_time: Mapped[datetime | None] = mapped_column(UTCDateTime)
    timezone: Mapped[str | None] = mapped_column(String(64))  # IANA name, e.g. America/Los_Angeles
    url: Mapped[str] = mapped_column(Text)
    venue: Mapped[str | None] = mapped_column(String(500))
    address: Mapped[str | None] = mapped_column(String(500))  # null when the source hides it
    city: Mapped[str | None] = mapped_column(String(200))
    lat: Mapped[float | None] = mapped_column(Float)
    lon: Mapped[float | None] = mapped_column(Float)
    location_approximate: Mapped[bool] = mapped_column(Boolean, default=False)
    cover_url: Mapped[str | None] = mapped_column(Text)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # source-specific extras
    # what the Assayer found on its page: {at, outcome, why, url, fields, sources}. Its own column, as a
    # harvest overwrites the others; it only fills their gaps (queries.event_to_dict)
    assay: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    first_seen: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    # server_default only fills rows that existed before the column did; harvests insert "harvested"
    review: Mapped[str] = mapped_column(String(10), default="harvested", server_default="new")
    reviewed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Adventure(Base):
    """An adventure: crawled (linked to its raw event) or made by hand (no event).

    Event fields are read through, not copied. The adventure's own fields below are set by
    hand and win over the event's when not null: on a hand-made adventure they're all
    there is; on a crawled one they correct the source (see queries.adventure_to_dict).
    """

    __tablename__ = "adventures"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    # SET NULL keeps the adventure if its raw event row is ever removed
    event_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("events.id", ondelete="SET NULL"), unique=True)
    type: Mapped[str] = mapped_column(String(20), default="event")  # event | performance | item | ...
    title: Mapped[str | None] = mapped_column(String(500))
    description: Mapped[str | None] = mapped_column(Text)
    # when/where: WHEN_WHERE_TYPES only
    start_time: Mapped[datetime | None] = mapped_column(UTCDateTime)
    end_time: Mapped[datetime | None] = mapped_column(UTCDateTime)
    timezone: Mapped[str | None] = mapped_column(String(64))
    # whole days: start/end are the first and last day's local midnights (the last day counts)
    all_day: Mapped[bool | None] = mapped_column(Boolean)
    # repeats: {"freq": "weekly", "days": [0..6] (Monday = 0), "until": "YYYY-MM-DD" | null};
    # start/end give the first occurrence (its time of day and length)
    recurrence: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    # an artifact made from one date of a weekly adventure (services/series.py): the series, and the date where you were
    series_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, nullable=True)
    series_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    venue: Mapped[str | None] = mapped_column(String(500))  # free text for now (venue entities later)
    address: Mapped[str | None] = mapped_column(String(500))
    city: Mapped[str | None] = mapped_column(String(200))
    lat: Mapped[float | None] = mapped_column(Float)
    lon: Mapped[float | None] = mapped_column(Float)
    url: Mapped[str | None] = mapped_column(Text)
    cover_url: Mapped[str | None] = mapped_column(Text)
    costs: Mapped[str | None] = mapped_column(Text)    # free text for now (the Agora later)
    rewards: Mapped[str | None] = mapped_column(Text)
    phase: Mapped[str] = mapped_column(String(20), default="queued")
    phase_before_kill: Mapped[str | None] = mapped_column(String(20))  # restored on revive
    # made or filled from a link (services/links.py): {at, outcome, why, url, sources}
    assay: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    stats: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # set by hand (HP, ATK, ...)
    # what it's worth: {effort, resistance, ratio, locked_at, part (a series: date | spent)}; see services/bounty.py, ledger.py
    bounty: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    flags: Mapped[list[str] | None] = mapped_column(JSON, default=list)  # ADVENTURE_FLAGS, set by hand
    # dormant until this day (then the sweeper wakes it: services/triage.py wake_dormant); None: until woken by hand
    dormant_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    # what counts as winning: [{id, text, kind: primary | bonus, state: open | achieved | failed}]
    objectives: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, default=list, nullable=True)
    # what you ready for it: [{id, item (an item adventure's id) | null, text, checked, effects}]
    preparations: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, default=list, nullable=True)
    # battles only: [{entity_id (a player or organization) | null, name}]
    adversaries: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, default=list, nullable=True)
    # action roadmap (Anvil): {actions, edges, done}; see backend/services/roadmap.py
    roadmap: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    phase_changed_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


# Entities (the Codex): things adventures link to. Only sites have a location.
ENTITY_TYPES = ("deity", "site", "player", "organization", "skill", "spell")
GEO_ENTITY_TYPES = ("site",)

# What a player can be (one or none); names, orders, patrons are in frontend/js/lifecycle.js.
# Each has one patron (a Roman deity), so a deity's patrons are stored as these ids.
ARCHETYPES = ("vanguard", "artificer", "mariner",  # kratos
              "wizard", "ranger", "merchant",             # logos
              "enchanter", "shaman", "bard",              # pathos
              "paladin", "templar", "cleric")             # ethos

# Where a skill sits in Mastery's tree: health at the root, then the archetypes' four orders.
SKILL_BRANCHES = ("root", "kratos", "logos", "pathos", "ethos")

# The Dungeon (services/dungeon.py): rooms are deities, plus Health (Mastery's root) with no deity.
# A ladder drill's run is an encounter that ends at a depth (an index into ENCOUNTER_DEPTHS);
# a tally drill's run is done, with an optional amount. A ward is a vow to abstain: its runs are
# urges held or relapses (WARD_OUTCOMES), each with an optional reflection (below).
HEALTH_ROOM = "health"
DRILL_KINDS = ("ladder", "tally", "ward")
ENCOUNTER_DEPTHS = ("balked", "repelled", "sparked", "kindled", "bound", "allied")
WARD_OUTCOMES = ("held", "broke")
WARD_TRIGGERS = ("hungry", "angry", "lonely", "tired", "bored", "stressed", "celebrating", "offered")
# a reflection's fields: triggers (WARD_TRIGGERS), intensity (1-5), shadow (an archetype, its vice),
# and free text: other (a trigger not in the list), where, with, before (what led up to it), after (what it
# did), next (what to try next time)
WARD_TEXTS = ("other", "where", "with", "before", "after", "next")

# What a deity looks like in the Pantheon (unset: a plain magic circle); models in frontend cabinet/deities.js.
DEITY_FORMS = ("music", "dance", "family", "career", "games")

# The side of its archetype a player shows (unset: not judged).
ASPECTS = ("constructive", "exploitative")

# What a person is (skills are what they can do): fixed. Archetypes have two, a skill is governed
# by up to two, and buffs amplify either. Labels in frontend/js/lifecycle.js.
ATTRIBUTES = ("strength", "endurance", "dexterity", "perception", "intellect", "charisma", "empathy", "resolve")

# A player's status in an adventure's party (colours in frontend/js/lifecycle.js).
RECRUITMENT_STATUSES = ("resonant", "charging", "attuning", "resisted")
ACTIVE_STATUSES = ("bonded", "emergent")
AFTERMATH_STATUSES = ("annealed", "neutralized", "repelled")  # only once it's completed
PARTY_STATUSES = RECRUITMENT_STATUSES + ACTIVE_STATUSES + AFTERMATH_STATUSES
COLLABORATING = ACTIVE_STATUSES + AFTERMATH_STATUSES  # anyone here makes it a collaboration

# Stewards of an adventure. Wardens belong to its site instead (EntityLink).
# The archon leads it: one at most, a player, always in the party (bonded or beyond). None: you lead.
STEWARD_ROLES = ("archon", "herald", "commissioner")
STEWARD_TYPES = ("player", "organization")
# What players can be linked to; shared links are their resonance with an adventure.
AFFINITY_TYPES = ("deity", "site", "organization", "skill")
# Never linked to anything. A spell's skills are the ones set on it by hand (`details.skills`, in
# Mastery) and those of the sealed plays that name it (queries.spell_skills).
UNLINKABLE_TYPES = ("spell",)
ADVERSARY_TYPES = ("player", "organization")


class Entity(Base):
    """A deity, site, player, organization, skill or spell that adventures link to (see services/entities.py)."""

    __tablename__ = "entities"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    type: Mapped[str] = mapped_column(String(20))  # ENTITY_TYPES
    name: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    url: Mapped[str | None] = mapped_column(Text)
    # location: sites only (GEO_ENTITY_TYPES)
    address: Mapped[str | None] = mapped_column(String(500))
    city: Mapped[str | None] = mapped_column(String(200))
    lat: Mapped[float | None] = mapped_column(Float)
    lon: Mapped[float | None] = mapped_column(Float)
    # type-specific extras: player {email, phone, handle, archetype, aspect, warmth 0-5, tags}; skill {attributes}; deity {demand 0-99, form}
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    # "#rrggbb", chosen in the Codex; null = a stable default picked from the id (frontend)
    color: Mapped[str | None] = mapped_column(String(7))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class AdventureEntity(Base):
    """A link between an adventure and an entity (many-to-many).

    SQLite here doesn't enforce foreign keys, so services delete links explicitly.
    """

    __tablename__ = "adventure_entities"

    adventure_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("adventures.id", ondelete="CASCADE"), primary_key=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    # players only (see services/party.py)
    status: Mapped[str | None] = mapped_column(String(16), nullable=True)  # PARTY_STATUSES
    status_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    role: Mapped[str | None] = mapped_column(String(60), nullable=True)  # what they do here ("sound")
    note: Mapped[str | None] = mapped_column(Text, nullable=True)  # the proposal
    follow_up: Mapped[str | None] = mapped_column(String(10), nullable=True)  # "2026-12-01"
    impact: Mapped[str | None] = mapped_column(Text, nullable=True)  # what they changed (the Treasury)
    # what its aftermath added to the player's warmth, so a change of mind takes it back
    nudge: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # deities only: how much it fulfils them, 1-5 (null: 1); the Pantheon's supply
    factor: Mapped[int | None] = mapped_column(Integer, nullable=True)


class EntityLink(Base):
    """A link between two entities. affinity: a player to what it resonates with
    (AFFINITY_TYPES). warden: a player or organization to the site it keeps."""

    __tablename__ = "entity_links"

    from_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    to_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(10), primary_key=True)  # affinity | warden
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Steward(Base):
    """A player or organization that brought (herald) or issued (commissioner) an adventure, or
    the player leading it (archon)."""

    __tablename__ = "stewards"

    adventure_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("adventures.id", ondelete="CASCADE"), primary_key=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("entities.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(16), primary_key=True)  # STEWARD_ROLES
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class PartyLog(Base):
    """One change of a player's status in a party. from_status null: joined; to_status null: left."""

    __tablename__ = "party_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    adventure_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    player_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    from_status: Mapped[str | None] = mapped_column(String(16))
    to_status: Mapped[str | None] = mapped_column(String(16))


class Ambrosia(Base):
    """One entry of the Agora's ledger (see services/ledger.py). Append-only; no foreign key,
    so what an abandoned adventure earned stays."""

    __tablename__ = "ambrosia"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    adventure_id: Mapped[uuid.UUID] = mapped_column(Uuid, index=True)
    kind: Mapped[str] = mapped_column(String(12))  # action | enshrined | reversal
    ref: Mapped[str] = mapped_column(String(60))   # the action's id, or "seal"
    amount: Mapped[int] = mapped_column(Integer)
    label: Mapped[str] = mapped_column(Text)       # as it read then (titles change)


class ItemSheet(Base):
    """An adventure's model, of any type; and what an item is for and does (see services/items.py)."""

    __tablename__ = "item_sheets"

    adventure_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("adventures.id", ondelete="CASCADE"), primary_key=True)
    purpose: Mapped[str] = mapped_column(Text, default="")
    effects: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)  # [{target, rating, text}]: an attribute, or a skill's id
    model: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)  # a recipe: parts
    # cover | model: which one shows when it has both (null: the model; items always show it)
    face: Mapped[str | None] = mapped_column(String(8), nullable=True)
    # the Forge's work on it: {status: forging | ready | failed, text, at, proposal, error}
    forge: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


# Why an adventure died, in the order offered (labels in frontend/js/lifecycle.js).
# "missed" is also set by the sweeper (services/triage.py).
EPITAPH_CAUSES = ("lost_interest", "no_time", "too_costly", "blocked", "superseded", "outside_control", "missed")


class Epitaph(Base):
    """Why a killed adventure died (see services/epitaphs.py). Kept through a revive."""

    __tablename__ = "epitaphs"

    adventure_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("adventures.id", ondelete="CASCADE"), primary_key=True)
    cause: Mapped[str] = mapped_column(String(20))  # EPITAPH_CAUSES
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


# How a move is graded: chess.com's classes (icons and meanings in frontend/js/lib/analysis.js)
MOVE_GRADES = ("brilliant", "great", "best", "excellent", "good", "book", "forced",
               "inaccuracy", "mistake", "miss", "blunder")


class Enshrining(Base):
    """What a completed adventure meant (see services/enshrinings.py). A draft until sealed."""

    __tablename__ = "enshrinings"

    adventure_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("adventures.id", ondelete="CASCADE"), primary_key=True)
    # the verdict: outcome 0 defeat .. 2 success, thrill 0 boring .. 2 exciting
    outcome: Mapped[int | None] = mapped_column(Integer)
    thrill: Mapped[int | None] = mapped_column(Integer)
    link: Mapped[str | None] = mapped_column(Text)  # to the performance
    notes: Mapped[str] = mapped_column(Text, default="")
    gains: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)   # spoils: [{name, qty, unit}]
    losses: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)  # tithes
    discoveries: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)  # [{type, name, entity_id}]
    # what helped or hurt: [{key, label, target, rating, result: helped | none | hurt}]
    feedback: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, default=list, nullable=True)
    sealed_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    amended_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Move(Base):
    """One move of an enshrining. A table, so better lines can be found by skill later."""

    __tablename__ = "moves"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    adventure_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("adventures.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)
    grade: Mapped[str] = mapped_column(String(12))  # MOVE_GRADES
    better: Mapped[str | None] = mapped_column(Text)  # the better line, if there was one
    spell: Mapped[str | None] = mapped_column(String(40), nullable=True)  # id of a spell entity
    skills: Mapped[list[str]] = mapped_column(JSON, default=list)  # ids of skill entities


class Transition(Base):
    """One move of a packet between signal chain nodes (see backend/services/transitions.py).

    subject: "event" (row_id = event id), "adventure" (row_id = adventure id) or
    "link" (row_id = entity id, ref_id = adventure id). synthetic: backfilled once from
    rows that existed before the log did; never replayed as packets.
    """

    __tablename__ = "transitions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, index=True)
    subject: Mapped[str] = mapped_column(String(10))
    row_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    ref_id: Mapped[uuid.UUID | None] = mapped_column(Uuid)
    from_node: Mapped[str] = mapped_column(String(120))
    to_node: Mapped[str] = mapped_column(String(120))
    synthetic: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")


class DepositLink(Base):
    """A link dropped into the Deposit (see services/deposit.py)."""

    __tablename__ = "deposit_links"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    url: Mapped[str] = mapped_column(Text)
    key: Mapped[str] = mapped_column(Text, unique=True)  # what makes two links the same (assay.key)
    status: Mapped[str] = mapped_column(String(10), default="waiting")  # waiting | held (why) | done (an event)
    why: Mapped[str | None] = mapped_column(Text)
    title: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Drill(Base):
    """A repeatable action in a Dungeon room (services/dungeon.py)."""

    __tablename__ = "drills"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    room: Mapped[str] = mapped_column(String(40), index=True)  # a deity's id, or HEALTH_ROOM
    name: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(8))  # DRILL_KINDS
    unit: Mapped[str | None] = mapped_column(String(20))  # a tally's amount: minutes, reps...
    vow: Mapped[str | None] = mapped_column(Text)  # a ward's: what it abstains from
    since: Mapped[datetime | None] = mapped_column(UTCDateTime)  # a ward's: when the vow began (unset: created_at)
    skills: Mapped[list[str]] = mapped_column(JSON, default=list)  # ids of skill entities it trains
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class Run(Base):
    """One time a drill was done; a ladder drill's is an encounter, and its depth can be advanced later."""

    __tablename__ = "runs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    drill_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("drills.id", ondelete="CASCADE"), index=True)
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)  # when it happened
    depth: Mapped[int | None] = mapped_column(Integer)  # ladder: index into ENCOUNTER_DEPTHS
    amount: Mapped[float | None] = mapped_column(Float)  # tally: in the drill's unit
    outcome: Mapped[str | None] = mapped_column(String(6))  # ward: WARD_OUTCOMES
    reflection: Mapped[dict[str, Any] | None] = mapped_column(JSON, nullable=True)  # ward: see WARD_TEXTS
    note: Mapped[str | None] = mapped_column(Text)
    player_id: Mapped[str | None] = mapped_column(String(40))  # the person met: a player entity
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


class RunStep(Base):
    """An encounter's depth changing (like the party log)."""

    __tablename__ = "run_steps"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("runs.id", ondelete="CASCADE"), index=True)
    at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    from_depth: Mapped[int | None] = mapped_column(Integer)
    to_depth: Mapped[int] = mapped_column(Integer)


class AppState(Base):
    """Key/value store for small JSON settings (see backend/routers/state.py for the keys)."""

    __tablename__ = "app_state"

    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[Any] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow, onupdate=utcnow)


class GeoCache(Base):
    """One place lookup (services/geocode.py). lat/lon are null when nothing was found,
    so a miss isn't asked again either."""

    __tablename__ = "geocache"

    query: Mapped[str] = mapped_column(String(600), primary_key=True)  # level + normalized text
    lat: Mapped[float | None] = mapped_column(Float)
    lon: Mapped[float | None] = mapped_column(Float)
    label: Mapped[str | None] = mapped_column(Text)  # what the geocoder matched
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)


# Columns a crawler (a harvester's scraper) fills in; everything else is managed by the app.
EVENT_FIELDS = (
    "api_id", "title", "start_time", "end_time", "timezone", "url", "venue", "address",
    "city", "lat", "lon", "location_approximate", "cover_url", "details",
)
