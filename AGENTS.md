# StarCraft Wars — Agent instructions

## Mission
Implement the Raynor versus Artanis vertical slice of StarCraft Wars in this WarsWorld fork. Design is complete; prioritize working, tested gameplay over new planning or visual polish.

## Sources of truth
- [docs/GDD.md](docs/GDD.md): approved GDD v5.0, including the complete unit and damage databases. Read before editing gameplay.
- [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md): ordered implementation milestones and acceptance criteria.
- src/shared/starcraft/unit-registry.ts: first implementation commit; not yet runtime-integrated or tested. Verify against the GDD. The GDD wins if code disagrees.

## Scope and non-negotiable rules
- Implement Raynor and Artanis only: 18 units, four powers, nine research upgrades.
- Independent unit IDs, shared mechanical templates, commander production whitelists. Do not repurpose a fixed set of existing AW unit IDs.
- Preserve approved stats, all 324 matrix entries, and ability/research mechanics. Null matchup means prohibited, not zero damage.
- Minerals only; no gas, supply, workers, separate shield pool, detection units/system, unit-level Stimpack, Graviton Beam or Siege Tank/Viking transformations.
- No additional commanders, mechanics or balance changes unless the owner explicitly requests them.
- Use placeholder visuals that cover all new IDs; do not import proprietary StarCraft assets without authorization. Retain upstream license and notices.
- Do not silently turn open decisions in GDD section 10 into approved rules. When necessary choose a minimal reversible implementation default, record its rationale and tests, and flag it for review. Do not block unrelated implementation on these decisions.

## Engineering conventions
- Use existing TypeScript/Next.js/PixiJS/Prisma/tRPC architecture and repository conventions. Inspect actual code, scripts and schemas before changing them.
- Shared deterministic rules and effective-stat resolvers should be used by both client and server. Server is authoritative for build, move, attack, abilities, research, powers and victory.
- Validate ownership, active turn, action readiness, funds, whitelists, paths, terrain, range, target visibility, ammunition/energy, upgrade state and power charge as applicable. Reject forged or illegal actions server-side. Do not expose hidden state through previews or errors.
- Store enough event data to reproduce outcomes; do not use client-supplied damage or unrecorded randomness. Keep persisted state and replay compatibility in view; explicitly document migration/version decisions.
- Keep race/commander separate from player color. Do not conflate movement type, production facility and weapon target class.
- Avoid duplicate balance data; use one canonical registry, matrix and upgrade definition per game rules version. Never mutate shared base definitions when applying player research.
- Preserve existing WarsWorld modes and features where practical. Isolate new game rules; document any intentional incompatibility.
- Work on vertical-slice or a task branch based on it; never push directly to main or merge without owner approval.
- Keep changes small and reviewable, avoid unrelated refactoring, and do not commit secrets or local environment files.

## Verification and reporting
- First establish baseline dependency installation, typechecking, build and existing tests; verify DB and websocket setup when available. Use package scripts; do not assume README versions are accurate.
- Add targeted regression tests for each subsystem, including prohibited attacks and server validation, and rerun relevant tests. Do not claim a test passed unless actually executed successfully.
- Report what changed, files, tests run and results, known failures, provisional decisions and next actionable milestone.
- Update docs/IMPLEMENTATION.md with actual progress when milestones are completed. A standalone data file is not a completed runtime feature.
- If environment setup is blocked, document exact commands/errors and continue with independently verifiable work where safe.
