# StarCraft Wars — Vertical slice implementation guide

Specification: [GDD v5.0](GDD.md). Instructions: [AGENTS.md](../AGENTS.md).
Target branch: vertical-slice. Upstream audited revision: 0c5f481c84adfd0b5ef51a52480ce6b6cb66093d.

## Current status

- [x] Fork created; development branch created; main preserved.
- [x] Standalone unit registry committed (5f2447680d25015c2181b3bcdcbb637eb790208e).
- [x] GDD and agent instructions committed.
- [x] M0 baseline setup and verification.
- [x] M1 canonical rules data and regression tests.
- [x] M2 StarCraft match setup, state, and production.
- [x] M3 conventional combat, logistics, capture, and basic victory.
- [x] M4 player research and effective unit stats.
- [x] M5 energy and special abilities.
- [x] M6 commander powers and Crystal victory.
- [x] M7 full vertical-slice playtesting.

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

- Choose **StarCraft Wars** in the lobby and select a production-only map. Raynor and Artanis can be selected independently of player color, including in mirror matches. Players start with zero minerals by default and receive 50 per eligible owned property starting on their first turn. The host can customize both amounts and enable fog.
- Builds share the same cost and eligibility checks between the menu and server. The Base tile is the Factory, and the Port tile is the Advanced Factory. Artanis builds the Observer at the Advanced Factory. Units start with their approved HP, ammo and energy, and become ready at the start of their next turn.
- The map and production menus reuse the approved Advance Wars sprite mapping for all 18 units. Sprite keys affect rendering only. Battlecruiser, Phoenix and Observer retain their own identities and rules.
- New matches store `ruleset: "starcraft-v1"` in the existing Prisma JSON along with commander IDs, research state and build events that record the actual charged price. No database migration is required. Existing matches with an absent ruleset use the Advance Wars engine. Old build events still replay at the base price they previously deducted.
- The production slice supports moving and waiting so units can clear facilities. Clear weather is the initial StarCraft setting. Adapted maps treat shores and silo tiles as plains, reefs as deep water, and pipes as barriers. These terrain mappings are provisional for M3 review. Joining, capture, combat and property repair follow in M3.
- `node_modules/.bin/tsx --test src/tests/starcraft-rules.test.ts src/tests/starcraft-production.test.ts` covers the full balance matrix, all 18 builds, server rule validation, readiness, legacy prices, and every placeholder in each player color. Run the integration test with `STARCRAFT_TEST_DATABASE=1 node_modules/.bin/tsx --test src/tests/starcraft-match.integration.test.ts` on a disposable database with the Prisma schema applied. It verifies tRPC authorization, duplicate requests, fog visibility, and replay from persisted events.
- Chromium smoke-tested the lobby, purchases from both commanders' canvas menus, displayed minerals, turn handoff, saved-unit rendering after reload, and moving a Marine to reopen its Factory. The production build, typecheck, and changed-file lint and formatting checks passed.

## M3 — Economy, movement and conventional combat

