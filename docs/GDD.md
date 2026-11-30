# StarCraft Wars — Game Design Document v5.0

Consolidated after Round 50. Initial vertical slice: Raynor and Artanis. This is the approved design baseline, not a claim of implementation. Original source: StarCraft_Wars_GDD_v5.0.docx. Development has since started on the vertical-slice branch with a standalone unit registry.

## 1. Scope and core gameplay

Advance Wars-style grid tactics using WarsWorld and StarCraft II Co-op commander identities. Two commanders, 18 units, 324 ordered damage matchups, four CO powers, nine research upgrades. Long-term target: 18 commanders and approximately 77 distinct units (not a hard cap). No further commanders or units in this slice.

- One unit per tile, including air and ground. 10 displayed HP (100 internal) for every unit. Commanders off-field. No separate Protoss shields.
- Minerals only; no gas, supply, or research prerequisites for production. New units normally act next turn.
- Independent unit identities in the shared registry; commander-specific production whitelists. Mirror matches and cross-race alliances. Retain supported player counts and compatible match settings. Player colors independent of commander/race.
- Optional fog of war; normal AW forest concealment. Initial maps production-only (no predeployed units); adapt AW maps and create new ones.

### Battlefield presentation

- Fog obscures tiles outside current team vision. Concealed units stay out of the opposing view and its combat presentation.
- Left-click selects or confirms. Right-click backs up one menu level. With no pending action, right-click inspects a visible unit or clears inspection on an empty tile.
- Present damage after movement. Hold each damage ring and the previous unit HP for about one second. Play conventional hits and counters in order, and show area hits together.
- Power buttons appear only when their respective activation is available. The local turn starts with a banner and keeps a soft faction-colored frame glow.

### Economy and properties

Starting minerals 0; first-turn income enabled; host may customize starting funds and income. Captured production facilities build the controlling commander's roster. Port production is no longer naval-restricted.

| Property | Income/turn | Function |
|---|---:|---|
| HQ | 50 | Ground healing; capture victory |
| Mineral Outpost | 50 | Ground healing |
| Factory (Base) | 50 | Basic production; ground healing |
| Advanced Factory (Port) | 50 | Advanced production; ground healing |
| Airport | 50 | Air production and healing |
| Research Lab | 50 | Research; ground healing |
| Communications Tower | 0 | Retained; exact combat effect pending |
| Crystal | 0 | Objective; no healing |

Only designated infantry capture, 20 capture points reduced by displayed HP per action. Win by capturing enemy HQ or eliminating enemy army. On crystal maps, capture all three crystals and hold them until start of next turn to win. Team timing and crystal capture details open.

## 2. Terrain and logistics

| Terrain | Infantry | Treads | Tires | Air | Defense stars |
|---|---:|---:|---:|---:|---:|
| Plains | 1 | 1 | 2 | 1 | 1 |
| Forest | 1 | 2 | 3 | 1 | 2 |
| Mountain | 2 | — | — | 1 | 4 |
| Road | 1 | 1 | 1 | 1 | 0 |
| River | 2 | — | — | 1 | 0 |
| Deep water | — | — | — | 1 | 0 |
| Barrier | — | — | — | — | 0 |
| Bridge | 1 | 1 | 1 | 1 | 0 |
| Properties | 1 | 1 | 1 | 1 | 3 |
| HQ | 1 | 1 | 1 | 1 | 4 |

Dash = impassable. Ground alone receives terrain defense. Infantry on mountains gain +2 vision. Forest concealment follows AW fog rules.

Owned eligible properties heal 2 HP per turn at 10% of unit purchase cost per HP; skip healing if funds cannot cover it. Ground heals on HQ, Outpost, Factory, Advanced Factory or Research Lab. Air heals only at Airport (including Observer). Eligible properties fully replenish ammo for free; energy regenerates normally, not via property refill. All classifications eligible for appropriate property healing. Standard AW joining and excess HP refund; HP-weighted energy average on joining.

Energy replaces fuel for ability users. Movement and survival do not consume energy. Regen at start of turn. All opposing units reveal cloaked enemies when orthogonally adjacent, even without fog. No detection statistic or specialist detection system; AW submarine-style visibility. Revealed targets obey normal weapon restrictions.

## 3. Combat and CO powers

