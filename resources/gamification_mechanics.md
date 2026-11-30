# Gamification mechanics for the Adventure Engine

2026-11-29 · Copy of the doc at https://claude.ai/artifact/FuWdgfdDepMrgdfhb73jXX

## Overview

The engine already covers most of the classic game loop; what it lacks is pacing, commitment, long arcs, reflection and a view of the self.

Already in place:

- **Quests and progression:** adventures move through phases, quests have prerequisites, objectives and bounties, and the Crucible holds targets.
- **Growth:** skills and attributes (Mastery), experience from repeatable drills (the Dungeon).
- **Economy and gear:** ambrosia in the Agora, items and buffs in the Inventory.
- **People and factions:** a party with bonds and archetypes (Cohort), deities whose favor rises and falls (Pantheon).
- **Feedback:** verdicts and plays on sealed artifacts (Treasury), epitaphs (Necropolis), a daily read (the Oracle).

The ten mechanics below fill the gaps, ordered by how much each would add. Each borrows from RPGs, project management or behavioral science, and plugs into a module that already exists.

## Strongest fits

These five change behaviour most, and each gives an existing module more meaning.

| Mechanic | Borrowed from | What it does | Plugs into |
| --- | --- | --- | --- |
| **Oaths** | Commitment devices, loss aversion | Swear to finish a target by a date and stake ambrosia or favor. Kept: the stake returns with a bonus. Broken: it goes to the Necropolis with an epitaph. | Crucible targets, Agora, Pantheon (Fides, god of oaths; the Templar binds, the Inquisitor collects) |
| **The Vigil** | GTD weekly review, agile retrospectives | A guided weekly ritual: walk the Oracle's signs, clear the Centrifuge, reset targets, tune each deity's demand, write a short retro. Retros become a time series. | Oracle, Centrifuge, Crucible, Pantheon |
| **Stamina and WIP limits** | RPG stamina, Kanban work-in-progress limits | A weekly energy budget. Adventures and quests cost energy; the Crucible refuses a new target past the limit. Guards against overcommitting and burnout. | Crucible, the Shaman's vitality, Dungeon (Health room) |
| **Campaigns** | RPG main quests, PM epics and OKRs | A long arc grouping several adventures toward one big goal, with chapters and a progress bar. Series cover repetition; nothing covers a story across many adventures yet. | Adventures, Treasury, Oracle |
| **Flow metrics** | Kanban cycle time and cumulative flow, Scrum velocity | How long adventures take from Hopper to Treasury, where they stall, quests done per week and a forecast. The Spectrometer from the old backlog. | Signal Chain, Oracle (its bottleneck sign is a first taste) |

## Good, smaller

Each of these is a smaller build and sharpens one thing the engine already does.

| Mechanic | Borrowed from | What it does | Plugs into |
| --- | --- | --- | --- |
| **Humors** | Mood trackers, quantified self; the four humors suit the alchemy theme | A one-tap daily check-in of energy and mood, correlated with runs, adventures and deities: what actually makes you feel alive. | Oracle, Dungeon, Pantheon |
| **Daily boons** | RPG daily quests, bounty boards | The Oracle offers 1–3 small actions each day (a drill, a ready quest, a follow-up), with a small bonus for doing them. Makes "do something awesome today" actionable. | Oracle, Dungeon, Crucible |
| **Titles and milestones** | Achievements, unlockable titles | Earned at real thresholds ("Hundred Approaches", "Unbroken: 30 days", "First Allied"); one is worn as your current title. | Treasury, Dungeon, Cohort |
| **Streak wards** | Duolingo streak freezes | A ward earned every N days of practice covers one missed day, so streaks reward consistency without being fragile. | Dungeon |
| **Character sheet** | RPG character screens | You as a player: the orders and archetypes you've worked (from skills grown and drills run) as a radar over time, plus your balance across deities. | Cohort, Mastery, Pantheon |

## Considered and skipped

- **Random loot drops:** reward luck rather than effort.
- **Leaderboards:** there is no one to compete with; comparisons with your past self already live in the Dungeon's charts.
- **Boss HP bars:** battles and quests already cover the idea.
- **Crafting:** adds complexity without changing behaviour.

## Recommendation

Build **Oaths**, **the Vigil** and **Stamina** first: together they make commitments stick, add a regular point of reflection, and put a brake on overcommitting.

Open questions before designing them:

- [ ] Oaths: what can be staked (ambrosia, favor, or both), and how large is the bonus for a kept oath?
- [ ] Oaths: can an oath be renegotiated before its date, and at what cost?
- [ ] The Vigil: which day, and should the Oracle nudge when it's overdue?
- [ ] The Vigil: which retro prompts (e.g. went well, didn't, change next week)?
- [ ] Stamina: is the budget weekly or daily, and is it set by hand or derived from Humors?
- [ ] Stamina: what costs energy (targets only, or adventures and drills too)?