- The StarCraft client and server share the weapon matrix, Manhattan range checks, ammo rules, and visibility checks. Mobile ranged units can move and attack. Siege Tanks initiate attacks while stationary and counter at range 2–5. The server validates the full move and action before storing and applying it.
- Infantry gain two vision on mountains. Forest concealment applies with fog enabled. Cloaked units, including Observers, require orthogonal adjacency from an opposing unit in either fog setting. Attacks require a currently visible target that stays visible from the chosen destination. A concealed obstacle can interrupt a movement path. Fog snapshots show unseen property ownership as unknown and refresh when a team's visible board changes.
- Capture takes 20 points and uses displayed HP. Moving off a property clears progress. Owned properties restore up to 20 internal HP and refill eligible finite ammo. Ground units repair on ground properties and aircraft on Airports. Movement and repair leave energy unchanged.
- Joining spends the action for both units. Same-owner units of the same type can join a destination below full displayed HP. The destination keeps its capture progress and receives capped HP and ammo. Capturing an enemy HQ or destroying a player's last fielded unit eliminates that player. Remaining properties become neutral. A match ends when one team remains, and a finished match can be reconstructed from ordered events. Crystal victory follows in M6.
- **Provisional defaults.** Draw uniform integer luck from 0 through 9 for each shot. Add luck after applying the attack modifier to base damage, scale by displayed attacker HP, and apply the remaining-defense multiplier. Terrain adds its stars times displayed defender HP to base defense, with an effective cap of 190%. Air excludes terrain. Floor conventional damage to internal HP, with a minimum of one per legal hit. Counters use remaining HP and can return fire through ordinary fog. A cloaked attacker still needs to be revealed for a counter. Attacks and counters record actual luck and HP outcomes. Repair charges round up for HP actually restored and skip if funds cannot cover the full repair. Repairs resolve in unit order. Excess displayed HP refunds and precise-HP-weighted join energy round down.
- M2 StarCraft saves retain the same JSON ruleset and replay with their original build, wait, and pass events. Combat, capture and joining persist their outcomes in optional event fields. Advance Wars continues using its own handlers.
- Regression tests cover rules, client menus, server validation, and replay through a finished match. Chromium verified a moved ranged attack with its forecast and a two-turn capture. Both actions were checked against the recorded Prisma events.

## M4 — Research and effective stats

- The Research Lab panel lists the selected commander's upgrades and their costs. Open it from the match controls or an empty Research Lab tile you own. Multiple upgrades can be purchased during the same turn. Occupied Labs remain usable through the match controls.
- The server checks the active player, exact Lab ownership, commander, funds, and prior purchases. Purchases are recorded with the buyer's slot and charged cost. Upgrades apply immediately to the owner's eligible units and persist after a Lab changes hands. Production requires only the original roster and facilities.
- A shared resolver applies the approved research effects to movement, range, ammo capacity, ability definitions and energy. Existing ammo and energy remain at their stored values on purchase. New eligible units receive the upgraded starting values. The rules for using active abilities, including Cloak and Strafe, follow in M5.
- Concussive Shells apply to surviving targets of initiated Marauder attacks. The slow replaces movement bonuses and allows one passable tile regardless of terrain cost. Repeated hits apply a single slow, which clears at the end of the target owner's next turn. Khaydarin Amulet leaves existing energy unchanged. These are the GDD's provisional defaults.
- Newly recorded turn events enable energy regeneration. Older events replay with their original energy behavior. Research lists are private to the owning team. Clients receive the effective movement, attack range, and ammo capacity of visible opposing units for board previews.
- Regression tests cover all nine effects, lab loss, hidden research, and replay. The database-backed tests verify active-turn authorization and concurrent duplicate rejection. Chromium verified the two Research Lab entry points, purchases by both players, reload, and an upgraded four-tile Zealot move against the recorded events.

## M5 — Energy and special abilities

- The canvas action menu shows energy and available abilities after destination selection. Heal and Yamato highlight legal visible targets. Psionic Storm highlights its legal centers and shows the cross footprint on hover. Strafe previews currently visible eligible aircraft along the selected route.
- The server applies Heal and Nano Projectors, Psionic Storm, Cloak and Decloak, Yamato Cannon, and Strafe using the approved energy, range and damage values. The Observer retains permanent cloak. Each cast consumes the action and stores the validated path, final energy and cloak state where applicable, and HP outcomes. Lethal Yamato can finish the match. Damage outcomes record actual HP lost for M6's charge calculation.
- Cloak and Decloak can follow movement. Manual Decloak costs zero. Each owner turn checks upkeep before regeneration. A Banshee that can pay stays cloaked and pays 10 energy. One that falls short decloaks and regenerates using its current research. New turn records enable upkeep, preserving earlier replay behavior.
- **Provisional defaults.** Nonlethal damage floors to one internal HP. Psionic Storm can affect concealed occupants through area targeting. Strafe requires a move and resolves a single fixed hit per eligible aircraft within one orthogonal tile of the recorded route. The endpoints count. All cloaked aircraft are immune, including revealed ones. The engine can hit fog-hidden eligible aircraft. A trapped move cancels the cast. See GDD section 10 for the provisional rules.
- All 36 StarCraft tests passed with PostgreSQL integration enabled. Tests cover energy, targeting, fog, interrupted moves, and replay through a Yamato victory. Chromium verified the Strafe highlight and executed both Strafe and Yamato through the canvas menus. The saved events matched the selected route and target, expected damage, and remaining energy.

