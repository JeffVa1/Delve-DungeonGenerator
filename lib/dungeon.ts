import type {
  AdditionalFeatureId,
  AdditionalLightFeatureId,
  ExpansionSurfaceStyleId,
} from "@/lib/asset-expansion";
import { rotatedFootprint } from "@/lib/model-catalog";

export type BiomeId =
  | "stone"
  | "cavern"
  | "moss"
  | "crystal"
  | "lava"
  | "swamp"
  | "ice"
  | "keep"
  | "fey"
  | "blight";

export const MIN_CANVAS_SIZE = 8;
export const MAX_CANVAS_SIZE = 128;

export type SurfaceStyleId =
  | "limestone"
  | "sandstone"
  | "slate"
  | "marble"
  | "rough-rock"
  | "castle-stone"
  | "wood-planks"
  | "metal-grate"
  | "earth"
  | "star-mosaic"
  | "mushroom-stone"
  | "bloodstone"
  | "carved-tile"
  | "worn-flagstone"
  | "bone-stone"
  | "crimson-organic"
  | ExpansionSurfaceStyleId;

export type FeatureId =
  | "dungeon-entrance"
  | "dungeon-exit"
  | "altar"
  | "crystal"
  | "brazier"
  | "ritual-brazier"
  | "fountain"
  | "treasure"
  | "pillar"
  | "bridge"
  | "trap"
  | "stone-table"
  | "wooden-bench"
  | "throne"
  | "bookcase"
  | "cot"
  | "coin-pile"
  | "weapon-rack"
  | "reliquary"
  | "supply-crates"
  | "nature-shrine"
  | "arcane-altar"
  | "sacrificial-altar"
  | "blood-pool"
  | "blood-trail"
  | "skeleton"
  | "corpse"
  | "bone-pile"
  | "crystal-spire"
  | "geode"
  | "crystal-ring"
  | "banner"
  | "statue"
  | "urns"
  | "mushrooms"
  | "spike-trap"
  | "blade-trap"
  | "pressure-plate"
  | "acid-vent"
  | "broken-pillar"
  | "carved-column"
  | "crystal-pillar"
  | "bone-column"
  | AdditionalFeatureId;

export type TileKind = "void" | "floor" | "water" | "lava";

export type ConnectorKind =
  | "stairs-up"
  | "stairs-down"
  | "ladder"
  | "hole"
  | "portal"
  | "arch";

export type LightFeature =
  | "torch"
  | "campfire"
  | "wall-sconce"
  | "lantern"
  | "candelabra"
  | "magic-orb"
  | "crystal-lamp"
  | "brazier"
  | AdditionalLightFeatureId;

export interface TileLightConfig {
  color: string;
  intensity: number;
  radius: number;
  flicker: boolean;
  castsShadows: boolean;
  orientation: "auto" | "north" | "east" | "south" | "west";
}

export interface TileLiquidConfig {
  color: string;
  opacity: number;
  roughness: number;
  edgeStyle: "organic" | "tile";
}

export interface TileDoorConfig {
  style: "wood" | "iron" | "stone";
  state: "closed" | "open" | "locked";
  orientation: "auto" | "north-south" | "east-west";
}

export interface TileFeatureConfig {
  biome: BiomeId;
  hue: number;
  saturation: number;
  rotation?: number;
  variation: number;
  variant: number;
  modelSource?: "external" | "procedural";
}

export interface Tile {
  kind: TileKind;
  biome: BiomeId;
  wallBiome?: BiomeId;
  floorStyle?: SurfaceStyleId;
  wallStyle?: SurfaceStyleId;
  floorVariant?: number;
  wallVariant?: number;
  elevation: number;
  roomId?: string;
  feature?:
    | ConnectorKind
    | "door"
    | FeatureId;
  featureConfig?: TileFeatureConfig;
  /** Anchor tile occupied by this feature. Present on every tile in its footprint. */
  featureAnchor?: number;
  lightFixture?: LightFeature;
  lightFeatureConfig?: TileFeatureConfig;
  /** Anchor tile occupied by this fixture. Present on every tile in its footprint. */
  lightAnchor?: number;
  light?: TileLightConfig;
  liquid?: TileLiquidConfig;
  door?: TileDoorConfig;
  connected: boolean;
}

export interface Room {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  biome: BiomeId;
}

export interface Connector {
  id: string;
  x: number;
  y: number;
  kind: ConnectorKind;
  targetFloorId?: string;
}

export interface DungeonFloor {
  id: string;
  name: string;
  index: number;
  width: number;
  height: number;
  tiles: Tile[];
  rooms: Room[];
  connectors: Connector[];
}

export interface DungeonOptions {
  projectName?: string;
  seed: string;
  width: number;
  height: number;
  roomCount: number;
  levels: number;
  primaryBiome: BiomeId;
  styles: string[];
  waterCoverage: number;
  naturalness: number;
  heightVariance: number;
}

export interface RoomTemplate {
  id: string;
  name: string;
  width: number;
  height: number;
  shape: "rect" | "round" | "cross";
}

export type FeaturePlacementLayer = "feature" | "light";

export function featurePlacementIndices(
  floor: DungeonFloor,
  anchorIndex: number,
  featureId: string,
  rotation = 0,
): number[] | null {
  if (anchorIndex < 0 || anchorIndex >= floor.tiles.length) return null;
  const footprint = rotatedFootprint(featureId, rotation);
  const anchorX = anchorIndex % floor.width;
  const anchorY = Math.floor(anchorIndex / floor.width);
  const startX = anchorX - Math.floor((footprint.width - 1) / 2);
  const startY = anchorY - Math.floor((footprint.height - 1) / 2);
  const indices: number[] = [];
  for (let y = 0; y < footprint.height; y += 1) {
    for (let x = 0; x < footprint.width; x += 1) {
      const mapX = startX + x;
      const mapY = startY + y;
      if (mapX < 0 || mapY < 0 || mapX >= floor.width || mapY >= floor.height) {
        return null;
      }
      indices.push(mapY * floor.width + mapX);
    }
  }
  return indices;
}

