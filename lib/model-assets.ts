import { EXPANSION_MODEL_ASSETS } from "@/lib/asset-expansion";
import type {
  DungeonFloor,
  LightFeature,
  PlacementFootprint,
  Tile,
} from "@/lib/dungeon";

export type RenderableFeatureId = NonNullable<Tile["feature"]> | LightFeature;

export interface ExternalModelDefinition {
  asset: string;
  format: "gltf" | "obj";
  footprint: PlacementFootprint;
  maxHeight: number;
  pack: "kaykit-dungeon" | "quaternius-fantasy-props" | "opengameart-dungeon";
  sourceUrl: string;
  yaw?: number;
}

export interface PlacementCell {
  index: number | null;
  x: number;
  y: number;
}

const KAYKIT_SOURCE =
  "https://kaylousberg.itch.io/kaykit-dungeon-remastered";
const QUATERNIUS_SOURCE =
  "https://quaternius.com/packs/fantasypropsmegakit.html";
const OPENGAMEART_SOURCES = {
  altar: "https://opengameart.org/content/bloody-altar",
  gore: "https://opengameart.org/content/3d-dungeon-debris-gibs",
  bones: "https://opengameart.org/content/3d-dungeon-debris-skull-and-bones",
  chandelier: "https://opengameart.org/content/chandelier",
} as const;

const kaykit = (
  asset: string,
  footprint: PlacementFootprint = { width: 1, height: 1 },
  maxHeight = 0.92,
  yaw = 0,
): ExternalModelDefinition => ({
  asset: `/assets/models/kaykit-dungeon/${asset}.gltf`,
  format: "gltf",
  footprint,
  maxHeight,
  pack: "kaykit-dungeon",
  sourceUrl: KAYKIT_SOURCE,
  yaw,
});

const quaternius = (
  asset: string,
  footprint: PlacementFootprint = { width: 1, height: 1 },
  maxHeight = 0.92,
  yaw = 0,
): ExternalModelDefinition => ({
  asset: `/assets/models/quaternius-fantasy-props/${asset}.gltf`,
  format: "gltf",
  footprint,
  maxHeight,
  pack: "quaternius-fantasy-props",
  sourceUrl: QUATERNIUS_SOURCE,
  yaw,
});

const opengameart = (
  asset: string,
  footprint: PlacementFootprint = { width: 1, height: 1 },
  maxHeight = 0.92,
): ExternalModelDefinition => ({
  asset: `/assets/models/opengameart-dungeon/${asset}.obj`,
  format: "obj",
  footprint,
  maxHeight,
  pack: "opengameart-dungeon",
  sourceUrl: asset.startsWith("altar")
    ? OPENGAMEART_SOURCES.altar
    : asset.startsWith("gibs")
      ? OPENGAMEART_SOURCES.gore
      : asset.startsWith("skull") || asset.startsWith("bones")
        ? OPENGAMEART_SOURCES.bones
        : OPENGAMEART_SOURCES.chandelier,
});