Conventional damage: AW-style base matchup percentages, attack modifier, displayed attacker HP, luck (0–9%), defender defense and ground terrain. Effective defense cap 190%; minimum legal damage 1 internal HP. Counterattack uses remaining HP, valid weapon and range, including stationary ranged units; consumes ammo. Stationary ranged units cannot move and initiate attack. Fixed ability damage ignores defense, terrain, luck and caster HP; no ability counterattack. Exact integer rounding and formula ordering are implementation decisions.

### Power meter

Initially 300 charge/star; dealing damage grants 50% of lost mineral value, receiving damage grants 100%. Cost rises additively 20% per activation, capped at 2× (300/360/420/480/540/600 per star). Retain unused charge. No charge while own power active; self-inflicted and CO-power damage grant no charge. Unit ability damage normally charges meter. All powers grant owner +10 attack and +10 defense percentage points for standard AW duration; passive bonuses stack. Both commanders have vanilla day-to-day stats and no penalties. Super costs are total stars, not additional stars.

| Commander | Power | Stars | Initial charge | Effect |
|---|---|---:|---:|---|
| Raynor | Stimpack | 4 | 1200 | Owned Marines, Firebats, Marauders lose 2 HP and refresh. Skip units at 2 HP or less. Double capture and refresh of newly built units allowed. |
| Raynor | Orbital Command | 6 | 1800 | Reveal 3×3 area with highest enemy mineral value until next Raynor turn. Select visible center; spawn up to five free Marines in cross. Skip invalid terrain. Occupancy/readiness provisional below. |
| Artanis | Orbital Strike | 5 | 1500 | Target cross of five tiles anywhere, including fog. Enemy ground/air take 3 HP, nonlethal; no friendly fire. |
| Artanis | Shield Overcharge | 8 | 2400 | Additional +30 defense points for own and allied units until next Artanis turn. Own total +40 defense, allies +30. |

## 4. Unit registry — Terran (Raynor)

All units 10 HP and 100% base attack. F=Factory; A=Advanced Factory; P=Airport. ∞=unlimited ammunition; —=not applicable. All armed units move and attack except Siege Tank.

| Unit | Cost | Facility | Move/type | Vision | Defense | Range | Ammo | Targets | Capture |
|---|---:|---|---|---:|---:|---|---|---|---|
| Marine | 50 | F | 3 infantry | 2 | 100% | 1–2 | ∞ | Both | Yes |
| Firebat | 100 | F | 2 infantry | 2 | 110% | 1 | ∞ | Ground | Yes |
| Marauder | 150 | F | 2 infantry | 2 | 110% | 1–2 | ∞ | Ground | Yes |
| Medic | 100 | F | 3 infantry | 2 | 100% | — | — | Unarmed | Yes |
| Vulture | 200 | A | 7 tires | 5 | 90% | 1–2 | ∞ | Ground | No |
| Siege Tank | 400 | A | 4 treads | 2 | 115% | 2–5 | 5 | Ground | No |
| Viking | 400 | P | 7 air | 3 | 110% | 1–2 | 9 | Air | No |
| Banshee | 450 | P | 6 air | 3 | 100% | 1–2 | 4 | Ground | No |
| Battlecruiser | 1000 | P | 4 air | 3 | 130% | 1–2 | ∞ | Both | No |

Marine: C-14 Gauss Rifle; Firebat: flamethrower; Marauder: Punisher Grenades; Medic: Heal; Vulture: Fragmentation Grenades; Siege Tank: stationary rockets-style artillery, no transformation or splash; Viking: Lanzer Torpedoes, no transformation; Banshee: Backlash Rockets, researchable Cloak; Battlecruiser: Laser Batteries, innate Yamato Cannon. Infantry biological, vehicles and aircraft mechanical. Only Raynor produces these units in slice. Total roster cost 2850.

## 5. Unit registry — Protoss (Artanis)

| Unit | Cost | Facility | Move/type | Vision | Defense | Range | Ammo | Targets | Capture |
|---|---:|---|---|---:|---:|---|---|---|---|
| Zealot | 100 | F | 3 infantry | 2 | 115% | 1 | ∞ | Ground | Yes |
| Dragoon | 175 | F | 4 treads | 3 | 105% | 1–2 | ∞ | Both | No |
| High Templar | 250 | F | 2 infantry | 2 | 90% | — | — | Unarmed | Yes |
| Archon | 500 | A | 4 treads | 2 | 130% | 1 | ∞ | Both | No |
| Immortal | 400 | A | 4 treads | 2 | 125% | 1–2 | ∞ | Ground | No |
| Reaver | 350 | A | 2 treads | 2 | 105% | 1–3 | 3 | Ground | No |
| Observer | 150 | A | 5 air | 5 | 80% | — | — | Unarmed | No |
| Phoenix | 350 | P | 8 air | 3 | 100% | 1 | ∞ | Air | No |
| Tempest | 850 | P | 3 air | 3 | 115% | 1–4 | ∞ | Both | No |