## M6 — Commander powers and victory

- The match controls show the current charge and both power costs. Attack, counterattack, and unit-ability events award charge from actual enemy HP lost. Activation spends the current cost, keeps the surplus, raises the next cost by 20% of the starting price up to 2×, and pauses owner charge until the owner’s next turn.
- Stimpack spends 2 HP to refresh eligible Raynor infantry above 2 HP, including newly built units and units that already captured. Orbital Command scans before Raynor chooses a visible deployment center or skips. Orbital Strike can target fog and damages enemies nonlethally in the cross. Shield Overcharge adds 30 defense points to its team. All powers add the approved owner attack and defense bonuses until the start of the owner’s next turn. Conventional damage uses the 190% defense cap after bonuses and terrain.
- Crystal Crossing is a seeded two-player StarCraft map with three neutral Crystals. The canvas marks them with a purple diamond, and the match controls display the allied ownership count. Each Crystal can be captured and retaken using 20 capture points. A team that still owns all three at the start of its next turn wins. Conventional victory conditions also apply to Crystal maps.
- **Provisional defaults** in GDD §10 cover fractional charge and overflow, the meaning of a second capture, Orbital Command scoring and deployment order, and allied Crystal timing. Match events store the power cost, scan and deployment outcomes, and the Crystal win. New damage events opt into meter updates. Earlier events retain their original charge and turn behavior. Existing Prisma JSON fields store these changes without a schema migration.
- All 47 StarCraft tests passed with PostgreSQL integration enabled. Chromium used Orbital Command and Orbital Strike, captured all three Crystals, and verified the next-turn result for both players and after reload. The browser fixtures used seeded charge and an in-progress Crystal capture to reach these actions.

## M7 — Complete playable slice

- The StarCraft lobby refreshes when another player changes setup options or the match starts. The match starts on Day 1 and advances the display when play wraps to the next round. Ordered events reconstruct the same day count after a restart.
- Played Crystal Crossing from an empty lobby with two authenticated Chromium sessions and the regular WebSocket action API. The host set 5,000 starting minerals and enabled fog. Both armies built units, researched and fought. An unseen Observer provided vision for Artanis’s Tempest attack, Charge let a Zealot reach the first Crystal, and Singularity Charge let a Dragoon attack from three tiles away. Both Yamato Cannon and Psionic Storm fired from the canvas menus.
- Raynor earned Stimpack in combat and used the refreshed action to capture twice on the same turn. Artanis earned Orbital Strike and used it on the center Crystal. Both sides captured Crystals, and Raynor retook the last one and held all three until the Day 10 handoff. The 76 saved events include both power costs and the final Crystal victory.
- Artanis disconnected during Raynor’s turn and received a fresh board and turn state on reconnect with the same page open. The two players agreed on the result, day count, and the status of all nine units visible to both teams.
- Fixed the shell quoting in the production start scripts. After the production build passed, a cold `npm start` rebuilt the match from PostgreSQL. Both accounts reopened it in Chromium, and each complete team-filtered snapshot matched its live final snapshot field for field.
- Chromium opened the seeded Advance Wars match, passed the turn in both directions, and verified an Infantry purchase at 1,000 funds. The standalone legacy damage scenario also ran. All 47 StarCraft tests passed with PostgreSQL integration enabled.

## Alpha Batch 2

### Persistent renderer

- The match owns one Pixi application and canvas. Static terrain, properties, units, scan, ranges, effects, hit targets and menus occupy persistent layers. Snapshot reconciliation changes the affected properties and unit visuals. Opaque unit IDs derive from the replayed creation order.
- React updates the current match and player references used by the existing event handlers. Refetch failures preserve the displayed board. The scene releases sprites, animations, and event listeners on unmount and keeps the shared sprite textures in the loader cache. The canvas exposes a `data-pixi-instance` value for lifecycle checks.
- All 47 StarCraft tests passed with PostgreSQL integration enabled. The integration test checks that the Marine keeps its render ID across moves, abilities and a finished match.