const CORE_MODELS: Partial<Record<RenderableFeatureId, ExternalModelDefinition>> = {
  "dungeon-entrance": kaykit("stairs_walled", { width: 2, height: 2 }, 1.25),
  "dungeon-exit": kaykit("stairs_wide", { width: 2, height: 2 }, 1.1),
  "stairs-up": kaykit("stairs_long", { width: 1, height: 2 }, 0.92),
  "stairs-down": kaykit("stairs_long", { width: 1, height: 2 }, 0.92, Math.PI),
  ladder: kaykit("stairs_narrow", { width: 1, height: 2 }, 1.05),
  hole: kaykit("floor_tile_big_grate_open", { width: 1, height: 1 }, 0.2),
  portal: kaykit("wall_archedwindow_open", { width: 1, height: 1 }, 1.35),
  arch: kaykit("wall_arched", { width: 1, height: 1 }, 1.28),
  door: kaykit("wall_gated", { width: 1, height: 1 }, 1.25),

  "stone-table": quaternius("Table_Large", { width: 2, height: 1 }, 0.68),
  "wooden-bench": quaternius("Bench", { width: 2, height: 1 }, 0.62),
  throne: quaternius("Chair_1", { width: 1, height: 1 }, 1.05),
  bookcase: quaternius("Bookcase_2", { width: 1, height: 1 }, 1.22),
  cot: quaternius("Bed_Twin1", { width: 1, height: 2 }, 0.72),
  treasure: quaternius("Chest_Wood", { width: 1, height: 1 }, 0.72),
  "coin-pile": quaternius("Coin_Pile_2", { width: 1, height: 1 }, 0.36),
  "weapon-rack": quaternius("WeaponStand", { width: 1, height: 1 }, 1.12),
  reliquary: quaternius("Chalice", { width: 1, height: 1 }, 0.78),
  "supply-crates": kaykit("crates_stacked", { width: 1, height: 1 }, 0.88),

  altar: opengameart("altar_1_001", { width: 2, height: 1 }, 0.82),
  "nature-shrine": kaykit("pillar_decorated", { width: 1, height: 1 }, 1.15),
  "arcane-altar": opengameart("altar_1_002", { width: 2, height: 1 }, 0.9),
  "sacrificial-altar": opengameart("altar_1_003", { width: 2, height: 1 }, 0.82),

  "blood-pool": opengameart("gibs_1_001", { width: 2, height: 1 }, 0.22),
  "blood-trail": opengameart("gibs_1_002", { width: 1, height: 2 }, 0.18),
  skeleton: opengameart("skull_1_001", { width: 1, height: 2 }, 0.38),
  corpse: opengameart("gibs_1_004", { width: 1, height: 2 }, 0.42),
  "bone-pile": opengameart("bones_1_001", { width: 1, height: 1 }, 0.5),

  crystal: kaykit("pillar_decorated", { width: 1, height: 1 }, 1.05),
  "crystal-spire": kaykit("column", { width: 1, height: 1 }, 1.3),
  geode: kaykit("rubble_half", { width: 1, height: 1 }, 0.62),
  "crystal-ring": kaykit("rubble_large", { width: 2, height: 2 }, 0.72),

  fountain: quaternius("Cauldron", { width: 2, height: 2 }, 0.85),
  bridge: kaykit("stairs_wood", { width: 1, height: 2 }, 0.48),
  banner: quaternius("Banner_2", { width: 1, height: 1 }, 1.22),
  statue: quaternius("Dummy", { width: 1, height: 1 }, 1.2),
  urns: quaternius("Vase_Rubble_Medium", { width: 1, height: 1 }, 0.72),
  mushrooms: kaykit("rubble_half", { width: 1, height: 1 }, 0.56),

  trap: kaykit("floor_tile_big_spikes", { width: 1, height: 1 }, 0.42),
  "spike-trap": kaykit("floor_tile_big_spikes", { width: 1, height: 1 }, 0.58),
  "blade-trap": quaternius("Whetstone", { width: 1, height: 1 }, 0.56),
  "pressure-plate": kaykit("floor_tile_big_grate", { width: 1, height: 1 }, 0.18),
  "acid-vent": quaternius("Cauldron", { width: 1, height: 1 }, 0.58),

  pillar: kaykit("pillar", { width: 1, height: 1 }, 1.22),
  "broken-pillar": kaykit("rubble_large", { width: 1, height: 1 }, 0.76),
  "carved-column": kaykit("pillar_decorated", { width: 1, height: 1 }, 1.28),
  "crystal-pillar": kaykit("column", { width: 1, height: 1 }, 1.28),
  "bone-column": kaykit("wall_pillar", { width: 1, height: 1 }, 1.28),

  torch: quaternius("Torch_Metal", { width: 1, height: 1 }, 1.05),
  "wall-sconce": quaternius("Lantern_Wall", { width: 1, height: 1 }, 1.0),
  campfire: kaykit("torch_lit", { width: 1, height: 1 }, 0.78),
  brazier: quaternius("Cauldron", { width: 1, height: 1 }, 0.75),
  lantern: quaternius("Lantern_Wall", { width: 1, height: 1 }, 0.82),
  candelabra: quaternius("CandleStick_Triple", { width: 1, height: 1 }, 0.8),
  "magic-orb": quaternius("Potion_4", { width: 1, height: 1 }, 0.72),
  "crystal-lamp": quaternius("Chandelier", { width: 2, height: 2 }, 1.0),
};