All armed Protoss units can move and attack. Zealot: Psi Blades; Dragoon: Phase Disruptor; High Templar: innate Psionic Storm; Archon: Psionic Shockwave, no splash; Immortal: Phase Disruptor Cannons; Reaver: Scarab, no splash; Observer: permanent cloak; Phoenix: Ion Cannons, researchable Strafe; Tempest: Resonance Coil. Zealot and High Templar biological; Archon psionic; remaining mechanical. Only Artanis produces these units in slice. Total roster cost 3125.

Latest revisions: Reaver ammo 7→3, Phoenix range 1–2→1, Graviton Beam removed entirely. No unit-level Stimpack, Siege Tank transformation, Archon Merge, Feedback or detection system.

## 6. Complete conventional damage matrix

Rows attack columns. Percentages, not displayed HP. Dash means prohibited (null), not zero. Special abilities excluded. 198 legal and 126 prohibited entries.

| Atk ↓ | Mar | Zea | Fir | Mau | Dra | Med | HT | Arc | Vul | ST | Imm | Rea | Obs | Vik | Ban | Phx | BC | Tem |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Mar | 55 | 35 | 35 | 30 | 15 | 65 | 65 | 10 | 25 | 10 | 10 | 15 | 55 | 20 | 25 | 25 | 5 | 10 |
| Zea | 85 | 55 | 45 | 60 | 35 | 95 | 90 | 20 | 55 | 25 | 25 | 50 | - | - | - | - | - | - |
| Fir | 105 | 85 | 55 | 55 | 10 | 110 | 100 | 10 | 20 | 5 | 5 | 15 | - | - | - | - | - | - |
| Mau | 65 | 55 | 55 | 55 | 70 | 75 | 75 | 25 | 80 | 55 | 45 | 65 | - | - | - | - | - | - |
| Dra | 65 | 55 | 55 | 60 | 50 | 75 | 75 | 25 | 65 | 40 | 35 | 55 | 85 | 45 | 55 | 50 | 25 | 35 |
| Med | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| HT | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| Arc | 95 | 90 | 90 | 85 | 70 | 105 | 105 | 55 | 85 | 55 | 50 | 75 | 100 | 70 | 80 | 85 | 40 | 45 |
| Vul | 90 | 65 | 70 | 45 | 20 | 100 | 95 | 10 | 55 | 15 | 10 | 30 | - | - | - | - | - | - |
| ST | 90 | 85 | 85 | 90 | 95 | 100 | 100 | 65 | 95 | 80 | 75 | 90 | - | - | - | - | - | - |
| Imm | 70 | 65 | 65 | 80 | 105 | 80 | 80 | 65 | 105 | 110 | 75 | 105 | - | - | - | - | - | - |
| Rea | 100 | 95 | 95 | 90 | 80 | 110 | 110 | 55 | 90 | 65 | 60 | 75 | - | - | - | - | - | - |
| Obs | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - | - |
| Vik | - | - | - | - | - | - | - | - | - | - | - | - | 100 | 55 | 95 | 55 | 75 | 85 |
| Ban | 75 | 70 | 75 | 70 | 65 | 90 | 90 | 40 | 85 | 75 | 50 | 80 | - | - | - | - | - | - |
| Phx | - | - | - | - | - | - | - | - | - | - | - | - | 110 | 65 | 100 | 55 | 35 | 45 |
| BC | 95 | 90 | 90 | 90 | 85 | 100 | 100 | 70 | 95 | 85 | 75 | 90 | 100 | 75 | 85 | 80 | 55 | 65 |
| Tem | 85 | 80 | 80 | 85 | 80 | 95 | 95 | 65 | 85 | 80 | 70 | 85 | 95 | 65 | 75 | 65 | 80 | 55 |

Legend (also canonical unit order): Mar Marine; Zea Zealot; Fir Firebat; Mau Marauder; Dra Dragoon; Med Medic; HT High Templar; Arc Archon; Vul Vulture; ST Siege Tank; Imm Immortal; Rea Reaver; Obs Observer; Vik Viking; Ban Banshee; Phx Phoenix; BC Battlecruiser; Tem Tempest.

