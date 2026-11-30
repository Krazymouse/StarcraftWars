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

/** Each group is one visible hit, or simultaneous hits from an area effect. */
export function visibleDamage(
  event: MainEventWithSubEvents,
  viewer: TeamWrapper,
): BattlefieldAnimation["damage"] {
  function hit(position: Position, hp: number) {
    const unit = viewer.match.getUnit(position);

    return unit !== undefined && viewer.canSeeStarcraftUnit(unit) && hp < unit.getHP()
      ? [{ unit: structuredClone(renderUnitForClient(unit)), hp }]
      : [];
  }

  if (event.type === "move") {
    const sub = event.subEvent;

    if (sub.type === "attack") {
      return [
        hit(sub.defenderPosition, sub.defenderHP),
        sub.attackerHP === undefined ? [] : hit(getFinalPositionSafe(event.path), sub.attackerHP),
      ].filter((group) => group.length > 0);
    }

    if (sub.type === "starcraftAbility") {
      const targets = sub.affected.flatMap(({ position, hp, damage }) =>
        damage !== undefined && damage > 0 ? hit(position, hp) : [],
      );
      return targets.length > 0 ? [targets] : [];
    }
  }

  if (event.type === "coPower" && event.starcraft?.effect.type === "strike") {
    const targets = event.starcraft.effect.units.flatMap(({ position, hp }) => hit(position, hp));
    return targets.length > 0 ? [targets] : [];
  }

  return undefined;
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

    if (sub.type === "ability") {
      kind = "capture";
      candidates = [last];
    } else if (sub.type === "starcraftAbility" && sub.abilityId === "heal") {
      kind = "ability";
      candidates = sub.affected.map(({ position }) => position);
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
  } else {
    return undefined;
  }

  const positions = candidates.filter(seenUnit);
  return positions.length > 0 ? { kind, positions } : undefined;
}