export function featurePlacementIsValid(
  floor: DungeonFloor,
  anchorIndex: number,
  featureId: string,
  rotation: number,
  layer: FeaturePlacementLayer,
): boolean {
  const indices = featurePlacementIndices(floor, anchorIndex, featureId, rotation);
  if (!indices?.length) return false;
  const anchorTile = floor.tiles[anchorIndex];
  if (!anchorTile || anchorTile.kind !== "floor") return false;
  return indices.every((index) => {
    const tile = floor.tiles[index];
    if (!tile || tile.kind !== "floor" || tile.elevation !== anchorTile.elevation) return false;
    return layer === "feature"
      ? tile.feature === undefined && tile.featureAnchor === undefined
      : tile.lightFixture === undefined && tile.lightAnchor === undefined;
  });
}

const CONNECTOR_FEATURE_IDS = new Set<string>([
  "stairs-up",
  "stairs-down",
  "ladder",
  "hole",
  "portal",
  "arch",
]);

function tileContainsConnector(floor: DungeonFloor, index: number) {
  const tile = floor.tiles[index];
  if (!tile) return false;
  const anchor = tile.featureAnchor ?? index;
  const feature = floor.tiles[anchor]?.feature;
  return feature !== undefined && CONNECTOR_FEATURE_IDS.has(feature);
}

export function connectorPlacementIsValid(
  floor: DungeonFloor,
  anchorIndex: number,
  featureId: ConnectorKind,
  requireAnchorFloor = true,
  rotation = 0,
  allowConnectorReplacement = true,
): boolean {
  const indices = featurePlacementIndices(floor, anchorIndex, featureId, rotation);
  if (!indices?.length) return false;
  const anchorTile = floor.tiles[anchorIndex];
  if (!anchorTile || (requireAnchorFloor && anchorTile.kind !== "floor")) return false;
  return indices.every((index) => {
    const tile = floor.tiles[index];
    if (!tile || (tile.kind !== "floor" && tile.kind !== "void")) return false;
    return (
      (tile.feature === undefined && tile.featureAnchor === undefined) ||
      (allowConnectorReplacement && tileContainsConnector(floor, index))
    );
  });
}

export function prepareConnectorFootprint(
  floor: DungeonFloor,
  anchorIndex: number,
  featureId: ConnectorKind,
  requireAnchorFloor = true,
  rotation = 0,
  allowConnectorReplacement = true,
): DungeonFloor | null {
  if (
    !connectorPlacementIsValid(
      floor,
      anchorIndex,
      featureId,
      requireAnchorFloor,
      rotation,
      allowConnectorReplacement,
    )
  ) {
    return null;
  }
  const footprintIndices =
    featurePlacementIndices(floor, anchorIndex, featureId, rotation) ?? [];
  const footprint = new Set(footprintIndices);
  const anchorTile = floor.tiles[anchorIndex];
  const elevation = anchorTile?.kind === "floor" ? anchorTile.elevation : 0;
  const cleared = clearFeatureFootprints(floor, footprintIndices, "feature");
  return {
    ...cleared,
    tiles: cleared.tiles.map((tile, index) =>
      footprint.has(index)
        ? {
            ...tile,
            kind: "floor",
            elevation,
            connected: true,
            liquid: undefined,
            feature: undefined,
            featureConfig: undefined,
            featureAnchor: undefined,
            door: undefined,
          }
        : tile,
    ),
  };
}

export function placeFeatureFootprint(
  floor: DungeonFloor,
  anchorIndex: number,
  featureId: string,
  rotation: number,
  layer: FeaturePlacementLayer,
  patch: Partial<Tile>,
): DungeonFloor | null {
  const patchFeatureId =
    layer === "feature" ? patch.feature : patch.lightFixture;
  if (patchFeatureId !== featureId) {
    return null;
  }
  if (!featurePlacementIsValid(floor, anchorIndex, featureId, rotation, layer)) {
    return null;
  }
  const indices = new Set(
    featurePlacementIndices(floor, anchorIndex, featureId, rotation) ?? [],
  );
  return {
    ...floor,
    tiles: floor.tiles.map((tile, index) => {
      if (!indices.has(index)) return tile;
      if (layer === "feature") {
        return index === anchorIndex
          ? { ...tile, ...patch, featureAnchor: anchorIndex }
          : { ...tile, featureAnchor: anchorIndex };
      }
      return index === anchorIndex
        ? { ...tile, ...patch, lightAnchor: anchorIndex }
        : { ...tile, lightAnchor: anchorIndex };
    }),
  };
}

export function clearFeatureFootprints(
  floor: DungeonFloor,
  touchedIndices: readonly number[],
  layer: FeaturePlacementLayer,
): DungeonFloor {
  const anchors = new Set<number>();
  for (const index of touchedIndices) {
    const tile = floor.tiles[index];
    if (!tile) continue;
    const marker = layer === "feature" ? tile.featureAnchor : tile.lightAnchor;
    if (marker !== undefined) anchors.add(marker);
    else if (layer === "feature" ? tile.feature !== undefined : tile.lightFixture !== undefined) {
      anchors.add(index);
    }
  }
  if (!anchors.size) return floor;
  return {
    ...floor,
    tiles: floor.tiles.map((tile, index) => {
      const marker = layer === "feature" ? tile.featureAnchor : tile.lightAnchor;
      if (!anchors.has(index) && (marker === undefined || !anchors.has(marker))) return tile;
      if (layer === "feature") {
        return {
          ...tile,
          feature: undefined,
          featureConfig: undefined,
          featureAnchor: undefined,
          door: undefined,
        };
      }
      return {
        ...tile,
        lightFixture: undefined,
        lightFeatureConfig: undefined,
        lightAnchor: undefined,
        light: undefined,
      };
    }),
  };
}

export function moveFeatureFootprint(
  floor: DungeonFloor,
  sourceAnchorIndex: number,
  targetAnchorIndex: number,
  layer: FeaturePlacementLayer,
  rotation?: number,
): DungeonFloor | null {
  const source = floor.tiles[sourceAnchorIndex];
  if (!source) return null;
  const featureId =
    layer === "feature" ? source.feature : source.lightFixture;
  if (!featureId) return null;
  const existingAppearance =
    layer === "feature" ? source.featureConfig : source.lightFeatureConfig;
  const nextRotation = rotation ?? existingAppearance?.rotation ?? 0;
  const appearance: TileFeatureConfig = {
    biome: existingAppearance?.biome ?? source.biome,
    hue: existingAppearance?.hue ?? 0,
    saturation: existingAppearance?.saturation ?? 100,
    rotation: nextRotation,
    variation: existingAppearance?.variation ?? 20,
    variant: existingAppearance?.variant ?? 0,
    modelSource: existingAppearance?.modelSource,
  };
  const cleared = clearFeatureFootprints(
    floor,
    [sourceAnchorIndex],
    layer,
  );
  return placeFeatureFootprint(
    cleared,
    targetAnchorIndex,
    String(featureId),
    nextRotation,
    layer,
    layer === "feature"
      ? {
          feature: featureId as NonNullable<Tile["feature"]>,
          featureConfig: appearance,
          door: source.door,
        }
      : {
          lightFixture: featureId as LightFeature,
          lightFeatureConfig: appearance,
          light: source.light,
        },
  );
}

