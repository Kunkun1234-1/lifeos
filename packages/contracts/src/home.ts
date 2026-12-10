import { z } from "zod";

export const HOME_ZONE_IDS = [
  "desk_study",
  "finance_desk",
  "lounge_sofa",
  "sleep_bed",
  "bookshelf_notes",
  "courtyard_workout",
  "courtyard_stroll",
] as const;

export const HomeZoneIdSchema = z.enum(HOME_ZONE_IDS);
export type HomeZoneId = z.infer<typeof HomeZoneIdSchema>;

export const BOY_ANIM_STATES = [
  "Idle",
  "Walk",
  "TypeAtDesk",
  "CheckLedger",
  "ReadOnSofa",
  "SleepOnBed",
  "BrowseShelf",
  "Workout",
  "Stroll",
  "PetDog",
] as const;

export const BoyAnimStateSchema = z.enum(BOY_ANIM_STATES);
export type BoyAnimState = z.infer<typeof BoyAnimStateSchema>;

export const HOME_SURFACE_TYPES = ["floor", "surface", "wall"] as const;

export const HomeSurfaceTypeSchema = z.enum(HOME_SURFACE_TYPES);
export type HomeSurfaceType = z.infer<typeof HomeSurfaceTypeSchema>;

export const HOME_LIGHTING_PREVIEWS = [
  "auto",
  "dawn",
  "day",
  "sunset",
  "night",
] as const;

export const HomeLightingPreviewSchema = z.enum(HOME_LIGHTING_PREVIEWS);
export type HomeLightingPreview = z.infer<typeof HomeLightingPreviewSchema>;

export const HOME_CAMERA_MODES = ["follow", "overview", "island"] as const;

export const HomeCameraModeSchema = z.enum(HOME_CAMERA_MODES);
export type HomeCameraMode = z.infer<typeof HomeCameraModeSchema>;

export const BOY_EXPRESSIONS = [
  "default",
  "focus",
  "thinking",
  "surprised",
  "happy",
  "tired",
] as const;

export const BoyExpressionSchema = z.enum(BOY_EXPRESSIONS);
export type BoyExpression = z.infer<typeof BoyExpressionSchema>;

export const DOG_ACTION_STATES = [
  "walk",
  "run",
  "play",
  "rest",
  "sleep",
  "wait",
] as const;

export const DogActionStateSchema = z.enum(DOG_ACTION_STATES);
export type DogActionState = z.infer<typeof DogActionStateSchema>;

export const HomeRotationSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
]);
export type HomeRotation = z.infer<typeof HomeRotationSchema>;

export const HomePlacementSchema = z.object({
  instanceId: z.string().min(1).max(120),
  itemKey: z.string().min(1).max(80),
  isCoreFurniture: z.boolean(),
  surfaceType: HomeSurfaceTypeSchema,
  parentInstanceId: z.string().min(1).max(120).nullable(),
  gridX: z.number().int().min(0).max(64),
  gridY: z.number().int().min(0).max(16),
  gridZ: z.number().int().min(0).max(64),
  rotation: HomeRotationSchema,
});
export type HomePlacementDTO = z.infer<typeof HomePlacementSchema>;

export const OwnedHomeItemSchema = z.object({
  itemKey: z.string().min(1).max(80),
  quantity: z.number().int().min(0),
  placedCount: z.number().int().min(0),
  unlockedAt: z.string(),
});
export type OwnedHomeItemDTO = z.infer<typeof OwnedHomeItemSchema>;

export const HomeSnapshotSchema = z.object({
  items: z.array(OwnedHomeItemSchema),
  placements: z.array(HomePlacementSchema),
  gold: z.number().int().min(0),
});
export type HomeSnapshotDTO = z.infer<typeof HomeSnapshotSchema>;

export const SaveHomeLayoutInputSchema = z.object({
  placements: z.array(HomePlacementSchema).max(200),
});
export type SaveHomeLayoutInput = z.infer<typeof SaveHomeLayoutInputSchema>;

export const BuyHomeItemInputSchema = z.object({
  itemKey: z.string().min(1).max(80),
  quantity: z.number().int().min(1).max(20).optional(),
});
export type BuyHomeItemInput = z.infer<typeof BuyHomeItemInputSchema>;
