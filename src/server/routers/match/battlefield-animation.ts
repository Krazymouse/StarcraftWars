import { getFinalPositionSafe, type Position } from "shared/schemas/position";
import type { BattlefieldAnimation } from "shared/types/battlefield";
import type { MainEventWithSubEvents, MoveEventWithSubEvent } from "shared/types/events";
import type { TeamWrapper } from "shared/wrappers/team";
import type { UnitWrapper } from "shared/wrappers/unit";
import { renderUnitForClient } from "./starcraft-view";

/** Only contiguous points that the viewer could observe enter the presentation stream. */
export function visibleMovement(
  event: MoveEventWithSubEvent,
  unit: UnitWrapper,
  viewer: TeamWrapper,
): BattlefieldAnimation["movement"] {
  if (event.path.length < 2) {
    return undefined;
  }

  const segments: Position[][] = [];
  let segment: Position[] = [];

  for (const position of event.path) {
    if (viewer.canSeeStarcraftUnit(unit, unit, position)) {
      if (segment.length === 0) {
        segments.push(segment);
      }

      segment.push(position);
    } else {
      segment = [];
    }
  }

  const first = segments[0]?.[0];

  if (first === undefined) {
    return undefined;
  }

  return {
    unit: structuredClone({ ...renderUnitForClient(unit), position: first }),
    segments,
    endsVisible: segment.length > 0,
  };
}

/** Runs after moving the unit but before applying HP, capture, or ability outcomes. */
export function visibleImpact(
  event: MainEventWithSubEvents,
  viewer: TeamWrapper,
): BattlefieldAnimation["impact"] {
  const { match } = viewer;

  const seenUnit = (position: Position) => {
    const unit = match.getUnit(position);
    return unit !== undefined && viewer.canSeeStarcraftUnit(unit);
  };

  let kind: NonNullable<BattlefieldAnimation["impact"]>["kind"];
  let candidates: Position[];

  if (event.type === "move") {
    const last = getFinalPositionSafe(event.path);
    const sub = event.subEvent;

    if (sub.type === "attack") {
      kind = "attack";
      candidates =
        sub.attackerHP === undefined ? [sub.defenderPosition] : [sub.defenderPosition, last];
    } else if (sub.type === "ability") {
      kind = "capture";
      candidates = [last];
    } else if (sub.type === "starcraftAbility") {
      kind = "ability";
      candidates = sub.affected.length > 0 ? sub.affected.map(({ position }) => position) : [last];
    } else if (event.trap && match.getUnit(last)?.player.team === viewer) {
      kind = "interrupted";
      candidates = [last];
    } else {
      return undefined;
    }
  } else if (event.type === "build") {
    kind = "production";
    candidates = [event.position];
  } else if (event.type === "starcraftDeploy") {
    kind = "production";
    candidates = event.positions;
  } else if (event.type === "coPower" && event.starcraft?.effect.type === "strike") {
    kind = "ability";
    candidates = event.starcraft.effect.units.map(({ position }) => position);
  } else {
    return undefined;
  }

  const positions = candidates.filter(seenUnit);
  return positions.length > 0 ? { kind, positions } : undefined;
}