interface DungeonTemplateRoom {
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: RoomTemplate["shape"];
  elevation?: number;
}

interface DungeonTemplateLevel {
  name: string;
  rooms: readonly DungeonTemplateRoom[];
  connections: readonly (readonly [number, number])[];
}

export interface DungeonTemplateDefinition {
  id: string;
  name: string;
  description: string;
  width: number;
  height: number;
  levels: readonly DungeonTemplateLevel[];
  character: string;
}

export const BIOMES = [
  { id: "stone", label: "Moonlit Stone", color: "#77819d" },
  { id: "cavern", label: "Deep Cavern", color: "#49536b" },
  { id: "moss", label: "Verdant Ruin", color: "#4d8a72" },
  { id: "crystal", label: "Crystal Grotto", color: "#56c5da" },
  { id: "lava", label: "Ember Rift", color: "#e66a45" },
  { id: "swamp", label: "Sunken Mire", color: "#71815a" },
  { id: "ice", label: "Glacial Vault", color: "#9adbea" },
  { id: "keep", label: "Old Keep", color: "#b5aa91" },
  { id: "fey", label: "Feylight Warren", color: "#f08ee8" },
  { id: "blight", label: "Crimson Blight", color: "#9d2339" },
] as const satisfies ReadonlyArray<{
  id: BiomeId;
  label: string;
  color: string;
}>;

export const ROOM_TEMPLATES = [
  { id: "chamber", name: "Chamber", width: 7, height: 5, shape: "rect" },
  { id: "rotunda", name: "Rotunda", width: 7, height: 7, shape: "round" },
  { id: "gallery", name: "Long Gallery", width: 10, height: 4, shape: "rect" },
  { id: "cross-vault", name: "Cross Vault", width: 9, height: 9, shape: "cross" },
  { id: "shrine", name: "Wayside Shrine", width: 5, height: 5, shape: "round" },
  { id: "great-hall", name: "Great Hall", width: 12, height: 6, shape: "rect" },
] as const satisfies readonly RoomTemplate[];

export const DUNGEON_TEMPLATES = [
  {
    id: "crossroads-keep",
    name: "Crossroads Keep",
    description: "A compact stronghold built around a commanding central vault and four distinct wings.",
    width: 36,
    height: 28,
    character: "Symmetrical stronghold",
    levels: [
      {
        name: "Crossroads Keep",
        rooms: [
          { name: "Crown Vault", x: 13, y: 9, width: 10, height: 10, shape: "cross" },
          { name: "North Watch", x: 14, y: 2, width: 8, height: 6, shape: "rect" },
          { name: "West Rotunda", x: 2, y: 10, width: 9, height: 8, shape: "round" },
          { name: "East Hall", x: 25, y: 10, width: 9, height: 8, shape: "rect" },
          { name: "Lower Shrine", x: 14, y: 20, width: 8, height: 6, shape: "round" },
        ],
        connections: [[0, 1], [0, 2], [0, 3], [0, 4]],
      },
    ],
  },
  {
    id: "pilgrims-descent",
    name: "Pilgrim's Descent",
    description: "A cinematic processional route with side chapels, a long gallery, and a grand final chamber.",
    width: 46,
    height: 30,
    character: "Linear exploration",
    levels: [
      {
        name: "The Processional",
        rooms: [
          { name: "Wayside Gate", x: 2, y: 10, width: 8, height: 9, shape: "round" },
          { name: "Pilgrim Gallery", x: 12, y: 12, width: 17, height: 5, shape: "rect" },
          { name: "Chapel of Echoes", x: 17, y: 3, width: 9, height: 7, shape: "round", elevation: 1 },
          { name: "Reliquary", x: 17, y: 20, width: 9, height: 7, shape: "cross", elevation: -1 },
          { name: "Final Audience", x: 33, y: 8, width: 11, height: 14, shape: "rect" },
        ],
        connections: [[0, 1], [1, 2], [1, 3], [1, 4]],
      },
    ],
  },
  {
    id: "twin-sanctum",
    name: "Twin Sanctum",
    description: "Two linked floors that mirror and subvert one another around a shared vertical heart.",
    width: 40,
    height: 30,
    character: "Mirrored two-floor dungeon",
    levels: [
      {
        name: "Sanctum Above",
        rooms: [
          { name: "Upper Nexus", x: 15, y: 10, width: 10, height: 10, shape: "round" },
          { name: "Hall of Oaths", x: 3, y: 11, width: 10, height: 8, shape: "rect" },
          { name: "Hall of Offerings", x: 27, y: 11, width: 10, height: 8, shape: "rect" },
          { name: "Crown Chapel", x: 15, y: 2, width: 10, height: 6, shape: "cross", elevation: 1 },
        ],
        connections: [[0, 1], [0, 2], [0, 3]],
      },
      {
        name: "Sanctum Below",
        rooms: [
          { name: "Lower Nexus", x: 15, y: 10, width: 10, height: 10, shape: "cross", elevation: -1 },
          { name: "Broken Archive", x: 4, y: 3, width: 10, height: 8, shape: "rect" },
          { name: "Hidden Treasury", x: 26, y: 3, width: 10, height: 8, shape: "round" },
          { name: "Deep Reliquary", x: 14, y: 22, width: 12, height: 6, shape: "rect", elevation: -2 },
        ],
        connections: [[0, 1], [0, 2], [0, 3]],
      },
    ],
  },
  {
    id: "descending-crown",
    name: "The Descending Crown",
    description: "A sprawling three-floor campaign dungeon that narrows from royal halls into a dangerous inner sanctum.",
    width: 48,
    height: 36,
    character: "Grand three-floor complex",
    levels: [
      {
        name: "The Crown Court",
        rooms: [
          { name: "Grand Court", x: 17, y: 11, width: 14, height: 12, shape: "cross" },
          { name: "Western Guard", x: 3, y: 12, width: 10, height: 9, shape: "rect" },
          { name: "Eastern Guard", x: 35, y: 12, width: 10, height: 9, shape: "rect" },
          { name: "Royal Vestibule", x: 18, y: 2, width: 12, height: 7, shape: "round", elevation: 1 },
          { name: "Processional Hall", x: 18, y: 26, width: 12, height: 7, shape: "rect" },
        ],
        connections: [[0, 1], [0, 2], [0, 3], [0, 4]],
      },
      {
        name: "The Inner Ring",
        rooms: [
          { name: "Ring Nexus", x: 18, y: 12, width: 12, height: 12, shape: "round" },
          { name: "Moon Archive", x: 4, y: 4, width: 11, height: 8, shape: "rect" },
          { name: "Sun Archive", x: 33, y: 4, width: 11, height: 8, shape: "rect" },
          { name: "Warden's Vault", x: 4, y: 25, width: 11, height: 8, shape: "cross", elevation: -1 },
          { name: "Sealed Treasury", x: 33, y: 25, width: 11, height: 8, shape: "round", elevation: 1 },
        ],
        connections: [[0, 1], [0, 2], [0, 3], [0, 4]],
      },
      {
        name: "The Crown's Root",
        rooms: [
          { name: "Root Nexus", x: 18, y: 12, width: 12, height: 12, shape: "cross", elevation: -1 },
          { name: "Forsaken Chapel", x: 5, y: 13, width: 10, height: 10, shape: "round", elevation: -1 },
          { name: "Vault of Names", x: 33, y: 13, width: 10, height: 10, shape: "rect", elevation: -1 },
          { name: "Heart Chamber", x: 18, y: 27, width: 12, height: 7, shape: "round", elevation: -2 },
        ],
        connections: [[0, 1], [0, 2], [0, 3]],
      },
    ],
  },
] as const satisfies readonly DungeonTemplateDefinition[];

