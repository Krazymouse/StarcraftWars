import type { Player } from "@prisma/client";
import type { WithMatchId } from "server/trpc/middleware/match";
import type {
  AbilityAction,
  AttackAction,
  BuildAction,
  COPowerAction,
  DeleteAction,
  LaunchMissileAction,
  MoveAction,
  PassTurnAction,
  RepairAction,
  ResearchAction,
  StarcraftAbilityAction,
  StarcraftDeployAction,
  UnloadNoWaitAction,
  UnloadWaitAction,
  WaitAction,
} from "shared/schemas/action";
import type { Army } from "shared/schemas/army";
import type { MatchCommander } from "shared/schemas/co";
import type { PlayerSlot } from "shared/schemas/player-slot";
import type { Position } from "shared/schemas/position";
import type { WWUnit } from "shared/schemas/unit";
import type { Weather } from "shared/schemas/weather";
import type { StarcraftUnitId } from "shared/starcraft/unit-registry";
import type { CapturableTile, PlayerInMatch } from "./server-match-state";
import type { StarcraftBoardUpdate } from "./battlefield";

/** player slot 0 implicity starts */
export type MatchStartEvent = {
  type: "matchStart";
  weather: Weather;
};

export type MatchEndEvent = {
  type: "matchEnd";
  reason?: "administrative";
  winningTeamPlayerIds: string[] | null; // null = draw
  // TODO this type can probably be made a lot more fine-grained later on
};

export type MoveEventWithoutSubEvent = {
  trap: boolean;
  starcraftJoin?: { hp: number; ammo: number | null; energy: number | null; refund: number };
  fundsGained?: number; //for joining. it is not undefined if and only if the move is a join
} & Omit<MoveAction, "subAction">;

export type MoveEventWithSubEvent<SubEventType extends SubEvent = SubEvent> =
  MoveEventWithoutSubEvent & {
    subEvent: SubEventType;
  };

export type AttackEvent = {
  /**
   * The new defender HP after the attack.
   */
  defenderHP: number;
  starcraft?: {
    attackLuck: number;
    counterLuck?: number;
    eliminatedSlot?: PlayerSlot;
    concuss?: true;
    energyRecoveryOnHandoff?: true;
    cloakUpkeepOnHandoff?: true;
    handoff?: Turn;
    chargeMeter?: true;
    chargePerStar?: number;
  };
  /**
   * The new attacker HP after the attack.
   * If undefined, that means HP is unchanged
   * because there was no counter-attack.
   */
  attackerHP?: number;
} & AttackAction &
  WithElimination<`all-${"attacker" | "defender"}-units-destroyed`>;

export type COPowerEvent = COPowerAction & {
  /** used for rachel, von-bolt and sturm SCOPs */
  positions?: Position[];
  starcraft?: {
    cost: number;
    effect:
      | { type: "refresh" | "strike"; units: { position: Position; hp: number }[] }
      | { type: "scanAndDeploy"; center: Position; sideLength: number }
      | { type: "alliedDefense" };
  };
};

export type StarcraftDeployEvent = StarcraftDeployAction & {
  unitType: StarcraftUnitId;
  positions: Position[];
};

type WithPlayer = {
  playerId: Player["id"];
};

export type PlayerEliminatedEvent = WithPlayer & {
  type: "player-eliminated";
} & (
    | { eliminationReason: Exclude<Turn["eliminationReason"], undefined> }
    | { eliminationReason: Exclude<AttackEvent["eliminationReason"], undefined> }
    | {
        eliminationReason: Exclude<AbilityEvent["eliminationReason"], undefined>;
        capturedByPlayerId: Player["id"];
      }
    | { eliminationReason: "timer-ran-out" }
  );

type WithElimination<Reason extends string> = {
  eliminationReason?: Reason;
};

/** TODO maybe add the turn/day number */
export type Turn = WithElimination<"all-units-crashed"> & {
  newWeather: Weather | null;
  starcraftEnergyRecovery?: true;
  starcraftCloakUpkeep?: true;
  starcraftCrystalVictory?: true;
};

export type PassTurnEvent = PassTurnAction & { turns: Turn[] };

export type AbilityEvent = AbilityAction & {
  starcraftCapture?: { remaining: number; eliminatedSlot?: PlayerSlot };
} & WithElimination<"hq-or-labs-captured" | "property-goal-reached">;