## 7. Research database

Purchased at owned Research Labs; immediately effective, permanent even after lab loss, nonrepeatable, player-specific, affects existing and future eligible units. Unlimited purchases per turn subject to funds. No generic upgrades or production prerequisites. May unlock abilities.

| ID | Commander | Upgrade | Cost | Effect |
|---|---|---|---:|---|
| R007 | Raynor | Concussive Shells | 250 | Initiated Marauder attacks set target movement to 1 next turn; no counterattack trigger. Overrides bonuses; allow one passable tile regardless of terrain cost. |
| R008 | Raynor | Nano Projectors | 250 | Medic heals 3 HP at range 1–2; cost remains 25 energy. |
| R013 | Raynor | Cloaking Field | 500 | Unlock Banshee Cloak; innate energy pool unchanged. |
| R014 | Raynor | Cellular Reactor | 500 | All Raynor energy units: +5 regen, maximum starting energy. Existing energy unchanged; cloaked regen zero. |
| R001 | Artanis | Charge | 150 | Zealot movement 3→4. |
| R003 | Artanis | Singularity Charge | 250 | Dragoon range 1–2→1–3; mobile attack retained. |
| R018 | Artanis | Khaydarin Amulet | 500 | High Templar starts at 100 energy; regen 10→15. |
| R023 | Artanis | Scarab Capacity | 200 | Reaver max and new-unit ammo 3→6; existing ammo unchanged. |
| R025 | Artanis | Anion Pulse-Crystals | 250 | Unlock Phoenix Strafe action. |

Raynor 1500, Artanis 1350, total 2850. R002 and R004 retired; other proposed IDs inactive. Nonstacking slow and expiry at end of target's next turn are retained proposed defaults. Khaydarin existing energy unchanged is assumed parallel to Cellular Reactor.

## 8. Energy and special abilities

| Unit | Max/start/regen | Ability |
|---|---|---|
| Medic | 100/50/10 | Heal: 25 energy; 2 HP; range 1; friendly biological target; move and heal. |
| High Templar | 100/50/10 | Psionic Storm: 50 energy; 2 HP; range 1–3; cross of five tiles; ground and air; friendly fire including self; nonlethal; mobile. |
| Banshee | 100/25/10 | Cloak: research required; activation 25; upkeep 10/turn; no regen while cloaked; attack allowed; auto decloak if upkeep unaffordable. |
| Battlecruiser | 100/50/10 | Yamato Cannon: 75 energy; range 1–3; 9 HP lethal fixed damage; enemy ground/air; mobile. |
| Observer | None | Permanent cloak; no upkeep or activation. |
| Phoenix | None | Strafe: research required; optional movement action; 2 HP nonlethal to enemy air within 1 tile of path; each target once; start and destination included; cloaked enemies immune; no conventional attack afterward. |

All active abilities consume action. Area targeting can include fog; unit-targeted abilities require visible target. Heal capped at 10 HP. Cloak and decloak consume action; manual decloak cost assumed zero. Strafe selected after choosing destination, instead of Attack or Wait. Preserve exact path for damage resolution. Round 50 did not confirm stationary Strafe, explicit power charge or preview. Fixed damage and orthogonal radius are proposed defaults for Strafe.

## 9. WarsWorld technical requirements

Reference: https://github.com/WarsWorld/WarsWorld — read-only audit at main revision 0c5f481c84adfd0b5ef51a52480ce6b6cb66093d. Next.js 14, React, TypeScript, PixiJS 7, Prisma/Postgres, tRPC websockets. The audit did not include runtime tests.

| Subsystem | Required adaptation |
|---|---|
| Registry and schemas | Extend unit.ts, unit-traits.ts, unit-properties.ts beyond existing 25 IDs. Shared templates, unique registry entries; 100 energy, optional ammo, classifications, capture flags. |
| Production | build.ts and buildUnitMenu.ts: shared commander whitelist and cost resolver, facility remapping; remove naval assumptions. Audit apparent base-price deduction bug. |
| Combat | base-damage.ts and calculate-damage.ts: new matrix, resolved range, mobile ranged and ranged counterattacks, defense cap, ammo, generalized cloak. |
| Actions | available-sub-actions.ts, ability.ts, action-to-event.ts: data-driven abilities, energy, slow status, Strafe path validation, capture eligibility. |
| Commanders | co.ts, co-hooks.ts, player-in-match.ts, coPower.ts: passive stacking, targeted power payloads, meter and deterministic effects. Existing automatic position selection insufficient. |
| Research/state | Player-owned upgrade state, lab purchase event, effective stats shared client/server; versioned rules for deterministic replay. |
| Maps/visuals | tile.ts, terrain-properties.ts, army.ts, sprite atlas, renderUnitSprite.ts: properties, crystals, faction-independent colors, art and editor. |
| Persistence/testing | Prisma JSON match/map/event state, schema compatibility, server validation, replay, fog-safe previews, regression tests. |

