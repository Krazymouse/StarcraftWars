import { unitPropertiesMap } from "shared/match-logic/game-constants/unit-properties";
import { clamp } from "shared/math-utils";
import type { Position } from "shared/schemas/position";
import { getNeighbourPositions, isSamePosition } from "shared/schemas/position";
import type { UnitType, WWUnit } from "shared/schemas/unit";
import { abilities, type AbilityId } from "shared/starcraft/abilities";
import { resolveStarcraftAbility, resolveStarcraftStats } from "shared/starcraft/effective-stats";
import { research } from "shared/starcraft/research";
import { isStarcraftUnitId } from "shared/starcraft/unit-registry";
import { getStarcraftMovementCost } from "shared/starcraft/map-tiles";
import { getBaseMovementCost } from "../match-logic/movement-cost";
import { getWeatherSpecialMovement } from "../match-logic/weather";
import type { MatchWrapper } from "./match";
import type { PlayerInMatchWrapper } from "./player-in-match";

type ExtractUnit<T extends UnitType> = Extract<WWUnit, { type: T }>;

export class UnitWrapper<
  Type extends UnitType = UnitType,
  /**
   * we need this second generic to contract `Type` to `Unit` which is the type for `this.data`.
   * without this, issues arise when trying to assign `this` to `UnitWrapper` (without generic!)
   * like a lot of utility functions do.
   */
  Unit extends ExtractUnit<Type> = ExtractUnit<Type>,