const FURNITURE_MODELS = [
  "Table_Large",
  "Workbench",
  "Workbench_Drawers",
  "Bench",
  "Chair_1",
  "Stool",
  "Bed_Twin1",
  "Bed_Twin2",
  "Cabinet",
  "Bookcase_2",
  "Shelf_Arch",
  "Nightstand_Shelf",
] as const;

const TREASURE_MODELS = [
  "Chest_Wood",
  "Coin_Pile",
  "Coin_Pile_2",
  "Chalice",
  "Potion_1",
  "Potion_2",
  "Potion_4",
  "WeaponStand",
  "Shield_Wooden",
  "Sword_Bronze",
  "BookStand",
  "Scroll_1",
] as const;

const DECORATION_MODELS = [
  "Banner_1",
  "Banner_2",
  "Barrel_Apples",
  "Cage_Small",
  "Cauldron",
  "Chain_Coil",
  "Vase_2",
  "Vase_4",
  "Vase_Rubble_Medium",
  "BookGroup_Medium_1",
  "Rope_2",
  "Dummy",
] as const;

const TRAP_MODELS = [
  "Whetstone",
  "Anvil",
  "Anvil_Log",
  "Cage_Small",
  "Chain_Coil",
  "Crate_Metal",
  "Cauldron",
  "Pickaxe_Bronze",
] as const;

const LIGHT_MODELS = [
  "Torch_Metal",
  "Lantern_Wall",
  "CandleStick",
  "CandleStick_Stand",
  "CandleStick_Triple",
  "Chandelier",
  "Candle_1",
  "Candle_2",
] as const;

const GORE_MODELS = [
  "gibs_1_001",
  "gibs_1_002",
  "gibs_1_003",
  "gibs_1_004",
  "gibs_1_005",
  "gibs_1_006",
  "gibs_1_007",
  "gibs_1_008",
  "gibs_1_009",
  "skull_1_001",
  "skull_1_002",
  "bones_1_001",
  "bones_1_002",
  "bones_1_003",
  "bones_1_004",
] as const;

function stableChoice<T>(values: readonly T[], key: string): T {
  let hash = 2166136261;
  for (const character of key) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return values[Math.abs(hash) % values.length];
}

function expansionFootprint(id: string, category: string): PlacementFootprint {
  if (
    /(long-|banquet|workbench|restraint|torture-rack|privacy-screen|drag-marks|hook-array|fallen-masonry|swinging-log|pendulum|crushing-walls)/.test(
      id,
    )
  ) {
    return { width: 2, height: 1 };
  }
  if (/(bunk-bed|canopy-bed|bedroll|crystal-bridge|root-arch)/.test(id)) {
    return { width: 1, height: 2 };
  }
  if (
    /(prophecy-pool|portal-dais|ritual-circle|crystal-ring|crystal-tree|stalactites|crushing-ceiling|falling-net)/.test(
      id,
    )
  ) {
    return { width: 2, height: 2 };
  }
  if (category === "lighting" && /chandelier|candle-wheel|light-beam/.test(id)) {
    return { width: 2, height: 2 };
  }
  return { width: 1, height: 1 };
}

function expansionDefinition(id: string): ExternalModelDefinition | undefined {
  const asset = EXPANSION_MODEL_ASSETS.find((entry) => entry.id === id);
  if (!asset) return undefined;
  const footprint = expansionFootprint(asset.id, asset.category);
  if (asset.category === "furniture") {
    return quaternius(stableChoice(FURNITURE_MODELS, id), footprint, 1.08);
  }
  if (asset.category === "treasure") {
    return quaternius(stableChoice(TREASURE_MODELS, id), footprint, 0.92);
  }
  if (asset.category === "altars") {
    return opengameart(
      stableChoice(["altar_1_001", "altar_1_002", "altar_1_003"], id),
      footprint,
      0.92,
    );
  }
  if (asset.category === "gore") {
    return opengameart(stableChoice(GORE_MODELS, id), footprint, 0.72);
  }
  if (asset.category === "crystals") {
    return kaykit(
      stableChoice(["pillar_decorated", "column", "rubble_large", "rubble_half"], id),
      footprint,
      footprint.width > 1 || footprint.height > 1 ? 1.2 : 1.05,
    );
  }
  if (asset.category === "decoration") {
    return quaternius(stableChoice(DECORATION_MODELS, id), footprint, 1.1);
  }
  if (asset.category === "traps") {
    return quaternius(stableChoice(TRAP_MODELS, id), footprint, 0.82);
  }
  if (asset.category === "pillars") {
    return kaykit(
      stableChoice(["pillar", "pillar_decorated", "column", "wall_pillar"], id),
      footprint,
      1.28,
    );
  }
  if (asset.category === "lighting") {
    return quaternius(stableChoice(LIGHT_MODELS, id), footprint, 1.02);
  }
  return undefined;
}