type Random = () => number;

interface PlacedRoom {
  room: Room;
  shape: RoomTemplate["shape"];
  elevation: number;
}

const BIOME_PALETTES: Record<BiomeId, readonly BiomeId[]> = {
  stone: ["stone", "moss", "cavern"],
  cavern: ["cavern", "stone", "crystal"],
  moss: ["moss", "stone", "swamp"],
  crystal: ["crystal", "cavern", "ice"],
  lava: ["lava", "cavern", "stone"],
  swamp: ["swamp", "moss", "cavern"],
  ice: ["ice", "crystal", "stone"],
  keep: ["keep", "stone", "moss"],
  fey: ["fey", "crystal", "moss"],
  blight: ["blight", "lava", "cavern"],
};

const BIOME_SURFACE_STYLES: Record<BiomeId, readonly SurfaceStyleId[]> = {
  stone: ["castle-stone", "limestone", "worn-flagstone"],
  cavern: ["rough-rock", "slate", "earth"],
  moss: ["worn-flagstone", "castle-stone", "earth"],
  crystal: ["slate", "marble", "star-mosaic"],
  lava: ["bloodstone", "rough-rock", "slate"],
  swamp: ["earth", "worn-flagstone", "wood-planks"],
  ice: ["marble", "limestone", "slate"],
  keep: ["limestone", "castle-stone", "wood-planks"],
  fey: ["star-mosaic", "mushroom-stone", "marble"],
  blight: ["crimson-organic", "bone-stone", "bloodstone"],
};

function generatedSurfaceStyle(
  biome: BiomeId,
  random: Random,
  alternateChance = 0.14,
) {
  const styles = BIOME_SURFACE_STYLES[biome];
  return random() < alternateChance ? pick(styles, random) : styles[0];
}

const ROOM_FEATURES: FeatureId[] = [
  "altar",
  "crystal",
  "ritual-brazier",
  "fountain",
  "treasure",
  "pillar",
  "trap",
  "stone-table",
  "coin-pile",
  "skeleton",
  "banner",
  "broken-pillar",
];

export function tileIndex(x: number, y: number, width: number): number {
  return y * width + x;
}

export function getTile(
  floor: DungeonFloor,
  x: number,
  y: number,
): Tile | undefined {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    x < 0 ||
    y < 0 ||
    x >= floor.width ||
    y >= floor.height
  ) {
    return undefined;
  }
  return floor.tiles[tileIndex(x, y, floor.width)];
}

export function generateDungeon(options: DungeonOptions): DungeonFloor[] {
  const width = clamp(Math.floor(options.width), MIN_CANVAS_SIZE, MAX_CANVAS_SIZE);
  const height = clamp(Math.floor(options.height), MIN_CANVAS_SIZE, MAX_CANVAS_SIZE);
  const levels = clamp(Math.floor(options.levels), 1, 8);
  const roomCount = clamp(Math.floor(options.roomCount), 1, 40);
  const heightVariance = normalizePercent(options.heightVariance ?? 12);
  let naturalness = normalizePercent(options.naturalness);
  if (options.styles.includes("Natural")) naturalness = clamp(naturalness + 0.18, 0, 1);
  if (options.styles.includes("Man-made")) naturalness = clamp(naturalness - 0.18, 0, 1);
  const floors = Array.from({ length: levels }, (_, index) =>
    generateFloor(
      options,
      index,
      width,
      height,
      roomCount,
      naturalness,
      heightVariance,
      createRandom(`${options.seed || "luminous-depths"}:floor:${index}`),
    ),
  );

  alignFloorConnectors(
    floors,
    options.primaryBiome,
    createRandom(`${options.seed || "luminous-depths"}:connectors`),
  );
  return floors;
}

export function createBlankDungeon(options: DungeonOptions): DungeonFloor[] {
  const width = clamp(Math.floor(options.width), MIN_CANVAS_SIZE, MAX_CANVAS_SIZE);
  const height = clamp(Math.floor(options.height), MIN_CANVAS_SIZE, MAX_CANVAS_SIZE);
  const levels = clamp(Math.floor(options.levels), 1, 8);
  return Array.from({ length: levels }, (_, index) => ({
    id: `floor-${index + 1}`,
    name: levels === 1 ? "Blank Canvas" : `Level ${index + 1}`,
    index,
    width,
    height,
    tiles: Array.from({ length: width * height }, (): Tile => ({
      kind: "void",
      biome: options.primaryBiome,
      wallBiome: options.primaryBiome,
      elevation: 0,
      connected: true,
    })),
    rooms: [],
    connectors: [],
  }));
}