### Ordered battlefield animations

- StarCraft action subscriptions send revisioned changes to the team’s visible board and player state. The client reconciles a full snapshot on reconnect or a revision gap. Moves use the server’s resolved path and transmit only visible segments. An interrupted move ends on the last open tile, and the interruption effect is visible to the moving team.
- The client animates each tile before showing the impact, then applies the authoritative state to the existing scene. The queue blocks conflicting commands and cancels pending playback on reconnect and unmount.
- All 50 StarCraft tests passed with PostgreSQL integration enabled. Tests cover visible movement segments, cloaking, interrupted paths, queue ordering and cancellation, snapshot reconstruction from an action update, and private scan state.

### Battlefield frame

- The frame groups commander powers, minerals, End Turn, settings and targeting prompts around the existing canvas. Power charge fills a star-shaped mask using current commander costs, including the increase after each activation. Normal and super thresholds have distinct outlines. The full meter displays an animated rainbow, and reduced motion is available in Settings.
- The two-second turn banner follows live handoffs to the local player. Loading a snapshot or reconnecting reconciles the board without replaying the banner.
- Two authenticated Chromium clients verified power costs, partially filled stars, a live turn banner, the original canvas after a handoff, and viewport fit at 1250×1000, 390×740 and 840×400.

### Contextual menus

- Clicking an owned Research Facility opens its commander’s upgrades in a Pixi menu. Costs, affordability, descriptions and completion status come from the research definitions and current player state. The menu includes Unit Actions when a ready friendly unit occupies the facility. Buying research uses the same action queue as other commands.
- Production, research, action and combat overlays fit inside the board. Only primary clicks invoke gameplay actions. Targeted unit abilities show their instructions in the frame and support Escape to cancel.
- Chromium verified a purchase on Crystal Crossing, the immediate mineral deduction, the purchased row’s hover description and disabled state, and canvas identity throughout the interaction.

### Unit inspection and tile information

- Right-click pins a visible unit’s details and potential firing range. The overlay uses shared pathfinding, effective range, ammunition, stationary-fire rules and supported targets. The selection follows the visible unit ID and clears when the unit disappears from the team’s view. Escape and the panel’s Close button dismiss it.
- The inspection panel opens to the right of the centered battlefield and overlays its right edge when space is tight. Opening or closing it preserves the canvas position, size and toolbar layout.
- The passive side panel shows effective stats, status, weapons, abilities and known research. The compact hover HUD shows unit health, ammunition and energy, along with terrain defense, traversal, ownership, income and capture values. Visible opposing units include observed statistics, and research IDs remain available to their own team.
- All 52 StarCraft tests passed with PostgreSQL integration enabled. Chromium verified enemy and friendly inspection, upgraded Zealot movement, capture points and capture rate on a Crystal, and dismissal with no gameplay action.

### Profile selection

- The lobby selects the only profile on a signed-in account as soon as it loads. Invalid saved IDs are cleared, and accounts with multiple profiles keep their valid manual selection. Profile data must match the current session, and match mutations still check profile ownership on the server. The joinable list loads from the WebSocket server’s live match index.
- Chromium registered a new account against the production server, signed in with a stale local profile ID, and joined a hosted lobby immediately. A multi-profile account required a manual selection and retained it on reload.

### Verification and delivery

