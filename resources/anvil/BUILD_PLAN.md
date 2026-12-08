# Anvil: difficulty, bosses, decompose, stable layout, dormant — build plan

Branch `anvil-bosses`, one commit per phase. Decisions from the 2026-12-05 session.

## 0. Resume here

| Phase | What | Status |
|---|---|---|
| 1 | Stable layout + Tidy button | done |
| 2 | Difficulty 1–5 + vessel tiers | done |
| 3 | Boss effects (tiers 4–5) | done |
| 4 | Decompose (one level of groups) | done |
| 5 | Dormant adventures | done |

All five phases were built and committed on 2026-12-05. They are waiting for the user's review
and merge.

- **Checks:** `node --experimental-default-type=module scripts/check_roadmap.mjs` (group rules,
  script round trip, stability).
- **Verified:** screenshots on a copy of the database, through scripts/twin_screenshot.py.
- **Not tested in a real browser:** click flows (the Decompose and + Member buttons, double-click
  to open or close a group, the dormant date picker).

**Follow-ups, not built:**
- Ambrosia pay weighted by difficulty. Pay still splits evenly over quests.
- Pinning nodes to rows.
- Heat haze over bosses.
- Dimming the vessels near a boss.
- A partial-progress fill for single big quests.

## 6. Upgrades (2026-12-07, branch `anvil-floors`)

- **Group halls.** An open group stands in a rounded rectangle like a Signal Chain zone: a double
  rule round the edge, a faint rhombille (little cubes) tessellation, a low wall of light, and a
  plaque in the near floor with its title and chain count. The plaque picks the group (click:
  select; double-click: close). No magic circle, and the old HTML title is gone. Floor and wall are
  drawn from uniforms (`ARENA_*` shaders), so a hall resizes without stretching.
- **Verb glyphs.** Each quest's verb stands on its cap as a small gilt-wire picture, turned to the
  camera, glowing in its vessel's light (gold when done). Defined in `frontend/js/lib/verbGlyphs.js`:
  Acquire cart, Research magnifier, Design drafting compass, Prototype wireframe cube, Deploy
  rocket, Publish megaphone, Resolve key, Upgrade chevrons; and the user's own Collect tray,
  Configure cog, Validate tick, Assemble jigsaw piece, Fabricate hammer, Install plug. A verb with
  no picture yet gets an alchemical spare (in the order of the verb list). To add a picture: a
  stroke list in GLYPH and a line in VERB_GLYPHS.
- **Halls don't overlap.** After layout, roadmap.js moves each open group's floor down as one
  block until no floor overlaps another floor or a quest. A chain's extent counts its floors, and a
  hall reaches 0.45 of a step sideways, so halls in neighbouring steps keep a gap. Checked in
  check_roadmap.mjs.
- **Group spotlight.** A closed group takes the spotlight when any unfinished member is a target.
- Verified by screenshots on a copy of the database. Click flows on the plaque not tried in a
  real browser.

## 1. Stable layout

Problem: `tidy()` in `frontend/js/lib/roadmap.js` lays everything out from scratch on every edit.
Ordering starts from insertion order, the result is re-centred, unconnected chains are mixed
together, and x is centred on the number of steps.

- `analyze(roadmap, { previous, open })`. `previous` maps id → slot from the last layout.
- **Components.** Each weakly connected chain is laid out on its own. Afterwards chains are pushed
  apart only as far as needed. Chains with no history go below the rest, in action order.
- **Ordering.** Seeded from previous slots. A node with no history uses its neighbours' slots. A
  waypoint is interpolated between its link's ends. The crossing-reduction passes are accepted
  only if they remove a crossing.
- **Placement.** A node with a previous slot wants that slot. A new node wants its neighbours'
  mean. Gaps are then enforced. Nothing is re-centred.
- **x.** Step 0 sits at x = 0, not centred. The camera fit frames the bounding box.
- The panel keeps the last layout per adventure in localStorage (`anvil.layout.<id>`).
- **Tidy** (HUD button) lays out from scratch, reframes, and the result becomes the new history.
- The camera refits only on adventure change, Tidy, or ⌂.

## 2. Difficulty

