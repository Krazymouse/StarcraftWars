# StarCraft Wars — Vertical slice implementation guide

Specification: [GDD v5.0](GDD.md). Instructions: [AGENTS.md](../AGENTS.md).
Target branch: vertical-slice. Upstream audited revision: 0c5f481c84adfd0b5ef51a52480ce6b6cb66093d.

## Current status

- [x] Fork created; development branch created; main preserved.
- [x] Standalone unit registry committed (5f2447680d25015c2181b3bcdcbb637eb790208e).
- [x] GDD and agent instructions committed.
- [x] M0 baseline setup and verification.
- [x] M1 canonical rules data and regression tests.
- [ ] M2–M7 runtime integration and playtesting.

StarCraft rules data is ready for engine integration in M2. The smoke checks below exercise the original WarsWorld runtime.

## M0 — Establish baseline

- Installed locked dependencies with `npm ci` on Node 21.7.3 and npm 10.5.0. The README and CI use Node 18, while the package engine and `.node-version` specify Node 21.
- Ran `npm run prisma:generate-once`, `npm run prisma:push`, and `npm run prisma:seed` successfully against a disposable PostgreSQL 13 container bound to loopback. Used the Compose PostgreSQL image directly with a dedicated database.
- Ran `npm run dev`. The homepage and seeded match route returned HTTP 200, and the tRPC WebSocket endpoint accepted a connection on port 3001. These checks covered startup and connectivity.
- Ran `node_modules/.bin/tsx src/tests/calculate-damage-test.ts`. The existing damage scenario ran to completion and printed its result. The scenario has no assertions.
- The initial `node_modules/.bin/tsc --noEmit --incremental false` and `npm run build` found pre-existing TypeScript errors in the unload menu. Captured the validated position lists for use in its event handlers. Typechecking and the production build both passed after the fix.
- After M1, repository-wide `npm run lint:prettier` still flags `AGENTS.md` and `docs/GDD.md`. Repository-wide `npm run lint:eslint` reports four existing errors in the sprite generator and three warnings. ESLint passes for all changed TypeScript files.

## M1 — Canonical rules data

- Audited all 18 unit definitions against GDD sections 4–5, including Reaver ammo 3 and Phoenix range 1. Added weapon target metadata and shared base HP and attack values. Every unit retains its independent ID.
- Added the complete damage matrix, commander production whitelists, four powers, terrain and property tables, six abilities, and nine research upgrades. `getBaseDamage` returns `null` for prohibited matchups.
- `node_modules/.bin/tsx --test src/tests/starcraft-rules.test.ts` passed all four test groups. Tests check every matrix cell against GDD section 6 and verify its 198 legal and 126 prohibited entries. They also cover unit stats, facility and capture flags, power and research costs, terrain, and representative ability values.
- Strafe has a radius of one tile and includes the route endpoints. M5 will resolve the pending distance geometry, stationary use, previews, and meter behavior. The Siege Tank weapon uses the display label “Stationary artillery” to describe the GDD's rockets-style weapon.

## M2 — Engine identity, state and production

Inspect src/shared/schemas/unit.ts, unit-traits.ts, game-version.ts, army.ts, tile.ts, match-rules.ts; unit-properties.ts; wrappers/unit.ts and player-in-match.ts; server match creation; Prisma JSON serialization; renderer and map editor dependencies. Integrate new unit identities and commander IDs without reusing AW slots. Isolate StarCraft ruleset, define compatibility for persisted games and replays. Ensure placeholder graphics and labels cover all new types before exposing them in UI. Add player research state, optional energy/ammo and status fields as needed. Separate facility from movement type, decouple color and faction.
Connect build.ts and buildUnitMenu.ts to same whitelist and resolved cost. Remove port/naval assumptions for this ruleset; fix or avoid apparent cost deduction mismatch. Validate funds, unit cap, tile, ownership, roster and active turn.
Acceptance: each commander can buy only its nine units at correct facilities, including Observer at Advanced Factory; invalid build requests fail server-side; units cannot act until next turn except approved refresh. State round-trips and renders correctly.

## M3 — Economy, movement and conventional combat