export function createTemplateDungeon(
  templateId: string,
  biome: BiomeId,
): DungeonFloor[] {
  const template =
    DUNGEON_TEMPLATES.find((entry) => entry.id === templateId) ??
    DUNGEON_TEMPLATES[0];
  const floors = template.levels.map((level, floorIndex) => {
    const random = createRandom(`${template.id}:${biome}:floor:${floorIndex}`);
    const tiles: Tile[] = Array.from(
      { length: template.width * template.height },
      (): Tile => ({
        kind: "void",
        biome,
        wallBiome: biome,
        elevation: 0,
        connected: true,
      }),
    );
    const placed = level.rooms.map((blueprint, roomIndex) => {
      const blueprintRoom: DungeonTemplateRoom = blueprint;
      const room: Room = {
        id: `floor-${floorIndex + 1}-template-room-${roomIndex + 1}`,
        name: blueprintRoom.name,
        x: blueprintRoom.x,
        y: blueprintRoom.y,
        width: blueprintRoom.width,
        height: blueprintRoom.height,
        biome,
      };
      return {
        room,
        shape: blueprintRoom.shape,
        elevation: blueprintRoom.elevation ?? 0,
      } satisfies PlacedRoom;
    });
    for (const room of placed) {
      carveRoom(tiles, room, template.width, template.height, 0, 0, random);
    }
    for (const [fromIndex, toIndex] of level.connections) {
      const from = placed[fromIndex];
      const to = placed[toIndex];
      if (from && to) {
        carveCorridor(
          tiles,
          from,
          to,
          template.width,
          template.height,
          0.12,
          random,
        );
      }
    }
    addRoomFeatures(tiles, placed, template.width, random);
    return {
      id: `floor-${floorIndex + 1}`,
      name: level.name,
      index: floorIndex,
      width: template.width,
      height: template.height,
      tiles,
      rooms: placed.map(({ room }) => room),
      connectors: [],
    } satisfies DungeonFloor;
  });
  alignFloorConnectors(
    floors,
    biome,
    createRandom(`${template.id}:${biome}:connectors`),
  );
  return floors;
}

export function stampRoom(
  floor: DungeonFloor,
  template: RoomTemplate,
  x: number,
  y: number,
  biome: BiomeId,
): DungeonFloor {
  const width = Math.max(1, Math.min(Math.floor(template.width), floor.width));
  const height = Math.max(1, Math.min(Math.floor(template.height), floor.height));
  const originX = clamp(Math.floor(x), 0, floor.width - width);
  const originY = clamp(Math.floor(y), 0, floor.height - height);
  const baseId = `${template.id}-${originX}-${originY}`;
  let id = baseId;
  let suffix = 2;
  while (floor.rooms.some((room) => room.id === id)) {
    id = `${baseId}-${suffix++}`;
  }

  const tiles = floor.tiles.slice();
  for (let dy = 0; dy < height; dy += 1) {
    for (let dx = 0; dx < width; dx += 1) {
      if (!insideShape(dx, dy, width, height, template.shape)) continue;
      const index = tileIndex(originX + dx, originY + dy, floor.width);
      const current = tiles[index];
      tiles[index] = {
        ...current,
        kind: "floor",
        biome,
        wallBiome: biome,
        floorStyle: BIOME_SURFACE_STYLES[biome][0],
        wallStyle: BIOME_SURFACE_STYLES[biome][0],
        floorVariant: index % 17,
        wallVariant: (index * 7) % 19,
        elevation: current.kind === "void" ? 0 : current.elevation,
        roomId: id,
        connected: true,
      };
    }
  }

  const room: Room = {
    id,
    name: template.name,
    x: originX,
    y: originY,
    width,
    height,
    biome,
  };
  return { ...floor, tiles, rooms: [...floor.rooms, room] };
}

export function paintTiles(
  floor: DungeonFloor,
  indices: readonly number[],
  patch: Partial<Tile>,
): DungeonFloor {
  const selected = new Set(
    indices.filter(
      (index) =>
        Number.isInteger(index) && index >= 0 && index < floor.tiles.length,
    ),
  );
  const tiles = floor.tiles.map((tile, index) =>
    selected.has(index) ? { ...tile, ...patch } : tile,
  );
  return { ...floor, tiles };
}