/** Authoritative post-move ability results. Damage tracks actual HP lost for the power meter. */
export type StarcraftAbilityEvent = StarcraftAbilityAction & {
  energy?: number;
  cloaked?: boolean;
  affected: { position: Position; hp: number; damage?: number }[];
  eliminatedSlot?: PlayerSlot;
  chargeMeter?: true;
  chargePerStar?: number;
};

export type DeleteEvent = DeleteAction & WithElimination<`all-units-destroyed`>;

export type BuildEvent = BuildAction & {
  /** Older Advance Wars events predate recorded prices and use the base price. */
  cost?: number;
};
export type ResearchEvent = ResearchAction & { playerSlot: PlayerSlot; cost: number };

export type LaunchMissileEvent = LaunchMissileAction;
export type RepairEvent = RepairAction;
export type WaitEvent = WaitAction;
export type UnloadNoWaitEvent = UnloadNoWaitAction;
export type UnloadWaitEvent = UnloadWaitAction;

export type SurrenderEvent = {
  type: "surrender";
  slot: PlayerSlot;
  winningTeamPlayerIds?: string[];
  handoff?: Turn;
};

type MainEventsWithoutMoveEvent =
  | MatchStartEvent
  | UnloadNoWaitEvent
  | PlayerEliminatedEvent
  | COPowerEvent
  | StarcraftDeployEvent
  | PassTurnEvent
  | BuildEvent
  | ResearchEvent
  | DeleteEvent
  | MatchEndEvent
  | SurrenderEvent;

export type MainEventWithSubEvents = MainEventsWithoutMoveEvent | MoveEventWithSubEvent;

export type MainEventsWithoutSubEvents = MainEventsWithoutMoveEvent | MoveEventWithoutSubEvent;

export type SubEvent =
  | StarcraftAbilityEvent
  | AbilityEvent
  | WaitEvent
  | RepairEvent
  | LaunchMissileEvent
  | UnloadWaitEvent
  | AttackEvent;

type WithDiscoveries = {
  discoveredUnits?: WWUnit[];
  discoveredProperties?: CapturableTile[];
};

type EmittableAttackParticipantInfo = {
  playerSlot: PlayerSlot;
  powerChargeGained?: number;
  position?: Position;
  HP?: number;
  usedAmmo?: boolean;
  /**
   * Only used for Sasha SCOP
   */
  damageTakenInFunds?: number;
};
export type EmittableAttackEvent = {
  type: "attack";
  attacker?: EmittableAttackParticipantInfo;
  defender?: EmittableAttackParticipantInfo;
  playerUpdate: PlayerInMatch[];
};

export type EmittableSubEvent =
  | AbilityEvent
  | WaitEvent
  | RepairEvent
  | LaunchMissileEvent
  | UnloadWaitEvent
  | EmittableAttackEvent;

export type EmittableMoveEvent = MoveEventWithoutSubEvent &
  WithDiscoveries & {
    subEvent: EmittableSubEvent;
    /**
     * e.g. for when a unit moves from FoW into vision or when it's unloaded into vision
     */
    appearingUnit?: WWUnit;
  };

export type EmittableEvent = (
  | MatchStartEvent
  | EmittableMoveEvent
  | UnloadNoWaitEvent
  | PlayerEliminatedEvent
  | COPowerEvent
  | PassTurnEvent
  | BuildEvent
  | DeleteEvent
  | MatchEndEvent
) &
  WithDiscoveries & { teamIndex: number };

export type NonStoredEvent = WithPlayer &
  WithMatchId &
  (
    | {
        type: "player-joined";
      }
    | {
        type: "player-picked-co";
        coId: MatchCommander;
      }
    | {
        type: "player-picked-army";
        army: Army;
      }
    | {
        type: "player-picked-slot";
        slot: PlayerSlot;
      }
    | {
        type: "player-left";
      }
    | {
        type: "player-changed-ready-status";
        ready: boolean;
      }
  );

export type Emittable = (
  | EmittableEvent
  | NonStoredEvent
  | { type: "match-updated"; finished: boolean }
  | { type: "match-canceled" }
  | { type: "starcraft-state-changed"; update?: StarcraftBoardUpdate }
) & {
  matchId: string;
};