> {
  public player: PlayerInMatchWrapper;

  public properties: (typeof unitPropertiesMap)[Type];

  constructor(
    public data: Unit,
    public match: MatchWrapper,
  ) {
    const player = match.getPlayerBySlot(data.playerSlot);

    if (player === undefined) {
      throw new Error(`Could not find player by slot ${data.playerSlot}`);
    }

    this.player = player;
    this.properties = unitPropertiesMap[data.type];
  }

  getRenderId() {
    return this.data.renderId ?? `local-${this.match.getUnitOrdinal(this)}`;
  }

  getStarcraftStats() {
    const type = this.data.type;

    if (!isStarcraftUnitId(type)) {
      return undefined;
    }

    const stats = resolveStarcraftStats(type, this.player.data.research ?? [], {
      concussed: this.isConcussed(),
      cloaked: this.isStarcraftCloaked(),
    });

    if (!("observedStats" in this.data) || this.data.observedStats === undefined) {
      return stats;
    }

    const { energy, ...observed } = this.data.observedStats;
    return {
      ...stats,
      ...observed,
      energy: stats.energy === undefined ? undefined : { ...stats.energy, ...energy },
    };
  }

  getStarcraftAbility(id: AbilityId) {
    const type = this.data.type;
    return isStarcraftUnitId(type)
      ? resolveStarcraftAbility(type, id, this.player.data.research ?? [])
      : undefined;
  }

  isConcussed() {
    return "concussed" in this.data && this.data.concussed === true;
  }

  // FUEL AND AMMO *************************************************************
  getFuel(): number | null {
    if (!("initialFuel" in this.properties)) {
      return null;
    }

    const { stats } = this.data;
    return stats !== "hidden" && "fuel" in stats ? stats.fuel : this.properties.initialFuel;
  }

  setFuel(newFuel: number) {
    const { stats } = this.data;

    if (stats !== "hidden" && "fuel" in stats && "initialFuel" in this.properties) {
      stats.fuel = clamp(0, newFuel, this.properties.initialFuel);
    }
  }

  drainFuel(fuelAmount: number) {
    const currentFuel = this.getFuel();

    if (currentFuel !== null) {
      this.setFuel(currentFuel - fuelAmount);
    }
  }

  getEnergy(): number | null {
    const { stats } = this.data;
    return stats !== "hidden" && "energy" in stats ? (stats.energy ?? null) : null;
  }

  setStarcraftEnergy(value: number) {
    const { stats } = this.data;
    const max = this.getStarcraftStats()?.energy?.max;

    if (stats !== "hidden" && "energy" in stats && max !== undefined) {
      stats.energy = clamp(0, value, max);
    }
  }

  setStarcraftCloaked(cloaked: boolean) {
    if (this.data.type === abilities.cloak.unit) {
      Object.assign(this.data, { hidden: cloaked });
    }
  }

  regenerateStarcraftEnergy() {
    const { stats } = this.data;
    const energy = this.getStarcraftStats()?.energy;

    if (
      stats !== "hidden" &&
      "energy" in stats &&
      stats.energy !== undefined &&
      energy !== undefined
    ) {
      stats.energy = Math.min(energy.max, stats.energy + energy.regeneration);
    }
  }

  getMaxAmmo(): number | null {
    if ("ruleset" in this.properties) {
      return this.getStarcraftStats()?.ammo ?? null;
    }

    return "initialAmmo" in this.properties ? this.properties.initialAmmo : null;
  }

  /**
   * returning `null` means this unit doesn't use ammo
   */
  getAmmo() {
    if (this.data.stats === "hidden") {
      return this.getMaxAmmo();
    }

    if (!("ammo" in this.data.stats)) {
      return null;
    }

    return this.data.stats.ammo ?? null;
  }

  setAmmo(newAmmo: number) {
    const capacity = this.getMaxAmmo();

    if (this.data.stats === "hidden" || !("ammo" in this.data.stats) || capacity === null) {
      return;
    }

    this.data.stats.ammo = clamp(0, newAmmo, capacity);
  }

  useOneAmmo() {
    this.setAmmo((this.getAmmo() ?? 1) - 1);
  }

  resupply() {
    if ("initialFuel" in this.properties) {
      this.setFuel(this.properties.initialFuel);
    }

    const capacity = this.getMaxAmmo();

    if (capacity !== null) {
      this.setAmmo(capacity);
    }
  }

  // HP ************************************************************************
  getHP() {
    if (this.data.stats === "hidden") {
      return 100;
    }

    return this.data.stats.hp;
  }

  getVisualHP() {
    return Math.ceil(this.getHP() / 10);
  }

  /**
   * IMPORTANT!
   * Param is VISUAL hp, since all sources of damaging without killing
   * are "multiples of 10" (nothing does 25 damage, for example)
   */
  damageUntil1HP(visualHpAmount: number) {
    if (this.data.stats === "hidden") {
      return;
    }

    this.data.stats.hp = Math.max(1, this.data.stats.hp - visualHpAmount * 10);
  }

  /**
   * IMPORTANT!
   * Param is VISUAL hp, since all sources of healing round the up to
   * the highest "real" hp that corresponds to the resulting visual hp.
   */
  heal(visualHpAmount: number) {
    if (this.data.stats === "hidden") {
      return;
    }

    const newVisualHP = this.getVisualHP() + visualHpAmount;
    this.data.stats.hp = Math.min(10, newVisualHP) * 10;
  }

  /**
   * Unit WILL die if hp is set to 0
   */
  setHp(newPreciseHp: number) {
    if (this.data.stats === "hidden") {
      return;
    }

    this.data.stats.hp = Math.max(0, Math.min(100, newPreciseHp));

    if (this.data.stats.hp === 0) {
      this.remove();
    }
  }

  // TILE AND MOVEMENT *********************************************************
  getTile() {
    const tile = this.match.getTile(this.data.position);

    if (tile === undefined) {
      throw new Error(`Could not get tile at ${JSON.stringify(this.data.position)}`);
    }

    return tile;
  }
  getNeighbouringUnits() {
    const neighbourPositions = getNeighbourPositions(this.data.position);

    return this.match.units.filter((unit) =>
      neighbourPositions.some((p) => isSamePosition(unit.data.position, p)),
    );
  }

  /** TODO checking fuel twice? */
  getMovementPoints() {
    const { movementPoints } = this.properties;

    if ("ruleset" in this.properties) {
      return this.getStarcraftStats()?.movement ?? movementPoints;
    }

    const movementPointsHook = this.player.getHook("movementPoints");
    const modifiedMovement = movementPointsHook?.(movementPoints, this) ?? movementPoints;

    const fuel = this.getFuel() ?? this.properties.initialFuel;

    return Math.min(modifiedMovement, fuel);
  }

  /**
   * returns the amount of movement points which must be spent to *enter* the tile
   * `null` means impassible terrain.
   */
  getMovementCost(position: Position): number | null {
    const tile = this.match.getTile(position);

    if ("ruleset" in this.properties) {
      const cost = getStarcraftMovementCost(this.properties.movementType, tile.type);
      return cost !== null && this.isConcussed() && research.R007.effect.ignorePassableTerrainCost
        ? research.R007.effect.movement
        : cost;
    }

    const baseMovementCost = getBaseMovementCost(
      this.properties.movementType,
      getWeatherSpecialMovement(this.player),
      tile.type,
      this.player.getAdvanceWarsVersion(),
    );

    if (baseMovementCost === null) {
      return null;
    }

    return this.player.getHook("movementCost")?.(baseMovementCost, this) ?? baseMovementCost;
  }

  // OTHERS ********************************************************************
  getBuildCost(): number {
    const { cost: baseCost } = this.properties;
    const hook = this.player.getHook("buildCost");
    return hook?.(baseCost, this.match) ?? baseCost;
  }

  remove() {
    this.player.team.vision?.removeUnitVision(this);

    this.match.units = this.match.units.filter(
      (u) => !isSamePosition(u.data.position, this.data.position),
    );
  }

  // UNIT TYPE CHECKS **********************************************************
  isIndirect(): this is UnitWrapper<
    "artillery" | "missile" | "battleship" | "carrier" | "pipeRunner" | "rocket"
  > {
    if ("ruleset" in this.properties || !("attackRange" in this.properties)) {
      return false;
    }

    return this.properties.attackRange[1] > 1;
  }

  getAttackRange(): { minRange: number; maxRange: number } | undefined {
    if ("ruleset" in this.properties) {
      const range = this.getStarcraftStats()?.range;
      return range == null ? undefined : { minRange: range[0], maxRange: range[1] };
    }

    const range = "attackRange" in this.properties ? this.properties.attackRange : undefined;

    if (range === undefined) {
      return undefined;
    }

    let maximumAttackRange = range[1] - (this.match.getCurrentWeather() === "sandstorm" ? 1 : 0);
    maximumAttackRange =
      this.player.getHook("attackRange")?.(maximumAttackRange, this) ?? maximumAttackRange;

    // we'll need this logic to prevent e.g. Max from having
    // [2, 1] artillery attack range in sandstorms.
    maximumAttackRange = Math.max(range[0], maximumAttackRange);

    return { minRange: range[0], maxRange: maximumAttackRange };
  }

  isStarcraftCloaked() {
    return (
      this.data.type === abilities.permanentCloak.unit ||
      ("hidden" in this.data && this.data.hidden === true)
    );
  }

  isInfantryOrMech(): this is UnitWrapper<"infantry" | "mech"> {
    return this.data.type === "infantry" || this.data.type === "mech";
  }

  isTransport(): this is UnitWrapper<"apc" | "transportCopter" | "blackBoat" | "lander"> {
    return "loadedUnit" in this.data;
  }
}