function generateFloor(
  options: DungeonOptions,
  floorIndex: number,
  width: number,
  height: number,
  targetRooms: number,
  naturalness: number,
  heightVariance: number,
  random: Random,
): DungeonFloor {
  const tiles: Tile[] = Array.from({ length: width * height }, (): Tile => ({
    kind: "void",
    biome: options.primaryBiome,
    wallBiome: options.primaryBiome,
    elevation: 0,
    connected: true,
  }));
  const placed: PlacedRoom[] = [];
  const maxAttempts = Math.max(80, targetRooms * 45);

  for (let attempt = 0; attempt < maxAttempts && placed.length < targetRooms; attempt += 1) {
    const fitting = ROOM_TEMPLATES.filter(
      (template) => template.width <= width - 3 && template.height <= height - 3,
    );
    const template = fitting.length
      ? pick(fitting, random)
      : ({ id: "chamber", name: "Chamber", width: 3, height: 3, shape: "rect" } as const);
    const roomWidth = clamp(template.width + randomInt(random, -1, 1), 3, width - 3);
    const roomHeight = clamp(template.height + randomInt(random, -1, 1), 3, height - 3);
    const x = randomInt(random, 1, Math.max(1, width - roomWidth - 2));
    const y = randomInt(random, 1, Math.max(1, height - roomHeight - 2));
    if (placed.some(({ room }) => rectanglesOverlap(x, y, roomWidth, roomHeight, room, 1))) {
      continue;
    }

    const biome = chooseBiome(options.primaryBiome, random);
    const roomNumber = placed.length + 1;
    const room: Room = {
      id: `floor-${floorIndex + 1}-room-${roomNumber}`,
      name: `${biomeLabel(biome)} ${template.name}`,
      x,
      y,
      width: roomWidth,
      height: roomHeight,
      biome,
    };
    const shape = naturalness > 0.62 && template.shape === "rect" && random() < naturalness
      ? "round"
      : template.shape;
    const previousElevation = placed.at(-1)?.elevation ?? 0;
    const maximumStep = heightVariance > 0.72 ? 2 : 1;
    const elevation =
      placed.length > 0 && random() < heightVariance * 0.72
        ? clamp(
            previousElevation +
              (random() < 0.5 ? -1 : 1) * randomInt(random, 1, maximumStep),
            -2,
            2,
          )
        : previousElevation;
    const placedRoom = { room, shape, elevation } satisfies PlacedRoom;
    placed.push(placedRoom);
    carveRoom(
      tiles,
      placedRoom,
      width,
      height,
      naturalness,
      heightVariance,
      random,
    );
  }

  if (placed.length === 0) {
    const roomWidth = Math.min(5, width - 2);
    const roomHeight = Math.min(5, height - 2);
    const room: Room = {
      id: `floor-${floorIndex + 1}-room-1`,
      name: `${biomeLabel(options.primaryBiome)} Chamber`,
      x: Math.floor((width - roomWidth) / 2),
      y: Math.floor((height - roomHeight) / 2),
      width: roomWidth,
      height: roomHeight,
      biome: options.primaryBiome,
    };
    const fallback = { room, shape: "rect", elevation: 0 } satisfies PlacedRoom;
    placed.push(fallback);
    carveRoom(tiles, fallback, width, height, 0, 0, random);
  }

  for (let index = 1; index < placed.length; index += 1) {
    carveCorridor(tiles, placed[index - 1], placed[index], width, height, naturalness, random);
  }
  addRoomFeatures(tiles, placed, width, random);
  const floodedBonus = options.styles.includes("Flooded") ? 0.14 : 0;
  addLiquidPools(
    tiles,
    width,
    height,
    clamp(normalizePercent(options.waterCoverage) + floodedBonus, 0, 0.55),
    random,
  );
  applyStyleEffects(tiles, options.styles, random);

  return {
    id: `floor-${floorIndex + 1}`,
    name: floorIndex === 0 ? "The Threshold" : `Depth ${floorIndex + 1}`,
    index: floorIndex,
    width,
    height,
    tiles,
    rooms: placed.map(({ room }) => room),
    connectors: [],
  };
}

function applyStyleEffects(
  tiles: Tile[],
  styles: readonly string[],
  random: Random,
): void {
  const editable = tiles.reduce<number[]>((indices, tile, index) => {
    if (tile.kind !== "void" && !tile.feature) indices.push(index);
    return indices;
  }, []);

  if (styles.includes("Volcanic")) {
    const count = Math.max(2, Math.round(editable.length * 0.045));
    shuffle(editable, random);
    for (const index of editable.slice(0, count)) {
      const tile = tiles[index];
      tiles[index] = {
        ...tile,
        kind: random() < 0.62 ? "lava" : tile.kind,
        biome: "lava",
      };
    }
  }

  if (styles.includes("Crystal-grown")) {
    const candidates = editable.filter((index) => tiles[index].kind === "floor");
    shuffle(candidates, random);
    const count = Math.max(2, Math.round(candidates.length * 0.08));
    for (const index of candidates.slice(0, count)) {
      tiles[index] = {
        ...tiles[index],
        biome: "crystal",
        ...(random() < 0.22 ? { feature: "crystal" as const } : {}),
      };
    }
  }

  if (styles.includes("Haunted")) {
    const candidates = editable.filter((index) => tiles[index].kind === "floor");
    shuffle(candidates, random);
    for (const index of candidates.slice(0, Math.max(1, Math.round(candidates.length * 0.025)))) {
      tiles[index] = { ...tiles[index], feature: random() < 0.5 ? "trap" : "altar" };
    }
  }

  if (styles.includes("Ancient")) {
    const candidates = editable.filter((index) => tiles[index].kind === "floor");
    shuffle(candidates, random);
    for (const index of candidates.slice(0, Math.max(1, Math.round(candidates.length * 0.018)))) {
      tiles[index] = { ...tiles[index], feature: random() < 0.6 ? "pillar" : "altar" };
    }
  }

}

export function deleteDungeonLevel(
  floors: readonly DungeonFloor[],
  levelIndex: number,
): DungeonFloor[] {
  if (floors.length <= 1 || levelIndex < 0 || levelIndex >= floors.length) {
    return [...floors];
  }
  const removedId = floors[levelIndex].id;
  return floors
    .filter((_, index) => index !== levelIndex)
    .map((floor, index) => {
      const orphaned = floor.connectors.filter(
        (connector) => connector.targetFloorId === removedId,
      );
      const orphanedIndices = orphaned.map((connector) =>
        tileIndex(connector.x, connector.y, floor.width),
      );
      const cleaned = orphanedIndices.length
        ? paintTiles(floor, orphanedIndices, {
            feature: undefined,
            featureConfig: undefined,
            door: undefined,
          })
        : floor;
      return {
        ...cleaned,
        index,
        connectors: cleaned.connectors.filter(
          (connector) => connector.targetFloorId !== removedId,
        ),
      };
    });
}

function carveRoom(
  tiles: Tile[],
  placed: PlacedRoom,
  width: number,
  height: number,
  naturalness: number,
  heightVariance: number,
  random: Random,
): void {
  const { room, shape, elevation } = placed;
  for (let dy = 0; dy < room.height; dy += 1) {
    for (let dx = 0; dx < room.width; dx += 1) {
      if (!insideShape(dx, dy, room.width, room.height, shape)) continue;
      const onEdge = dx === 0 || dy === 0 || dx === room.width - 1 || dy === room.height - 1;
      if (onEdge && naturalness > 0.45 && random() < naturalness * 0.16) continue;
      const x = room.x + dx;
      const y = room.y + dy;
      if (x <= 0 || y <= 0 || x >= width - 1 || y >= height - 1) continue;
      const variation = heightVariance > 0.58 && random() < heightVariance * 0.08
        ? random() < 0.5 ? -1 : 1
        : 0;
      tiles[tileIndex(x, y, width)] = {
        kind: "floor",
        biome: room.biome,
        wallBiome: room.biome,
        floorStyle: generatedSurfaceStyle(room.biome, random),
        wallStyle: generatedSurfaceStyle(room.biome, random, 0.32),
        floorVariant: randomInt(random, 0, 31),
        wallVariant: randomInt(random, 0, 31),
        elevation: elevation + variation,
        roomId: room.id,
        connected: true,
      };
    }
  }
  const centerX = room.x + Math.floor(room.width / 2);
  const centerY = room.y + Math.floor(room.height / 2);
  tiles[tileIndex(centerX, centerY, width)] = {
    kind: "floor",
    biome: room.biome,
    wallBiome: room.biome,
    floorStyle: generatedSurfaceStyle(room.biome, random),
    wallStyle: generatedSurfaceStyle(room.biome, random, 0.32),
    floorVariant: randomInt(random, 0, 31),
    wallVariant: randomInt(random, 0, 31),
    elevation,
    roomId: room.id,
    connected: true,
  };
}