- TypeScript, scoped ESLint and Prettier, all 52 StarCraft tests with PostgreSQL, the standalone Advance Wars damage scenario, and the Next.js and server production builds passed.
- Two authenticated Chromium clients created, joined and started Crystal Crossing through the lobby. They played three days with production, research, combat, Yamato Cannon and Crystal captures. An authenticated opponent could not submit actions using the other profile. Browser clients kept their original canvas and received incremental updates during play. Reconnecting reconciled an authoritative snapshot in place, and leaving the match removed the canvas.
- Production browser fixtures exercised all four commander powers, targeting and cancellation, trap resolution, and inspection closing when a cloaked unit moved out of view. The Advance Wars smoke test verified both turn handoffs and Infantry production.
- Both clients passed the full frame bounds check at 390×740 and 840×400. The follow-up run also opened research under an occupying Dragoon and checked canvas identity across eight more handoffs.
- After three days, the two Chromium clients retained one document each. Post-GC JS heap went from 9.6–9.7 MiB to 11.2–11.3 MiB. In the local software renderer, Chromium recorded 12 frames over 850 ms with two clients open and 25 frames over 1,005 ms with one client open. The initial match HTML includes about 368 kB of sprite atlas metadata.
- Deployment verification used the Railway production entry point with local PostgreSQL and same-origin WebSockets.

## Alpha Batch 3

- The server includes a team-specific visibility mask in StarCraft snapshots and sends changes over the existing revisioned subscription. The persistent canvas shades unseen terrain. Forest concealment, mountain vision, allied vision, cloak and Orbital Command continue to use the shared rules. Fog snapshots omit opposing predeployed units and unseen ownership.
- Right-click backs up one menu level before inspecting units. Canceling a destination restores movement selection for the same unit. Canceling an Orbital Command deployment target pauses target selection locally so the player can resume or explicitly skip deployment.
- Visible targets get a red ring around the sprite for about a second. Movement finishes first, then the opening hit and counter play separately. Area damage plays simultaneously. Unit HP labels and destruction update after each ring. Authoritative actions still resolve immediately.
- Commander charge starts at 300 per star. New damage events record the per-star value used for their cap. Older events replay with their original cap, and recorded activation costs continue to determine what was spent.
- Power slots stay in place as their buttons appear and disappear. Power tooltips describe the effects, and research tooltips name the units affected. Property hover shows capture points only while a capture is underway. The local-turn frame glow pulses on its own four-second cycle and becomes steady with reduced motion.

- TypeScript, changed-file ESLint and Prettier, the Next.js and server production builds, and all 55 StarCraft tests with PostgreSQL passed. The tests cover allied and mountain vision, concealed units, ordered damage groups, hidden damage targets, and historical meter replay. The standalone Advance Wars damage scenario also passed.
- Two independent authenticated Chromium sessions inspected the same fog and clear matches. They checked fog shading against the clear view, hidden-unit privacy, menu backtracking, combat and Yamato, capture points, power thresholds, turn handoff and glow, and reconnection on the original canvas. A follow-up verified the Phoenix research tooltip and purchase, plus legacy Infantry production and turn handoffs. Production verification ran locally through the Railway server entry point.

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

## Alpha match cleanup and surrender

- Startup rebuilds each match before publishing it to the lobby. Failed histories are logged with the match and event IDs. They stay in the database for an operator to inspect or remove.
- Surrender is a stored event available to active players on either turn. It preserves the final two-player board and records the winning side. In larger games it removes the surrendering player from play and passes their turn if other teams remain. Both parties get the result over the match subscription.
- Unstarted lobbies support leaving and host cancellation. If the host leaves, the remaining player in the lowest slot becomes host. Completed matches stay in a separate lobby section and open in the battlefield viewer.

### Alpha maintenance

Run the command against the intended database from a maintenance shell, with the app stopped or during a controlled release before the next app starts. Preview and apply use the same selector.

```sh
npm run matches:alpha -- purge --match MATCH_ID
npm run matches:alpha -- purge --match MATCH_ID --apply
npm run matches:alpha -- purge --before 2026-12-01T00:00:00Z
npm run matches:alpha -- purge --before 2026-12-01T00:00:00Z --apply
npm run matches:alpha -- terminate --match MATCH_ID --apply
```

Choose an explicit UTC cutoff for each reset. Purging removes matching games, their events, match notes and match chat in one transaction. Accounts, player profiles, maps, authentication records and public chat are preserved. A normal startup never performs this cleanup. Termination records an administrative ending without a winner and preserves the history. A corrupt history can remain unavailable to the viewer after termination.