- `action.difficulty`: 1–5. Absent means 3, which is today's still.
- Script: `A1[Pack]*4` (`*N` after the token; also `A1*4`). `toScript` omits `*3`.
- Server (`normalize`): int 1–5, 3 dropped. Schema: `difficulty: int | None`.
- Action bar: five pips to set it.

**Vessels.** Each is a lathe profile. The liquid is an inner lathe clipped at the fill level, plus a
surface disc, so any shape can fill.

| Tier | Vessel | Shape | ~Volume |
|---|---|---|---|
| 1 | vial | slim round tube, cork | 0.3× |
| 2 | flask | round-bottom flask with a neck, on a small stand | 0.65× |
| 3 | still | today's hexagonal column | 1× |
| 4 | retort-vat | squat octagonal iron-banded vat with a dome | 2× |
| 5 | Aludel | tower of three stacked pots: dark iron body, liquid seen through glowing slits | 3.5× |

- Fill speed falls with volume.
- Labels sit above each vessel's own top.
- Pipe trimming uses each vessel's radius.

## 3. Boss effects (tiers 4–5)

- **Magic circle** under the vessel: 4 has two counter-rotating rings, 5 has three plus runes and is
  crimson-tinted. Drawn on canvas, additive.
- **Shadow pool** on the floor.
- **Heartbeat** (lub-dub) instead of the sine pulse.
- **Heavy, slow liquid** with a surface wobble.
- **Chains** (tier 5, and every decomposed group): taut when ready, slack when locked, snapped
  pieces lying on the floor when done. In a group, one chain per member, snapped as members finish.
- **Embers** (5) or **steam** (4): a small Points system.
- **Heavier pipes:** thicker into a boss.
- **Title plate:** difficulty pips on every label; tier 5 in small caps with a crown.
- **Awakening** (locked → ready): circle flare, chains snap taut.
- **Defeat** (→ done): chains shatter into sparks, a floor shockwave, nearby vessels rock. The boss
  stays gilded as a trophy (gold cap; crown on tier 5).

## 4. Decompose (one level)

- `action.group = <parent id>` marks a member. A parent with ≥1 member is a group.
- **Rules** (roadmap.js and roadmap.py both enforce them):
  - The parent has difficulty ≥ 4 and is not itself a member.
  - Each member's difficulty is below its parent's.
  - A link that touches a member must stay inside that member's group.
- **State.**
  - A member is ready when its group's prerequisites and its own in-group prerequisites are done.
  - The parent is done exactly when every member is done. The cascade keeps this true and the
    server enforces it.
  - The parent is never standby, never a quest (not a bottleneck), never a target.
- **Counts** (progress, `phase_for`, ledger pay, `nextActionPay`) count leaves only, not group parents.
- **Decompose** is offered on difficulty 4–5, not done, not a member. It adds a first member
  (difficulty 1), opens the group, and focuses the member's title.
- **Linking** a member to something outside its group links the group instead.
- **Deleting:** a parent goes with its members (after a confirm). Deleting the last member returns
  the parent to a plain action.
- **Open/closed** is view state (localStorage `anvil.open.<id>`). Double-click a group to open or
  close it (groups can't be completed by hand).
- **Open layout.** Members replace the parent. External links fan to entry and exit members.
  Members stay contiguous in each step, and other nodes are pushed out of the group's band. The
  group's floor becomes a magic-circle arena (ellipse) with a clickable title.
- **Script:**
  ```
  subgraph A3[Move house]*5
    A3a[Book van] --> A3b[Pack]
  end
  ```

## 5. Dormant

- The `waiting` flag becomes `dormant` (❄; ☾ is already the Oracle's "coming up"). A migration rewrites stored flags (none existed on
  2026-12-05) and saved filters.
- `adventures.dormant_until` (date, nullable).
  - The triage sweeper clears the flag once the date has passed.
  - The frontend also treats a past date as awake.
- **Crucible:** dormant adventures and their targets are hidden. A collapsible "☾ Dormant" strip
  at the bottom lists them with their wake dates and a Wake button.
- **Oracle:** "stuck" ignores dormant adventures.
- **Node card:** the flag toggle, plus a "until" date when it is on.
- **Anvil:** a dormant overlay. Circles stop turning, the liquid stills, the glass frosts.