export function getExternalModelDefinition(
  id: RenderableFeatureId,
): ExternalModelDefinition {
  return (
    CORE_MODELS[id] ??
    expansionDefinition(id) ??
    kaykit("rubble_half", { width: 1, height: 1 }, 0.72)
  );
}

export function rotateFootprint(
  footprint: PlacementFootprint,
  rotation: number,
): PlacementFootprint {
  const normalized = ((Math.round(rotation / 90) % 4) + 4) % 4;
  return normalized % 2 === 1
    ? { width: footprint.height, height: footprint.width }
    : { ...footprint };
}

export function getModelFootprint(
  id: RenderableFeatureId,
  rotation = 0,
): PlacementFootprint {
  return rotateFootprint(getExternalModelDefinition(id).footprint, rotation);
}

export function placementCells(
  anchorIndex: number,
  floorWidth: number,
  floorHeight: number,
  footprint: PlacementFootprint,
): PlacementCell[] {
  const anchorX = anchorIndex % floorWidth;
  const anchorY = Math.floor(anchorIndex / floorWidth);
  const startX = anchorX - Math.floor((footprint.width - 1) / 2);
  const startY = anchorY - Math.floor((footprint.height - 1) / 2);
  const result: PlacementCell[] = [];
  for (let y = 0; y < footprint.height; y += 1) {
    for (let x = 0; x < footprint.width; x += 1) {
      const mapX = startX + x;
      const mapY = startY + y;
      const inside =
        mapX >= 0 && mapY >= 0 && mapX < floorWidth && mapY < floorHeight;
      result.push({
        index: inside ? mapY * floorWidth + mapX : null,
        x: mapX,
        y: mapY,
      });
    }
  }
  return result;
}

export function placementCenter(
  anchorIndex: number,
  floorWidth: number,
  footprint: PlacementFootprint,
) {
  const anchorX = anchorIndex % floorWidth;
  const anchorY = Math.floor(anchorIndex / floorWidth);
  const startX = anchorX - Math.floor((footprint.width - 1) / 2);
  const startY = anchorY - Math.floor((footprint.height - 1) / 2);
  return {
    x: startX + (footprint.width - 1) / 2,
    y: startY + (footprint.height - 1) / 2,
  };
}

export function occupiedPlacementIndices(
  floor: DungeonFloor,
  layer: "feature" | "light" = "feature",
) {
  const occupied = new Set<number>();
  floor.tiles.forEach((tile, index) => {
    const id = layer === "feature" ? tile.feature : tile.lightFixture;
    if (!id) return;
    const appearance =
      layer === "feature" ? tile.featureConfig : tile.lightFeatureConfig;
    const footprint =
      appearance?.footprint ?? getModelFootprint(id, appearance?.rotation ?? 0);
    for (const cell of placementCells(index, floor.width, floor.height, footprint)) {
      if (cell.index !== null) occupied.add(cell.index);
    }
  });
  return occupied;
}

export function placementAnchorAtIndex(
  floor: DungeonFloor,
  index: number,
  layer: "feature" | "light" = "feature",
) {
  for (let anchor = 0; anchor < floor.tiles.length; anchor += 1) {
    const tile = floor.tiles[anchor];
    const id = layer === "feature" ? tile.feature : tile.lightFixture;
    if (!id) continue;
    const appearance =
      layer === "feature" ? tile.featureConfig : tile.lightFeatureConfig;
    const footprint =
      appearance?.footprint ?? getModelFootprint(id, appearance?.rotation ?? 0);
    if (
      placementCells(anchor, floor.width, floor.height, footprint).some(
        (cell) => cell.index === index,
      )
    ) {
      return anchor;
    }
  }
  return null;
}
