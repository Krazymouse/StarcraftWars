import { unitIds } from "shared/starcraft/unit-registry";
import { ZodFirstPartyTypeKind, z } from "zod";
import {
  getLoadedSchema,
  unitHealthSchema,
  unitInMapSharedProperties as shared,
  withAmmoUnitStats,
  withCapturePoints,
  withHidden,
  withNoAmmoUnitStats,
  withTypeSchema,
} from "./unit-traits";

//LAND UNITS:

const infantrySchema = withTypeSchema("infantry")
  .extend(withNoAmmoUnitStats)
  .extend(withCapturePoints);

const mechSchema = withTypeSchema("mech").extend(withAmmoUnitStats).extend(withCapturePoints);

const APCSchema = withTypeSchema("apc")
  .extend(withNoAmmoUnitStats)
  .extend({
    loadedUnit: getLoadedSchema([infantrySchema, mechSchema]),
  });

const reconSchema = withTypeSchema("recon").extend(withNoAmmoUnitStats);

const otherLandUnitsWithAmmo = z
  .object({
    type: z.enum([
      "artillery",
      "tank",
      "antiAir",
      "missile",
      "rocket",
      "mediumTank",
      "neoTank",
      "megaTank",
    ]),
  })
  .extend(withAmmoUnitStats);

//AIR UNITS:
const transportCopterSchema = withTypeSchema("transportCopter")
  .extend(withNoAmmoUnitStats)
  .extend({
    loadedUnit: getLoadedSchema([infantrySchema, mechSchema]),
  });

const battleCopterSchema = withTypeSchema("battleCopter").extend(withAmmoUnitStats);

const blackBombSchema = withTypeSchema("blackBomb").extend(withNoAmmoUnitStats);

const bomberAndFighterSchema = z
  .object({
    type: z.enum(["bomber", "fighter"]),
  })
  .extend(withAmmoUnitStats);

const stealthSchema = withTypeSchema("stealth").extend(withHidden).extend(withAmmoUnitStats);

const loadableAirUnitSchema = getLoadedSchema([
  transportCopterSchema,
  battleCopterSchema,
  blackBombSchema,
  bomberAndFighterSchema,
  stealthSchema,
]);

//SEA UNITS:
const blackBoatSchema = withTypeSchema("blackBoat")
  .extend(withNoAmmoUnitStats)
  .extend({
    loadedUnit: getLoadedSchema([infantrySchema, mechSchema]),
    loadedUnit2: getLoadedSchema([infantrySchema, mechSchema]),
  });

const landerSchema = withTypeSchema("lander")
  .extend(withNoAmmoUnitStats)
  .extend({
    loadedUnit: getLoadedSchema([
      infantrySchema,
      mechSchema,
      reconSchema,
      APCSchema,
      otherLandUnitsWithAmmo,
    ]),
    loadedUnit2: getLoadedSchema([
      infantrySchema,
      mechSchema,
      reconSchema,
      APCSchema,
      otherLandUnitsWithAmmo,
    ]),
  });

const cruiserSchema = withTypeSchema("cruiser")
  .extend(withAmmoUnitStats)
  .extend({
    loadedUnit: getLoadedSchema([transportCopterSchema, battleCopterSchema]),
    loadedUnit2: getLoadedSchema([transportCopterSchema, battleCopterSchema]),
  });

const battleshipSchema = withTypeSchema("battleship").extend(withAmmoUnitStats);

const subSchema = withTypeSchema("sub").extend(withHidden).extend(withAmmoUnitStats);

const carrierSchema = withTypeSchema("carrier").extend(withAmmoUnitStats).extend({
  loadedUnit: loadableAirUnitSchema,
  loadedUnit2: loadableAirUnitSchema,
});

//PIPE? UNITS:
const pipeRunnerSchema = withTypeSchema("pipeRunner").extend(withAmmoUnitStats);

export const advanceWarsUnitSchema = z.discriminatedUnion("type", [
  // this can't be easily mapped
  // because it'd be pushing the limits of zod or typescript i think
  infantrySchema.extend(shared),
  mechSchema.extend(shared),
  reconSchema.extend(shared),
  APCSchema.extend(shared),
  otherLandUnitsWithAmmo.extend(shared),
  transportCopterSchema.extend(shared),
  battleCopterSchema.extend(shared),
  blackBombSchema.extend(shared),
  blackBoatSchema.extend(shared),
  landerSchema.extend(shared),
  cruiserSchema.extend(shared),
  bomberAndFighterSchema.extend(shared),
  stealthSchema.extend(shared),
  battleshipSchema.extend(shared),
  subSchema.extend(shared),
  carrierSchema.extend(shared),
  pipeRunnerSchema.extend(shared),
]);

const starcraftUnitSchema = z
  .object({
    type: z.enum(unitIds),
    stats: z.object({
      hp: unitHealthSchema,
      ammo: z.number().int().nonnegative().optional(),
      energy: z.number().int().min(0).max(100).optional(),
    }),
  })
  .extend(shared)
  .extend(withCapturePoints)
  .extend({
    hidden: z.boolean().optional(),
    concussed: z.literal(true).optional(),
    observedStats: z
      .object({
        movement: z.number().int().nonnegative(),
        range: z.tuple([z.number().int(), z.number().int()]).nullable(),
        ammo: z.number().int().nonnegative().nullable(),
        energy: z
          .object({
            max: z.number().int().nonnegative(),
            regeneration: z.number().int().nonnegative(),
          })
          .optional(),
      })
      .optional(),
  });

export const unitSchema = z.discriminatedUnion("type", [
  ...advanceWarsUnitSchema.options,
  starcraftUnitSchema,
]);

export type AdvanceWarsUnit = z.infer<typeof advanceWarsUnitSchema>;
export type AdvanceWarsUnitType = AdvanceWarsUnit["type"];
export type UnitWithVisibleStats = z.infer<typeof unitSchema>;
export type UnitType = UnitWithVisibleStats["type"];

export const advanceWarsUnitTypes = advanceWarsUnitSchema.options.flatMap((option) => {
  const { _def } = option._def.shape().type;
  return _def.typeName === ZodFirstPartyTypeKind.ZodLiteral ? _def.value : _def.values;
});

const unitTypes = [...advanceWarsUnitTypes, ...unitIds];

export const unitTypeSchema = z.enum(unitTypes as [UnitType, ...UnitType[]]);

type UnitWithHiddenStats = Omit<UnitWithVisibleStats, "stats"> & { stats: "hidden" };

export type WWUnit = UnitWithHiddenStats | UnitWithVisibleStats;
