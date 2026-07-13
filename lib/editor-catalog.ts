import type {
  BiomeId,
  FeatureId,
  LightFeature,
  SurfaceStyleId,
} from "@/lib/dungeon";
import {
  EXPANSION_LIGHT_ASSETS,
  EXPANSION_OBJECT_ASSETS,
  EXPANSION_SURFACE_ASSETS,
} from "@/lib/asset-expansion";
import {
  modelIsVisibleAfterReview,
  reviewedModelLabel,
} from "@/lib/applied-model-review";
import { featureFootprint, type GridFootprint } from "@/lib/model-catalog";

export type FeatureCategoryId =
  | "furniture"
  | "treasure"
  | "altars"
  | "gore"
  | "crystals"
  | "lighting"
  | "decoration"
  | "traps"
  | "pillars";

export interface FeatureDefinition {
  key: string;
  id: FeatureId | LightFeature;
  kind: "object" | "light";
  category: FeatureCategoryId;
  collection: "core" | "expansion";
  label: string;
  description: string;
  footprint: GridFootprint;
}

export const FEATURE_CATEGORIES: ReadonlyArray<{
  id: FeatureCategoryId;
  label: string;
  description: string;
}> = [
  { id: "furniture", label: "Furniture", description: "Tables, seating, storage, and beds" },
  { id: "treasure", label: "Treasure", description: "Loot, supplies, weapons, and relics" },
  { id: "altars", label: "Altars", description: "Shrines and ritual focal points" },
  { id: "gore", label: "Gore", description: "Blood decals, remains, and bodies" },
  { id: "crystals", label: "Crystals", description: "Clusters, spires, geodes, and rings" },
  { id: "lighting", label: "Lighting", description: "Local fixtures and magical illumination" },
  { id: "decoration", label: "Decoration", description: "Statues, banners, vessels, and flora" },
  { id: "traps", label: "Traps", description: "Runes, spikes, blades, plates, and vents" },
  { id: "pillars", label: "Pillars", description: "Structural and ornamental columns" },
];

const objects = (
  category: FeatureCategoryId,
  entries: ReadonlyArray<[FeatureId, string, string]>,
): FeatureDefinition[] =>
  entries.map(([id, label, description]) => ({
    key: `object:${id}`,
    id,
    kind: "object",
    category,
    collection: "core",
    label,
    description,
    footprint: featureFootprint(id),
  }));

const lights = (
  entries: ReadonlyArray<[LightFeature, string, string]>,
): FeatureDefinition[] =>
  entries.map(([id, label, description]) => ({
    key: `light:${id}`,
    id,
    kind: "light",
    category: "lighting",
    collection: "core",
    label,
    description,
    footprint: featureFootprint(id),
  }));

export const FEATURE_DEFINITIONS: readonly FeatureDefinition[] = [
  ...objects("furniture", [
    ["stone-table", "Stone table", "Heavy work or feast table"],
    ["wooden-bench", "Wooden bench", "Simple dungeon seating"],
    ["throne", "Throne", "Raised seat of authority"],
    ["bookcase", "Bookcase", "Shelves filled with tomes"],
    ["cot", "Rough cot", "A narrow sleeping pallet"],
  ]),
  ...objects("treasure", [
    ["treasure", "Treasure chest", "Locked chest and scattered valuables"],
    ["coin-pile", "Coin pile", "Loose coins and small gems"],
    ["weapon-rack", "Weapon rack", "Stored arms and adventuring gear"],
    ["reliquary", "Reliquary", "Ornate container for a rare relic"],
    ["supply-crates", "Supply crates", "Stacked dungeon provisions"],
  ]),
  ...objects("altars", [
    ["altar", "Stone altar", "Raised ritual stone"],
    ["ritual-brazier", "Ritual brazier", "Ornate decorative fire bowl with a runed base"],
    ["nature-shrine", "Nature shrine", "Roots and offerings around a shrine"],
    ["arcane-altar", "Arcane altar", "Runed focus for magical rites"],
    ["sacrificial-altar", "Sacrificial altar", "Dark slab with channels and restraints"],
  ]),
  ...objects("gore", [
    ["blood-pool", "Blood pool", "Irregular floor decal"],
    ["blood-trail", "Blood trail", "Directional smeared decal"],
    ["skeleton", "Skeleton", "Scattered humanoid remains"],
    ["corpse", "Fallen body", "Collapsed armored figure"],
    ["bone-pile", "Bone pile", "Heap of skulls and long bones"],
  ]),
  ...objects("crystals", [
    ["crystal", "Crystal cluster", "Luminous clustered shards"],
    ["crystal-spire", "Crystal spire", "Tall singular formation"],
    ["geode", "Broken geode", "Split stone revealing a glowing core"],
    ["crystal-ring", "Crystal ring", "Circular ritual growth"],
  ]),
  ...lights([
    ["torch", "Torch", "Warm standing flame"],
    ["wall-sconce", "Wall sconce", "Wall-mounted torch"],
    ["campfire", "Campfire", "Broad ground-level firelight"],
    ["brazier", "Brazier", "Raised ritual flame"],
    ["lantern", "Lantern", "Steady enclosed lamp"],
    ["candelabra", "Candelabra", "Soft clustered candles"],
    ["magic-orb", "Arcane orb", "Floating magical glow"],
    ["crystal-lamp", "Crystal lamp", "Cool crystalline light"],
  ]),
  ...objects("decoration", [
    ["fountain", "Fountain", "Circular water feature"],
    ["bridge", "Short bridge", "Raised crossing for broken floors"],
    ["banner", "Hanging banner", "Torn heraldic cloth"],
    ["statue", "Dungeon statue", "Weathered carved figure"],
    ["urns", "Urns", "Cluster of ceramic vessels"],
    ["mushrooms", "Mushroom patch", "Bioluminescent fungal growth"],
  ]),
  ...objects("traps", [
    ["trap", "Rune trap", "Glowing floor trigger"],
    ["spike-trap", "Spike trap", "Retractable floor spikes"],
    ["blade-trap", "Blade trap", "Mechanical sweeping blades"],
    ["pressure-plate", "Pressure plate", "Subtle mechanical trigger"],
    ["acid-vent", "Acid vent", "Corroded alchemical nozzle"],
  ]),
  ...objects("pillars", [
    ["pillar", "Stone pillar", "Plain structural column"],
    ["broken-pillar", "Broken pillar", "Collapsed and fractured column"],
    ["carved-column", "Carved column", "Ornamental runed support"],
    ["crystal-pillar", "Crystal pillar", "Faceted luminous support"],
    ["bone-column", "Bone column", "Macabre fused-bone support"],
  ]),
  ...EXPANSION_OBJECT_ASSETS.filter((asset) =>
    modelIsVisibleAfterReview(asset.id),
  ).map((asset) => ({
    key: `object:${asset.id}`,
    id: asset.id,
    kind: "object" as const,
    category: asset.category,
    collection: "expansion" as const,
    label: reviewedModelLabel(asset.id, asset.label),
    description: asset.description,
    footprint: featureFootprint(asset.id),
  })),
  ...EXPANSION_LIGHT_ASSETS.filter((asset) =>
    modelIsVisibleAfterReview(asset.id),
  ).map((asset) => ({
    key: `light:${asset.id}`,
    id: asset.id,
    kind: "light" as const,
    category: "lighting" as const,
    collection: "expansion" as const,
    label: reviewedModelLabel(asset.id, asset.label),
    description: asset.description,
    footprint: featureFootprint(asset.id),
  })),
];