AGPLv3 upstream license; Blizzard asset rights unresolved. README Node recommendation differs from package engine requirement. Map editor and multiplayer runtime not exhaustively audited.

## 10. Expansion and open decisions

Long-term only: Terran Raynor, Swann, Nova, Han & Horner, Tychus, Mengsk. Protoss Artanis, Vorazun, Karax, Alarak, Fenix, Zeratul. Zerg Kerrigan, Zagara, Abathur, Stukov, Dehaka, Stetmann. Future heroes may be starting units, not in slice. Approximately 77 units implies 5929 matchups.

### Open decisions and provisional defaults

Do not treat these as user-approved. Use explicit documented provisional implementation assumptions when needed, without changing approved balance.

- Round 50: only document consolidation selected. Strafe must-move requirement, explicit meter contribution and visible-target preview unconfirmed (suggest yes to all three). Resolve revealed-but-cloaked immunity, path collision and fog leakage.
- **M5 working defaults for review.** Strafe requires at least one movement step and uses the validated route, including the start and destination. Each eligible enemy aircraft within one orthogonal tile takes one fixed nonlethal hit. All cloaked aircraft are immune, including those revealed by adjacency. Concealed eligible aircraft can take damage, and the preview highlights only currently visible eligible targets. A trapped move cancels the cast. Recorded Strafe damage is eligible for M6's usual unit-ability meter calculation. Nonlethal effects floor to one internal HP. Cloak and free manual Decloak can follow movement. Upkeep is checked first on the owner's next turn, and automatic decloak allows normal regeneration that turn.
- Combat: exact AW formula/rounding, weapon priority/fallback, terrain scaling, minimum damage ordering, mineral rounding, healing affordability for partially damaged units, meter overflow and simultaneous effects.
- Orbital Command: proposed occupied tiles skipped, spawned Marines permanent and immediately actionable, scan before target selection; tie-breaking, HP-adjusted vs full value, unit cap and fog handling open.
- Crystal: proposed neutral start, 20 capture points, recapturable, shared allied ownership; team victory timing pending. Communications Tower effect and silo role not finalized.
- **M6 working defaults for review.** The charge meter keeps fractional mineral value and caps at the current super-power cost. Opening hits, counters, and unit abilities charge from actual enemy HP lost. Same-team damage grants zero charge. Stimpack permits a second capture through the refreshed action, with each capture using current displayed HP.
- **Orbital Command.** Score each complete 3×3 area by remaining enemy HP times unit purchase price. Use the largest fitting footprint on smaller boards. Break ties by row and then column. Unrevealed cloaked units are excluded from the score. The scan shares vision with Raynor’s team and reveals forests. Cloak still requires adjacency. Resolve or skip deployment before continuing the turn. Fill the cross in center, east, west, south, north order, skipping blocked and occupied tiles and observing unit caps and bans. Previews show the footprint. The server resolves occupancy when the center is committed. Marines are permanent and immediately ready.
- **Crystal victory.** Exactly three neutral Crystals use ordinary property movement, defense, capture, and recapture. They grant zero income and no property repair or resupply. At the first subsequent turn of any living member of a team, that team wins if its living players still own all three. The check happens before income, repair, and unit readiness, including on an automatic turn handoff. The final board records each side’s units and properties.
- Research: confirm nonstacking slow expiry, Khaydarin existing energy handling, manual decloak cost, research permanence edge cases as needed. Weapon names and classifications are design defaults where not separately approved.

### Playtesting priorities

Marine cost efficiency; Dragoon range upgrade; Tempest mobility and reach; Yamato bypassing defense; Archon defense cap; Concussive Shells control; Strafe route efficiency; research affordability. Validate capture, healing, fog, power charge, counterattack ammo, replay and multiplayer determinism before expanding. No balance changes made in consolidation.
