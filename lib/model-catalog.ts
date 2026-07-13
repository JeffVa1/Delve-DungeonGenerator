export interface GridFootprint {
  width: number;
  height: number;
}

export type RuntimeModelFormat = "gltf" | "obj";

export interface RuntimeModelPart {
  url: string;
  format: RuntimeModelFormat;
  offset?: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  scale?: number;
  materialRole?: "biome" | "accent" | "bone" | "blood" | "crystal" | "metal";
}

export interface RuntimeModelSpec {
  parts: readonly RuntimeModelPart[];
  footprint: GridFootprint;
  maxHeight?: number;
  source: "KayKit" | "Quaternius" | "OpenGameArt";
  sourceAssetLabel: string;
  match: "exact";
}

const KAYKIT = "/assets/models/kaykit-dungeon";
const QUATERNIUS_PROPS = "/assets/models/quaternius-fantasy-props";
const QUATERNIUS_DUNGEON = "/assets/models/quaternius-modular-dungeon";
const OPEN_GAME_ART = "/assets/models/opengameart-cc0";

const quaterniusProp = (
  name: string,
  overrides: Partial<RuntimeModelPart> = {},
): RuntimeModelPart => ({
  url: `${QUATERNIUS_PROPS}/${name}.gltf`,
  format: "gltf",
  ...overrides,
});

const kaykit = (
  name: string,
  overrides: Partial<RuntimeModelPart> = {},
): RuntimeModelPart => ({
  url: `${KAYKIT}/${name}.gltf`,
  format: "gltf",
  ...overrides,
});

const dungeonObj = (
  name: string,
  overrides: Partial<RuntimeModelPart> = {},
): RuntimeModelPart => ({
  url: `${QUATERNIUS_DUNGEON}/${name}.obj`,
  format: "obj",
  ...overrides,
});

const ogaObj = (
  name: string,
  overrides: Partial<RuntimeModelPart> = {},
): RuntimeModelPart => ({
  url: `${OPEN_GAME_ART}/${name}.obj`,
  format: "obj",
  ...overrides,
});

const footprint = (width = 1, height = 1): GridFootprint => ({ width, height });

const LARGE_THREE_BY_ONE = new Set([
  "crystal-bridge",
  "crushing-walls",
  "swinging-log",
  "pendulum-axe",
  "focused-magical-light-beam",
]);

const LARGE_TWO_BY_TWO = new Set([
  "fountain",
  "crystal-ring",
  "portal-dais",
  "prophecy-pool",
  "blood-ritual-circle",
  "rolling-boulder",
  "crushing-ceiling",
  "falling-net",
  "indoor-dungeon-tree",
  "hanging-cage",
  "empty-floor-cage",
  "iron-chandelier",
  "bone-chandelier",
  "crystal-chandelier",
  "hanging-candle-wheel",
]);

const LONG_PATTERNS = [
  "table",
  "desk",
  "workbench",
  "bench",
  "pew",
  "bed",
  "rack",
  "shelf",
  "wardrobe",
  "cabinet",
  "drawers",
  "lectern",
  "torture-rack",
  "corpse",
  "carcass",
  "body-drag",
  "hanging-body",
  "impaled",
  "chained",
  "bridge",
  "barrel-cluster",
  "butcher-hook",
  "weapon-display",
  "shield-display",
  "deposit-boxes",
  "confiscated-adventurer-packs",
];

export function featureFootprint(id: string): GridFootprint {
  if (id === "dungeon-entrance" || id === "dungeon-exit") return footprint(2, 2);
  if (id === "stairs-up" || id === "stairs-down") return footprint(2, 1);
  if (LARGE_THREE_BY_ONE.has(id)) return footprint(3, 1);
  if (LARGE_TWO_BY_TWO.has(id)) return footprint(2, 2);
  if (LONG_PATTERNS.some((pattern) => id.includes(pattern))) return footprint(2, 1);
  return footprint();
}