export const SURFACE_STYLES: ReadonlyArray<{
  id: SurfaceStyleId;
  label: string;
  cell: number;
  layer?: "floor" | "wall";
  atlas?: "core" | "expansion";
  preview?: string;
}> = [
  { id: "limestone", label: "Clean limestone", cell: 0 },
  { id: "sandstone", label: "Warm sandstone", cell: 1 },
  { id: "slate", label: "Dark slate", cell: 2 },
  { id: "marble", label: "Pale marble", cell: 3 },
  { id: "rough-rock", label: "Rough rock", cell: 4 },
  { id: "castle-stone", label: "Castle stone", cell: 5 },
  { id: "wood-planks", label: "Wood planks", cell: 6 },
  { id: "metal-grate", label: "Metal grate", cell: 7 },
  { id: "earth", label: "Packed earth", cell: 8 },
  { id: "star-mosaic", label: "Star mosaic", cell: 9 },
  { id: "mushroom-stone", label: "Mushroom stone", cell: 10 },
  { id: "bloodstone", label: "Bloodstone", cell: 11 },
  { id: "carved-tile", label: "Carved tilework", cell: 12 },
  { id: "worn-flagstone", label: "Worn flagstone", cell: 13 },
  { id: "bone-stone", label: "Bone-inlaid stone", cell: 14 },
  { id: "crimson-organic", label: "Crimson corruption", cell: 15 },
  ...EXPANSION_SURFACE_ASSETS,
];

export const BIOME_STYLE_POOLS: Record<BiomeId, readonly SurfaceStyleId[]> = {
  stone: ["castle-stone", "limestone", "worn-flagstone", "carved-tile"],
  cavern: ["rough-rock", "slate", "earth", "worn-flagstone"],
  moss: ["worn-flagstone", "castle-stone", "earth", "wood-planks"],
  crystal: ["slate", "marble", "star-mosaic", "carved-tile"],
  lava: ["bloodstone", "rough-rock", "slate", "metal-grate"],
  swamp: ["earth", "wood-planks", "worn-flagstone", "rough-rock"],
  ice: ["marble", "limestone", "slate", "carved-tile"],
  keep: ["limestone", "castle-stone", "wood-planks", "metal-grate"],
  fey: ["star-mosaic", "mushroom-stone", "marble", "carved-tile"],
  blight: ["crimson-organic", "bone-stone", "bloodstone", "slate"],
};

/**
 * Editor-only artwork for biome pickers. Keeping public asset paths beside the
 * other presentation catalogs prevents the dungeon-generation model from
 * depending on UI assets while retaining exhaustive BiomeId coverage.
 */
export const BIOME_ART_BY_ID = {
  stone: "/assets/biomes/moonlit-stone.jpg",
  cavern: "/assets/biomes/deep-cavern.jpg",
  moss: "/assets/biomes/verdant-ruin.jpg",
  crystal: "/assets/biomes/crystal-grotto.jpg",
  lava: "/assets/biomes/ember-rift.jpg",
  swamp: "/assets/biomes/sunken-mire.jpg",
  ice: "/assets/biomes/glacial-vault.jpg",
  keep: "/assets/biomes/old-keep.jpg",
  fey: "/assets/biomes/feylight-warren.jpg",
  blight: "/assets/biomes/crimson-blight.jpg",
} as const satisfies Record<BiomeId, `/assets/biomes/${string}.jpg`>;