function carveCorridor(
  tiles: Tile[],
  from: PlacedRoom,
  to: PlacedRoom,
  width: number,
  height: number,
  naturalness: number,
  random: Random,
): void {
  const ax = from.room.x + Math.floor(from.room.width / 2);
  const ay = from.room.y + Math.floor(from.room.height / 2);
  const bx = to.room.x + Math.floor(to.room.width / 2);
  const by = to.room.y + Math.floor(to.room.height / 2);
  const corridorWidth = naturalness > 0.72 && random() < 0.28 ? 2 : 1;
  if (random() < 0.5) {
    carveLine(tiles, ax, ay, bx, ay, width, height, from.room.biome, from.elevation, to.elevation, corridorWidth);
    carveLine(tiles, bx, ay, bx, by, width, height, to.room.biome, from.elevation, to.elevation, corridorWidth);
  } else {
    carveLine(tiles, ax, ay, ax, by, width, height, from.room.biome, from.elevation, to.elevation, corridorWidth);
    carveLine(tiles, ax, by, bx, by, width, height, to.room.biome, from.elevation, to.elevation, corridorWidth);
  }
}

function carveLine(
  tiles: Tile[],
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  height: number,
  biome: BiomeId,
  elevation1: number,
  elevation2: number,
  thickness: number,
): void {
  const distance = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
  for (let step = 0; step <= distance; step += 1) {
    const progress = distance === 0 ? 0 : step / distance;
    const x = Math.round(x1 + (x2 - x1) * progress);
    const y = Math.round(y1 + (y2 - y1) * progress);
    for (let offset = 0; offset < thickness; offset += 1) {
      const px = x2 === x1 ? x + offset : x;
      const py = y2 === y1 ? y + offset : y;
      if (px <= 0 || py <= 0 || px >= width - 1 || py >= height - 1) continue;
      const index = tileIndex(px, py, width);
      const existing = tiles[index];
      tiles[index] = {
        kind: "floor",
        biome: existing.kind === "void" ? biome : existing.biome,
        wallBiome:
          existing.kind === "void" ? biome : existing.wallBiome ?? existing.biome,
        floorStyle:
          existing.kind === "void"
            ? generatedSurfaceStyle(biome, () => ((index * 9301 + 49297) % 233280) / 233280)
            : existing.floorStyle,
        wallStyle:
          existing.kind === "void"
            ? BIOME_SURFACE_STYLES[biome][0]
            : existing.wallStyle,
        floorVariant: existing.floorVariant ?? index % 29,
        wallVariant: existing.wallVariant ?? (index * 11) % 31,
        elevation: Math.round(elevation1 + (elevation2 - elevation1) * progress),
        ...(existing.roomId ? { roomId: existing.roomId } : {}),
        ...(existing.feature ? { feature: existing.feature } : {}),
        connected: true,
      };
    }
  }
}

function addRoomFeatures(
  tiles: Tile[],
  rooms: readonly PlacedRoom[],
  width: number,
  random: Random,
): void {
  for (const { room } of rooms) {
    if (random() > 0.48) continue;
    const x = room.x + Math.floor(room.width / 2);
    const y = room.y + Math.floor(room.height / 2);
    const index = tileIndex(x, y, width);
    if (tiles[index]?.kind !== "floor") continue;
    const preferred = room.biome === "crystal"
      ? "crystal"
      : room.biome === "lava"
        ? "ritual-brazier"
        : room.biome === "swamp"
          ? "fountain"
          : pick(ROOM_FEATURES, random);
    tiles[index] = { ...tiles[index], feature: preferred };
  }
}

function addLiquidPools(
  tiles: Tile[],
  width: number,
  height: number,
  coverage: number,
  random: Random,
): void {
  const eligible = tiles.reduce<number[]>((indices, tile, index) => {
    if (tile.kind === "floor" && !tile.feature) indices.push(index);
    return indices;
  }, []);
  const target = Math.min(eligible.length, Math.round(eligible.length * Math.min(coverage, 0.55)));
  let filled = 0;
  let attempts = 0;
  while (filled < target && attempts < target * 12 + 30) {
    attempts += 1;
    const seed = eligible[randomInt(random, 0, eligible.length - 1)];
    if (seed === undefined || tiles[seed].kind !== "floor" || tiles[seed].feature) continue;
    const liquid: TileKind = tiles[seed].biome === "lava" ? "lava" : "water";
    const liquidAppearance: TileLiquidConfig =
      liquid === "lava"
        ? {
            color: "#ff642e",
            opacity: 1,
            roughness: 0.48,
            edgeStyle: "organic",
          }
        : {
            color: "#36bdd8",
            opacity: 0.78,
            roughness: 0.18,
            edgeStyle: "organic",
          };
    const poolSize = Math.min(target - filled, randomInt(random, 3, 10));
    const frontier = [seed];
    const seen = new Set<number>();
    let poolFilled = 0;
    while (frontier.length && poolFilled < poolSize && filled < target) {
      const frontierIndex = randomInt(random, 0, frontier.length - 1);
      const index = frontier.splice(frontierIndex, 1)[0];
      if (seen.has(index)) continue;
      seen.add(index);
      const tile = tiles[index];
      if (tile.kind !== "floor" || tile.feature) continue;
      tiles[index] = {
        ...tile,
        kind: liquid,
        connected: true,
        liquid: liquidAppearance,
      };
      filled += 1;
      poolFilled += 1;
      const x = index % width;
      const y = Math.floor(index / width);
      const neighbors = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
      shuffle(neighbors, random);
      for (const [nx, ny] of neighbors) {
        if (nx > 0 && ny > 0 && nx < width - 1 && ny < height - 1 && random() < 0.86) {
          frontier.push(tileIndex(nx, ny, width));
        }
      }
    }
  }
}