function exact(
  id: string,
  source: RuntimeModelSpec["source"],
  sourceAssetLabel: string,
  parts: readonly RuntimeModelPart[],
  maxHeight?: number,
): RuntimeModelSpec {
  return {
    parts,
    footprint: featureFootprint(id),
    maxHeight,
    source,
    sourceAssetLabel,
    match: "exact",
  };
}

/**
 * Conservative allowlist of downloaded meshes that truthfully match one catalog
 * object. A source mesh may appear in exactly one entry. Catalog objects without
 * an exact exclusive match intentionally use their bespoke procedural model.
 */
const EXACT_RUNTIME_MODELS: Readonly<Record<string, RuntimeModelSpec>> = {
  door: exact("door", "Quaternius", "Arch Door", [dungeonObj("Arch_Door", { materialRole: "accent" })], 1.2),
  "stairs-up": exact("stairs-up", "Quaternius", "Modular Stairs", [dungeonObj("Stairs_Modular", { materialRole: "biome" })], 1.15),
  "stairs-down": exact("stairs-down", "KayKit", "Long Stairs", [kaykit("stairs_long", { materialRole: "biome" })], 1.15),
  arch: exact("arch", "Quaternius", "Stone Arch", [dungeonObj("Arch", { materialRole: "biome" })], 1.25),
  "dungeon-entrance": exact("dungeon-entrance", "KayKit", "Doorway and Wide Stairs", [
    kaykit("wall_doorway", { materialRole: "biome" }),
    kaykit("stairs_wide", { offset: [0, 0, 0.35], materialRole: "biome" }),
  ], 1.35),
  "dungeon-exit": exact("dungeon-exit", "KayKit", "Arched Exit and Walled Stairs", [
    kaykit("wall_arched", { materialRole: "biome" }),
    kaykit("stairs_walled", { offset: [0, 0, 0.35], materialRole: "biome" }),
  ], 1.35),

  "wooden-bench": exact("wooden-bench", "Quaternius", "Bench", [quaterniusProp("Bench")]),
  bookcase: exact("bookcase", "Quaternius", "Bookcase", [quaterniusProp("Bookcase_2")], 1.25),
  "long-banquet-table": exact("long-banquet-table", "KayKit", "Decorated Long Table", [kaykit("table_long_decorated_A")]),
  "alchemist-workbench": exact("alchemist-workbench", "Quaternius", "Workbench with Bottles", [
    quaterniusProp("Workbench"),
    quaterniusProp("SmallBottles_1", { offset: [0, 0.48, 0], scale: 0.7 }),
  ]),
  "simple-dining-chair": exact("simple-dining-chair", "KayKit", "Dining Chair", [kaykit("chair")]),
  "storage-cabinet": exact("storage-cabinet", "Quaternius", "Cabinet", [quaterniusProp("Cabinet")], 1.2),
  "apothecary-shelf": exact("apothecary-shelf", "Quaternius", "Bottle Shelf", [quaterniusProp("Shelf_Small_Bottles")], 1.2),
  "reading-lectern": exact("reading-lectern", "Quaternius", "Book Stand", [quaterniusProp("BookStand")]),

  treasure: exact("treasure", "KayKit", "Treasure Chest", [kaykit("chest")]),
  "coin-pile": exact("coin-pile", "Quaternius", "Coin Pile", [quaterniusProp("Coin_Pile")]),
  "weapon-rack": exact("weapon-rack", "Quaternius", "Weapon Stand", [quaterniusProp("WeaponStand")], 1.15),
  "supply-crates": exact("supply-crates", "KayKit", "Stacked Crates", [kaykit("crates_stacked")]),
  "pirate-coffer": exact("pirate-coffer", "KayKit", "Large Coffer", [kaykit("trunk_large_B")]),
  "spell-scroll-bundle": exact("spell-scroll-bundle", "Quaternius", "Scroll Bundle", [
    quaterniusProp("Scroll_1", { offset: [-0.14, 0, 0] }),
    quaterniusProp("Scroll_2", { offset: [0.14, 0.04, 0], rotation: [0, 0.35, 0] }),
  ]),
  "potion-cache": exact("potion-cache", "Quaternius", "Potion Cache", [
    quaterniusProp("Potion_1", { offset: [-0.18, 0, 0] }),
    quaterniusProp("Potion_2"),
    quaterniusProp("Potion_4", { offset: [0.18, 0, 0] }),
  ]),
  "rare-book-display": exact("rare-book-display", "Quaternius", "Rare Book Display", [
    quaterniusProp("Book_5", { offset: [-0.18, 0, 0] }),
    quaterniusProp("Book_7"),
    quaterniusProp("Book_Simplified_Single", { offset: [0.18, 0.03, 0] }),
  ]),
  "merchants-lockbox": exact("merchants-lockbox", "KayKit", "Decorated Small Lockbox", [kaykit("box_small_decorated")]),
  "confiscated-adventurer-packs": exact("confiscated-adventurer-packs", "Quaternius", "Adventurer Bags and Pouches", [
    quaterniusProp("Bag", { offset: [-0.18, 0, 0] }),
    quaterniusProp("Pouch_Large", { offset: [0.18, 0, 0] }),
  ]),

  "bone-pile": exact("bone-pile", "OpenGameArt", "Scattered Bones", [
    ogaObj("bones_1_001", { materialRole: "bone", offset: [-0.2, 0, -0.15] }),
    ogaObj("bones_1_002", { materialRole: "bone", offset: [0.18, 0.01, -0.12] }),
    ogaObj("bones_1_003", { materialRole: "bone", offset: [-0.1, 0.02, 0.16] }),
    ogaObj("bones_1_004", { materialRole: "bone", offset: [0.2, 0.03, 0.14] }),
  ]),
  "lined-up-skulls": exact("lined-up-skulls", "OpenGameArt", "Two Skull Models", [
    ogaObj("skull_1_001", { materialRole: "bone", offset: [-0.18, 0, 0] }),
    ogaObj("skull_1_002", { materialRole: "bone", offset: [0.18, 0, 0] }),
  ]),
  crystal: exact("crystal", "OpenGameArt", "Low-poly Crystal Cluster", [ogaObj("crystals_blue", { materialRole: "crystal" })], 1.15),

  torch: exact("torch", "KayKit", "Lit Torch", [kaykit("torch_lit")], 1.2),
  "wall-sconce": exact("wall-sconce", "KayKit", "Mounted Lit Torch", [kaykit("torch_mounted")], 1.15),
  campfire: exact("campfire", "Quaternius", "Wood Fire", [dungeonObj("Woodfire", { materialRole: "accent" })]),
  candelabra: exact("candelabra", "Quaternius", "Triple Candlestick", [quaterniusProp("CandleStick_Triple")]),
  "iron-chandelier": exact("iron-chandelier", "Quaternius", "Iron Chandelier", [quaterniusProp("Chandelier")], 1.25),
  "floor-candle-row": exact("floor-candle-row", "KayKit", "Floor Candle Row", [
    kaykit("candle", { offset: [-0.22, 0, 0] }),
    kaykit("candle_lit"),
    kaykit("candle_thin_lit", { offset: [0.22, 0, 0] }),
  ]),

  banner: exact("banner", "KayKit", "Hanging Red Banner", [kaykit("banner_red")], 1.25),
  "mounted-weapon-display": exact("mounted-weapon-display", "KayKit", "Gold Sword and Shield Display", [kaykit("sword_shield_gold")], 1.2),
  "empty-floor-cage": exact("empty-floor-cage", "Quaternius", "Empty Floor Cage", [quaterniusProp("Cage_Small")], 1.2),
  "barrel-cluster": exact("barrel-cluster", "KayKit", "Stacked Small Barrels", [kaykit("barrel_small_stack")]),
  "broken-pottery": exact("broken-pottery", "Quaternius", "Broken Vase Rubble", [quaterniusProp("Vase_Rubble_Medium")]),
  "rubble-pile": exact("rubble-pile", "KayKit", "Large Rubble Pile", [kaykit("rubble_large")]),
  "fallen-masonry": exact("fallen-masonry", "KayKit", "Collapsed Masonry Rubble", [kaykit("rubble_half")]),
  "coiled-rope": exact("coiled-rope", "Quaternius", "Rope Coil", [quaterniusProp("Rope_1")]),
  "iron-cauldron": exact("iron-cauldron", "Quaternius", "Iron Cauldron", [quaterniusProp("Cauldron")]),
  "feast-spread": exact("feast-spread", "KayKit", "Prepared Feast Spread", [
    kaykit("plate_food_A", { offset: [-0.2, 0, 0] }),
    kaykit("plate_food_B", { offset: [0.05, 0, 0.08] }),
    kaykit("plate_stack", { offset: [0.25, 0, -0.06] }),
  ]),
  "scattered-books-and-papers": exact("scattered-books-and-papers", "Quaternius", "Scattered Book Groups", [
    quaterniusProp("BookGroup_Medium_1", { offset: [-0.2, 0, -0.1] }),
    quaterniusProp("BookGroup_Medium_2", { offset: [0.18, 0, -0.08] }),
    quaterniusProp("BookGroup_Medium_3", { offset: [0.02, 0.03, 0.16] }),
  ]),
  "melted-wax-arrangement": exact("melted-wax-arrangement", "KayKit", "Melted Candle Wax", [kaykit("candle_melted")]),
  "spider-web-cluster": exact("spider-web-cluster", "Quaternius", "Cobweb Cluster", [
    dungeonObj("Cobweb", { materialRole: "accent", offset: [-0.12, 0, 0] }),
    dungeonObj("Cobweb2", { materialRole: "accent", offset: [0.16, 0, 0.08] }),
  ]),

  "spike-trap": exact("spike-trap", "Quaternius", "Spike Trap", [dungeonObj("Trap_spikes", { materialRole: "metal" })]),
  "open-pit": exact("open-pit", "Quaternius", "Open Empty Trap Pit", [dungeonObj("Trap_empty", { materialRole: "biome" })]),
  "poison-gas-grate": exact("poison-gas-grate", "KayKit", "Open Floor Grate", [kaykit("floor_tile_grate_open", { materialRole: "metal" })]),

  pillar: exact("pillar", "KayKit", "Stone Pillar", [kaykit("pillar", { materialRole: "biome" })], 1.35),
  "carved-column": exact("carved-column", "KayKit", "Decorated Carved Pillar", [kaykit("pillar_decorated", { materialRole: "biome" })], 1.35),
  "square-masonry-pier": exact("square-masonry-pier", "Quaternius", "Square Masonry Column", [dungeonObj("Column", { materialRole: "biome" })], 1.35),
  "fluted-marble-column": exact("fluted-marble-column", "Quaternius", "Fluted Stone Column", [dungeonObj("Column2", { materialRole: "biome" })], 1.35),
};

export function runtimeModelSpec(id: string): RuntimeModelSpec | undefined {
  return EXACT_RUNTIME_MODELS[id];
}

export function exactRuntimeModelIds(): readonly string[] {
  return Object.keys(EXACT_RUNTIME_MODELS);
}

export function rotatedFootprint(id: string, rotation = 0): GridFootprint {
  const base = featureFootprint(id);
  const quarterTurns = Math.round(rotation / 90) % 2;
  return quarterTurns === 0 ? base : { width: base.height, height: base.width };
}

export function placementVariant(id: string, anchorIndex: number) {
  const idHash = [...id].reduce(
    (total, character) => (total * 33 + character.charCodeAt(0)) >>> 0,
    5381,
  );
  return (idHash ^ Math.imul(anchorIndex + 1, 2654435761)) >>> 0;
}