Implement income, terrain movement, capture flags, mountain vision, air terrain-defense exclusion, owned-property healing and ammo resupply, energy-independent movement, joining and victory basics. Use effective stats in wrappers, pathfinding and action menus.
Inspect base-damage.ts, calculate-damage.ts, available-sub-actions.ts and action-to-event.ts. Decouple attack range from stationary/mobile classification. Apply approved matrix, range, defense cap, luck, remaining-HP counterattacks, ammo checks and consumption. Use deterministic integer arithmetic and recorded RNG outcomes; document provisional rounding and formula choices. Generalize cloak adjacency for air and ground, including fog disabled. Remove fuel exhaustion for StarCraft units.
Acceptance: legal mobile ranged attacks; stationary Siege Tank cannot move and attack but may counter at range 2–5; correct air/ground matchup prohibitions; no attack with empty finite ammo; cap and minimum damage; capture, property income/repair, terrain, visibility and joins. Test both client action availability and server rejection.

## M4 — Research and effective stats

Research Lab UI and authoritative purchase event. Ownership, funds, commander, nonrepeatability, immediate application, permanence and player-specific state. Shared effective-stat resolver must be used everywhere (movement, combat, production, ammo, energy, ability menus and previews). No prerequisite for production.
Implement all nine upgrades as GDD section 7. Concussive Shells: initiated attack only, movement fixed at 1 next turn, one passable tile even if cost exceeds 1. Track expiry and prevent stacking under documented provisional default. Existing energy unchanged for Cellular Reactor; existing ammo unchanged for Scarab Capacity. Khaydarin existing energy unchanged is provisional.
Acceptance: purchases affect only buyer, apply to existing and future units appropriately, survive lab loss, reject duplicate/unauthorized purchases, and replay deterministically.

## M5 — Energy and special abilities

Use shared ability definitions and validated actions/events. Medic Heal, High Templar Psionic Storm, Banshee Cloak/Decloak, permanent Observer cloak, Battlecruiser Yamato and Phoenix Strafe. Strafe is a selected action after route/destination selection, not automatic movement damage. Preserve validated route in event; apply damage once per eligible air target; no conventional attack afterward. Never expose hidden enemies in previews. Record unresolved Strafe defaults in GDD section 10.
Acceptance: exact costs, range, target classes, nonlethal floors, friendly-fire rules, action consumption, movement permissions, regeneration/upkeep, auto decloak, no ability counters. Test energy at 100, insufficient energy, cloak research, cloak adjacency, repeated Strafe adjacency, ground and cloaked immunity, and replay.

## M6 — Commander powers and victory

Inspect co.ts, co-hooks.ts, player-in-match.ts, coPower.ts. Implement shared normal/super charge rules, rising costs, retained surplus, no self/CO damage charge, no charging while own power active, stacking bonuses. Support targeted power event payloads with server validation; scan and spawning must be deterministic and fog-safe. Implement four powers exactly as GDD section 3. Document provisional Orbital Command occupancy, cap, tie-breaking and readiness handling. Add three-crystal objective with next-turn check; document open team timing and crystal details.
Acceptance: Stimpack skip at <=2 HP, refresh and double capture; Orbital Command scan and cross spawn; Orbital Strike nonlethal and no friendly fire; Shield Overcharge owner/allied bonus duration and defense cap. Test charge, turn expiry, victory timing, invalid targets and replay.

## M7 — Complete playable slice

Add production-only test map(s), placeholder unit/property art, labels, commander picker and action menus. Run two-player Raynor vs Artanis match including fog and research; verify persistence, reconnect, replay and multiplayer state agreement. Verify no regressions in retained upstream behavior. Use separate art milestone for licensed or original assets, no unauthorized proprietary imports.
Acceptance: both armies can produce, capture, fight, research, use abilities and powers, and finish a match. Record actual browser/runtime testing; no new commanders until slice works.

## Cross-cutting risks and open decisions

- Existing direct/indirect, capture, transport, fuel and stealth checks are hardcoded to AW IDs; audit all callers, not just the damage function.
- CO hook selection may replace day-to-day bonuses rather than stack. Vision/build hooks lack unit identity in some cases.
- Server/client/replay must share resolved rules; avoid changing existing match semantics without versioning.
- New sprites and IDs affect atlas loaders, menus, editor, serialization and map validation.
- GDD section 10 lists open decisions; log any minimal reversible defaults in implementation PR descriptions or this file. No further general design rounds needed.
- Original AGPLv3 license remains; asset rights unresolved.
- Upstream audit is static and not exhaustive. Verify assumptions against actual fork before editing.

## Playtest after functionality

Marine efficiency, Dragoon upgraded range, Tempest reach, Yamato defense bypass, Archon defense cap, Concussive Shells control, Strafe routes and research affordability. Preserve approved balance until owner reviews actual playtest results.