function alignFloorConnectors(
  floors: DungeonFloor[],
  fallbackBiome: BiomeId,
  random: Random,
): void {
  for (let level = 0; level < floors.length - 1; level += 1) {
    const upper = floors[level];
    const lower = floors[level + 1];
    const candidates: Array<{ x: number; y: number }> = [];
    for (let y = 1; y < upper.height - 1; y += 1) {
      for (let x = 1; x < upper.width - 1; x += 1) {
        const upperTile = upper.tiles[tileIndex(x, y, upper.width)];
        const lowerTile = lower.tiles[tileIndex(x, y, lower.width)];
        const clear = !upper.connectors.some((connector) => Math.abs(connector.x - x) + Math.abs(connector.y - y) < 4)
          && !lower.connectors.some((connector) => Math.abs(connector.x - x) + Math.abs(connector.y - y) < 4);
        if (clear && upperTile.kind === "floor" && lowerTile.kind === "floor" && !upperTile.feature && !lowerTile.feature) {
          candidates.push({ x, y });
        }
      }
    }
    const anchor = candidates.length
      ? pick(candidates, random)
      : findFallbackAnchor(upper, lower, random);
    ensureFloorAnchor(upper, anchor.x, anchor.y, fallbackBiome);
    ensureFloorAnchor(lower, anchor.x, anchor.y, fallbackBiome);
    const upperIndex = tileIndex(anchor.x, anchor.y, upper.width);
    const lowerIndex = tileIndex(anchor.x, anchor.y, lower.width);
    upper.tiles[upperIndex] = { ...upper.tiles[upperIndex], kind: "floor", feature: "stairs-down" };
    lower.tiles[lowerIndex] = { ...lower.tiles[lowerIndex], kind: "floor", feature: "stairs-up" };
    upper.connectors.push({
      id: `${upper.id}-to-${lower.id}`,
      x: anchor.x,
      y: anchor.y,
      kind: "stairs-down",
      targetFloorId: lower.id,
    });
    lower.connectors.push({
      id: `${lower.id}-to-${upper.id}`,
      x: anchor.x,
      y: anchor.y,
      kind: "stairs-up",
      targetFloorId: upper.id,
    });
  }
}

function findFallbackAnchor(
  upper: DungeonFloor,
  lower: DungeonFloor,
  random: Random,
): { x: number; y: number } {
  const existing = [...upper.connectors, ...lower.connectors];
  const options: Array<{ x: number; y: number }> = [];
  for (let y = 2; y < upper.height - 2; y += 1) {
    for (let x = 2; x < upper.width - 2; x += 1) {
      if (existing.every((connector) => Math.abs(connector.x - x) + Math.abs(connector.y - y) >= 4)) {
        options.push({ x, y });
      }
    }
  }
  return options.length
    ? pick(options, random)
    : { x: Math.floor(upper.width / 2), y: Math.floor(upper.height / 2) };
}

function ensureFloorAnchor(
  floor: DungeonFloor,
  x: number,
  y: number,
  fallbackBiome: BiomeId,
): void {
  const anchorIndex = tileIndex(x, y, floor.width);
  if (floor.tiles[anchorIndex]?.kind === "floor") return;
  let nearest: { x: number; y: number; distance: number } | undefined;
  floor.tiles.forEach((tile, index) => {
    if (tile.kind !== "floor") return;
    const candidateX = index % floor.width;
    const candidateY = Math.floor(index / floor.width);
    const distance = Math.abs(candidateX - x) + Math.abs(candidateY - y);
    if (!nearest || distance < nearest.distance) nearest = { x: candidateX, y: candidateY, distance };
  });
  const start = nearest ?? { x, y, distance: 0 };
  carveLine(floor.tiles, start.x, start.y, x, start.y, floor.width, floor.height, fallbackBiome, 0, 0, 1);
  carveLine(floor.tiles, x, start.y, x, y, floor.width, floor.height, fallbackBiome, 0, 0, 1);
}

function insideShape(
  x: number,
  y: number,
  width: number,
  height: number,
  shape: RoomTemplate["shape"],
): boolean {
  if (shape === "rect") return true;
  if (shape === "cross") {
    const verticalWidth = Math.max(1, Math.ceil(width / 3));
    const horizontalHeight = Math.max(1, Math.ceil(height / 3));
    return Math.abs(x - (width - 1) / 2) < verticalWidth / 2
      || Math.abs(y - (height - 1) / 2) < horizontalHeight / 2;
  }
  const radiusX = Math.max(1, (width - 1) / 2);
  const radiusY = Math.max(1, (height - 1) / 2);
  const normalizedX = (x - (width - 1) / 2) / radiusX;
  const normalizedY = (y - (height - 1) / 2) / radiusY;
  return normalizedX * normalizedX + normalizedY * normalizedY <= 1.08;
}

function rectanglesOverlap(
  x: number,
  y: number,
  width: number,
  height: number,
  room: Room,
  padding: number,
): boolean {
  return x - padding < room.x + room.width
    && x + width + padding > room.x
    && y - padding < room.y + room.height
    && y + height + padding > room.y;
}

function chooseBiome(primary: BiomeId, random: Random): BiomeId {
  if (random() < 0.68) return primary;
  return pick(BIOME_PALETTES[primary], random);
}

function biomeLabel(biome: BiomeId): string {
  return BIOMES.find((entry) => entry.id === biome)?.label ?? biome;
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRandom(seed: string): Random {
  let state = hashSeed(seed) || 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let result = state;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInt(random: Random, minimum: number, maximum: number): number {
  if (maximum <= minimum) return minimum;
  return Math.floor(random() * (maximum - minimum + 1)) + minimum;
}

function pick<T>(items: readonly T[], random: Random): T {
  return items[randomInt(random, 0, items.length - 1)];
}

function shuffle<T>(items: T[], random: Random): void {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = randomInt(random, 0, index);
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }
}

function normalizePercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return clamp(value / 100, 0, 1);
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}
