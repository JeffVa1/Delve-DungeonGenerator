"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, CSSProperties } from "react";
import Image from "next/image";
import {
  Box,
  BrickWall,
  Check,
  ChevronDown,
  CircleDot,
  Columns3,
  Copy,
  Dices,
  DoorOpen,
  Droplets,
  Eraser,
  Eye,
  FileJson,
  Flame,
  Gem,
  Grid3X3,
  Hand,
  ImageDown,
  Keyboard,
  Layers3,
  Lightbulb,
  Link2,
  MapPin,
  Menu,
  Minus,
  Mountain,
  MousePointer2,
  Move3D,
  PanelRightClose,
  PanelRightOpen,
  Paintbrush,
  Plus,
  Redo2,
  RotateCw,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  WandSparkles,
  Waves,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  DungeonViewport3D,
  type DungeonViewMode,
  type HoveredTile,
  type ViewportMoveTarget,
  type ViewportPaintContext,
  type ViewportPlacementDescriptor,
  type ViewportTool,
  type WallVisibility,
} from "@/components/DungeonViewport3D";
import {
  BIOMES,
  DUNGEON_TEMPLATES,
  MAX_CANVAS_SIZE,
  MIN_CANVAS_SIZE,
  ROOM_TEMPLATES,
  createBlankDungeon,
  createTemplateDungeon,
  clearFeatureFootprints,
  connectorPlacementIsValid,
  deleteDungeonLevel,
  featurePlacementIsValid,
  generateDungeon,
  moveFeatureFootprint,
  paintTiles,
  placeFeatureFootprint,
  prepareConnectorFootprint,
  stampRoom,
  tileIndex,
} from "@/lib/dungeon";
import type {
  BiomeId,
  Connector,
  ConnectorKind,
  DungeonFloor,
  DungeonOptions,
  LightFeature,
  RoomTemplate,
  Tile,
  TileDoorConfig,
  TileFeatureConfig,
  TileKind,
  FeatureId,
  SurfaceStyleId,
} from "@/lib/dungeon";
import {
  BIOME_ART_BY_ID,
  BIOME_STYLE_POOLS,
  FEATURE_CATEGORIES,
  FEATURE_DEFINITIONS,
  SURFACE_STYLES,
  type FeatureCategoryId,
} from "@/lib/editor-catalog";
import {
  EXPANSION_LIGHT_ASSETS,
  EXPANSION_OBJECT_ASSETS,
} from "@/lib/asset-expansion";
import { modelIsVisibleAfterReview } from "@/lib/applied-model-review";
import { placementVariant, rotatedFootprint } from "@/lib/model-catalog";

type ToolGroupId =
  | "navigate"
  | "layout"
  | "terrain"
  | "structure"
  | "features"
  | "lighting";
type InspectorMode = "generate" | "context" | "library" | "levels";
type SelectionMode = "rectangle" | "room" | "connected";
type SelectionScope = "selection" | "room" | "level" | "dungeon";
type ElevationMode = "absolute" | "raise" | "lower";
type NewDungeonMode = "blank" | "template" | "random";

interface ProjectState {
  options: DungeonOptions;
  floors: DungeonFloor[];
  lighting: GlobalLightingState;
}

interface GlobalLightingState {
  ambientIntensity: number;
  hemisphereIntensity: number;
  keyIntensity: number;
  exposure: number;
  skyColor: string;
  groundColor: string;
  keyColor: string;
  fogDensity: number;
}

interface HistoryEntry {
  state: ProjectState;
  label: string;
}

interface ContextMenuState {
  index: number;
  x: number;
  y: number;
}

const DEFAULT_OPTIONS: DungeonOptions = {
  projectName: "Untitled Dungeon",
  seed: "7A3F-9C21-4B6E",
  width: 42,
  height: 28,
  roomCount: 11,
  levels: 3,
  primaryBiome: "cavern",
  styles: ["Ancient", "Dilapidated", "Crystal-grown"],
  waterCoverage: 14,
  naturalness: 62,
  heightVariance: 12,
};

const DEFAULT_LIGHTING: GlobalLightingState = {
  ambientIntensity: 2.35,
  hemisphereIntensity: 4.4,
  keyIntensity: 5.8,
  exposure: 1.72,
  skyColor: "#e4f8ff",
  groundColor: "#60727e",
  keyColor: "#ffffff",
  fogDensity: 0.0015,
};

const GLOBAL_LIGHTING_PRESETS: Array<{
  id: string;
  label: string;
  values: GlobalLightingState;
}> = [
  { id: "bright", label: "Bright", values: DEFAULT_LIGHTING },
  {
    id: "soft",
    label: "Soft",
    values: {
      ambientIntensity: 1.9,
      hemisphereIntensity: 3.5,
      keyIntensity: 4.2,
      exposure: 1.55,
      skyColor: "#dff6ff",
      groundColor: "#52636e",
      keyColor: "#fff4dc",
      fogDensity: 0.0025,
    },
  },
  {
    id: "dramatic",
    label: "Dramatic",
    values: {
      ambientIntensity: 1.25,
      hemisphereIntensity: 2.7,
      keyIntensity: 7.2,
      exposure: 1.62,
      skyColor: "#b7dff4",
      groundColor: "#34414a",
      keyColor: "#fff0cf",
      fogDensity: 0.001,
    },
  },
];

const INITIAL_PROJECT: ProjectState = {
  options: DEFAULT_OPTIONS,
  floors: generateDungeon(DEFAULT_OPTIONS),
  lighting: DEFAULT_LIGHTING,
};

const TOOL_GROUPS: Array<{
  id: ToolGroupId;
  label: string;
  icon: LucideIcon;
  tools: Array<{
    id: ViewportTool;
    label: string;
    icon: LucideIcon;
    shortcut: string;
    hint: string;
  }>;
}> = [
  {
    id: "navigate",
    label: "Navigate",
    icon: MousePointer2,
    tools: [
      {
        id: "select",
        label: "Select",
        icon: MousePointer2,
        shortcut: "V",
        hint: "Click or drag across tiles. Shift adds to the selection.",
      },
      {
        id: "pan",
        label: "Pan",
        icon: Hand,
        shortcut: "H",
        hint: "Drag to pan. Middle mouse always pans from any tool.",
      },
    ],
  },
  {
    id: "layout",
    label: "Layout",
    icon: Grid3X3,
    tools: [
      {
        id: "floor",
        label: "Floor brush",
        icon: Grid3X3,
        shortcut: "B",
        hint: "Drag to preview floor tiles, then release to carve them.",
      },
      {
        id: "room",
        label: "Room",
        icon: Box,
        shortcut: "R",
        hint: "Choose a template, then click or drag it into the scene.",
      },
      {
        id: "select-layout",
        label: "Select",
        icon: MousePointer2,
        shortcut: "V",
        hint: "Select layout tiles and rooms to edit their properties.",
      },
      {
        id: "erase",
        label: "Erase",
        icon: Eraser,
        shortcut: "X",
        hint: "Preview an erase stroke, then release to apply it safely.",
      },
    ],
  },
  {
    id: "terrain",
    label: "Terrain",
    icon: Mountain,
    tools: [
      {
        id: "floor-biome",
        label: "Floor biome",
        icon: Paintbrush,
        shortcut: "T",
        hint: "Change only existing floor materials and their biome tint.",
      },
      {
        id: "wall-biome",
        label: "Wall biome",
        icon: BrickWall,
        shortcut: "Y",
        hint: "Change only wall faces without altering the floor material.",
      },
      {
        id: "water",
        label: "Water",
        icon: Waves,
        shortcut: "W",
        hint: "Preview a connected water surface, then release to apply it.",
      },
      {
        id: "lava",
        label: "Lava",
        icon: Flame,
        shortcut: "L",
        hint: "Preview emissive lava, then release to apply the stroke.",
      },
      {
        id: "elevation",
        label: "Elevation",
        icon: Mountain,
        shortcut: "G",
        hint: "Preview the affected area, then release to grade its height.",
      },
      {
        id: "select-terrain",
        label: "Select",
        icon: MousePointer2,
        shortcut: "V",
        hint: "Select existing terrain to edit its material and elevation.",
      },
    ],
  },
  {
    id: "structure",
    label: "Structure",
    icon: BrickWall,
    tools: [
      {
        id: "door",
        label: "Door",
        icon: DoorOpen,
        shortcut: "D",
        hint: "Preview a configured doorway, then release to place it.",
      },
      {
        id: "connector",
        label: "Level connector",
        icon: Link2,
        shortcut: "K",
        hint: "Place a paired stair, ladder, hole, arch, or portal.",
      },
      {
        id: "dungeon-entrance",
        label: "Dungeon entrance",
        icon: DoorOpen,
        shortcut: "N",
        hint: "Place a fortified entrance structure on a walkable tile.",
      },
      {
        id: "dungeon-exit",
        label: "Dungeon exit",
        icon: MapPin,
        shortcut: "O",
        hint: "Place a visible exit structure on a walkable tile.",
      },
      {
        id: "select-structure",
        label: "Select",
        icon: MousePointer2,
        shortcut: "V",
        hint: "Drag an existing door, connector, entrance, or exit to move it.",
      },
      {
        id: "erase-structures",
        label: "Erase structures",
        icon: Eraser,
        shortcut: "J",
        hint: "Remove doors and linked connectors without deleting their tiles.",
      },
    ],
  },
  {
    id: "features",
    label: "Features",
    icon: Shapes,
    tools: [
      {
        id: "feature",
        label: "Feature",
        icon: Sparkles,
        shortcut: "P",
        hint: "Preview a grid-snapped prop, then release to place its full footprint.",
      },
      {
        id: "select-feature",
        label: "Select",
        icon: MousePointer2,
        shortcut: "V",
        hint: "Drag an existing feature or light to move it, or click to edit it.",
      },
      {
        id: "erase-features",
        label: "Erase features",
        icon: Eraser,
        shortcut: "Q",
        hint: "Remove props and decorations while preserving tile geometry.",
      },
      {
        id: "erase-lighting",
        label: "Erase lights",
        icon: Eraser,
        shortcut: "U",
        hint: "Remove local light fixtures without changing tiles or props.",
      },
    ],
  },
  {
    id: "lighting",
    label: "Lighting",
    icon: Lightbulb,
    tools: [
      {
        id: "lighting",
        label: "Global lighting",
        icon: Sun,
        shortcut: "I",
        hint: "Adjust scene-wide illumination, exposure, color, and haze.",
      },
    ],
  },
];

const STYLE_GROUPS = [
  { label: "Construction", values: ["Natural", "Man-made"] },
  { label: "Age", values: ["New", "Old", "Ancient"] },
  { label: "Condition", values: ["Pristine", "Dilapidated", "Flooded"] },
  { label: "Atmosphere", values: ["Haunted", "Volcanic", "Crystal-grown"] },
];

const CONNECTOR_OPTIONS: Array<{ id: ConnectorKind; label: string }> = [
  { id: "stairs-up", label: "Stairs up" },
  { id: "stairs-down", label: "Stairs down" },
  { id: "ladder", label: "Ladder" },
  { id: "hole", label: "Open hole" },
  { id: "portal", label: "Arcane portal" },
  { id: "arch", label: "Stone arch" },
];

const FEATURES = FEATURE_DEFINITIONS.filter(
  (feature) => feature.kind === "object",
);

const DUNGEON_STRUCTURES = [
  { id: "dungeon-entrance" as const, label: "Dungeon entrance" },
  { id: "dungeon-exit" as const, label: "Dungeon exit" },
];

const DUNGEON_STRUCTURE_IDS = new Set<FeatureId>(
  DUNGEON_STRUCTURES.map((structure) => structure.id),
);

const FEATURE_OBJECT_IDS = new Set<FeatureId>(
  FEATURES.map((feature) => feature.id as FeatureId),
);

// Retired review models stay valid for saved dungeons even though they no
// longer appear in placement palettes or the model browser.
const LEGACY_FEATURE_OBJECT_IDS = new Set<FeatureId>([
  ...FEATURE_OBJECT_IDS,
  ...EXPANSION_OBJECT_ASSETS.map((asset) => asset.id),
]);

const EDITABLE_FEATURE_IDS = new Set<FeatureId>([
  ...LEGACY_FEATURE_OBJECT_IDS,
  ...DUNGEON_STRUCTURE_IDS,
]);

const FEATURE_BY_KEY = Object.fromEntries(
  FEATURE_DEFINITIONS.map((feature) => [feature.key, feature]),
) as Record<string, (typeof FEATURE_DEFINITIONS)[number]>;

const CATEGORY_ICONS: Record<FeatureCategoryId, LucideIcon> = {
  furniture: Box,
  treasure: Gem,
  altars: Columns3,
  gore: CircleDot,
  crystals: Gem,
  lighting: Lightbulb,
  decoration: Shapes,
  traps: CircleDot,
  pillars: Columns3,
};

const LIGHTING_OPTIONS: Array<{
  id: LightFeature;
  label: string;
  icon: LucideIcon;
  color: string;
  intensity: number;
  radius: number;
  flicker: boolean;
  description: string;
}> = [
  { id: "torch", label: "Torch", icon: Flame, color: "#ff9a52", intensity: 2.8, radius: 5, flicker: true, description: "Warm standing flame" },
  { id: "wall-sconce", label: "Wall sconce", icon: Lightbulb, color: "#ffb06a", intensity: 2.4, radius: 4, flicker: true, description: "Wall-mounted torch" },
  { id: "campfire", label: "Campfire", icon: Flame, color: "#ff7548", intensity: 4.2, radius: 7, flicker: true, description: "Broad firelight" },
  { id: "brazier", label: "Brazier", icon: Flame, color: "#ff6a36", intensity: 3.6, radius: 6, flicker: true, description: "Raised ritual flame" },
  { id: "lantern", label: "Lantern", icon: Lightbulb, color: "#ffd79a", intensity: 2.1, radius: 4, flicker: false, description: "Steady warm lamp" },
  { id: "candelabra", label: "Candles", icon: Columns3, color: "#ffc978", intensity: 1.5, radius: 3, flicker: true, description: "Soft clustered candles" },
  { id: "magic-orb", label: "Arcane orb", icon: Sparkles, color: "#9f7cff", intensity: 3.2, radius: 6, flicker: false, description: "Violet magical glow" },
  { id: "crystal-lamp", label: "Crystal lamp", icon: Gem, color: "#4fe9f0", intensity: 2.8, radius: 5, flicker: false, description: "Cool crystalline light" },
  ...EXPANSION_LIGHT_ASSETS.filter((asset) =>
    modelIsVisibleAfterReview(asset.id),
  ).map((asset) => ({
    id: asset.id,
    label: asset.label,
    icon:
      asset.archetype === "chandelier" || asset.archetype === "candle-row"
        ? Columns3
        : ["fireplace", "hearth", "embers"].includes(asset.archetype)
          ? Flame
          : ["rune", "glyph", "wisp", "beam", "coil"].includes(asset.archetype)
            ? Sparkles
            : asset.archetype === "flower" || asset.archetype === "fungus"
              ? Gem
              : Lightbulb,
    color: asset.color,
    intensity: asset.intensity,
    radius: asset.radius,
    flicker: asset.flicker,
    description: asset.description,
  })),
];

const LEGACY_LIGHT_FIXTURE_IDS = new Set<LightFeature>([
  ...LIGHTING_OPTIONS.map((option) => option.id),
  ...EXPANSION_LIGHT_ASSETS.map((asset) => asset.id),
]);

const BIOME_BY_ID = Object.fromEntries(
  BIOMES.map((biome) => [biome.id, biome]),
) as Record<BiomeId, (typeof BIOMES)[number]>;

const TOOL_BY_ID = Object.fromEntries(
  TOOL_GROUPS.flatMap((group) => group.tools.map((tool) => [tool.id, tool])),
) as Record<ViewportTool, (typeof TOOL_GROUPS)[number]["tools"][number]>;

function isSelectionTool(tool: ViewportTool) {
  return tool === "select" || tool.startsWith("select-");
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function freshSeed() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const group = () =>
    Array.from(
      { length: 4 },
      () => alphabet[Math.floor(Math.random() * alphabet.length)],
    ).join("");
  return group() + "-" + group() + "-" + group();
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function reciprocalConnector(kind: ConnectorKind): ConnectorKind {
  if (kind === "stairs-up") return "stairs-down";
  if (kind === "stairs-down") return "stairs-up";
  return kind;
}

function reconcileFloor(floor: DungeonFloor): DungeonFloor {
  const liveRoomIds = new Set(
    floor.tiles.flatMap((tile) => (tile.roomId ? [tile.roomId] : [])),
  );
  return {
    ...floor,
    rooms: floor.rooms.filter((room) => liveRoomIds.has(room.id)),
    connectors: floor.connectors.filter((connector) => {
      const tile = floor.tiles[tileIndex(connector.x, connector.y, floor.width)];
      return tile?.feature === connector.kind;
    }),
  };
}

function clearProjectIndices(
  project: ProjectState,
  sourceFloorIndex: number,
  indices: readonly number[],
  sourcePatch: Partial<Tile> = {
    kind: "void",
    elevation: 0,
    feature: undefined,
    featureConfig: undefined,
    lightFixture: undefined,
    lightFeatureConfig: undefined,
    featureAnchor: undefined,
    lightAnchor: undefined,
    light: undefined,
    liquid: undefined,
    door: undefined,
    roomId: undefined,
  },
): ProjectState {
  const source = project.floors[sourceFloorIndex];
  const selected = new Set(indices);
  const clearFeatures = Object.prototype.hasOwnProperty.call(sourcePatch, "feature");
  const clearLights = Object.prototype.hasOwnProperty.call(sourcePatch, "lightFixture");
  const featureAnchors = new Set<number>();
  const lightAnchors = new Set<number>();
  for (const index of selected) {
    const tile = source.tiles[index];
    if (clearFeatures && tile?.featureAnchor !== undefined) {
      featureAnchors.add(tile.featureAnchor);
    }
    if (clearLights && tile?.lightAnchor !== undefined) {
      lightAnchors.add(tile.lightAnchor);
    }
  }
  source.tiles.forEach((tile, index) => {
    if (
      (clearFeatures && tile.featureAnchor !== undefined && featureAnchors.has(tile.featureAnchor)) ||
      (clearLights && tile.lightAnchor !== undefined && lightAnchors.has(tile.lightAnchor))
    ) {
      selected.add(index);
    }
  });
  const selectedIndices = [...selected];
  const normalizedPatch: Partial<Tile> = {
    ...sourcePatch,
    ...(clearFeatures ? { featureAnchor: undefined } : {}),
    ...(clearLights ? { lightAnchor: undefined } : {}),
  };
  const removedLinks = source.connectors.filter((connector) =>
    selected.has(tileIndex(connector.x, connector.y, source.width)),
  );
  const floors = project.floors.map((floor, indexOfFloor) => {
    if (indexOfFloor === sourceFloorIndex) {
      return reconcileFloor({
        ...paintTiles(floor, selectedIndices, normalizedPatch),
        connectors: floor.connectors.filter(
          (connector) =>
            !selected.has(tileIndex(connector.x, connector.y, floor.width)),
        ),
      });
    }

    const reciprocalLinks = floor.connectors.filter((connector) =>
      removedLinks.some(
        (removed) =>
          removed.targetFloorId === floor.id &&
          connector.targetFloorId === source.id &&
          connector.x === removed.x &&
          connector.y === removed.y,
      ),
    );
    if (!reciprocalLinks.length) return reconcileFloor(floor);
    const reciprocalIndices = reciprocalLinks.map((connector) =>
      tileIndex(connector.x, connector.y, floor.width),
    );
    return reconcileFloor({
      ...clearFeatureFootprints(floor, reciprocalIndices, "feature"),
      connectors: floor.connectors.filter(
        (connector) => !reciprocalLinks.some((removed) => removed.id === connector.id),
      ),
    });
  });
  return { ...project, floors };
}

function validateProjectFile(value: unknown): value is {
  schemaVersion: number;
  options: DungeonOptions;
  floors: DungeonFloor[];
  lighting?: GlobalLightingState;
} {
  const isRecord = (entry: unknown): entry is Record<string, unknown> =>
    Boolean(entry) && typeof entry === "object" && !Array.isArray(entry);
  if (!isRecord(value) || value.schemaVersion !== 2 || !isRecord(value.options)) {
    return false;
  }
  if (!Array.isArray(value.floors) || value.floors.length < 1 || value.floors.length > 8) {
    return false;
  }

  const validKinds = new Set(["void", "floor", "water", "lava"]);
  const validBiomes = new Set(BIOMES.map((biome) => biome.id));
  const validSurfaceStyles = new Set(SURFACE_STYLES.map((style) => style.id));
  const validFeatures = new Set([
    "door",
    ...CONNECTOR_OPTIONS.map((option) => option.id),
    ...DUNGEON_STRUCTURE_IDS,
    ...LEGACY_FEATURE_OBJECT_IDS,
  ]);
  const validConnectors = new Set(CONNECTOR_OPTIONS.map((option) => option.id));
  const validLightFixtures = LEGACY_LIGHT_FIXTURE_IDS;
  const validOrientations = new Set(["auto", "north", "east", "south", "west"]);
  const validEdgeStyles = new Set(["organic", "tile"]);
  const validDoorStyles = new Set(["wood", "iron", "stone"]);
  const validDoorStates = new Set(["closed", "open", "locked"]);
  const validDoorOrientations = new Set(["auto", "north-south", "east-west"]);
  const options = value.options;
  const numericOption = (name: string, minimum: number, maximum: number) =>
    typeof options[name] === "number" &&
    Number.isFinite(options[name]) &&
    (options[name] as number) >= minimum &&
    (options[name] as number) <= maximum;
  if (
    (options.projectName !== undefined &&
      (typeof options.projectName !== "string" || options.projectName.length > 80)) ||
    typeof options.seed !== "string" ||
    options.seed.length < 1 ||
    options.seed.length > 80 ||
    !numericOption("width", MIN_CANVAS_SIZE, MAX_CANVAS_SIZE) ||
    !numericOption("height", MIN_CANVAS_SIZE, MAX_CANVAS_SIZE) ||
    !numericOption("roomCount", 1, 40) ||
    !numericOption("levels", 1, 8) ||
    options.levels !== value.floors.length ||
    !validBiomes.has(options.primaryBiome as BiomeId) ||
    !Array.isArray(options.styles) ||
    options.styles.length > 12 ||
    !options.styles.every((style) => typeof style === "string" && style.length <= 40) ||
    !numericOption("waterCoverage", 0, 45) ||
    !numericOption("naturalness", 0, 100) ||
    (options.heightVariance !== undefined &&
      !numericOption("heightVariance", 0, 100))
  ) {
    return false;
  }
  if (value.lighting !== undefined) {
    if (!isRecord(value.lighting)) return false;
    const lighting = value.lighting;
    const bounded = (name: string, minimum: number, maximum: number) =>
      typeof lighting[name] === "number" &&
      Number.isFinite(lighting[name]) &&
      (lighting[name] as number) >= minimum &&
      (lighting[name] as number) <= maximum;
    if (
      !bounded("ambientIntensity", 0.4, 8) ||
      !bounded("hemisphereIntensity", 0.4, 10) ||
      !bounded("keyIntensity", 0.4, 12) ||
      !bounded("exposure", 0.6, 3.2) ||
      (lighting.fogDensity !== undefined && !bounded("fogDensity", 0, 0.02)) ||
      !["skyColor", "groundColor", "keyColor"].every(
        (name) => typeof lighting[name] === "string" && (lighting[name] as string).length <= 32,
      )
    ) {
      return false;
    }
  }

  if (!value.floors.every(isRecord)) return false;
  const floors = value.floors as unknown as DungeonFloor[];
  const ids = new Set(floors.map((floor) => floor.id));
  if (
    ids.size !== floors.length ||
    floors.some((floor) => typeof floor.id !== "string" || !floor.id || typeof floor.name !== "string")
  ) {
    return false;
  }

  const floorsValid = floors.every((floor, floorPosition) => {
    if (
      !Number.isInteger(floor.index) ||
      floor.index !== floorPosition ||
      !Number.isInteger(floor.width) ||
      !Number.isInteger(floor.height) ||
      floor.width < MIN_CANVAS_SIZE ||
      floor.height < MIN_CANVAS_SIZE ||
      floor.width > MAX_CANVAS_SIZE ||
      floor.height > MAX_CANVAS_SIZE ||
      !Array.isArray(floor.tiles) ||
      floor.tiles.length !== floor.width * floor.height ||
      !Array.isArray(floor.rooms) ||
      floor.rooms.length > 512 ||
      !Array.isArray(floor.connectors)
    ) {
      return false;
    }
    const roomIds = new Set(floor.rooms.map((room) => room.id));
    const roomsValid =
      roomIds.size === floor.rooms.length &&
      floor.rooms.every(
        (room) =>
          typeof room.id === "string" &&
          Boolean(room.id) &&
          typeof room.name === "string" &&
          Number.isInteger(room.x) &&
          Number.isInteger(room.y) &&
          Number.isInteger(room.width) &&
          Number.isInteger(room.height) &&
          room.width > 0 &&
          room.height > 0 &&
          room.x >= 0 &&
          room.y >= 0 &&
          room.x + room.width <= floor.width &&
          room.y + room.height <= floor.height &&
          validBiomes.has(room.biome),
      );
    const liquidStyles = new Set<string>();
    const tilesValid = floor.tiles.every((tile) => {
      if (!isRecord(tile)) return false;
      const hasFixture = tile.lightFixture !== undefined;
      const lightValid = !hasFixture
        ? tile.light === undefined
        : validLightFixtures.has(tile.lightFixture as LightFeature) &&
          isRecord(tile.light) &&
          typeof tile.light.color === "string" &&
          tile.light.color.length <= 32 &&
          typeof tile.light.intensity === "number" &&
          Number.isFinite(tile.light.intensity) &&
          tile.light.intensity >= 0.1 &&
          tile.light.intensity <= 10 &&
          typeof tile.light.radius === "number" &&
          Number.isFinite(tile.light.radius) &&
          tile.light.radius >= 1 &&
          tile.light.radius <= 20 &&
          typeof tile.light.flicker === "boolean" &&
          typeof tile.light.castsShadows === "boolean" &&
          validOrientations.has(tile.light.orientation as string);
      const liquidValid =
        tile.liquid === undefined ||
        (isRecord(tile.liquid) &&
          typeof tile.liquid.color === "string" &&
          tile.liquid.color.length <= 32 &&
          typeof tile.liquid.opacity === "number" &&
          Number.isFinite(tile.liquid.opacity) &&
          tile.liquid.opacity >= 0.1 &&
          tile.liquid.opacity <= 1 &&
          typeof tile.liquid.roughness === "number" &&
          Number.isFinite(tile.liquid.roughness) &&
          tile.liquid.roughness >= 0 &&
          tile.liquid.roughness <= 1 &&
          validEdgeStyles.has(tile.liquid.edgeStyle as string));
      const doorValid =
        tile.door === undefined ||
        (tile.feature === "door" &&
          isRecord(tile.door) &&
          validDoorStyles.has(tile.door.style as string) &&
          validDoorStates.has(tile.door.state as string) &&
          validDoorOrientations.has(tile.door.orientation as string));
      const validAppearance = (appearance: unknown) =>
        appearance === undefined ||
        (isRecord(appearance) &&
          validBiomes.has(appearance.biome as BiomeId) &&
          typeof appearance.hue === "number" &&
          appearance.hue >= -180 &&
          appearance.hue <= 180 &&
          typeof appearance.saturation === "number" &&
          appearance.saturation >= 0 &&
          appearance.saturation <= 200 &&
          (appearance.rotation === undefined ||
            (typeof appearance.rotation === "number" &&
              Number.isFinite(appearance.rotation) &&
              appearance.rotation >= 0 &&
              appearance.rotation < 360)) &&
          typeof appearance.variation === "number" &&
          appearance.variation >= 0 &&
          appearance.variation <= 100 &&
          Number.isInteger(appearance.variant) &&
          (appearance.modelSource === undefined ||
            appearance.modelSource === "external" ||
            appearance.modelSource === "procedural"));
      const featureConfigValid =
        validAppearance(tile.featureConfig) &&
        validAppearance(tile.lightFeatureConfig);
      const featureAnchorValid =
        tile.featureAnchor === undefined ||
        (Number.isInteger(tile.featureAnchor) &&
          (tile.featureAnchor as number) >= 0 &&
          (tile.featureAnchor as number) < floor.tiles.length);
      const lightAnchorValid =
        tile.lightAnchor === undefined ||
        (Number.isInteger(tile.lightAnchor) &&
          (tile.lightAnchor as number) >= 0 &&
          (tile.lightAnchor as number) < floor.tiles.length);
      if (liquidValid && isRecord(tile.liquid)) {
        liquidStyles.add(
          [
            tile.liquid.color,
            tile.liquid.opacity,
            tile.liquid.roughness,
            tile.liquid.edgeStyle,
          ].join(":"),
        );
      }
      return (
        validKinds.has(tile.kind as string) &&
        validBiomes.has(tile.biome as BiomeId) &&
        (tile.wallBiome === undefined || validBiomes.has(tile.wallBiome as BiomeId)) &&
        (tile.floorStyle === undefined || validSurfaceStyles.has(tile.floorStyle as SurfaceStyleId)) &&
        (tile.wallStyle === undefined || validSurfaceStyles.has(tile.wallStyle as SurfaceStyleId)) &&
        typeof tile.elevation === "number" &&
        Number.isFinite(tile.elevation) &&
        tile.elevation >= -3 &&
        tile.elevation <= 6 &&
        typeof tile.connected === "boolean" &&
        (tile.feature === undefined || validFeatures.has(tile.feature as string)) &&
        (tile.roomId === undefined ||
          (typeof tile.roomId === "string" && roomIds.has(tile.roomId))) &&
        lightValid &&
        liquidValid &&
        doorValid &&
        featureConfigValid &&
        featureAnchorValid &&
        lightAnchorValid
      );
    });
    const connectorsValid = floor.connectors.every(
      (connector) =>
        isRecord(connector) &&
        typeof connector.id === "string" &&
        validConnectors.has(connector.kind as ConnectorKind) &&
        Number.isInteger(connector.x) &&
        Number.isInteger(connector.y) &&
        connector.x >= 0 &&
        connector.y >= 0 &&
        connector.x < floor.width &&
        connector.y < floor.height &&
        (!connector.targetFloorId || ids.has(connector.targetFloorId)),
    );
    return roomsValid && tilesValid && connectorsValid && liquidStyles.size <= 64;
  });
  if (!floorsValid) return false;

  return floors.every((floor) =>
    floor.connectors.every((connector) => {
      if (!connector.targetFloorId) return true;
      const target = floors.find((candidate) => candidate.id === connector.targetFloorId);
      return Boolean(target && connector.x < target.width && connector.y < target.height);
    }),
  );
}

function normalizeWalkableFloorConnections(
  floors: readonly DungeonFloor[],
): DungeonFloor[] {
  return floors.map((floor) => ({
    ...floor,
    tiles: floor.tiles.map((tile) =>
      tile.kind === "floor" && !tile.connected
        ? { ...tile, connected: true }
        : tile,
    ),
  }));
}

function makeTopDownSvg(floor: DungeonFloor) {
  const size = 24;
  const rectangles = floor.tiles
    .map((tile, index) => {
      if (tile.kind === "void") return "";
      const x = (index % floor.width) * size;
      const y = Math.floor(index / floor.width) * size;
      const fill =
        tile.kind === "water"
          ? tile.liquid?.color || "#1699aa"
          : tile.kind === "lava"
            ? tile.liquid?.color || "#e6532d"
            : BIOME_BY_ID[tile.biome].color;
      return (
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        size +
        '" height="' +
        size +
        '" fill="' +
        fill +
        '" stroke="#11181c" stroke-width="1"/>'
      );
    })
    .join("");
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    floor.width * size +
    " " +
    floor.height * size +
    '" role="img" aria-label="' +
    floor.name +
    '">' +
    '<rect width="100%" height="100%" fill="#071014"/>' +
    rectangles +
    "</svg>"
  );
}

function makeObj(floor: DungeonFloor) {
  const lines = ["# MYTHGRID 3D dungeon export", "o " + floor.id];
  let vertexOffset = 1;
  const addQuad = (
    name: string,
    a: number[],
    b: number[],
    c: number[],
    d: number[],
  ) => {
    lines.push("g " + name);
    for (const point of [a, b, c, d]) {
      lines.push("v " + point.join(" "));
    }
    lines.push(
      "f " +
        vertexOffset +
        " " +
        (vertexOffset + 1) +
        " " +
        (vertexOffset + 2) +
        " " +
        (vertexOffset + 3),
    );
    vertexOffset += 4;
  };
  floor.tiles.forEach((tile, index) => {
    if (tile.kind === "void") return;
    const x = index % floor.width;
    const z = Math.floor(index / floor.width);
    const y = tile.elevation * 0.32;
    addQuad(
      "floor-" + index,
      [x, y, z],
      [x, y, z + 1],
      [x + 1, y, z + 1],
      [x + 1, y, z],
    );
    const sides = [
      { dx: 0, dz: -1, a: [x, z], b: [x + 1, z] },
      { dx: 1, dz: 0, a: [x + 1, z], b: [x + 1, z + 1] },
      { dx: 0, dz: 1, a: [x + 1, z + 1], b: [x, z + 1] },
      { dx: -1, dz: 0, a: [x, z + 1], b: [x, z] },
    ];
    for (const side of sides) {
      const nx = x + side.dx;
      const nz = z + side.dz;
      const neighbor =
        nx < 0 || nz < 0 || nx >= floor.width || nz >= floor.height
          ? undefined
          : floor.tiles[tileIndex(nx, nz, floor.width)];
      if (neighbor && neighbor.kind !== "void") continue;
      addQuad(
        "wall-" + index + "-" + side.dx + "-" + side.dz,
        [side.a[0], y, side.a[1]],
        [side.b[0], y, side.b[1]],
        [side.b[0], y + 1.4, side.b[1]],
        [side.a[0], y + 1.4, side.a[1]],
      );
    }
  });
  return lines.join("\n");
}

export default function Home() {
  const [project, setProject] = useState<ProjectState>(INITIAL_PROJECT);
  const projectRef = useRef<ProjectState>(INITIAL_PROJECT);
  const [floorIndex, setFloorIndex] = useState(0);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [hovered, setHovered] = useState<HoveredTile | null>(null);
  const [activeGroup, setActiveGroup] = useState<ToolGroupId>("navigate");
  const [tool, setTool] = useState<ViewportTool>("select");
  const [viewMode, setViewMode] = useState<DungeonViewMode>("iso");
  const [wallVisibility, setWallVisibility] =
    useState<WallVisibility>("auto");
  const [showGrid, setShowGrid] = useState(true);
  const [brushRadius, setBrushRadius] = useState(1);
  const [selectionMode, setSelectionMode] =
    useState<SelectionMode>("rectangle");
  const [selectionScope, setSelectionScope] =
    useState<SelectionScope>("selection");
  const [paintBiome, setPaintBiome] = useState<BiomeId>("crystal");
  const [paintWallBiome, setPaintWallBiome] = useState<BiomeId>("stone");
  const [paintFloorStyle, setPaintFloorStyle] =
    useState<SurfaceStyleId>("floor-dark-oak-parquet");
  const [paintWallStyle, setPaintWallStyle] =
    useState<SurfaceStyleId>("wall-red-clay-brickwork");
  const [materialRandomness, setMaterialRandomness] = useState(28);
  const [paintElevation, setPaintElevation] = useState(1);
  const [overrideFloorElevation, setOverrideFloorElevation] = useState(false);
  const [elevationStep, setElevationStep] = useState(1);
  const [elevationMode, setElevationMode] =
    useState<ElevationMode>("absolute");
  const [connectedTextures, setConnectedTextures] = useState(true);
  const [tileKind, setTileKind] = useState<TileKind>("floor");
  const [connectorKind, setConnectorKind] =
    useState<ConnectorKind>("stairs-down");
  const [connectorTarget, setConnectorTarget] = useState(1);
  const [featureSelectionKey, setFeatureSelectionKey] =
    useState("object:amethyst-fan");
  const [featureCategory, setFeatureCategory] =
    useState<FeatureCategoryId>("crystals");
  const [featureBiome, setFeatureBiome] = useState<BiomeId>("crystal");
  const [featureHue, setFeatureHue] = useState(0);
  const [featureSaturation, setFeatureSaturation] = useState(100);
  const [featureRotation, setFeatureRotation] = useState(0);
  const [featureVariation, setFeatureVariation] = useState(55);
  const [doorStyle, setDoorStyle] =
    useState<TileDoorConfig["style"]>("wood");
  const [doorState, setDoorState] =
    useState<TileDoorConfig["state"]>("closed");
  const [doorOrientation, setDoorOrientation] =
    useState<TileDoorConfig["orientation"]>("auto");
  const [lightType, setLightType] = useState<LightFeature>("torch");
  const [lightingPanel, setLightingPanel] =
    useState<"fixtures" | "global">("global");
  const [lightColor, setLightColor] = useState("#ff9a52");
  const [lightIntensity, setLightIntensity] = useState(2.8);
  const [lightRadius, setLightRadius] = useState(5);
  const [lightFlicker, setLightFlicker] = useState(true);
  const [lightCastsShadows, setLightCastsShadows] = useState(false);
  const [lightOrientation, setLightOrientation] =
    useState<"auto" | "north" | "east" | "south" | "west">("auto");
  const [waterColor, setWaterColor] = useState("#36bdd8");
  const [waterOpacity, setWaterOpacity] = useState(0.78);
  const [waterRoughness, setWaterRoughness] = useState(0.18);
  const [waterEdgeStyle, setWaterEdgeStyle] =
    useState<"organic" | "tile">("organic");
  const [lavaColor, setLavaColor] = useState("#ff642e");
  const [lavaOpacity, setLavaOpacity] = useState(1);
  const [lavaRoughness, setLavaRoughness] = useState(0.48);
  const [lavaEdgeStyle, setLavaEdgeStyle] =
    useState<"organic" | "tile">("organic");
  const [activeTemplate, setActiveTemplate] = useState("chamber");
  const [roomRotation, setRoomRotation] = useState(0);
  const [roomMode, setRoomMode] = useState<"merge" | "replace">("merge");
  const [inspectorMode, setInspectorMode] =
    useState<InspectorMode>("context");
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [setupStep, setSetupStep] = useState(0);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [unsavedWarningOpen, setUnsavedWarningOpen] = useState(false);
  const [generatorMode, setGeneratorMode] = useState<NewDungeonMode | null>(null);
  const [selectedDungeonTemplate, setSelectedDungeonTemplate] = useState<string>(
    DUNGEON_TEMPLATES[0].id,
  );
  const [generatorDraft, setGeneratorDraft] = useState<DungeonOptions>(() => ({
    ...DEFAULT_OPTIONS,
    styles: [...DEFAULT_OPTIONS.styles],
  }));
  const [infoCardCollapsed, setInfoCardCollapsed] = useState(false);
  const [infoTileIndex, setInfoTileIndex] = useState<number | null>(null);
  const [levelMenuOpen, setLevelMenuOpen] = useState(false);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [cameraCommand, setCameraCommand] = useState<{
    id: number;
    type: "zoom-in" | "zoom-out" | "fit" | "reset-orbit";
  }>({ id: 0, type: "fit" });
  const [status, setStatus] = useState("Ready");
  const [dirty, setDirty] = useState(false);
  const [historyUi, setHistoryUi] = useState({
    canUndo: false,
    canRedo: false,
    undoLabel: "edit",
  });
  const historyRef = useRef<{ past: HistoryEntry[]; future: HistoryEntry[] }>({
    past: [],
    future: [],
  });
  const transactionRef = useRef({ key: "", time: 0 });
  const renderCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileButtonRef = useRef<HTMLButtonElement>(null);
  const fileMenuRef = useRef<HTMLDivElement>(null);
  const contextRef = useRef<HTMLDivElement>(null);

  const syncHistoryUi = useCallback(() => {
    setHistoryUi({
      canUndo: historyRef.current.past.length > 0,
      canRedo: historyRef.current.future.length > 0,
      undoLabel: historyRef.current.past.at(-1)?.label || "edit",
    });
  }, []);

  const options = project.options;
  const globalLighting = project.lighting;
  const floors = project.floors;
  const safeFloorIndex = Math.min(floorIndex, floors.length - 1);
  const currentFloor = floors[safeFloorIndex];
  const activeGroupDefinition =
    TOOL_GROUPS.find((group) => group.id === activeGroup) || TOOL_GROUPS[0];
  const activeTool = TOOL_BY_ID[tool];
  const selectedFeatureDefinition =
    FEATURE_BY_KEY[featureSelectionKey] ?? FEATURE_DEFINITIONS[0];
  const categoryFeatureDefinitions = FEATURE_DEFINITIONS.filter(
    (feature) => feature.category === featureCategory,
  );
  const visibleFeatureDefinitions = categoryFeatureDefinitions;
  const applicableSurfaceStyles = SURFACE_STYLES.filter((style) =>
    tool === "wall-biome" ? style.layer !== "floor" : style.layer !== "wall",
  );
  const visibleSurfaceStyles = applicableSurfaceStyles;
  const selectedIndices = useMemo(() => Array.from(selected), [selected]);
  const selectedTiles = useMemo(
    () =>
      selectedIndices
        .map((index) => currentFloor.tiles[index])
        .filter((tile): tile is Tile => Boolean(tile)),
    [currentFloor.tiles, selectedIndices],
  );
  const selectedRoom = useMemo(() => {
    const roomId = selectedTiles[0]?.roomId;
    if (!roomId || selectedTiles.some((tile) => tile.roomId !== roomId)) {
      return undefined;
    }
    return currentFloor.rooms.find((room) => room.id === roomId);
  }, [currentFloor.rooms, selectedTiles]);
  const selectedConnector = useMemo(() => {
    for (const index of selectedIndices) {
      const x = index % currentFloor.width;
      const y = Math.floor(index / currentFloor.width);
      const connector = currentFloor.connectors.find(
        (entry) => entry.x === x && entry.y === y,
      );
      if (connector) return connector;
    }
    return undefined;
  }, [currentFloor.connectors, currentFloor.width, selectedIndices]);
  const activeRoomTemplate = useMemo(() => {
    const template =
      ROOM_TEMPLATES.find((entry) => entry.id === activeTemplate) ||
      ROOM_TEMPLATES[0];
    if (roomRotation % 180 === 0) return template;
    return { ...template, width: template.height, height: template.width };
  }, [activeTemplate, roomRotation]);
  const effectiveConnectorTarget =
    connectorTarget !== safeFloorIndex &&
    connectorTarget >= 0 &&
    connectorTarget < floors.length
      ? connectorTarget
      : floors.findIndex((_, index) => index !== safeFloorIndex);
  const updateSelection = useCallback(
    (next: Set<number>, floor: DungeonFloor = currentFloor) => {
      setSelected(next);
      const firstIndex = next.values().next().value as number | undefined;
      const first = firstIndex === undefined ? undefined : floor.tiles[firstIndex];
      if (!first) return;
      setTileKind(first.kind);
      setPaintBiome(first.biome);
      setPaintWallBiome(first.wallBiome ?? first.biome);
      setPaintFloorStyle(
        first.floorStyle ?? BIOME_STYLE_POOLS[first.biome][0],
      );
      setPaintWallStyle(
        first.wallStyle ??
          BIOME_STYLE_POOLS[first.wallBiome ?? first.biome][0],
      );
      setPaintElevation(first.elevation);
      setConnectedTextures(
        first.kind === "water" || first.kind === "lava"
          ? first.connected
          : true,
      );
      if (first.kind === "water" && first.liquid) {
        setWaterColor(first.liquid.color);
        setWaterOpacity(first.liquid.opacity);
        setWaterRoughness(first.liquid.roughness);
        setWaterEdgeStyle(first.liquid.edgeStyle);
      } else if (first.kind === "water") {
        setWaterColor("#36bdd8");
        setWaterOpacity(0.78);
        setWaterRoughness(0.18);
        setWaterEdgeStyle("organic");
      } else if (first.kind === "lava" && first.liquid) {
        setLavaColor(first.liquid.color);
        setLavaOpacity(first.liquid.opacity);
        setLavaRoughness(first.liquid.roughness);
        setLavaEdgeStyle(first.liquid.edgeStyle);
      } else if (first.kind === "lava") {
        setLavaColor("#ff642e");
        setLavaOpacity(1);
        setLavaRoughness(0.48);
        setLavaEdgeStyle("organic");
      }
      if (first.lightFixture && first.light) {
        if (LIGHTING_OPTIONS.some((option) => option.id === first.lightFixture)) {
          setLightType(first.lightFixture);
        }
        setLightColor(first.light.color);
        setLightIntensity(first.light.intensity);
        setLightRadius(first.light.radius);
        setLightFlicker(first.light.flicker);
        setLightCastsShadows(first.light.castsShadows);
        setLightOrientation(first.light.orientation);
      }
      const placedDefinition = first.feature
        ? FEATURE_DEFINITIONS.find(
            (feature) =>
              feature.kind === "object" && feature.id === first.feature,
          )
        : first.lightFixture
          ? FEATURE_DEFINITIONS.find(
              (feature) =>
                feature.kind === "light" && feature.id === first.lightFixture,
            )
          : undefined;
      if (placedDefinition) {
        setFeatureSelectionKey(placedDefinition.key);
        setFeatureCategory(placedDefinition.category);
      }
      const placedAppearance = first.lightFixture
        ? first.lightFeatureConfig
        : first.featureConfig;
      if (placedAppearance) {
        setFeatureBiome(placedAppearance.biome);
        setFeatureHue(placedAppearance.hue);
        setFeatureSaturation(placedAppearance.saturation);
        setFeatureRotation(placedAppearance.rotation ?? 0);
        setFeatureVariation(placedAppearance.variation);
      } else if (placedDefinition) {
        setFeatureBiome(first.biome);
        setFeatureHue(0);
        setFeatureSaturation(100);
        setFeatureRotation(0);
        setFeatureVariation(45);
      }
      if (first.feature === "door" && first.door) {
        setDoorStyle(first.door.style);
        setDoorState(first.door.state);
        setDoorOrientation(first.door.orientation);
      }
    },
    [currentFloor],
  );

  useEffect(() => {
    transactionRef.current = { key: "", time: 0 };
  }, [safeFloorIndex]);

  const announce = useCallback((message: string) => {
    setStatus(message);
  }, []);

  const selectForActiveTool = useCallback(
    (next: Set<number>) => {
      let filtered = next;
      if (tool === "select-feature") {
        filtered = new Set<number>();
        for (const index of next) {
          const tile = currentFloor.tiles[index];
          const featureAnchor = tile?.featureAnchor ?? index;
          const lightAnchor = tile?.lightAnchor ?? index;
          const feature = currentFloor.tiles[featureAnchor]?.feature;
          if (feature && LEGACY_FEATURE_OBJECT_IDS.has(feature as FeatureId)) {
            filtered.add(featureAnchor);
          }
          if (currentFloor.tiles[lightAnchor]?.lightFixture) {
            filtered.add(lightAnchor);
          }
        }
      } else if (tool === "select-structure") {
        filtered = new Set<number>();
        for (const index of next) {
          const anchor = currentFloor.tiles[index]?.featureAnchor ?? index;
          const feature = currentFloor.tiles[anchor]?.feature;
          if (
            feature === "door" ||
            DUNGEON_STRUCTURE_IDS.has(feature as FeatureId) ||
            CONNECTOR_OPTIONS.some((option) => option.id === feature)
          ) {
            filtered.add(anchor);
          }
        }
      } else if (tool === "select-terrain") {
        filtered = new Set(
          [...next].filter((index) => currentFloor.tiles[index]?.kind !== "void"),
        );
      }
      updateSelection(filtered);
      if (next.size && !filtered.size && tool !== "select-layout") {
        announce(
          tool === "select-feature"
            ? "Select a placed feature or light"
            : tool === "select-structure"
              ? "Select a placed structure"
              : "Select existing terrain",
        );
      }
      return filtered;
    },
    [announce, currentFloor, tool, updateSelection],
  );

  const resolveMoveTarget = useCallback(
    (index: number): ViewportMoveTarget | null => {
      if (tool !== "select-feature" && tool !== "select-structure") return null;
      const touched = currentFloor.tiles[index];
      if (!touched) return null;
      const buildTarget = (
        anchorIndex: number,
        layer: "feature" | "light",
      ): ViewportMoveTarget | null => {
        const anchor = currentFloor.tiles[anchorIndex];
        if (!anchor) return null;
        const id = layer === "feature" ? anchor.feature : anchor.lightFixture;
        if (!id) return null;
        const appearance =
          layer === "feature" ? anchor.featureConfig : anchor.lightFeatureConfig;
        return {
          anchorIndex,
          layer,
          id: String(id),
          kind: layer,
          rotation: appearance?.rotation ?? 0,
          appearance: appearance
            ? { ...appearance }
            : {
                biome: anchor.biome,
                hue: 0,
                saturation: 100,
                rotation: 0,
                variation: 20,
                variant: placementVariant(String(id), anchorIndex),
              },
        };
      };
      if (tool === "select-feature") {
        const featureAnchor = touched.featureAnchor ?? index;
        const feature = currentFloor.tiles[featureAnchor]?.feature;
        if (feature && LEGACY_FEATURE_OBJECT_IDS.has(feature as FeatureId)) {
          return buildTarget(featureAnchor, "feature");
        }
        const lightAnchor = touched.lightAnchor ?? index;
        if (currentFloor.tiles[lightAnchor]?.lightFixture) {
          return buildTarget(lightAnchor, "light");
        }
        return null;
      }
      const anchorIndex = touched.featureAnchor ?? index;
      const feature = currentFloor.tiles[anchorIndex]?.feature;
      if (
        feature === "door" ||
        DUNGEON_STRUCTURE_IDS.has(feature as FeatureId) ||
        CONNECTOR_OPTIONS.some((option) => option.id === feature)
      ) {
        return buildTarget(anchorIndex, "feature");
      }
      return null;
    },
    [currentFloor, tool],
  );

  const commitProject = useCallback(
    (
      update: (current: ProjectState) => ProjectState,
      label: string,
      coalesceKey?: string,
    ) => {
      const current = projectRef.current;
      const now = Date.now();
      const last = transactionRef.current;
      const coalesced =
        Boolean(coalesceKey) &&
        last.key === coalesceKey &&
        now - last.time < 420;
      if (!coalesced) {
        historyRef.current.past.push({ state: current, label });
        if (historyRef.current.past.length > 100) {
          historyRef.current.past.shift();
        }
      }
      historyRef.current.future = [];
      transactionRef.current = { key: coalesceKey || "", time: now };
      const next = update(current);
      projectRef.current = next;
      setProject(next);
      setDirty(true);
      syncHistoryUi();
      announce(label);
    },
    [announce, syncHistoryUi],
  );

  const updateOptions = useCallback(
    (patch: Partial<DungeonOptions>) => {
      setGeneratorDraft((current) => ({ ...current, ...patch }));
    },
    [],
  );

  const updateGlobalLighting = useCallback(
    (patch: Partial<GlobalLightingState>, label = "Update scene lighting") => {
      commitProject(
        (current) => ({
          ...current,
          lighting: { ...current.lighting, ...patch },
        }),
        label,
        "scene-lighting",
      );
    },
    [commitProject],
  );

  const commitCurrentFloor = useCallback(
    (
      update: (floor: DungeonFloor) => DungeonFloor,
      label: string,
      coalesceKey?: string,
    ) => {
      commitProject(
        (current) => ({
          ...current,
          floors: current.floors.map((floor, index) =>
            index === safeFloorIndex ? update(floor) : floor,
          ),
        }),
        label,
        coalesceKey ? coalesceKey + ":floor:" + safeFloorIndex : undefined,
      );
    },
    [commitProject, safeFloorIndex],
  );

  const undo = useCallback(() => {
    const entry = historyRef.current.past.pop();
    if (!entry) {
      announce("Nothing to undo");
      return;
    }
    historyRef.current.future.push({ state: projectRef.current, label: entry.label });
    projectRef.current = entry.state;
    setProject(entry.state);
    transactionRef.current = { key: "", time: 0 };
    setFloorIndex((index) => Math.min(index, entry.state.floors.length - 1));
    setSelected(new Set());
    setDirty(true);
    syncHistoryUi();
    announce("Undid " + entry.label.toLowerCase());
  }, [announce, syncHistoryUi]);

  const redo = useCallback(() => {
    const entry = historyRef.current.future.pop();
    if (!entry) {
      announce("Nothing to redo");
      return;
    }
    historyRef.current.past.push({ state: projectRef.current, label: entry.label });
    projectRef.current = entry.state;
    setProject(entry.state);
    transactionRef.current = { key: "", time: 0 };
    setFloorIndex((index) => Math.min(index, entry.state.floors.length - 1));
    setSelected(new Set());
    setDirty(true);
    syncHistoryUi();
    announce("Redid " + entry.label.toLowerCase());
  }, [announce, syncHistoryUi]);

  const clearIndices = useCallback(
    (indices: number[], label = "Erase tiles") => {
      commitProject(
        (current) => clearProjectIndices(current, safeFloorIndex, indices),
        label,
        "erase",
      );
    },
    [commitProject, safeFloorIndex],
  );

  const placeConnector = useCallback(
    (
      index: number,
      placementKind: ConnectorKind,
      placementRotation: number,
      modelSource?: TileFeatureConfig["modelSource"],
    ) => {
      if (floors.length < 2) {
        setInspectorMode("levels");
        setInspectorOpen(true);
        announce("Add a linked level before placing a connector");
        return;
      }
      const sourceFloor = floors[safeFloorIndex];
      const x = index % sourceFloor.width;
      const y = Math.floor(index / sourceFloor.width);
      let targetIndex = effectiveConnectorTarget;
      if (
        targetIndex === safeFloorIndex ||
        targetIndex < 0 ||
        targetIndex >= floors.length
      ) {
        targetIndex =
          safeFloorIndex + 1 < floors.length
            ? safeFloorIndex + 1
            : safeFloorIndex - 1;
      }
      const targetFloor = floors[targetIndex];
      const targetAnchor = targetFloor
        ? tileIndex(x, y, targetFloor.width)
        : -1;
      if (
        !targetFloor ||
        !connectorPlacementIsValid(
          sourceFloor,
          index,
          placementKind,
          true,
          placementRotation,
        ) ||
        !connectorPlacementIsValid(
          targetFloor,
          targetAnchor,
          reciprocalConnector(placementKind),
          false,
          placementRotation,
        )
      ) {
        announce(
          "That connector cannot fit here. Start on a floor tile and avoid liquids or non-connector objects on either level.",
        );
        return;
      }
      commitProject(
        (current) => {
          const oldTargetIds = new Set(
            current.floors[safeFloorIndex].connectors
              .filter((connector) => connector.x === x && connector.y === y)
              .map((connector) => connector.targetFloorId)
              .filter((id): id is string => Boolean(id)),
          );
          return {
            ...current,
            floors: current.floors.map((floor, indexOfFloor) => {
              let next = floor;
              if (
                indexOfFloor !== safeFloorIndex &&
                oldTargetIds.has(floor.id)
              ) {
                next = {
                  ...clearFeatureFootprints(
                    floor,
                    [tileIndex(x, y, floor.width)],
                    "feature",
                  ),
                  connectors: floor.connectors.filter(
                    (connector) => connector.x !== x || connector.y !== y,
                  ),
                };
              }
              if (
                indexOfFloor !== safeFloorIndex &&
                indexOfFloor !== targetIndex
              ) {
                return next;
              }
              const feature =
                indexOfFloor === safeFloorIndex
                  ? placementKind
                  : reciprocalConnector(placementKind);
              const targetFloor =
                indexOfFloor === safeFloorIndex
                  ? current.floors[targetIndex]
                  : current.floors[safeFloorIndex];
              const connector: Connector = {
                id: floor.id + "-manual-" + x + "-" + y,
                x,
                y,
                kind: feature,
                targetFloorId: targetFloor?.id,
              };
              const anchorIndex = tileIndex(x, y, next.width);
              const prepared = prepareConnectorFootprint(
                next,
                anchorIndex,
                feature,
                indexOfFloor === safeFloorIndex,
                placementRotation,
              );
              if (!prepared) return next;
              const carved = placeFeatureFootprint(
                prepared,
                anchorIndex,
                feature,
                placementRotation,
                "feature",
                {
                  kind: "floor",
                  feature,
                  featureConfig: {
                    biome: prepared.tiles[anchorIndex]?.biome ?? "dungeon",
                    hue: 0,
                    saturation: 100,
                    rotation: placementRotation,
                    variation: 20,
                    variant: placementVariant(feature, anchorIndex),
                    modelSource,
                  },
                  door: undefined,
                  liquid: undefined,
                },
              ) ?? next;
              return {
                ...carved,
                connectors: [
                  ...carved.connectors.filter(
                    (entry) => entry.x !== x || entry.y !== y,
                  ),
                  connector,
                ],
              };
            }),
          };
        },
        "Place " +
          (CONNECTOR_OPTIONS.find((option) => option.id === placementKind)
            ?.label || "connector"),
      );
    },
    [
      commitProject,
      announce,
      effectiveConnectorTarget,
      floors,
      safeFloorIndex,
    ],
  );

  const movePlacement = useCallback(
    (
      sourceAnchorIndex: number,
      targetAnchorIndex: number,
      placement: ViewportPlacementDescriptor,
    ) => {
      const current = projectRef.current;
      const sourceFloor = current.floors[safeFloorIndex];
      const sourceTile = sourceFloor?.tiles[sourceAnchorIndex];
      if (!sourceFloor || !sourceTile) return;
      const connectorKind = CONNECTOR_OPTIONS.some(
        (option) => option.id === placement.id,
      )
        ? (placement.id as ConnectorKind)
        : undefined;
      const oldX = sourceAnchorIndex % sourceFloor.width;
      const oldY = Math.floor(sourceAnchorIndex / sourceFloor.width);
      const sourceConnector = connectorKind
        ? sourceFloor.connectors.find(
            (connector) =>
              connector.x === oldX &&
              connector.y === oldY &&
              connector.kind === connectorKind,
          )
        : undefined;

      if (connectorKind && sourceConnector?.targetFloorId) {
        const targetFloorPosition = current.floors.findIndex(
          (floor) => floor.id === sourceConnector.targetFloorId,
        );
        const pairedFloor = current.floors[targetFloorPosition];
        const pairedKind = reciprocalConnector(connectorKind);
        const pairedConnector = pairedFloor?.connectors.find(
          (connector) =>
            connector.x === oldX &&
            connector.y === oldY &&
            connector.kind === pairedKind &&
            connector.targetFloorId === sourceFloor.id,
        );
        if (!pairedFloor || !pairedConnector) {
          announce("This linked connector is incomplete and cannot be moved safely");
          return;
        }
        const newX = targetAnchorIndex % sourceFloor.width;
        const newY = Math.floor(targetAnchorIndex / sourceFloor.width);
        const pairedTargetAnchor = tileIndex(newX, newY, pairedFloor.width);
        const clearedSource = clearFeatureFootprints(
          sourceFloor,
          [sourceAnchorIndex],
          "feature",
        );
        const pairedSourceAnchor = tileIndex(oldX, oldY, pairedFloor.width);
        const clearedPair = clearFeatureFootprints(
          pairedFloor,
          [pairedSourceAnchor],
          "feature",
        );
        const preparedSource = prepareConnectorFootprint(
          clearedSource,
          targetAnchorIndex,
          connectorKind,
          true,
          placement.rotation,
          false,
        );
        const preparedPair = prepareConnectorFootprint(
          clearedPair,
          pairedTargetAnchor,
          pairedKind,
          false,
          placement.rotation,
          false,
        );
        if (!preparedSource || !preparedPair) {
          announce(
            "That linked connector cannot fit there on both dungeon levels",
          );
          return;
        }
        const connectorAppearance = (
          tile: Tile | undefined,
          id: ConnectorKind,
          anchorIndex: number,
        ): TileFeatureConfig => ({
          biome: tile?.featureConfig?.biome ?? tile?.biome ?? "stone",
          hue: tile?.featureConfig?.hue ?? 0,
          saturation: tile?.featureConfig?.saturation ?? 100,
          rotation: placement.rotation,
          variation: tile?.featureConfig?.variation ?? 20,
          variant:
            tile?.featureConfig?.variant ?? placementVariant(id, anchorIndex),
          modelSource: tile?.featureConfig?.modelSource,
        });
        const movedSource = placeFeatureFootprint(
          preparedSource,
          targetAnchorIndex,
          connectorKind,
          placement.rotation,
          "feature",
          {
            kind: "floor",
            feature: connectorKind,
            featureConfig: connectorAppearance(
              sourceTile,
              connectorKind,
              targetAnchorIndex,
            ),
            door: undefined,
            liquid: undefined,
          },
        );
        const pairedSourceTile = pairedFloor.tiles[pairedSourceAnchor];
        const movedPair = placeFeatureFootprint(
          preparedPair,
          pairedTargetAnchor,
          pairedKind,
          placement.rotation,
          "feature",
          {
            kind: "floor",
            feature: pairedKind,
            featureConfig: connectorAppearance(
              pairedSourceTile,
              pairedKind,
              pairedTargetAnchor,
            ),
            door: undefined,
            liquid: undefined,
          },
        );
        if (!movedSource || !movedPair) {
          announce("The linked connector move could not be completed safely");
          return;
        }
        const sourceWithLink: DungeonFloor = {
          ...movedSource,
          connectors: movedSource.connectors.map((connector) =>
            connector.id === sourceConnector.id
              ? { ...connector, x: newX, y: newY }
              : connector,
          ),
        };
        const pairWithLink: DungeonFloor = {
          ...movedPair,
          connectors: movedPair.connectors.map((connector) =>
            connector.id === pairedConnector.id
              ? { ...connector, x: newX, y: newY }
              : connector,
          ),
        };
        commitProject(
          (project) => ({
            ...project,
            floors: project.floors.map((floor, index) =>
              index === safeFloorIndex
                ? sourceWithLink
                : index === targetFloorPosition
                  ? pairWithLink
                  : floor,
            ),
          }),
          "Move " +
            (CONNECTOR_OPTIONS.find((option) => option.id === connectorKind)
              ?.label ?? "connector"),
        );
        updateSelection(new Set([targetAnchorIndex]), sourceWithLink);
        return;
      }

      const moved = moveFeatureFootprint(
        sourceFloor,
        sourceAnchorIndex,
        targetAnchorIndex,
        placement.kind,
        placement.rotation,
      );
      if (!moved) {
        announce(
          "That object cannot fit there. Choose clear, level floor tiles within the grid.",
        );
        return;
      }
      commitCurrentFloor(
        () => moved,
        "Move " + placement.id,
      );
      updateSelection(new Set([targetAnchorIndex]), moved);
    },
    [
      announce,
      commitCurrentFloor,
      commitProject,
      safeFloorIndex,
      updateSelection,
    ],
  );

  const placeRoom = useCallback(
    (template: RoomTemplate, x: number, y: number) => {
      commitProject(
        (current) => {
          const floor = current.floors[safeFloorIndex];
          const originX = x - Math.floor(template.width / 2);
          const originY = y - Math.floor(template.height / 2);
          let baseProject = current;
          if (roomMode === "replace") {
            const cleared: number[] = [];
            for (let offsetY = 0; offsetY < template.height; offsetY += 1) {
              for (let offsetX = 0; offsetX < template.width; offsetX += 1) {
                const px = originX + offsetX;
                const py = originY + offsetY;
                if (
                  px >= 0 &&
                  py >= 0 &&
                  px < floor.width &&
                  py < floor.height
                ) {
                  cleared.push(tileIndex(px, py, floor.width));
                }
              }
            }
            baseProject = clearProjectIndices(current, safeFloorIndex, cleared);
          }
          const stamped = reconcileFloor(
            stampRoom(
              baseProject.floors[safeFloorIndex],
              template,
              originX,
              originY,
              paintBiome,
            ),
          );
          return {
            ...baseProject,
            floors: baseProject.floors.map((entry, index) =>
              index === safeFloorIndex ? stamped : entry,
            ),
          };
        },
        "Place " + template.name,
      );
    },
    [commitProject, paintBiome, roomMode, safeFloorIndex],
  );

  const handlePaint = useCallback(
    (rawIndices: number[], context?: ViewportPaintContext) => {
      if (!rawIndices.length) return;
      const placement = context?.placement;
      if (tool === "room") {
        const index = rawIndices[0];
        placeRoom(
          activeRoomTemplate,
          index % currentFloor.width,
          Math.floor(index / currentFloor.width),
        );
        return;
      }
      if (tool === "connector") {
        const placementKind = CONNECTOR_OPTIONS.some(
          (option) => option.id === placement?.id,
        )
          ? (placement?.id as ConnectorKind)
          : connectorKind;
        placeConnector(
          rawIndices[0],
          placementKind,
          placement?.rotation ?? featureRotation,
          placement?.modelSource,
        );
        return;
      }
      const existingSurfaceTools: ViewportTool[] = [
        "lighting",
        "feature",
        "dungeon-entrance",
        "dungeon-exit",
        "floor-biome",
        "wall-biome",
      ];
      const indices =
        existingSurfaceTools.includes(tool)
          ? rawIndices.filter(
              (index) => currentFloor.tiles[index]?.kind !== "void",
            )
          : rawIndices;
      if (
        existingSurfaceTools.includes(tool) &&
        !indices.length
      ) {
        announce("Use this tool on an existing dungeon surface");
        return;
      }
      if (tool === "erase") {
        clearIndices(indices);
        return;
      }
      if (tool === "erase-lighting") {
        const lightIndices = indices.filter((index) => {
          const tile = currentFloor.tiles[index];
          return tile?.lightFixture !== undefined || tile?.lightAnchor !== undefined;
        });
        if (!lightIndices.length) {
          announce("No removable lights in this stroke");
          return;
        }
        commitCurrentFloor(
          (floor) => clearFeatureFootprints(floor, lightIndices, "light"),
          "Remove lights",
          "erase-lights",
        );
        return;
      }
      if (tool === "erase-features") {
        const featureIndices = indices.filter((index) => {
          const tile = currentFloor.tiles[index];
          if (tile?.featureAnchor !== undefined) return true;
          return LEGACY_FEATURE_OBJECT_IDS.has(tile?.feature as FeatureId);
        });
        if (!featureIndices.length) {
          announce("No removable features in this stroke");
          return;
        }
        commitCurrentFloor(
          (floor) => clearFeatureFootprints(floor, featureIndices, "feature"),
          "Remove features",
          "erase-features",
        );
        return;
      }
      if (tool === "erase-structures") {
        const structureIndices = indices.filter((index) => {
          const tile = currentFloor.tiles[index];
          const anchorIndex = tile?.featureAnchor ?? index;
          const feature = currentFloor.tiles[anchorIndex]?.feature;
          return (
            feature === "door" ||
            DUNGEON_STRUCTURE_IDS.has(feature as FeatureId) ||
            CONNECTOR_OPTIONS.some((option) => option.id === feature)
          );
        });
        if (!structureIndices.length) {
          announce("No doors or connectors in this stroke");
          return;
        }
        commitProject(
          (current) =>
            clearProjectIndices(current, safeFloorIndex, structureIndices, {
              feature: undefined,
              featureConfig: undefined,
              featureAnchor: undefined,
              door: undefined,
            }),
          "Remove structures",
          "erase-structures:floor:" + safeFloorIndex,
        );
        return;
      }
      if (tool === "floor-biome" || tool === "wall-biome") {
        const layer = tool === "floor-biome" ? "floor" : "wall";
        const surfaceBiome = layer === "floor" ? paintBiome : paintWallBiome;
        const chosenStyle =
          layer === "floor" ? paintFloorStyle : paintWallStyle;
        const pool = BIOME_STYLE_POOLS[surfaceBiome];
        const selectedSet = new Set(indices);
        commitCurrentFloor(
          (floor) => ({
            ...floor,
            tiles: floor.tiles.map((tile, index) => {
              if (!selectedSet.has(index) || tile.kind === "void") return tile;
              const seedValue =
                Math.abs(
                  Math.sin(
                    index * 12.9898 +
                      safeFloorIndex * 78.233 +
                      materialRandomness * 0.417,
                  ) * 43758.5453,
                ) % 1;
              const style =
                seedValue * 100 < materialRandomness
                  ? pool[Math.floor(seedValue * pool.length * 17) % pool.length]
                  : chosenStyle;
              return layer === "floor"
                ? {
                    ...tile,
                    biome: surfaceBiome,
                    floorStyle: style,
                    floorVariant: Math.floor(seedValue * 997),
                  }
                : {
                    ...tile,
                    wallBiome: surfaceBiome,
                    wallStyle: style,
                    wallVariant: Math.floor(seedValue * 997),
                  };
            }),
          }),
          `Paint ${layer} materials`,
          `paint-${layer}-materials`,
        );
        return;
      }
      if (tool === "elevation" && elevationMode !== "absolute") {
        const delta = elevationMode === "raise" ? elevationStep : -elevationStep;
        commitCurrentFloor(
          (floor) => ({
            ...floor,
            tiles: floor.tiles.map((tile, index) =>
              indices.includes(index)
                ? { ...tile, elevation: clamp(tile.elevation + delta, -3, 6) }
                : tile,
            ),
          }),
          elevationMode === "raise" ? "Raise elevation" : "Lower elevation",
          "elevation",
        );
        return;
      }
      let patch: Partial<Tile> | null = null;
      let label = "Edit tiles";
      if (tool === "floor") {
        const selectedElevation = selectedIndices
          .map((index) => currentFloor.tiles[index])
          .find((tile) => tile?.kind !== "void")?.elevation;
        const anchorIndex = context?.anchorIndex ?? indices[0];
        const anchorTile = currentFloor.tiles[anchorIndex];
        const anchorX = anchorIndex % currentFloor.width;
        const nearbyElevation = [
          anchorIndex - 1,
          anchorIndex + 1,
          anchorIndex - currentFloor.width,
          anchorIndex + currentFloor.width,
        ]
          .filter((index) => index >= 0 && index < currentFloor.tiles.length)
          .filter((index) => Math.abs((index % currentFloor.width) - anchorX) <= 1)
          .map((index) => currentFloor.tiles[index])
          .find((tile) => tile.kind !== "void")?.elevation;
        const snappedElevation =
          selectedElevation ??
          (anchorTile?.kind !== "void" ? anchorTile.elevation : undefined) ??
          nearbyElevation ??
          0;
        patch = {
          kind: "floor",
          biome: paintBiome,
          wallBiome: paintBiome,
          floorStyle: paintFloorStyle,
          wallStyle: paintWallStyle,
          elevation: overrideFloorElevation ? paintElevation : snappedElevation,
          connected: true,
          liquid: undefined,
        };
        label = "Carve floor";
      } else if (tool === "water") {
        patch = {
          kind: "water",
          feature: undefined,
          door: undefined,
          lightFixture: undefined,
          light: undefined,
          featureConfig: undefined,
          lightFeatureConfig: undefined,
          connected: connectedTextures,
          liquid: {
            color: waterColor,
            opacity: waterOpacity,
            roughness: waterRoughness,
            edgeStyle: waterEdgeStyle,
          },
        };
        label = "Paint water";
      } else if (tool === "lava") {
        patch = {
          kind: "lava",
          biome: "lava",
          feature: undefined,
          door: undefined,
          lightFixture: undefined,
          light: undefined,
          featureConfig: undefined,
          lightFeatureConfig: undefined,
          connected: connectedTextures,
          liquid: {
            color: lavaColor,
            opacity: lavaOpacity,
            roughness: lavaRoughness,
            edgeStyle: lavaEdgeStyle,
          },
        };
        label = "Paint lava";
      } else if (tool === "elevation") {
        patch = { elevation: paintElevation };
        label = "Set elevation";
      } else if (tool === "door") {
        const appearance: TileFeatureConfig = {
          biome: placement?.appearance?.biome ?? featureBiome,
          hue: placement?.appearance?.hue ?? featureHue,
          saturation: placement?.appearance?.saturation ?? featureSaturation,
          rotation: placement?.rotation ?? featureRotation,
          variation: placement?.appearance?.variation ?? featureVariation,
          variant: placement?.appearance?.variant ?? 0,
          modelSource: placement?.modelSource,
        };
        patch = {
          kind: "floor",
          feature: "door",
          featureConfig: appearance,
          door: {
            style: doorStyle,
            state: doorState,
            orientation: doorOrientation,
          },
          liquid: undefined,
        };
        label = "Place door";
      } else if (tool === "dungeon-entrance" || tool === "dungeon-exit") {
        const entranceId =
          placement?.id === "dungeon-entrance" || placement?.id === "dungeon-exit"
            ? placement.id
            : tool;
        patch = {
          kind: "floor",
          feature: entranceId,
          featureConfig: {
            biome: placement?.appearance?.biome ?? featureBiome,
            hue: placement?.appearance?.hue ?? featureHue,
            saturation: placement?.appearance?.saturation ?? featureSaturation,
            rotation: placement?.rotation ?? featureRotation,
            variation: placement?.appearance?.variation ?? featureVariation,
            variant: placement?.appearance?.variant ?? 0,
            modelSource: placement?.modelSource,
          },
          door: undefined,
          liquid: undefined,
        };
        label = entranceId === "dungeon-entrance" ? "Place dungeon entrance" : "Place dungeon exit";
      } else if (tool === "feature") {
        const placementDefinition = placement
          ? FEATURE_DEFINITIONS.find(
              (feature) =>
                String(feature.id) === placement.id &&
                (feature.kind === "light" ? "light" : "feature") === placement.kind,
            )
          : selectedFeatureDefinition;
        if (!placementDefinition) {
          announce("The placement preview no longer matches a palette object. Select the object again.");
          return;
        }
        const appearance: TileFeatureConfig = {
          biome: placement?.appearance?.biome ?? featureBiome,
          hue: placement?.appearance?.hue ?? featureHue,
          saturation: placement?.appearance?.saturation ?? featureSaturation,
          rotation: placement?.rotation ?? featureRotation,
          variation: placement?.appearance?.variation ?? featureVariation,
          variant: placement?.appearance?.variant ?? 0,
          modelSource: placement?.modelSource,
        };
        if (placementDefinition.kind === "light") {
          const preset = LIGHTING_OPTIONS.find(
            (option) => option.id === placementDefinition.id,
          );
          patch = {
            lightFixture: placementDefinition.id as LightFeature,
            lightFeatureConfig: appearance,
            light: {
              color: lightColor || preset?.color || "#ff9a52",
              intensity: lightIntensity || preset?.intensity || 2.8,
              radius: lightRadius || preset?.radius || 5,
              flicker: lightFlicker ?? preset?.flicker ?? false,
              castsShadows: lightCastsShadows,
              orientation: lightOrientation,
            },
          };
        } else {
          patch = {
            feature: placementDefinition.id as FeatureId,
            featureConfig: appearance,
            door: undefined,
          };
        }
        label = "Place " + placementDefinition.label;
      } else if (tool === "lighting") {
        const placementLightType =
          placement?.kind === "light" &&
          LIGHTING_OPTIONS.some((option) => option.id === placement.id)
            ? (placement.id as LightFeature)
            : lightType;
        const appearance: TileFeatureConfig = {
          biome: placement?.appearance?.biome ?? featureBiome,
          hue: placement?.appearance?.hue ?? featureHue,
          saturation: placement?.appearance?.saturation ?? featureSaturation,
          rotation: placement?.rotation ?? featureRotation,
          variation: placement?.appearance?.variation ?? featureVariation,
          variant: placement?.appearance?.variant ?? 0,
          modelSource: placement?.modelSource,
        };
        patch = {
          lightFixture: placementLightType,
          lightFeatureConfig: appearance,
          light: {
            color: lightColor,
            intensity: lightIntensity,
            radius: lightRadius,
            flicker: lightFlicker,
            castsShadows: lightCastsShadows,
            orientation: lightOrientation,
          },
        };
        label =
          "Place " +
          (LIGHTING_OPTIONS.find((option) => option.id === placementLightType)?.label ||
            "light");
      }
      if (!patch) return;
      const placementId =
        placement?.id ??
        (tool === "feature"
          ? String(selectedFeatureDefinition.id)
          : tool === "lighting"
            ? String(lightType)
            : tool === "door" || tool === "dungeon-entrance" || tool === "dungeon-exit"
              ? tool
              : undefined);
      if (placementId) {
        const anchorIndex = context?.anchorIndex ?? indices[0];
        const layer =
          placement?.kind ??
          (tool === "lighting" ||
          (tool === "feature" && selectedFeatureDefinition.kind === "light")
            ? "light"
            : "feature");
        const placementRotation = placement?.rotation ?? featureRotation;
        const variant = placementVariant(placementId, anchorIndex);
        if (layer === "feature" && patch.featureConfig) {
          patch = {
            ...patch,
            featureConfig: {
              ...patch.featureConfig,
              variant,
              modelSource: placement?.modelSource,
            },
          };
        } else if (layer === "light" && patch.lightFeatureConfig) {
          patch = {
            ...patch,
            lightFeatureConfig: {
              ...patch.lightFeatureConfig,
              variant,
              modelSource: placement?.modelSource,
            },
          };
        }
        if (
          !featurePlacementIsValid(
            currentFloor,
            anchorIndex,
            placementId,
            placementRotation,
            layer,
          )
        ) {
          announce(
            "That object does not fit here. Use level floor tiles at one elevation with no overlapping object.",
          );
          return;
        }
        commitCurrentFloor(
          (floor) =>
            placeFeatureFootprint(
              floor,
              anchorIndex,
              placementId,
              placementRotation,
              layer,
              patch || {},
            ) ?? floor,
          label,
          `place-${placementId}:floor:${safeFloorIndex}`,
        );
        return;
      }
      if (
        ["water", "lava"].includes(tool)
      ) {
        commitProject(
          (current) =>
            clearProjectIndices(current, safeFloorIndex, indices, patch || {}),
          label,
          "paint-" + tool + ":floor:" + safeFloorIndex,
        );
        return;
      }
      commitCurrentFloor(
        (floor) => paintTiles(floor, indices, patch || {}),
        label,
        "paint-" + tool,
      );
    },
    [
      activeRoomTemplate,
      announce,
      clearIndices,
      commitProject,
      commitCurrentFloor,
      connectedTextures,
      connectorKind,
      currentFloor,
      doorOrientation,
      doorState,
      doorStyle,
      elevationMode,
      elevationStep,
      featureBiome,
      featureHue,
      featureRotation,
      featureSaturation,
      featureVariation,
      lavaColor,
      lavaEdgeStyle,
      lavaOpacity,
      lavaRoughness,
      lightCastsShadows,
      lightColor,
      lightFlicker,
      lightIntensity,
      lightOrientation,
      lightRadius,
      lightType,
      paintBiome,
      paintWallBiome,
      paintFloorStyle,
      paintWallStyle,
      paintElevation,
      materialRandomness,
      overrideFloorElevation,
      placeConnector,
      placeRoom,
      safeFloorIndex,
      selectedIndices,
      selectedFeatureDefinition,
      tool,
      waterColor,
      waterEdgeStyle,
      waterOpacity,
      waterRoughness,
    ],
  );

  const scopedSelection = useCallback(() => {
    if (selectionScope === "level" || selectionScope === "dungeon") {
      return currentFloor.tiles.reduce<number[]>((indices, tile, index) => {
        if (tile.kind !== "void") indices.push(index);
        return indices;
      }, []);
    }
    if (selectionScope === "room") {
      const roomId = selectedTiles[0]?.roomId;
      if (!roomId) return selectedIndices;
      return currentFloor.tiles.reduce<number[]>((indices, tile, index) => {
        if (tile.roomId === roomId) indices.push(index);
        return indices;
      }, []);
    }
    return selectedIndices;
  }, [
    currentFloor,
    selectedIndices,
    selectedTiles,
    selectionScope,
  ]);

  const applySelectionProperties = useCallback(() => {
    const indices = scopedSelection();
    if (!indices.length) {
      announce("Select tiles before applying properties");
      return;
    }
    const patch: Partial<Tile> = {
      kind: tileKind,
      biome: paintBiome,
      wallBiome: paintWallBiome,
      floorStyle: paintFloorStyle,
      wallStyle: paintWallStyle,
      elevation: tileKind === "void" ? 0 : paintElevation,
      connected:
        tileKind === "water" || tileKind === "lava"
          ? connectedTextures
          : true,
      liquid:
        tileKind === "water"
          ? {
              color: waterColor,
              opacity: waterOpacity,
              roughness: waterRoughness,
              edgeStyle: waterEdgeStyle,
            }
          : tileKind === "lava"
            ? {
                color: lavaColor,
                opacity: lavaOpacity,
                roughness: lavaRoughness,
                edgeStyle: lavaEdgeStyle,
              }
            : undefined,
      ...(tileKind !== "floor"
        ? {
            feature: undefined,
            door: undefined,
            lightFixture: undefined,
            light: undefined,
          }
        : {}),
      ...(tileKind === "void" ? { roomId: undefined } : {}),
    };
    if (selectionScope === "dungeon") {
      commitProject(
        (current) => {
          let next = current;
          for (let floorPosition = 0; floorPosition < next.floors.length; floorPosition += 1) {
            const floorIndices = next.floors[floorPosition].tiles.reduce<number[]>(
              (items, tile, index) => {
                if (tile.kind !== "void") items.push(index);
                return items;
              },
              [],
            );
            next =
              tileKind === "void" || tileKind === "water" || tileKind === "lava"
                ? clearProjectIndices(next, floorPosition, floorIndices, patch)
                : {
                    ...next,
                    floors: next.floors.map((floor, indexOfFloor) =>
                      indexOfFloor === floorPosition
                        ? paintTiles(floor, floorIndices, patch)
                        : floor,
                    ),
                  };
          }
          return next;
        },
        "Update entire dungeon",
      );
      return;
    }
    if (tileKind === "void") {
      clearIndices(indices, "Clear selection");
      return;
    }
    if (tileKind === "water" || tileKind === "lava") {
      commitProject(
        (current) => clearProjectIndices(current, safeFloorIndex, indices, patch),
        "Update " + selectionScope,
      );
      return;
    }
    commitCurrentFloor(
      (floor) => paintTiles(floor, indices, patch),
      "Update " + selectionScope,
    );
  }, [
    announce,
    clearIndices,
    commitProject,
    commitCurrentFloor,
    connectedTextures,
    lavaColor,
    lavaEdgeStyle,
    lavaOpacity,
    lavaRoughness,
    paintBiome,
    paintWallBiome,
    paintFloorStyle,
    paintWallStyle,
    paintElevation,
    scopedSelection,
    selectionScope,
    safeFloorIndex,
    tileKind,
    waterColor,
    waterEdgeStyle,
    waterOpacity,
    waterRoughness,
  ]);

  const applySelectedDoorProperties = useCallback(() => {
    const doorIndices = selectedIndices.filter(
      (index) => currentFloor.tiles[index]?.feature === "door",
    );
    if (!doorIndices.length) {
      announce("Select at least one door");
      return;
    }
    commitCurrentFloor(
      (floor) =>
        paintTiles(floor, doorIndices, {
          door: {
            style: doorStyle,
            state: doorState,
            orientation: doorOrientation,
          },
        }),
      "Update selected doors",
    );
  }, [
    announce,
    commitCurrentFloor,
    currentFloor,
    doorOrientation,
    doorState,
    doorStyle,
    selectedIndices,
  ]);

  const applySelectedLightProperties = useCallback(() => {
    const lightAnchors = new Set<number>();
    for (const index of selectedIndices) {
      const tile = currentFloor.tiles[index];
      const anchor = tile?.lightAnchor ?? index;
      if (currentFloor.tiles[anchor]?.lightFixture) lightAnchors.add(anchor);
    }
    if (!lightAnchors.size) {
      announce("Select at least one placed light");
      return;
    }
    let nextFloor = currentFloor;
    for (const anchor of lightAnchors) {
      const original = currentFloor.tiles[anchor];
      if (!original) continue;
      const appearance: TileFeatureConfig = {
        biome: original.lightFeatureConfig?.biome ?? original.biome,
        hue: original.lightFeatureConfig?.hue ?? 0,
        saturation: original.lightFeatureConfig?.saturation ?? 100,
        rotation: original.lightFeatureConfig?.rotation ?? 0,
        variation: original.lightFeatureConfig?.variation ?? 20,
        variant:
          original.lightFeatureConfig?.variant ??
          placementVariant(String(lightType), anchor),
        modelSource: original.lightFeatureConfig?.modelSource,
      };
      nextFloor = clearFeatureFootprints(nextFloor, [anchor], "light");
      const placed = placeFeatureFootprint(
        nextFloor,
        anchor,
        String(lightType),
        appearance.rotation ?? 0,
        "light",
        {
          lightFixture: lightType,
          lightFeatureConfig: appearance,
          light: {
            color: lightColor,
            intensity: lightIntensity,
            radius: lightRadius,
            flicker: lightFlicker,
            castsShadows: lightCastsShadows,
            orientation: lightOrientation,
          },
        },
      );
      if (!placed) {
        announce("The selected light footprint does not fit in this position");
        return;
      }
      nextFloor = placed;
    }
    commitCurrentFloor(
      () => nextFloor,
      "Update selected lights",
    );
  }, [
    announce,
    commitCurrentFloor,
    currentFloor,
    lightCastsShadows,
    lightColor,
    lightFlicker,
    lightIntensity,
    lightOrientation,
    lightRadius,
    lightType,
    selectedIndices,
  ]);

  const applySelectedFeatureAppearance = useCallback(() => {
    const targets = new Map<
      string,
      { anchor: number; layer: "feature" | "light" }
    >();
    for (const index of selectedIndices) {
      const tile = currentFloor.tiles[index];
      if (!tile) continue;
      const featureAnchor = tile.featureAnchor ?? index;
      const featureTile = currentFloor.tiles[featureAnchor];
      if (
        featureTile?.feature &&
        EDITABLE_FEATURE_IDS.has(featureTile.feature as FeatureId)
      ) {
        targets.set(`feature:${featureAnchor}`, {
          anchor: featureAnchor,
          layer: "feature",
        });
      }
      const lightAnchor = tile.lightAnchor ?? index;
      if (currentFloor.tiles[lightAnchor]?.lightFixture) {
        targets.set(`light:${lightAnchor}`, {
          anchor: lightAnchor,
          layer: "light",
        });
      }
    }
    if (!targets.size) {
      announce("Select at least one placed feature");
      return;
    }
    let nextFloor = currentFloor;
    for (const target of targets.values()) {
      const original = currentFloor.tiles[target.anchor];
      const id =
        target.layer === "feature" ? original?.feature : original?.lightFixture;
      if (!original || !id) continue;
      const existingAppearance =
        target.layer === "feature"
          ? original.featureConfig
          : original.lightFeatureConfig;
      const appearance: TileFeatureConfig = {
        biome: featureBiome,
        hue: featureHue,
        saturation: featureSaturation,
        rotation: featureRotation,
        variation: featureVariation,
        variant:
          existingAppearance?.variant ?? placementVariant(String(id), target.anchor),
        modelSource: existingAppearance?.modelSource,
      };
      nextFloor = clearFeatureFootprints(
        nextFloor,
        [target.anchor],
        target.layer,
      );
      const placed = placeFeatureFootprint(
        nextFloor,
        target.anchor,
        String(id),
        featureRotation,
        target.layer,
        target.layer === "feature"
          ? { feature: id as FeatureId, featureConfig: appearance }
          : {
              lightFixture: id as LightFeature,
              lightFeatureConfig: appearance,
              light: original.light,
            },
      );
      if (!placed) {
        announce("The rotated footprint does not fit on clear, level floor tiles");
        return;
      }
      nextFloor = placed;
    }
    commitCurrentFloor(() => nextFloor, "Update feature appearance");
  }, [
    announce,
    commitCurrentFloor,
    currentFloor,
    featureBiome,
    featureHue,
    featureRotation,
    featureSaturation,
    featureVariation,
    selectedIndices,
  ]);

  const createNewDungeon = useCallback(() => {
    const selectedTemplate =
      DUNGEON_TEMPLATES.find((template) => template.id === selectedDungeonTemplate) ??
      DUNGEON_TEMPLATES[0];
    const projectName =
      generatorMode === "template"
        ? selectedTemplate.name
        : generatorDraft.projectName?.trim() || "Untitled Dungeon";
    const nextOptions: DungeonOptions =
      generatorMode === "template"
        ? {
            ...generatorDraft,
            projectName,
            seed: `TEMPLATE-${selectedTemplate.id.toUpperCase()}`,
            width: selectedTemplate.width,
            height: selectedTemplate.height,
            levels: selectedTemplate.levels.length,
            roomCount: Math.max(
              1,
              ...selectedTemplate.levels.map((level) => level.rooms.length),
            ),
            styles: [],
            waterCoverage: 0,
            naturalness: 0,
            heightVariance: 0,
          }
        : {
            ...generatorDraft,
            projectName,
            styles: [...generatorDraft.styles],
          };
    const nextFloors =
      generatorMode === "blank"
        ? createBlankDungeon(nextOptions)
        : generatorMode === "template"
          ? createTemplateDungeon(selectedTemplate.id, nextOptions.primaryBiome)
          : generateDungeon(nextOptions);
    commitProject(
      (current) => ({
        ...current,
        options: nextOptions,
        floors: nextFloors,
      }),
      generatorMode === "blank"
        ? "Create blank dungeon"
        : generatorMode === "template"
          ? "Create template dungeon"
          : "Generate dungeon",
    );
    setFloorIndex(0);
    setSelected(new Set());
    setViewMode("iso");
    setWallVisibility("auto");
    setGeneratorOpen(false);
    setInspectorMode("context");
    setTool("select");
    setActiveGroup("navigate");
    setGeneratorMode(null);
    setCameraCommand((command) => ({
      id: command.id + 1,
      type: "fit",
    }));
  }, [
    commitProject,
    generatorDraft,
    generatorMode,
    selectedDungeonTemplate,
  ]);

  const addLinkedLevel = useCallback(() => {
    if (floors.length >= 8) {
      announce("Eight levels is the current maximum");
      return;
    }
    const nextLevels = floors.length + 1;
    const lastFloor = floors[floors.length - 1];
    const nextOptions = {
      ...options,
      width: lastFloor.width,
      height: lastFloor.height,
      levels: nextLevels,
    };
    const generated = generateDungeon(nextOptions);
    const generatedNew = generated[nextLevels - 1];
    commitProject(
      (current) => {
        const previousIndex = current.floors.length - 1;
        const previous = current.floors[previousIndex];
        const isOpenAnchor = (index: number) => {
          const previousTile = previous.tiles[index];
          const generatedTile = generatedNew.tiles[index];
          const hasConnector = (tile: Tile | undefined) =>
            CONNECTOR_OPTIONS.some((option) => option.id === tile?.feature);
          return (
            previousTile?.kind !== "void" &&
            generatedTile?.kind !== "void" &&
            !hasConnector(previousTile) &&
            !hasConnector(generatedTile)
          );
        };
        const preferred = generatedNew.connectors[0];
        let anchorIndex = preferred
          ? tileIndex(preferred.x, preferred.y, previous.width)
          : -1;
        if (anchorIndex < 0 || !isOpenAnchor(anchorIndex)) {
          anchorIndex = previous.tiles.findIndex((_, index) => isOpenAnchor(index));
        }
        if (anchorIndex < 0) {
          anchorIndex = previous.tiles.findIndex((tile) => tile.kind !== "void");
        }
        if (anchorIndex < 0) {
          anchorIndex = generatedNew.tiles.findIndex((tile) => tile.kind !== "void");
        }
        if (anchorIndex < 0) {
          anchorIndex = tileIndex(
            Math.floor(previous.width / 2),
            Math.floor(previous.height / 2),
            previous.width,
          );
        }
        const x = anchorIndex % previous.width;
        const y = Math.floor(anchorIndex / previous.width);
        let levelId = generatedNew.id;
        let suffix = 2;
        const usedIds = new Set(current.floors.map((floor) => floor.id));
        while (usedIds.has(levelId)) levelId = generatedNew.id + "-" + suffix++;
        const nextLevel = { ...generatedNew, id: levelId, index: previousIndex + 1 };
        const detached = clearProjectIndices(
          current,
          previousIndex,
          [anchorIndex],
          { kind: "floor", feature: undefined, door: undefined },
        );
        const basePrevious = detached.floors[previousIndex];
        const linkedPrevious = paintTiles(basePrevious, [anchorIndex], {
          kind: "floor",
          feature: "stairs-down",
          door: undefined,
          liquid: undefined,
        });
        const linkedNew = paintTiles(nextLevel, [anchorIndex], {
          kind: "floor",
          feature: "stairs-up",
          door: undefined,
          liquid: undefined,
        });
        const downId = linkedPrevious.id + "-to-" + linkedNew.id;
        const upId = linkedNew.id + "-to-" + linkedPrevious.id;
        return {
          options: nextOptions,
          lighting: current.lighting,
          floors: [
            ...detached.floors.slice(0, previousIndex),
            {
              ...linkedPrevious,
              connectors: [
                ...linkedPrevious.connectors.filter(
                  (connector) => connector.x !== x || connector.y !== y,
                ),
                {
                  id: downId,
                  x,
                  y,
                  kind: "stairs-down",
                  targetFloorId: linkedNew.id,
                },
              ],
            },
            {
              ...linkedNew,
              connectors: [
                {
                  id: upId,
                  x,
                  y,
                  kind: "stairs-up",
                  targetFloorId: linkedPrevious.id,
                },
              ],
            },
          ],
        };
      },
      "Add linked level",
    );
    setFloorIndex(nextLevels - 1);
    setSelected(new Set());
  }, [announce, commitProject, floors, options]);

  const deleteLevel = useCallback(
    (levelIndex: number) => {
      if (floors.length <= 1) {
        announce("A dungeon must keep at least one level");
        return;
      }
      const removed = floors[levelIndex];
      if (!removed) return;
      commitProject(
        (current) => {
          const nextFloors = deleteDungeonLevel(current.floors, levelIndex);
          return {
            ...current,
            options: { ...current.options, levels: nextFloors.length },
            floors: nextFloors,
          };
        },
        "Delete " + removed.name,
      );
      setFloorIndex((current) =>
        current > levelIndex
          ? current - 1
          : current === levelIndex
            ? Math.min(levelIndex, floors.length - 2)
            : current,
      );
      setSelected(new Set());
      announce("Deleted " + removed.name);
    },
    [announce, commitProject, floors],
  );

  const duplicateSelectedRoom = useCallback(() => {
    if (!selectedRoom) return;
    const template: RoomTemplate = {
      id: "duplicate",
      name: selectedRoom.name + " copy",
      width: selectedRoom.width,
      height: selectedRoom.height,
      shape: "rect",
    };
    const desiredOriginX = selectedRoom.x + selectedRoom.width + 2;
    const desiredOriginY = selectedRoom.y;
    placeRoom(
      template,
      clamp(
        desiredOriginX + Math.floor(template.width / 2),
        Math.floor(template.width / 2),
        currentFloor.width - Math.ceil(template.width / 2),
      ),
      clamp(
        desiredOriginY + Math.floor(template.height / 2),
        Math.floor(template.height / 2),
        currentFloor.height - Math.ceil(template.height / 2),
      ),
    );
  }, [currentFloor.height, currentFloor.width, placeRoom, selectedRoom]);

  const deleteSelectedRoom = useCallback(() => {
    if (!selectedRoom) return;
    const indices = currentFloor.tiles.reduce<number[]>((items, tile, index) => {
      if (tile.roomId === selectedRoom.id) items.push(index);
      return items;
    }, []);
    clearIndices(indices, "Delete " + selectedRoom.name);
    setSelected(new Set());
  }, [clearIndices, currentFloor.tiles, selectedRoom]);

  const jumpToConnectorTarget = useCallback(() => {
    if (!selectedConnector?.targetFloorId) {
      announce("This tile has no linked destination");
      return;
    }
    const target = floors.findIndex(
      (floor) => floor.id === selectedConnector.targetFloorId,
    );
    if (target < 0) {
      announce("The destination level is missing");
      return;
    }
    setFloorIndex(target);
    updateSelection(
      new Set([
        tileIndex(selectedConnector.x, selectedConnector.y, floors[target].width),
      ]),
      floors[target],
    );
    announce("Jumped to " + floors[target].name);
  }, [announce, floors, selectedConnector, updateSelection]);

  const changeTool = (nextTool: ViewportTool) => {
    transactionRef.current = { key: "", time: 0 };
    if (nextTool === "lighting") setLightingPanel("global");
    setTool(nextTool);
    const group = TOOL_GROUPS.find((entry) =>
      entry.tools.some((candidate) => candidate.id === nextTool),
    );
    if (group) setActiveGroup(group.id);
    if (nextTool === "room") {
      setInspectorMode("library");
      setInspectorOpen(true);
    } else {
      setInspectorMode("context");
      setInspectorOpen(true);
    }
  };

  const launchGenerator = () => {
    const currentOptions = projectRef.current.options;
    setGeneratorDraft({
      ...currentOptions,
      heightVariance: currentOptions.heightVariance ?? 12,
      styles: [...currentOptions.styles],
    });
    setGeneratorMode(null);
    setSetupStep(0);
    setInspectorMode("generate");
    setGeneratorOpen(true);
    setFileMenuOpen(false);
    setLevelMenuOpen(false);
  };

  const openGenerator = () => {
    if (dirty) {
      setUnsavedWarningOpen(true);
      setFileMenuOpen(false);
      setLevelMenuOpen(false);
      return;
    }
    launchGenerator();
  };

  const applyLightPresetValues = (fixture: LightFeature) => {
    const preset = LIGHTING_OPTIONS.find((option) => option.id === fixture);
    if (!preset) return;
    setLightType(preset.id);
    setLightColor(preset.color);
    setLightIntensity(preset.intensity);
    setLightRadius(preset.radius);
    setLightFlicker(preset.flicker);
    setLightCastsShadows(false);
    setLightOrientation("auto");
  };

  const chooseLightPreset = (fixture: LightFeature) => {
    applyLightPresetValues(fixture);
    setFeatureCategory("lighting");
    setFeatureSelectionKey(`light:${fixture}`);
    changeTool("feature");
  };

  const chooseGlobalLighting = () => {
    setLightingPanel("global");
    changeTool("lighting");
  };

  const toggleStyle = (style: string) => {
    const group = STYLE_GROUPS.find((entry) => entry.values.includes(style));
    const withoutGroup = group
      ? generatorDraft.styles.filter((entry) => !group.values.includes(entry))
      : generatorDraft.styles;
    const nextStyles = generatorDraft.styles.includes(style)
      ? withoutGroup
      : [...withoutGroup, style];
    updateOptions({
      styles: nextStyles,
      naturalness:
        style === "Natural"
          ? Math.max(generatorDraft.naturalness, 78)
          : style === "Man-made"
            ? Math.min(generatorDraft.naturalness, 28)
            : generatorDraft.naturalness,
      waterCoverage:
        style === "Flooded"
          ? Math.max(generatorDraft.waterCoverage, 26)
          : generatorDraft.waterCoverage,
    });
  };

  const exportJson = () => {
    downloadBlob(
      new Blob(
        [
          JSON.stringify(
            {
              schemaVersion: 2,
              exportedAt: new Date().toISOString(),
              ...project,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
      "mythgrid-" +
        (options.projectName || options.seed)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") +
        ".json",
    );
    setDirty(false);
    setFileMenuOpen(false);
    announce("Project JSON saved");
  };

  const exportPng = () => {
    const canvas = renderCanvasRef.current;
    if (!canvas) {
      announce("The 3D view is not ready to export");
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        announce("The 3D view could not be captured");
        return;
      }
      downloadBlob(blob, "mythgrid-" + currentFloor.id + "-3d.png");
      announce("3D view exported as PNG");
    }, "image/png");
    setFileMenuOpen(false);
  };

  const exportSvg = () => {
    downloadBlob(
      new Blob([makeTopDownSvg(currentFloor)], { type: "image/svg+xml" }),
      "mythgrid-" + currentFloor.id + "-top-down.svg",
    );
    setFileMenuOpen(false);
    announce("Top-down SVG exported");
  };

  const exportObj = () => {
    downloadBlob(
      new Blob([makeObj(currentFloor)], { type: "text/plain" }),
      "mythgrid-" + currentFloor.id + ".obj",
    );
    setFileMenuOpen(false);
    announce("3D level exported as OBJ");
  };

  const importProject = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      announce("Project file is larger than the 12 MB limit");
      return;
    }
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (!validateProjectFile(parsed)) {
        announce("That file is not a valid MYTHGRID project");
        return;
      }
      commitProject(
        () => ({
          options: {
            ...parsed.options,
            projectName: parsed.options.projectName || "Imported Dungeon",
            heightVariance: parsed.options.heightVariance ?? 12,
          },
          floors: normalizeWalkableFloorConnections(parsed.floors),
          lighting: {
            ...DEFAULT_LIGHTING,
            ...(parsed.lighting || {}),
          },
        }),
        "Import project",
      );
      setFloorIndex(0);
      setSelected(new Set());
      setCameraCommand((command) => ({ id: command.id + 1, type: "fit" }));
      setFileMenuOpen(false);
      announce(
        "Imported " +
          parsed.floors.length +
          (parsed.floors.length === 1 ? " level" : " levels"),
      );
    } catch {
      announce("The project file could not be read");
    }
  };

  useEffect(() => {
    if (!contextMenu) return;
    const close = (event: PointerEvent) => {
      if (!contextRef.current?.contains(event.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [contextMenu]);

  useEffect(() => {
    if (!fileMenuOpen && !levelMenuOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!target.closest(".file-menu-wrap")) setFileMenuOpen(false);
      if (!target.closest(".viewport-level")) setLevelMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [fileMenuOpen, levelMenuOpen]);

  useEffect(() => {
    if (!fileMenuOpen) return;
    const frame = requestAnimationFrame(() => {
      fileMenuRef.current
        ?.querySelector<HTMLButtonElement>("[role='menuitem']")
        ?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [fileMenuOpen]);

  useEffect(() => {
    const shortcuts: Record<string, ViewportTool> = {
      v: "select",
      h: "pan",
      b: "floor",
      r: "room",
      t: "floor-biome",
      y: "wall-biome",
      w: "water",
      l: "lava",
      g: "elevation",
      d: "door",
      k: "connector",
      n: "dungeon-entrance",
      o: "dungeon-exit",
      p: "feature",
      i: "lighting",
      x: "erase",
      q: "erase-features",
      u: "erase-lighting",
      j: "erase-structures",
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.matches("input, select, textarea, [contenteditable='true']")
      ) {
        return;
      }
      if (shortcutOpen) {
        if (event.key === "Escape") setShortcutOpen(false);
        return;
      }
      if (unsavedWarningOpen) {
        if (event.key === "Escape") setUnsavedWarningOpen(false);
        return;
      }
      if (generatorOpen) {
        if (event.key === "Escape") {
          setGeneratorOpen(false);
          setInspectorMode("context");
        }
        return;
      }
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && key === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (event.key === "1") {
        setViewMode("top");
        return;
      }
      if (event.key === "2") {
        setViewMode("iso");
        return;
      }
      if (event.key === "3") {
        setViewMode("orbit");
        return;
      }
      if (event.key === "PageUp") {
        event.preventDefault();
        setFloorIndex((index) => Math.max(0, index - 1));
        setSelected(new Set());
        return;
      }
      if (event.key === "PageDown") {
        event.preventDefault();
        setFloorIndex((index) => Math.min(floors.length - 1, index + 1));
        setSelected(new Set());
        return;
      }
      if (event.key === "Home" || key === "f") {
        setCameraCommand((command) => ({ id: command.id + 1, type: "fit" }));
        return;
      }
      if (event.key === "?") {
        setShortcutOpen(true);
        return;
      }
      if (event.key === "Escape") {
        setShortcutOpen(false);
        setContextMenu(null);
        setLevelMenuOpen(false);
        setFileMenuOpen(false);
        setSelected(new Set());
        return;
      }
      const nextTool = shortcuts[key];
      if (nextTool) {
        changeTool(nextTool);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [floors.length, generatorOpen, redo, shortcutOpen, undo, unsavedWarningOpen]);

  const setupLabels =
    generatorMode === "blank"
      ? ["Start", "Details", "Review"]
      : generatorMode === "template"
        ? ["Start", "Biome", "Layout", "Review"]
        : generatorMode === "random"
          ? ["Start", "Environment", "Structure", "Style", "Review"]
          : ["Start"];
  const activeDungeonTemplate =
    DUNGEON_TEMPLATES.find((template) => template.id === selectedDungeonTemplate) ??
    DUNGEON_TEMPLATES[0];
  const mixedBiome =
    selectedTiles.length > 1 &&
    selectedTiles.some((tile) => tile.biome !== selectedTiles[0].biome);
  const mixedElevation =
    selectedTiles.length > 1 &&
    selectedTiles.some(
      (tile) => tile.elevation !== selectedTiles[0].elevation,
    );
  const fallbackInfoIndex = currentFloor.tiles.findIndex(
    (tile) => tile.kind !== "void",
  );
  const activeInfoIndex =
    infoTileIndex !== null && currentFloor.tiles[infoTileIndex]
      ? infoTileIndex
      : selectedIndices[0] ?? (fallbackInfoIndex >= 0 ? fallbackInfoIndex : 0);
  const hoveredInfoTile = currentFloor.tiles[activeInfoIndex];
  const resolvedInfoIndex =
    hoveredInfoTile?.featureAnchor ??
    hoveredInfoTile?.lightAnchor ??
    activeInfoIndex;
  const infoTile = currentFloor.tiles[resolvedInfoIndex];
  const infoX = resolvedInfoIndex % currentFloor.width;
  const infoY = Math.floor(resolvedInfoIndex / currentFloor.width);
  const infoRoom = infoTile?.roomId
    ? currentFloor.rooms.find((room) => room.id === infoTile.roomId)
    : undefined;
  const infoConnector = currentFloor.connectors.find(
    (connector) => connector.x === infoX && connector.y === infoY,
  );
  const activeInfoFeature = FEATURES.find(
    (feature) => feature.id === infoTile?.feature,
  );
  const retiredInfoFeature = activeInfoFeature
    ? undefined
    : EXPANSION_OBJECT_ASSETS.find((feature) => feature.id === infoTile?.feature);
  const infoFeature = activeInfoFeature ??
    (retiredInfoFeature
      ? { ...retiredInfoFeature, label: `${retiredInfoFeature.label} (Retired)` }
      : undefined);
  const infoStructure = DUNGEON_STRUCTURES.find(
    (structure) => structure.id === infoTile?.feature,
  );
  const activeInfoLight = LIGHTING_OPTIONS.find(
    (light) => light.id === infoTile?.lightFixture,
  );
  const retiredInfoLight = activeInfoLight
    ? undefined
    : EXPANSION_LIGHT_ASSETS.find(
        (light) => light.id === infoTile?.lightFixture,
      );
  const infoLight = activeInfoLight ??
    (retiredInfoLight
      ? { ...retiredInfoLight, label: `${retiredInfoLight.label} (Retired)` }
      : undefined);
  const infoConnectorType = CONNECTOR_OPTIONS.find(
    (connector) => connector.id === infoTile?.feature,
  );
  const infoDestination = infoConnector?.targetFloorId
    ? floors.find((floor) => floor.id === infoConnector.targetFloorId)
    : undefined;
  const infoIsLiquid = infoTile?.kind === "water" || infoTile?.kind === "lava";
  const connectedNeighborCount = infoIsLiquid
    ? [
        [infoX - 1, infoY],
        [infoX + 1, infoY],
        [infoX, infoY - 1],
        [infoX, infoY + 1],
      ].filter(([x, y]) => {
        if (x < 0 || y < 0 || x >= currentFloor.width || y >= currentFloor.height) {
          return false;
        }
        const neighbor = currentFloor.tiles[tileIndex(x, y, currentFloor.width)];
        return (
          infoTile.connected &&
          neighbor.connected &&
          neighbor.kind === infoTile.kind &&
          neighbor.biome === infoTile.biome &&
          neighbor.elevation === infoTile.elevation
        );
      }).length
    : 0;
  return (
    <main className="studio-shell">
      <header className="command-bar">
        <button
          className="studio-brand"
          onClick={openGenerator}
          aria-label="Open new dungeon wizard"
        >
          <span className="brand-cube"><Box size={19} /></span>
          <span>
            <strong>MYTHGRID</strong>
            <small>3D dungeon studio</small>
          </span>
        </button>

        <div className="project-state">
          <span className={dirty ? "state-dot is-dirty" : "state-dot"} />
          <span>
            {options.projectName || "Untitled Dungeon"} · {dirty ? "Unsaved changes" : "Project saved"}
          </span>
        </div>

        <div className="history-controls">
          <button
            disabled={!historyUi.canUndo}
            onClick={undo}
            data-tip={
              "Undo " +
              historyUi.undoLabel +
              " · Ctrl+Z"
            }
            aria-label="Undo"
          >
            <Undo2 size={16} />
          </button>
          <button
            disabled={!historyUi.canRedo}
            onClick={redo}
            data-tip="Redo · Ctrl+Shift+Z"
            aria-label="Redo"
          >
            <Redo2 size={16} />
          </button>
        </div>

        <div className="camera-bar" role="toolbar" aria-label="3D camera controls">
          <div className="segmented">
            <button
              className={viewMode === "top" ? "is-active" : ""}
              onClick={() => setViewMode("top")}
              aria-pressed={viewMode === "top"}
              aria-label="Top-down camera"
            >
              <Grid3X3 size={14} /> <span className="command-label">Top-down</span>
            </button>
            <button
              className={viewMode === "iso" ? "is-active" : ""}
              onClick={() => setViewMode("iso")}
              aria-pressed={viewMode === "iso"}
              aria-label="Isometric camera"
            >
              <Move3D size={14} /> <span className="command-label">Isometric</span>
            </button>
            <button
              className={viewMode === "orbit" ? "is-active" : ""}
              onClick={() => setViewMode("orbit")}
              aria-pressed={viewMode === "orbit"}
              aria-label="Orbit camera"
              title="Rotate with the Pan tool or Alt-drag"
            >
              <RotateCw size={14} /> <span className="command-label">Orbit</span>
            </button>
          </div>
          <button
            className="icon-command"
            onClick={() =>
              setCameraCommand((command) => ({
                id: command.id + 1,
                type: "zoom-out",
              }))
            }
            data-tip="Zoom out"
            aria-label="Zoom out"
          >
            <Minus size={15} />
          </button>
          <button
            className="icon-command"
            onClick={() =>
              setCameraCommand((command) => ({
                id: command.id + 1,
                type: "zoom-in",
              }))
            }
            data-tip="Zoom in"
            aria-label="Zoom in"
          >
            <Plus size={15} />
          </button>
          <button
            className="fit-command"
            onClick={() =>
              setCameraCommand((command) => ({
                id: command.id + 1,
                type: "fit",
              }))
            }
            data-tip="Fit level · Home"
          >
            Fit
          </button>
          <label className="wall-control">
            <BrickWall size={14} />
            <select
              value={wallVisibility}
              onChange={(event) =>
                setWallVisibility(event.target.value as WallVisibility)
              }
              aria-label="Wall visibility"
            >
              <option value="auto">Smart walls</option>
              <option value="full">Show all walls</option>
              <option value="hidden">Hide all walls</option>
            </select>
          </label>
          <button
            className={showGrid ? "icon-command is-active" : "icon-command"}
            onClick={() => setShowGrid((visible) => !visible)}
            data-tip="Toggle floor grid"
            aria-label="Toggle floor grid"
            aria-pressed={showGrid}
          >
            <Grid3X3 size={15} />
          </button>
        </div>

        <div className="command-actions">
          <button
            className="shortcut-button"
            onClick={() => setShortcutOpen(true)}
            data-tip="Keyboard shortcuts · ?"
            aria-label="Keyboard shortcuts"
          >
            <Keyboard size={16} />
          </button>
          <div className="file-menu-wrap">
            <button
              ref={fileButtonRef}
              className="file-button"
              onClick={() => setFileMenuOpen((open) => !open)}
              aria-expanded={fileMenuOpen}
              aria-haspopup="menu"
              aria-label="File menu"
            >
              <Menu size={15} /> <span className="command-label">File</span> <ChevronDown size={13} />
            </button>
            {fileMenuOpen && (
              <div
                ref={fileMenuRef}
                className="file-menu"
                role="menu"
                aria-label="Project and export"
                onKeyDown={(event) => {
                  const items = Array.from(
                    event.currentTarget.querySelectorAll<HTMLButtonElement>(
                      "[role='menuitem']",
                    ),
                  );
                  const currentIndex = items.indexOf(
                    document.activeElement as HTMLButtonElement,
                  );
                  if (event.key === "Escape") {
                    event.preventDefault();
                    setFileMenuOpen(false);
                    fileButtonRef.current?.focus();
                    return;
                  }
                  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                    return;
                  }
                  event.preventDefault();
                  const nextIndex =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? items.length - 1
                        : event.key === "ArrowDown"
                          ? (currentIndex + 1 + items.length) % items.length
                          : (currentIndex - 1 + items.length) % items.length;
                  items[nextIndex]?.focus();
                }}
              >
                <div className="menu-label" role="presentation">Project</div>
                <button role="menuitem" onClick={() => fileInputRef.current?.click()}>
                  <Upload size={15} />
                  <span><strong>Open project</strong><small>Validated MYTHGRID JSON</small></span>
                </button>
                <button role="menuitem" onClick={exportJson}>
                  <FileJson size={15} />
                  <span><strong>Save project</strong><small>All levels and settings</small></span>
                </button>
                <div className="menu-rule" role="separator" />
                <div className="menu-label" role="presentation">Export current view</div>
                <button role="menuitem" onClick={exportPng}>
                  <ImageDown size={15} />
                  <span><strong>3D view PNG</strong><small>Current camera</small></span>
                </button>
                <button role="menuitem" onClick={exportSvg}>
                  <Grid3X3 size={15} />
                  <span><strong>Top-down SVG</strong><small>Current level</small></span>
                </button>
                <button role="menuitem" onClick={exportObj}>
                  <Box size={15} />
                  <span><strong>3D level OBJ</strong><small>Geometry export</small></span>
                </button>
              </div>
            )}
          </div>
          <button
            className="generate-command"
            onClick={openGenerator}
            aria-label="Create a new dungeon"
          >
            <Plus size={16} /> <span className="command-label">New Dungeon</span>
          </button>
          <button
            className="inspector-toggle"
            onClick={() => setInspectorOpen((open) => !open)}
            aria-label={inspectorOpen ? "Close inspector" : "Open inspector"}
            data-tip={inspectorOpen ? "Close inspector" : "Open inspector"}
          >
            {inspectorOpen ? (
              <PanelRightClose size={17} />
            ) : (
              <PanelRightOpen size={17} />
            )}
          </button>
        </div>
      </header>

      <section
        className={
          inspectorOpen && !generatorOpen
            ? "studio-workspace"
            : "studio-workspace inspector-closed"
        }
      >
        <nav className="group-rail" aria-label="Editor tool groups">
          {TOOL_GROUPS.map((group, groupIndex) => {
            const Icon = group.icon;
            const active = activeGroup === group.id;
            return (
              <Fragment key={group.id}>
                {groupIndex === 2 && (
                  <button
                    className={inspectorMode === "levels" ? "is-active" : ""}
                    onClick={() => {
                      setInspectorMode("levels");
                      setInspectorOpen(true);
                    }}
                    aria-pressed={inspectorMode === "levels"}
                    data-tip="Level manager"
                  >
                    <Layers3 size={19} />
                    <span>Levels</span>
                  </button>
                )}
                <button
                  className={active && inspectorMode !== "levels" ? "is-active" : ""}
                  onClick={() => {
                    setActiveGroup(group.id);
                    if (!group.tools.some((entry) => entry.id === tool)) {
                      changeTool(group.tools[0].id);
                    } else {
                      setInspectorMode("context");
                    }
                  }}
                  aria-pressed={active && inspectorMode !== "levels"}
                  data-tip={group.label}
                >
                  <Icon size={19} />
                  <span>{group.label}</span>
                </button>
              </Fragment>
            );
          })}
        </nav>

        <section className="viewport-column">
          <div className="tool-options" aria-label="Active tool options">
            <div
              className="subtools"
              role="toolbar"
              aria-label={
                activeGroup === "lighting"
                  ? "Lighting controls"
                  : activeGroupDefinition.label + " tools"
              }
            >
              {activeGroup === "lighting"
                ? (
                  <>
                    <button
                      className={tool === "lighting" ? "is-active" : ""}
                      onClick={chooseGlobalLighting}
                      aria-pressed={tool === "lighting"}
                      title="Global illumination, exposure, and atmosphere"
                    >
                      <Sun size={15} />
                      <span>Global lighting</span>
                    </button>
                  </>
                )
                : activeGroupDefinition.tools.map((definition) => {
                    const Icon = definition.icon;
                    return (
                      <button
                        key={definition.id}
                        className={tool === definition.id ? "is-active" : ""}
                        onClick={() => changeTool(definition.id)}
                        aria-pressed={tool === definition.id}
                        aria-label={definition.label}
                        title={
                          definition.label +
                          " · " +
                          definition.shortcut +
                          ". " +
                          definition.hint
                        }
                      >
                        <Icon size={15} />
                        <span>{definition.label}</span>
                        <kbd>{definition.shortcut}</kbd>
                      </button>
                    );
                  })}
            </div>

            <div className="inline-options">
              {isSelectionTool(tool) && (
                <label>
                  <span>Selection</span>
                  <select
                    value={selectionMode}
                    onChange={(event) =>
                      setSelectionMode(event.target.value as SelectionMode)
                    }
                  >
                    <option value="rectangle">Rectangle</option>
                    <option value="room">Whole room</option>
                    <option value="connected">Connected region</option>
                  </select>
                </label>
              )}
              {!isSelectionTool(tool) && ![
                "pan",
                "room",
                "connector",
                "feature",
                "door",
                "dungeon-entrance",
                "dungeon-exit",
                "lighting",
              ].includes(tool) && (
                <label className="brush-size">
                  <span>Brush</span>
                  <input
                    type="range"
                    min="1"
                    max="6"
                    value={brushRadius}
                    onChange={(event) =>
                      setBrushRadius(Number(event.target.value))
                    }
                  />
                  <output>{brushRadius}</output>
                </label>
              )}
              {(tool === "water" || tool === "lava") && (
                <button
                  className="inline-value"
                  onClick={() => {
                    if (tool === "water") {
                      setWaterEdgeStyle((style) =>
                        style === "organic" ? "tile" : "organic",
                      );
                    } else {
                      setLavaEdgeStyle((style) =>
                        style === "organic" ? "tile" : "organic",
                      );
                    }
                  }}
                  aria-label={
                    "Use " +
                    (tool === "water"
                      ? waterEdgeStyle === "organic"
                        ? "square tile"
                        : "organic dynamic"
                      : lavaEdgeStyle === "organic"
                        ? "square tile"
                        : "organic dynamic") +
                    " liquid edges"
                  }
                  title="Toggle between organic dynamic edges and square tile edges"
                >
                  <Waves size={14} />
                  {(
                    tool === "water" ? waterEdgeStyle : lavaEdgeStyle
                  ) === "organic"
                    ? "Organic edges"
                    : "Tile edges"}
                </button>
              )}
              {tool === "elevation" && (
                <div className="mini-segmented">
                  {(["raise", "lower", "absolute"] as ElevationMode[]).map(
                    (mode) => (
                      <button
                        key={mode}
                        className={elevationMode === mode ? "is-active" : ""}
                        onClick={() => setElevationMode(mode)}
                        aria-pressed={elevationMode === mode}
                      >
                        {mode}
                      </button>
                    ),
                  )}
                </div>
              )}
              {tool === "room" && (
                <>
                  <button
                    className="inline-value"
                    onClick={() => setRoomRotation((rotation) => (rotation + 90) % 360)}
                  >
                    <RotateCw size={14} /> {roomRotation}°
                  </button>
                  <div className="mini-segmented">
                    <button
                      className={roomMode === "merge" ? "is-active" : ""}
                      onClick={() => setRoomMode("merge")}
                      aria-pressed={roomMode === "merge"}
                    >
                      Merge
                    </button>
                    <button
                      className={roomMode === "replace" ? "is-active" : ""}
                      onClick={() => setRoomMode("replace")}
                      aria-pressed={roomMode === "replace"}
                    >
                      Replace
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="viewport-stage">
            <DungeonViewport3D
              floor={currentFloor}
              selected={selected}
              tool={tool}
              viewMode={viewMode}
              wallVisibility={wallVisibility}
              showGrid={showGrid}
              styles={options.styles}
              brushRadius={brushRadius}
              selectionMode={selectionMode}
              roomPreview={{
                width: activeRoomTemplate.width,
                height: activeRoomTemplate.height,
                shape: activeRoomTemplate.shape,
              }}
              featurePreview={
                tool === "feature"
                  ? {
                      id: String(selectedFeatureDefinition.id),
                      kind: selectedFeatureDefinition.kind === "light" ? "light" : "feature",
                      rotation: featureRotation,
                      appearance: {
                        biome: featureBiome,
                        hue: featureHue,
                        saturation: featureSaturation,
                        rotation: featureRotation,
                        variation: featureVariation,
                        variant: 0,
                      },
                    }
                  : tool === "lighting" && lightingPanel === "fixtures"
                    ? {
                        id: String(lightType),
                        kind: "light",
                        rotation: featureRotation,
                        appearance: {
                          biome: featureBiome,
                          hue: featureHue,
                          saturation: featureSaturation,
                          rotation: featureRotation,
                          variation: featureVariation,
                          variant: 0,
                        },
                    }
                  : tool === "connector"
                      ? { id: connectorKind, kind: "feature", rotation: featureRotation }
                      : tool === "door" || tool === "dungeon-entrance" || tool === "dungeon-exit"
                        ? { id: tool, kind: "feature", rotation: featureRotation }
                        : undefined
              }
              cameraCommand={cameraCommand}
              globalLighting={globalLighting}
              maxDynamicLights={24}
              lightingPlacementEnabled={lightingPanel === "fixtures"}
              resolveMoveTarget={resolveMoveTarget}
              onMovePlacement={movePlacement}
              onPreviewRotationChange={setFeatureRotation}
              onSelectionChange={(next) => {
                const filtered = selectForActiveTool(next);
                if (filtered.size) {
                  setInfoTileIndex(filtered.values().next().value ?? null);
                  setInspectorMode("context");
                  setInspectorOpen(true);
                }
              }}
              onPaint={handlePaint}
              onContextMenu={(state) => {
                if (!selected.has(state.index)) {
                  updateSelection(new Set([state.index]));
                }
                setContextMenu(state);
              }}
              onDropRoom={(templateId, x, y) => {
                const source =
                  ROOM_TEMPLATES.find((entry) => entry.id === templateId) ||
                  activeRoomTemplate;
                const template =
                  roomRotation % 180 === 0
                    ? source
                    : {
                        ...source,
                        width: source.height,
                        height: source.width,
                      };
                setActiveTemplate(source.id);
                placeRoom(template, x, y);
              }}
              onHoverChange={(next) => {
                setHovered(next);
                if (next) setInfoTileIndex(next.index);
              }}
              onCanvasReady={(canvas) => {
                renderCanvasRef.current = canvas;
              }}
            />

            <div className="viewport-level">
              <button
                onClick={() => setLevelMenuOpen((open) => !open)}
                aria-expanded={levelMenuOpen}
                aria-haspopup="menu"
                aria-label="Choose dungeon level"
              >
                <Layers3 size={15} />
                <span>
                  <strong>
                    {safeFloorIndex === 0 ? "B1" : "B" + (safeFloorIndex + 1)}
                  </strong>
                  <small>{currentFloor.name}</small>
                </span>
                <ChevronDown size={14} />
              </button>
              {levelMenuOpen && (
                <div className="level-menu">
                  {floors.map((floor, index) => (
                    <button
                      key={floor.id}
                      className={safeFloorIndex === index ? "is-active" : ""}
                      onClick={() => {
                        setFloorIndex(index);
                        setSelected(new Set());
                        setLevelMenuOpen(false);
                        setCameraCommand((command) => ({
                          id: command.id + 1,
                          type: "fit",
                        }));
                      }}
                    >
                      <span>{index === 0 ? "B1" : "B" + (index + 1)}</span>
                      <strong>{floor.name}</strong>
                      <small>{floor.connectors.length} links</small>
                    </button>
                  ))}
                  <button
                    className="add-level-item"
                    onClick={() => {
                      addLinkedLevel();
                      setLevelMenuOpen(false);
                    }}
                  >
                    <Plus size={14} /> Create linked level
                  </button>
                </div>
              )}
            </div>

            <div className="scene-badges">
              <span><BrickWall size={12} /> {wallVisibility === "auto" ? "Smart cutaway" : wallVisibility === "full" ? "All walls" : "Walls hidden"}</span>
            </div>

            {infoTile && (
              <section
                className={
                  infoCardCollapsed
                    ? "tile-info-card is-collapsed"
                    : "tile-info-card"
                }
                aria-label="Tile information"
              >
                <button
                  className="tile-info-heading"
                  onClick={() => setInfoCardCollapsed((collapsed) => !collapsed)}
                  aria-expanded={!infoCardCollapsed}
                >
                  <span
                    className="hover-swatch"
                    style={
                      {
                        "--hover-color": BIOME_BY_ID[infoTile.biome].color,
                      } as CSSProperties
                    }
                  />
                  <span>
                    <small>Tile {infoX}, {infoY}</small>
                    <strong>{infoRoom?.name ?? BIOME_BY_ID[infoTile.biome].label}</strong>
                  </span>
                  <ChevronDown size={14} />
                </button>
                {!infoCardCollapsed && (
                  <div className="tile-info-content">
                    <dl className="tile-info-metrics">
                      <div>
                        <dt>Surface</dt>
                        <dd>{infoTile.kind === "void" ? "Empty space" : infoTile.kind}</dd>
                      </div>
                      <div>
                        <dt>Elevation</dt>
                        <dd>{infoTile.elevation > 0 ? "+" : ""}{infoTile.elevation * 5} ft</dd>
                      </div>
                      <div>
                        <dt>Floor material</dt>
                        <dd>
                          {SURFACE_STYLES.find((style) => style.id === infoTile.floorStyle)?.label ?? BIOME_BY_ID[infoTile.biome].label}
                        </dd>
                      </div>
                      <div>
                        <dt>Wall material</dt>
                        <dd>
                          {SURFACE_STYLES.find((style) => style.id === infoTile.wallStyle)?.label ?? BIOME_BY_ID[infoTile.wallBiome ?? infoTile.biome].label}
                        </dd>
                      </div>
                      <div>
                        <dt>Biome pairing</dt>
                        <dd>{BIOME_BY_ID[infoTile.biome].label} / {BIOME_BY_ID[infoTile.wallBiome ?? infoTile.biome].label}</dd>
                      </div>
                      {infoIsLiquid && (
                        <div>
                          <dt>Connections</dt>
                          <dd>{infoTile.connected ? `${connectedNeighborCount} smooth edges` : "Disconnected"}</dd>
                        </div>
                      )}
                    </dl>
                    <div className="tile-object-list">
                      <span>Objects on this tile</span>
                      {infoFeature && (
                        <div><Sparkles size={13} /><span><strong>{infoFeature.label}</strong><small>{infoFeature.description}{infoTile.featureConfig ? ` · ${BIOME_BY_ID[infoTile.featureConfig.biome].label} · ${infoTile.featureConfig.variation}% variation` : ""}</small></span></div>
                      )}
                      {infoStructure && (
                        <div><DoorOpen size={13} /><span><strong>{infoStructure.label}</strong><small>{infoTile.featureConfig ? `${infoTile.featureConfig.rotation ?? 0}° rotation` : "Placed structure"}</small></span></div>
                      )}
                      {infoTile.feature === "door" && (
                        <div><DoorOpen size={13} /><span><strong>{infoTile.door?.style ?? "Wood"} door</strong><small>{infoTile.door?.state ?? "closed"} · {infoTile.door?.orientation ?? "automatic orientation"}</small></span></div>
                      )}
                      {infoConnectorType && (
                        <div><Link2 size={13} /><span><strong>{infoConnectorType.label}</strong><small>{infoDestination ? `Links to ${infoDestination.name}` : "Unlinked entrance or exit"}</small></span></div>
                      )}
                      {infoLight && (
                        <div><Lightbulb size={13} /><span><strong>{infoLight.label}</strong><small>{infoTile.light?.intensity.toFixed(1) ?? infoLight.intensity.toFixed(1)} brightness · {infoTile.light?.radius ?? infoLight.radius} tile range{infoTile.lightFeatureConfig ? ` · ${BIOME_BY_ID[infoTile.lightFeatureConfig.biome].label}` : ""}</small></span></div>
                      )}
                      {(infoTile.kind === "water" || infoTile.kind === "lava") && (
                        <div><Waves size={13} /><span><strong>{infoTile.kind === "water" ? "Water pool" : "Lava flow"}</strong><small>{infoTile.liquid?.edgeStyle === "tile" ? "Square tile edges" : "Dynamic organic edges"} · {Math.round((infoTile.liquid?.opacity ?? 1) * 100)}% opacity</small></span></div>
                      )}
                      {!infoFeature && !infoStructure && infoTile.feature !== "door" && !infoConnectorType && !infoLight && infoTile.kind !== "water" && infoTile.kind !== "lava" && (
                        <p>No placed objects</p>
                      )}
                    </div>
                  </div>
                )}
              </section>
            )}

            <div className="viewport-status" role="status" aria-live="polite">
              <span className="active-status">
                {(() => {
                  const Icon = activeTool.icon;
                  return <Icon size={13} />;
                })()}
                <strong>
                  {tool === "lighting" && lightingPanel === "global"
                    ? "Global lighting"
                    : activeTool.label}
                </strong>
                <span>
                  {tool === "lighting" && lightingPanel === "global"
                    ? "Adjust scene-wide illumination without painting tiles."
                    : activeTool.hint}
                </span>
              </span>
              <span className="status-center">
                <MousePointer2 size={12} />
                {tool === "pan" && viewMode === "orbit"
                  ? "Left drag rotates"
                  : tool === "select-feature" || tool === "select-structure"
                    ? "Drag objects to move · Shift drag selects"
                    : isSelectionTool(tool)
                      ? "Left drag selects"
                    : "Drag previews · release applies"}
                <span className="status-divider" />
                <Hand size={12} /> Middle drag pans
                <span className="status-divider" />
                {viewMode === "orbit"
                  ? "Wheel zooms · Ctrl+wheel rotates preview · Alt drag rotates"
                  : "Wheel zooms · Ctrl+wheel rotates preview"}
              </span>
              <span>
                {selected.size
                  ? selected.size + " selected"
                  : hovered
                    ? "Tile " + hovered.x + "," + hovered.y
                    : status}
              </span>
            </div>
          </div>
        </section>

        {unsavedWarningOpen && (
          <div className="modal-backdrop" role="presentation">
            <section
              className="unsaved-warning-dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="unsaved-warning-title"
              aria-describedby="unsaved-warning-copy"
            >
              <span className="warning-dialog-icon"><FileJson size={22} /></span>
              <div>
                <small>UNSAVED DUNGEON</small>
                <h2 id="unsaved-warning-title">Save before starting over?</h2>
                <p id="unsaved-warning-copy">
                  You have unsaved changes in {options.projectName || "the current dungeon"}.
                  Starting a new dungeon can replace this work.
                </p>
              </div>
              <div className="warning-dialog-actions">
                <button
                  className="secondary-action"
                  autoFocus
                  onClick={() => setUnsavedWarningOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="primary-action"
                  onClick={() => {
                    setUnsavedWarningOpen(false);
                    launchGenerator();
                  }}
                >
                  Continue to New Dungeon
                </button>
              </div>
            </section>
          </div>
        )}

        {generatorOpen && (
          <button
            className="generator-backdrop"
            onClick={() => {
              setGeneratorOpen(false);
              setInspectorMode("context");
            }}
            aria-label="Cancel new dungeon"
          />
        )}

        {(inspectorOpen || generatorOpen) && (
          <aside
            className={
              generatorOpen
                ? "context-inspector generator-dialog"
                : "context-inspector"
            }
            role={generatorOpen ? "dialog" : undefined}
            aria-modal={generatorOpen ? true : undefined}
            aria-label={generatorOpen ? "New dungeon wizard" : undefined}
          >
            <header className="inspector-heading">
              <span>
                <small>
                  {inspectorMode === "generate"
                    ? "NEW DUNGEON"
                    : inspectorMode === "library"
                      ? "ROOM LIBRARY"
                      : inspectorMode === "levels"
                        ? "LEVEL MANAGER"
                        : tool === "lighting" && lightingPanel === "global"
                          ? "SCENE SETTINGS"
                          : isSelectionTool(tool) && selected.size
                          ? "SELECTION"
                          : "TOOL SETTINGS"}
                </small>
                <strong>
                  {inspectorMode === "generate"
                    ? setupLabels[setupStep]
                    : inspectorMode === "library"
                      ? "Place a room"
                      : inspectorMode === "levels"
                        ? currentFloor.name
                        : tool === "lighting" && lightingPanel === "global"
                          ? "Global lighting"
                          : activeTool.label}
                </strong>
              </span>
              <button
                onClick={() => {
                  if (generatorOpen) {
                    setGeneratorOpen(false);
                    setInspectorMode("context");
                  } else {
                    setInspectorOpen(false);
                  }
                }}
                aria-label="Close inspector"
              >
                <X size={16} />
              </button>
            </header>

            {inspectorMode === "generate" && (
              <div className="inspector-content">
                <nav
                  className="setup-steps"
                  aria-label="New dungeon steps"
                  style={{ gridTemplateColumns: `repeat(${setupLabels.length}, minmax(0, 1fr))` }}
                >
                  {setupLabels.map((label, index) => (
                    <button
                      key={label}
                      className={setupStep === index ? "is-active" : ""}
                      onClick={() => setSetupStep(index)}
                      aria-current={setupStep === index ? "step" : undefined}
                    >
                      <span>{index + 1}</span>
                      {label}
                    </button>
                  ))}
                </nav>

                {setupStep === 0 && (
                  <div className="form-stack">
                    <div className="intro-copy">
                      Choose how this dungeon should begin. Blank projects give
                      you an empty canvas, templates provide a handcrafted
                      layout, and random generation keeps the full procedural
                      workflow.
                    </div>
                    <div className="new-dungeon-choices">
                      <button
                        type="button"
                        onClick={() => {
                          setGeneratorMode("blank");
                          setGeneratorDraft((current) => ({
                            ...current,
                            projectName: "Untitled Dungeon",
                          }));
                          setSetupStep(1);
                        }}
                      >
                        <span className="choice-icon"><Grid3X3 size={22} /></span>
                        <span><strong>Blank</strong><small>Start with empty levels and build every room yourself.</small></span>
                        <i>Canvas, levels, and name</i>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGeneratorMode("template");
                          setSetupStep(1);
                        }}
                      >
                        <span className="choice-icon"><Layers3 size={22} /></span>
                        <span><strong>Templates</strong><small>Choose a biome, then begin from a polished dungeon layout.</small></span>
                        <i>{DUNGEON_TEMPLATES.length} handcrafted layouts</i>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setGeneratorMode("random");
                          setSetupStep(1);
                        }}
                      >
                        <span className="choice-icon"><Dices size={22} /></span>
                        <span><strong>Random generation</strong><small>Use seeds, terrain controls, structure, and style settings.</small></span>
                        <i>Full procedural wizard</i>
                      </button>
                    </div>
                  </div>
                )}

                {generatorMode === "blank" && setupStep === 1 && (
                  <div className="form-stack">
                    <div className="intro-copy">
                      Name the project and set the empty canvas shared by every
                      level. You can add rooms and connectors in the editor.
                    </div>
                    <label>
                      <span>Project name</span>
                      <input
                        value={generatorDraft.projectName || ""}
                        maxLength={80}
                        autoFocus
                        onChange={(event) => updateOptions({ projectName: event.target.value })}
                        placeholder="Untitled Dungeon"
                      />
                    </label>
                    <div className="two-column-fields">
                      <label>
                        <span>Canvas width</span>
                        <input
                          type="number"
                          min={MIN_CANVAS_SIZE}
                          max={MAX_CANVAS_SIZE}
                          value={generatorDraft.width}
                          onChange={(event) => updateOptions({
                            width: clamp(
                              Number(event.target.value),
                              MIN_CANVAS_SIZE,
                              MAX_CANVAS_SIZE,
                            ),
                          })}
                        />
                      </label>
                      <label>
                        <span>Canvas height</span>
                        <input
                          type="number"
                          min={MIN_CANVAS_SIZE}
                          max={MAX_CANVAS_SIZE}
                          value={generatorDraft.height}
                          onChange={(event) => updateOptions({
                            height: clamp(
                              Number(event.target.value),
                              MIN_CANVAS_SIZE,
                              MAX_CANVAS_SIZE,
                            ),
                          })}
                        />
                      </label>
                    </div>
                    <label className="range-control">
                      <span>Levels <output>{generatorDraft.levels}</output></span>
                      <input
                        type="range"
                        min="1"
                        max="8"
                        value={generatorDraft.levels}
                        onChange={(event) => updateOptions({ levels: Number(event.target.value) })}
                      />
                    </label>
                  </div>
                )}

                {generatorMode === "blank" && setupStep === 2 && (
                  <div className="review-panel">
                    <div className="review-hero">
                      <Grid3X3 size={22} />
                      <strong>{generatorDraft.projectName?.trim() || "Untitled Dungeon"}</strong>
                      <span>A clean canvas ready for manual dungeon building.</span>
                    </div>
                    <dl>
                      <div><dt>Canvas</dt><dd>{generatorDraft.width} × {generatorDraft.height}</dd></div>
                      <div><dt>Levels</dt><dd>{generatorDraft.levels}</dd></div>
                      <div><dt>Starting tiles</dt><dd>Empty</dd></div>
                    </dl>
                  </div>
                )}

                {generatorMode === "template" && setupStep === 1 && (
                  <div className="form-stack">
                    <div className="intro-copy">
                      Select the visual biome for the entire template. Every
                      layout is biome-agnostic and will adopt this material set.
                    </div>
                    <fieldset className="biome-fieldset">
                      <legend>Template biome</legend>
                      <div className="biome-palette">
                        {BIOMES.map((biome) => (
                          <button
                            key={biome.id}
                            type="button"
                            className={generatorDraft.primaryBiome === biome.id ? "is-active" : ""}
                            style={{ "--biome": biome.color } as CSSProperties}
                            onClick={() => updateOptions({ primaryBiome: biome.id })}
                            aria-pressed={generatorDraft.primaryBiome === biome.id}
                            aria-label={`Select ${biome.label} biome`}
                          >
                            <Image
                              src={BIOME_ART_BY_ID[biome.id]}
                              alt=""
                              width={320}
                              height={320}
                              sizes="(max-width: 520px) 42vw, 144px"
                              draggable={false}
                              unoptimized
                            />
                            <span>{biome.label}</span>
                            <i aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                )}

                {generatorMode === "template" && setupStep === 2 && (
                  <div className="template-dungeon-grid">
                    {DUNGEON_TEMPLATES.map((template) => (
                      <button
                        key={template.id}
                        type="button"
                        className={selectedDungeonTemplate === template.id ? "is-active" : ""}
                        onClick={() => setSelectedDungeonTemplate(template.id)}
                        aria-pressed={selectedDungeonTemplate === template.id}
                      >
                        <span className="template-card-heading">
                          <strong>{template.name}</strong>
                          {selectedDungeonTemplate === template.id && <Check size={14} />}
                        </span>
                        <small>{template.description}</small>
                        <span className="template-card-meta">
                          <i>{template.width} × {template.height}</i>
                          <i>{template.levels.length} {template.levels.length === 1 ? "floor" : "floors"}</i>
                          <i>{template.character}</i>
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {generatorMode === "template" && setupStep === 3 && (
                  <div className="review-panel">
                    <div className="review-hero">
                      <Layers3 size={22} />
                      <strong>{activeDungeonTemplate.name}</strong>
                      <span>{activeDungeonTemplate.description}</span>
                    </div>
                    <dl>
                      <div><dt>Biome</dt><dd>{BIOME_BY_ID[generatorDraft.primaryBiome].label}</dd></div>
                      <div><dt>Canvas</dt><dd>{activeDungeonTemplate.width} × {activeDungeonTemplate.height}</dd></div>
                      <div><dt>Levels</dt><dd>{activeDungeonTemplate.levels.length}</dd></div>
                      <div><dt>Layout</dt><dd>{activeDungeonTemplate.character}</dd></div>
                    </dl>
                  </div>
                )}

                {generatorMode === "random" && setupStep === 1 && (
                  <div className="form-stack">
                    <div className="intro-copy">
                      Choose the base material language and how much water the
                      generator should carve automatically.
                    </div>
                    <label>
                      <span>Seed</span>
                      <div className="input-action">
                        <input
                          value={generatorDraft.seed}
                          onChange={(event) =>
                            updateOptions({
                              seed: event.target.value.toUpperCase(),
                            })
                          }
                        />
                        <button
                          onClick={() => updateOptions({ seed: freshSeed() })}
                          data-tip="Randomize seed"
                          aria-label="Randomize seed"
                        >
                          <Dices size={15} />
                        </button>
                      </div>
                    </label>
                    <fieldset className="biome-fieldset">
                      <legend>Primary biome</legend>
                      <div className="biome-palette">
                        {BIOMES.map((biome) => (
                          <button
                            key={biome.id}
                            type="button"
                            className={
                              generatorDraft.primaryBiome === biome.id ? "is-active" : ""
                            }
                            style={{ "--biome": biome.color } as CSSProperties}
                            onClick={() =>
                              updateOptions({ primaryBiome: biome.id })
                            }
                            aria-pressed={generatorDraft.primaryBiome === biome.id}
                            aria-label={`Select ${biome.label} biome`}
                          >
                            <Image
                              src={BIOME_ART_BY_ID[biome.id]}
                              alt=""
                              width={320}
                              height={320}
                              sizes="(max-width: 520px) 42vw, 144px"
                              draggable={false}
                              unoptimized
                            />
                            <span>{biome.label}</span>
                            <i aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <label className="range-control">
                      <span>
                        Automatic water
                        <output>{generatorDraft.waterCoverage}%</output>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="38"
                        value={generatorDraft.waterCoverage}
                        onChange={(event) =>
                          updateOptions({
                            waterCoverage: Number(event.target.value),
                          })
                        }
                      />
                    </label>
                  </div>
                )}

                {generatorMode === "random" && setupStep === 2 && (
                  <div className="form-stack">
                    <div className="intro-copy">
                      Set the grid footprint, room density, and linked depth of
                      the dungeon.
                    </div>
                    <div className="two-column-fields">
                      <label>
                        <span>Width</span>
                        <input
                          type="number"
                          min="20"
                          max={MAX_CANVAS_SIZE}
                          value={generatorDraft.width}
                          onChange={(event) =>
                            updateOptions({
                              width: clamp(
                                Number(event.target.value),
                                20,
                                MAX_CANVAS_SIZE,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        <span>Height</span>
                        <input
                          type="number"
                          min="16"
                          max={MAX_CANVAS_SIZE}
                          value={generatorDraft.height}
                          onChange={(event) =>
                            updateOptions({
                              height: clamp(
                                Number(event.target.value),
                                16,
                                MAX_CANVAS_SIZE,
                              ),
                            })
                          }
                        />
                      </label>
                    </div>
                    <label className="range-control">
                      <span>
                        Rooms per level
                        <output>{generatorDraft.roomCount}</output>
                      </span>
                      <input
                        type="range"
                        min="4"
                        max="22"
                        value={generatorDraft.roomCount}
                        onChange={(event) =>
                          updateOptions({
                            roomCount: Number(event.target.value),
                          })
                        }
                      />
                    </label>
                    <label className="range-control">
                      <span>
                        Linked levels
                        <output>{generatorDraft.levels}</output>
                      </span>
                      <input
                        type="range"
                        min="1"
                        max="8"
                        value={generatorDraft.levels}
                        onChange={(event) =>
                          updateOptions({
                            levels: Number(event.target.value),
                          })
                        }
                      />
                    </label>
                    <label className="range-control">
                      <span>
                        Natural ↔ built
                        <output>{generatorDraft.naturalness}% natural</output>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={generatorDraft.naturalness}
                        onChange={(event) =>
                          updateOptions({
                            naturalness: Number(event.target.value),
                          })
                        }
                      />
                    </label>
                    <label className="range-control">
                      <span>
                        Height variance
                        <output>{generatorDraft.heightVariance}%</output>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={generatorDraft.heightVariance}
                        onChange={(event) =>
                          updateOptions({
                            heightVariance: Number(event.target.value),
                          })
                        }
                      />
                      <small className="field-help">
                        Low values keep each room level and introduce only
                        occasional stepped transitions between rooms.
                      </small>
                    </label>
                  </div>
                )}

                {generatorMode === "random" && setupStep === 3 && (
                  <div className="style-sections">
                    <div className="intro-copy">
                      Choose one option per dimension. Every choice affects 3D
                      materials, geometry, props, or lighting.
                    </div>
                    {STYLE_GROUPS.map((group) => (
                      <section key={group.label}>
                        <span>{group.label}</span>
                        <div>
                          {group.values.map((style) => (
                            <button
                              key={style}
                              className={
                                generatorDraft.styles.includes(style)
                                  ? "is-active"
                                  : ""
                              }
                              onClick={() => toggleStyle(style)}
                              aria-pressed={generatorDraft.styles.includes(style)}
                            >
                              {generatorDraft.styles.includes(style) && (
                                <Check size={12} />
                              )}
                              {style}
                            </button>
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                )}

                {generatorMode === "random" && setupStep === 4 && (
                  <div className="review-panel">
                    <div className="review-hero">
                      <Sparkles size={22} />
                      <strong>{BIOME_BY_ID[generatorDraft.primaryBiome].label}</strong>
                      <span>{generatorDraft.styles.join(" · ") || "Neutral"}</span>
                    </div>
                    <dl>
                      <div><dt>Seed</dt><dd>{generatorDraft.seed}</dd></div>
                      <div><dt>Grid</dt><dd>{generatorDraft.width} × {generatorDraft.height}</dd></div>
                      <div><dt>Rooms</dt><dd>{generatorDraft.roomCount} per level</dd></div>
                      <div><dt>Levels</dt><dd>{generatorDraft.levels} linked floors</dd></div>
                      <div><dt>Water</dt><dd>{generatorDraft.waterCoverage}% target</dd></div>
                      <div><dt>Height variance</dt><dd>{generatorDraft.heightVariance}%</dd></div>
                    </dl>
                    <p>
                      Regenerating replaces all levels, but the entire operation
                      can be undone.
                    </p>
                  </div>
                )}

                {setupStep > 0 && <div className="setup-actions">
                  <button
                    className="secondary-action"
                    onClick={() => setSetupStep(Math.max(0, setupStep - 1))}
                  >
                    Back
                  </button>
                  {setupStep < setupLabels.length - 1 ? (
                    <button
                      className="primary-action"
                      onClick={() => setSetupStep(setupStep + 1)}
                    >
                      Continue
                    </button>
                  ) : (
                    <button className="primary-action" onClick={createNewDungeon}>
                      {generatorMode === "blank" ? <Grid3X3 size={15} /> : generatorMode === "template" ? <Layers3 size={15} /> : <WandSparkles size={15} />}
                      {generatorMode === "blank"
                        ? "Create blank dungeon"
                        : generatorMode === "template"
                          ? "Use this template"
                          : "Generate 3D dungeon"}
                    </button>
                  )}
                </div>}
              </div>
            )}

            {inspectorMode === "library" && (
              <div className="inspector-content">
                <div className="intro-copy">
                  Drag a room into the 3D scene, or choose one and click its
                  center tile. A world-space footprint previews placement.
                </div>
                <label className="compact-field">
                  <span>Room biome</span>
                  <select
                    value={paintBiome}
                    onChange={(event) =>
                      setPaintBiome(event.target.value as BiomeId)
                    }
                  >
                    {BIOMES.map((biome) => (
                      <option key={biome.id} value={biome.id}>
                        {biome.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="room-grid">
                  {ROOM_TEMPLATES.map((template, index) => (
                    <button
                      key={template.id}
                      draggable
                      className={
                        activeTemplate === template.id ? "is-active" : ""
                      }
                      onDragStart={(event) => {
                        event.dataTransfer.setData(
                          "application/x-mythgrid-room",
                          template.id,
                        );
                        event.dataTransfer.effectAllowed = "copy";
                      }}
                      onClick={() => {
                        setActiveTemplate(template.id);
                        changeTool("room");
                      }}
                    >
                      <span
                        className={"room-art art-" + (index % 6)}
                        aria-hidden="true"
                      />
                      <span>
                        <strong>{template.name}</strong>
                        <small>
                          {template.width} × {template.height} · {template.shape}
                        </small>
                      </span>
                      <span className="drag-grip">⋮⋮</span>
                    </button>
                  ))}
                </div>
                <div className="room-settings">
                  <button
                    onClick={() =>
                      setRoomRotation((rotation) => (rotation + 90) % 360)
                    }
                  >
                    <RotateCw size={14} /> Rotate {roomRotation}°
                  </button>
                  <div className="mini-segmented full">
                    <button
                      className={roomMode === "merge" ? "is-active" : ""}
                      onClick={() => setRoomMode("merge")}
                    >
                      Merge
                    </button>
                    <button
                      className={roomMode === "replace" ? "is-active" : ""}
                      onClick={() => setRoomMode("replace")}
                    >
                      Replace
                    </button>
                  </div>
                </div>
              </div>
            )}

            {inspectorMode === "levels" && (
              <div className="inspector-content">
                <div className="level-list">
                  {floors.map((floor, index) => (
                    <div
                      key={floor.id}
                      className={"level-list-item" + (safeFloorIndex === index ? " is-active" : "")}
                    >
                    <button
                      className="level-select-button"
                      onClick={() => {
                        setFloorIndex(index);
                        setSelected(new Set());
                      }}
                    >
                      <span>{index === 0 ? "B1" : "B" + (index + 1)}</span>
                      <span>
                        <strong>{floor.name}</strong>
                        <small>
                          {floor.rooms.length} rooms · {floor.connectors.length} connectors
                        </small>
                      </span>
                      {safeFloorIndex === index && <Eye size={14} />}
                    </button>
                    <button
                      className="level-delete-button"
                      disabled={floors.length <= 1}
                      onClick={() => {
                        if (window.confirm(`Delete ${floor.name}? This removes the level and its linked connectors.`)) {
                          deleteLevel(index);
                        }
                      }}
                      aria-label={`Delete ${floor.name}`}
                      title={floors.length <= 1 ? "A dungeon needs one level" : `Delete ${floor.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                    </div>
                  ))}
                </div>
                <button className="primary-action full" onClick={addLinkedLevel}>
                  <Plus size={15} /> Create linked level
                </button>
                <div className="section-divider" />
                <div className="form-stack">
                  <label>
                    <span>Connector type</span>
                    <select
                      value={connectorKind}
                      onChange={(event) =>
                        setConnectorKind(
                          event.target.value as ConnectorKind,
                        )
                      }
                    >
                      {CONNECTOR_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Destination level</span>
                    <select
                      value={effectiveConnectorTarget}
                      disabled={floors.length < 2}
                      onChange={(event) =>
                        setConnectorTarget(Number(event.target.value))
                      }
                    >
                      {floors.length < 2 && (
                        <option value={-1}>Create a linked level first</option>
                      )}
                      {floors.map((floor, index) => (
                        <option
                          key={floor.id}
                          value={index}
                          disabled={index === safeFloorIndex}
                        >
                          {index === 0 ? "B1" : "B" + (index + 1)} · {floor.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="secondary-action full"
                    onClick={() => changeTool("connector")}
                    disabled={floors.length < 2}
                  >
                    <Link2 size={14} /> Place linked connector
                  </button>
                </div>
              </div>
            )}

            {inspectorMode === "context" && (
              <div className="inspector-content">
                {isSelectionTool(tool) && selected.size ? (
                  <>
                    <div className="selection-summary">
                      <span>
                        <strong>{selected.size}</strong>
                        <small>{selected.size === 1 ? "tile" : "tiles"}</small>
                      </span>
                      <span>
                        <strong>
                          {mixedBiome
                            ? "Mixed"
                            : selectedTiles[0]
                              ? BIOME_BY_ID[selectedTiles[0].biome].label
                              : "—"}
                        </strong>
                        <small>biome</small>
                      </span>
                      <span>
                        <strong>
                          {mixedElevation
                            ? "Mixed"
                            : selectedTiles[0]
                              ? selectedTiles[0].elevation * 5 + " ft"
                              : "—"}
                        </strong>
                        <small>elevation</small>
                      </span>
                    </div>
                    <div className="scope-tabs">
                      {(["selection", "room", "level", "dungeon"] as SelectionScope[]).map(
                        (scope) => (
                          <button
                            key={scope}
                            className={
                              selectionScope === scope ? "is-active" : ""
                            }
                            disabled={
                              scope === "room" && !selectedTiles[0]?.roomId
                            }
                            onClick={() => setSelectionScope(scope)}
                            aria-pressed={selectionScope === scope}
                          >
                            {scope}
                          </button>
                        ),
                      )}
                    </div>
                    <div className="form-stack">
                      <label>
                        <span>Surface</span>
                        <select
                          value={tileKind}
                          onChange={(event) =>
                            setTileKind(event.target.value as TileKind)
                          }
                        >
                          <option value="floor">Walkable floor</option>
                          <option value="water">Water</option>
                          <option value="lava">Lava</option>
                          <option value="void">Void</option>
                        </select>
                      </label>
                      <label>
                        <span>Floor biome</span>
                        <select
                          value={paintBiome}
                          onChange={(event) =>
                            setPaintBiome(event.target.value as BiomeId)
                          }
                        >
                          {BIOMES.map((biome) => (
                            <option key={biome.id} value={biome.id}>
                              {biome.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Wall biome</span>
                        <select
                          value={paintWallBiome}
                          onChange={(event) =>
                            setPaintWallBiome(event.target.value as BiomeId)
                          }
                        >
                          {BIOMES.map((biome) => (
                            <option key={biome.id} value={biome.id}>{biome.label}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Floor style</span>
                        <select value={paintFloorStyle} onChange={(event) => setPaintFloorStyle(event.target.value as SurfaceStyleId)}>
                          {SURFACE_STYLES.filter((style) => style.layer !== "wall").map((style) => <option key={style.id} value={style.id}>{style.label}</option>)}
                        </select>
                      </label>
                      <label>
                        <span>Wall style</span>
                        <select value={paintWallStyle} onChange={(event) => setPaintWallStyle(event.target.value as SurfaceStyleId)}>
                          {SURFACE_STYLES.filter((style) => style.layer !== "floor").map((style) => <option key={style.id} value={style.id}>{style.label}</option>)}
                        </select>
                      </label>
                      <label className="range-control">
                        <span>
                          Elevation
                          <output>
                            {paintElevation > 0 ? "+" : ""}
                            {paintElevation * 5} ft
                          </output>
                        </span>
                        <input
                          type="range"
                          min="-3"
                          max="6"
                          value={paintElevation}
                          onChange={(event) =>
                            setPaintElevation(Number(event.target.value))
                          }
                        />
                      </label>
                      {(tileKind === "water" || tileKind === "lava") && (
                        <label className="switch-field">
                          <span>
                            <strong>Connected surface</strong>
                            <small>Join neighboring liquid tiles seamlessly</small>
                          </span>
                          <input
                            type="checkbox"
                            checked={connectedTextures}
                            onChange={(event) =>
                              setConnectedTextures(event.target.checked)
                            }
                          />
                        </label>
                      )}
                      {(tileKind === "water" || tileKind === "lava") && (
                        <div className="config-section">
                          <div className="config-section-header">
                            <span>
                              <strong>Liquid appearance</strong>
                              <small>Applied with the selected surface</small>
                            </span>
                          </div>
                          <label className="color-control">
                            <span>Surface color</span>
                            <div className="color-row">
                              <input
                                className="color-input"
                                type="color"
                                value={
                                  tileKind === "water" ? waterColor : lavaColor
                                }
                                onChange={(event) =>
                                  tileKind === "water"
                                    ? setWaterColor(event.target.value)
                                    : setLavaColor(event.target.value)
                                }
                              />
                              <output>
                                {tileKind === "water" ? waterColor : lavaColor}
                              </output>
                            </div>
                          </label>
                          <label className="range-control">
                            <span>
                              Opacity
                              <output>
                                {Math.round(
                                  (tileKind === "water"
                                    ? waterOpacity
                                    : lavaOpacity) * 100,
                                )}
                                %
                              </output>
                            </span>
                            <input
                              type="range"
                              min="0.1"
                              max="1"
                              step="0.05"
                              value={
                                tileKind === "water"
                                  ? waterOpacity
                                  : lavaOpacity
                              }
                              onChange={(event) =>
                                tileKind === "water"
                                  ? setWaterOpacity(Number(event.target.value))
                                  : setLavaOpacity(Number(event.target.value))
                              }
                            />
                          </label>
                          <label className="range-control">
                            <span>
                              Surface roughness
                              <output>
                                {Math.round(
                                  (tileKind === "water"
                                    ? waterRoughness
                                    : lavaRoughness) * 100,
                                )}
                                %
                              </output>
                            </span>
                            <input
                              type="range"
                              min="0"
                              max="1"
                              step="0.05"
                              value={
                                tileKind === "water"
                                  ? waterRoughness
                                  : lavaRoughness
                              }
                              onChange={(event) =>
                                tileKind === "water"
                                  ? setWaterRoughness(Number(event.target.value))
                                  : setLavaRoughness(Number(event.target.value))
                              }
                            />
                          </label>
                          <label className="switch-field">
                            <span>
                              <strong>Dynamic organic edges</strong>
                              <small>
                                Smooth the outline instead of exposing square tiles
                              </small>
                            </span>
                            <input
                              type="checkbox"
                              checked={
                                (tileKind === "water"
                                  ? waterEdgeStyle
                                  : lavaEdgeStyle) === "organic"
                              }
                              onChange={(event) =>
                                tileKind === "water"
                                  ? setWaterEdgeStyle(
                                      event.target.checked ? "organic" : "tile",
                                    )
                                  : setLavaEdgeStyle(
                                      event.target.checked ? "organic" : "tile",
                                    )
                              }
                            />
                          </label>
                        </div>
                      )}
                      <button
                        className="primary-action full"
                        onClick={applySelectionProperties}
                      >
                        Apply to {selectionScope}
                      </button>
                    </div>

                    {selectedTiles.some(
                      (tile) =>
                        Boolean(tile.lightFixture) ||
                        EDITABLE_FEATURE_IDS.has(tile.feature as FeatureId),
                    ) && (
                      <div className="config-section">
                        <div className="config-section-header">
                          <span>
                            <strong>Selected feature appearance</strong>
                            <small>Edit props and local light models</small>
                          </span>
                          <Dices size={16} />
                        </div>
                        <div className="form-stack">
                          <label>
                            <span>Biome treatment</span>
                            <select value={featureBiome} onChange={(event) => setFeatureBiome(event.target.value as BiomeId)}>
                              {BIOMES.map((biome) => <option key={biome.id} value={biome.id}>{biome.label}</option>)}
                            </select>
                          </label>
                          <label className="range-control"><span>Hue shift <output>{featureHue}°</output></span><input type="range" min="-180" max="180" value={featureHue} onChange={(event) => setFeatureHue(Number(event.target.value))} /></label>
                          <label className="range-control"><span>Saturation <output>{featureSaturation}%</output></span><input type="range" min="0" max="200" value={featureSaturation} onChange={(event) => setFeatureSaturation(Number(event.target.value))} /></label>
                          <label className="range-control"><span>Rotation <output>{featureRotation}°</output></span><input type="range" min="0" max="345" step="15" value={featureRotation} onChange={(event) => setFeatureRotation(Number(event.target.value))} /></label>
                          <label className="range-control"><span>Variation <output>{featureVariation}%</output></span><input type="range" min="0" max="100" value={featureVariation} onChange={(event) => setFeatureVariation(Number(event.target.value))} /></label>
                          <button className="secondary-action full" onClick={applySelectedFeatureAppearance}>
                            Apply feature appearance
                          </button>
                        </div>
                      </div>
                    )}

                    {selectedTiles.some((tile) => tile.feature === "door") && (
                      <div className="config-section">
                        <div className="config-section-header">
                          <span>
                            <strong>Selected door</strong>
                            <small>Edit every selected doorway</small>
                          </span>
                          <DoorOpen size={16} />
                        </div>
                        <div className="form-stack">
                          <label>
                            <span>Material</span>
                            <select
                              value={doorStyle}
                              onChange={(event) =>
                                setDoorStyle(
                                  event.target.value as TileDoorConfig["style"],
                                )
                              }
                            >
                              <option value="wood">Wood</option>
                              <option value="iron">Iron</option>
                              <option value="stone">Stone</option>
                            </select>
                          </label>
                          <label>
                            <span>State</span>
                            <select
                              value={doorState}
                              onChange={(event) =>
                                setDoorState(
                                  event.target.value as TileDoorConfig["state"],
                                )
                              }
                            >
                              <option value="closed">Closed</option>
                              <option value="open">Open</option>
                              <option value="locked">Locked</option>
                            </select>
                          </label>
                          <label>
                            <span>Orientation</span>
                            <select
                              value={doorOrientation}
                              onChange={(event) =>
                                setDoorOrientation(
                                  event.target.value as TileDoorConfig["orientation"],
                                )
                              }
                            >
                              <option value="auto">Auto</option>
                              <option value="north-south">North / south</option>
                              <option value="east-west">East / west</option>
                            </select>
                          </label>
                          <button
                            className="secondary-action full"
                            onClick={applySelectedDoorProperties}
                          >
                            Apply door settings
                          </button>
                        </div>
                      </div>
                    )}

                    {selectedTiles.some((tile) => tile.lightFixture) && (
                      <div className="config-section">
                        <div className="config-section-header">
                          <span>
                            <strong>Selected light</strong>
                            <small>Edit every selected fixture</small>
                          </span>
                          <Lightbulb size={16} />
                        </div>
                        <div className="form-stack">
                          <label>
                            <span>Fixture</span>
                            <select
                              value={lightType}
                              onChange={(event) =>
                                applyLightPresetValues(
                                  event.target.value as LightFeature,
                                )
                              }
                            >
                              {LIGHTING_OPTIONS.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="color-control">
                            <span>Color</span>
                            <div className="color-row">
                              <input
                                className="color-input"
                                type="color"
                                value={lightColor}
                                onChange={(event) =>
                                  setLightColor(event.target.value)
                                }
                              />
                              <output>{lightColor}</output>
                            </div>
                          </label>
                          <label className="range-control">
                            <span>
                              Brightness
                              <output>{lightIntensity.toFixed(1)}</output>
                            </span>
                            <input
                              type="range"
                              min="0.5"
                              max="6"
                              step="0.1"
                              value={lightIntensity}
                              onChange={(event) =>
                                setLightIntensity(Number(event.target.value))
                              }
                            />
                          </label>
                          <label className="range-control">
                            <span>
                              Range <output>{lightRadius} tiles</output>
                            </span>
                            <input
                              type="range"
                              min="2"
                              max="12"
                              value={lightRadius}
                              onChange={(event) =>
                                setLightRadius(Number(event.target.value))
                              }
                            />
                          </label>
                          <label>
                            <span>Orientation</span>
                            <select
                              value={lightOrientation}
                              onChange={(event) =>
                                setLightOrientation(event.target.value as NonNullable<Tile["light"]>["orientation"])
                              }
                            >
                              <option value="auto">Auto</option>
                              <option value="north">North</option>
                              <option value="east">East</option>
                              <option value="south">South</option>
                              <option value="west">West</option>
                            </select>
                          </label>
                          <label className="switch-field">
                            <span><strong>Flame flicker</strong><small>Animate brightness variation</small></span>
                            <input type="checkbox" checked={lightFlicker} onChange={(event) => setLightFlicker(event.target.checked)} />
                          </label>
                          <label className="switch-field">
                            <span><strong>Cast shadows</strong><small>Higher fidelity with a GPU cost</small></span>
                            <input type="checkbox" checked={lightCastsShadows} onChange={(event) => setLightCastsShadows(event.target.checked)} />
                          </label>
                          <button
                            className="secondary-action full"
                            onClick={applySelectedLightProperties}
                          >
                            Apply light settings
                          </button>
                        </div>
                      </div>
                    )}

                    {selectedRoom && (
                      <>
                        <div className="section-divider" />
                        <div className="context-section-title">
                          <span>
                            <strong>{selectedRoom.name}</strong>
                            <small>
                              {selectedRoom.width} × {selectedRoom.height} room
                            </small>
                          </span>
                        </div>
                        <div className="two-action-row">
                          <button onClick={duplicateSelectedRoom}>
                            <Copy size={14} /> Duplicate
                          </button>
                          <button className="danger" onClick={deleteSelectedRoom}>
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      </>
                    )}

                    {selectedConnector && (
                      <>
                        <div className="section-divider" />
                        <div className="context-section-title">
                          <span>
                            <strong>Level connector</strong>
                            <small>
                              {CONNECTOR_OPTIONS.find(
                                (option) => option.id === selectedConnector.kind,
                              )?.label || selectedConnector.kind}
                            </small>
                          </span>
                        </div>
                        <button
                          className="secondary-action full"
                          onClick={jumpToConnectorTarget}
                        >
                          <MapPin size={14} /> Jump to other end
                        </button>
                      </>
                    )}
                  </>
                ) : isSelectionTool(tool) ? (
                  <>
                    <div className="empty-inspector">
                      <MousePointer2 size={30} />
                      <strong>Select tiles</strong>
                      <p>
                        Click a tile or drag across an area. Hold Shift to add
                        to the current selection.
                      </p>
                    </div>
                    <div className="form-stack">
                      <label>
                        <span>Selection shape</span>
                        <select
                          value={selectionMode}
                          onChange={(event) =>
                            setSelectionMode(event.target.value as SelectionMode)
                          }
                        >
                          <option value="rectangle">Rectangle</option>
                          <option value="room">Whole room</option>
                          <option value="connected">Connected region</option>
                        </select>
                      </label>
                    </div>
                  </>
                ) : tool === "pan" ? (
                  <>
                    <div className="intro-copy">
                      Navigate without changing tiles. Middle-drag pans from
                      every tool, the mouse wheel controls zoom, and Orbit view
                      rotates with left-drag or Alt-drag.
                    </div>
                    <div className="config-section">
                      <div className="config-section-header">
                        <span>
                          <strong>Camera</strong>
                          <small>Projection and framing</small>
                        </span>
                      </div>
                      <div className="mini-segmented full">
                        <button
                          className={viewMode === "top" ? "is-active" : ""}
                          onClick={() => setViewMode("top")}
                          aria-pressed={viewMode === "top"}
                        >
                          Top-down
                        </button>
                        <button
                          className={viewMode === "iso" ? "is-active" : ""}
                          onClick={() => setViewMode("iso")}
                          aria-pressed={viewMode === "iso"}
                        >
                          Isometric
                        </button>
                        <button
                          className={viewMode === "orbit" ? "is-active" : ""}
                          onClick={() => setViewMode("orbit")}
                          aria-pressed={viewMode === "orbit"}
                        >
                          Orbit
                        </button>
                      </div>
                      <button
                        className="secondary-action full"
                        onClick={() =>
                          setCameraCommand((command) => ({
                            id: command.id + 1,
                            type: "fit",
                          }))
                        }
                      >
                        <Move3D size={14} /> Fit dungeon to view
                      </button>
                      {viewMode === "orbit" && (
                        <button
                          className="secondary-action full"
                          onClick={() =>
                            setCameraCommand((command) => ({
                              id: command.id + 1,
                              type: "reset-orbit",
                            }))
                          }
                        >
                          <RotateCw size={14} /> Reset orbit angle
                        </button>
                      )}
                    </div>
                    <div className="form-stack">
                      <label>
                        <span>Walls</span>
                        <select
                          value={wallVisibility}
                          onChange={(event) =>
                            setWallVisibility(
                              event.target.value as WallVisibility,
                            )
                          }
                        >
                          <option value="auto">Smart cutaway</option>
                          <option value="full">Show all walls</option>
                          <option value="hidden">Hide all walls</option>
                        </select>
                      </label>
                      <label className="switch-field">
                        <span>
                          <strong>Editor grid</strong>
                          <small>Show tile boundaries while editing</small>
                        </span>
                        <input
                          type="checkbox"
                          checked={showGrid}
                          onChange={(event) => setShowGrid(event.target.checked)}
                        />
                      </label>
                    </div>
                  </>
                ) : tool === "floor" ? (
                  <>
                    <div className="intro-copy">
                      Drag to preview walkable tiles using the active biome and
                      height; release once to apply.
                    </div>
                    <div className="form-stack">
                      <label>
                        <span>Biome material</span>
                        <select
                          value={paintBiome}
                          onChange={(event) =>
                            setPaintBiome(event.target.value as BiomeId)
                          }
                        >
                          {BIOMES.map((biome) => (
                            <option key={biome.id} value={biome.id}>
                              {biome.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="range-control">
                        <span>
                          Brush size <output>{brushRadius}</output>
                        </span>
                        <input
                          type="range"
                          min="1"
                          max="6"
                          value={brushRadius}
                          onChange={(event) =>
                            setBrushRadius(Number(event.target.value))
                          }
                        />
                      </label>
                      <>
                          <label className="switch-field">
                            <span>
                              <strong>Override snapped elevation</strong>
                              <small>
                                Off uses the selected tile, stroke origin, or
                                nearest neighboring surface
                              </small>
                            </span>
                            <input
                              type="checkbox"
                              checked={overrideFloorElevation}
                              onChange={(event) =>
                                setOverrideFloorElevation(event.target.checked)
                              }
                            />
                          </label>
                          {overrideFloorElevation && (
                            <label className="range-control">
                              <span>
                                Manual elevation
                                <output>
                                  {paintElevation > 0 ? "+" : ""}
                                  {paintElevation * 5} ft
                                </output>
                              </span>
                              <input
                                type="range"
                                min="-3"
                                max="6"
                                value={paintElevation}
                                onChange={(event) =>
                                  setPaintElevation(Number(event.target.value))
                                }
                              />
                            </label>
                          )}
                      </>
                    </div>
                  </>
                ) : tool === "floor-biome" || tool === "wall-biome" ? (
                  <>
                    <div className="intro-copy">
                      {tool === "floor-biome"
                        ? "Repaint only existing floor surfaces. Walls, elevation, props, and room geometry remain unchanged."
                        : "Repaint only wall and elevation faces. Floor surfaces and placed objects remain unchanged."}
                    </div>
                    <div className="form-stack">
                      <fieldset className="brush-biome-fieldset">
                        <legend>Biome tint</legend>
                        <div className="brush-biome-grid">
                          {BIOMES.map((biome) => {
                            const activeBiome =
                              tool === "floor-biome" ? paintBiome : paintWallBiome;
                            return (
                              <button
                                key={biome.id}
                                type="button"
                                className={activeBiome === biome.id ? "is-active" : ""}
                                style={{ "--biome": biome.color } as CSSProperties}
                                onClick={() => {
                                  if (tool === "floor-biome") {
                                    setPaintBiome(biome.id);
                                    setPaintFloorStyle(BIOME_STYLE_POOLS[biome.id][0]);
                                  } else {
                                    setPaintWallBiome(biome.id);
                                    setPaintWallStyle(BIOME_STYLE_POOLS[biome.id][0]);
                                  }
                                }}
                                aria-pressed={activeBiome === biome.id}
                                aria-label={`Use ${biome.label} for the ${tool === "floor-biome" ? "floor" : "wall"} brush`}
                              >
                                <Image
                                  src={BIOME_ART_BY_ID[biome.id]}
                                  alt=""
                                  width={320}
                                  height={320}
                                  sizes="86px"
                                  draggable={false}
                                  unoptimized
                                />
                                <span>{biome.label}</span>
                                <i aria-hidden="true" />
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>
                      <div className="asset-library-heading">
                        <span>
                          <strong>{tool === "floor-biome" ? "Floor styles" : "Wall styles"}</strong>
                          <small>
                            {applicableSurfaceStyles.length} materials
                          </small>
                        </span>
                      </div>
                      <div className="surface-style-grid">
                        {visibleSurfaceStyles.map((style) => {
                          const activeStyle =
                            tool === "floor-biome"
                              ? paintFloorStyle
                              : paintWallStyle;
                          return (
                            <button
                              key={style.id}
                              type="button"
                              className={activeStyle === style.id ? "is-active" : ""}
                              onClick={() =>
                                tool === "floor-biome"
                                  ? setPaintFloorStyle(style.id)
                                  : setPaintWallStyle(style.id)
                              }
                              aria-pressed={activeStyle === style.id}
                              aria-label={`Use ${style.label} for the ${tool === "floor-biome" ? "floor" : "wall"} brush`}
                            >
                              <span
                                className={
                                  tool === "floor-biome"
                                    ? "surface-style-swatch is-floor"
                                    : "surface-style-swatch is-wall"
                                }
                                style={
                                  {
                                    "--surface-x": `${(style.cell % 4) * 33.333}%`,
                                    "--surface-y": `${Math.floor(style.cell / 4) * 33.333}%`,
                                    ...(style.preview
                                      ? {
                                          backgroundImage: `url(${style.preview})`,
                                          backgroundPosition: "center",
                                          backgroundSize: "cover",
                                        }
                                      : {}),
                                  } as CSSProperties
                                }
                              />
                              <span className="surface-style-label">
                                <small>{style.label}</small>
                                {style.atlas === "expansion" && <em>New</em>}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <label className="range-control">
                        <span>
                          Style randomization
                          <output>{materialRandomness}%</output>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={materialRandomness}
                          onChange={(event) =>
                            setMaterialRandomness(Number(event.target.value))
                          }
                        />
                        <small className="field-help">
                          Blends in compatible styles from the selected biome
                          pool while keeping the stroke deterministic.
                        </small>
                      </label>
                      <label className="range-control">
                        <span>Brush size <output>{brushRadius}</output></span>
                        <input
                          type="range"
                          min="1"
                          max="6"
                          value={brushRadius}
                          onChange={(event) => setBrushRadius(Number(event.target.value))}
                        />
                      </label>
                    </div>
                  </>
                ) : tool === "water" || tool === "lava" ? (
                  <>
                    <div className="intro-copy">
                      Configure the {tool} surface, then paint directly across
                      the dungeon grid. The stroke renders once when released.
                    </div>
                    <div className="form-stack">
                      <label className="color-control">
                        <span>Surface color</span>
                        <div className="color-row">
                          <input
                            className="color-input"
                            type="color"
                            value={tool === "water" ? waterColor : lavaColor}
                            onChange={(event) =>
                              tool === "water"
                                ? setWaterColor(event.target.value)
                                : setLavaColor(event.target.value)
                            }
                          />
                          <output>
                            {tool === "water" ? waterColor : lavaColor}
                          </output>
                        </div>
                      </label>
                      <label className="range-control">
                        <span>
                          Brush size <output>{brushRadius}</output>
                        </span>
                        <input
                          type="range"
                          min="1"
                          max="6"
                          value={brushRadius}
                          onChange={(event) =>
                            setBrushRadius(Number(event.target.value))
                          }
                        />
                      </label>
                      <label className="range-control">
                        <span>
                          Opacity
                          <output>
                            {Math.round(
                              (tool === "water" ? waterOpacity : lavaOpacity) *
                                100,
                            )}
                            %
                          </output>
                        </span>
                        <input
                          type="range"
                          min="0.1"
                          max="1"
                          step="0.05"
                          value={
                            tool === "water" ? waterOpacity : lavaOpacity
                          }
                          onChange={(event) =>
                            tool === "water"
                              ? setWaterOpacity(Number(event.target.value))
                              : setLavaOpacity(Number(event.target.value))
                          }
                        />
                      </label>
                      <label className="range-control">
                        <span>
                          Surface roughness
                          <output>
                            {Math.round(
                              (tool === "water"
                                ? waterRoughness
                                : lavaRoughness) * 100,
                            )}
                            %
                          </output>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          value={
                            tool === "water" ? waterRoughness : lavaRoughness
                          }
                          onChange={(event) =>
                            tool === "water"
                              ? setWaterRoughness(Number(event.target.value))
                              : setLavaRoughness(Number(event.target.value))
                          }
                        />
                      </label>
                      <label className="switch-field">
                        <span>
                          <strong>Dynamic organic edges</strong>
                          <small>
                            Create irregular pools with a smooth connected edge
                          </small>
                        </span>
                        <input
                          type="checkbox"
                          checked={
                            (tool === "water"
                              ? waterEdgeStyle
                              : lavaEdgeStyle) === "organic"
                          }
                          onChange={(event) =>
                            tool === "water"
                              ? setWaterEdgeStyle(
                                  event.target.checked ? "organic" : "tile",
                                )
                              : setLavaEdgeStyle(
                                  event.target.checked ? "organic" : "tile",
                                )
                          }
                        />
                      </label>
                      <label className="switch-field">
                        <span>
                          <strong>Connected surface</strong>
                          <small>Join neighboring liquid tiles seamlessly</small>
                        </span>
                        <input
                          type="checkbox"
                          checked={connectedTextures}
                          onChange={(event) =>
                            setConnectedTextures(event.target.checked)
                          }
                        />
                      </label>
                    </div>
                  </>
                ) : tool === "elevation" ? (
                  <>
                    <div className="intro-copy">
                      Sculpt height inside a single floor. Each elevation step
                      represents five feet; release the stroke to rebuild once.
                    </div>
                    <div className="mini-segmented full">
                      {(["raise", "lower", "absolute"] as ElevationMode[]).map(
                        (mode) => (
                          <button
                            key={mode}
                            className={elevationMode === mode ? "is-active" : ""}
                            onClick={() => setElevationMode(mode)}
                            aria-pressed={elevationMode === mode}
                          >
                            {mode}
                          </button>
                        ),
                      )}
                    </div>
                    <div className="form-stack">
                      <label className="range-control">
                        <span>
                          Brush size <output>{brushRadius}</output>
                        </span>
                        <input
                          type="range"
                          min="1"
                          max="6"
                          value={brushRadius}
                          onChange={(event) =>
                            setBrushRadius(Number(event.target.value))
                          }
                        />
                      </label>
                      {elevationMode === "absolute" ? (
                        <label className="range-control">
                          <span>
                            Target height
                            <output>
                              {paintElevation > 0 ? "+" : ""}
                              {paintElevation * 5} ft
                            </output>
                          </span>
                          <input
                            type="range"
                            min="-3"
                            max="6"
                            value={paintElevation}
                            onChange={(event) =>
                              setPaintElevation(Number(event.target.value))
                            }
                          />
                        </label>
                      ) : (
                        <label className="range-control">
                          <span>
                            Step per stroke
                            <output>{elevationStep * 5} ft</output>
                          </span>
                          <input
                            type="range"
                            min="1"
                            max="3"
                            value={elevationStep}
                            onChange={(event) =>
                              setElevationStep(Number(event.target.value))
                            }
                          />
                        </label>
                      )}
                    </div>
                  </>
                ) : tool === "dungeon-entrance" || tool === "dungeon-exit" ? (
                  <>
                    <div className="intro-copy">
                      {tool === "dungeon-entrance"
                        ? "Place a fortified entrance that clearly marks where adventurers enter the dungeon."
                        : "Place an illuminated exit that clearly marks the route out of the dungeon."}
                    </div>
                    <div className="form-stack">
                      <label className="range-control">
                        <span>Rotation <output>{featureRotation}Â°</output></span>
                        <input
                          type="range"
                          min="0"
                          max="345"
                          step="15"
                          value={featureRotation}
                          onChange={(event) => setFeatureRotation(Number(event.target.value))}
                        />
                      </label>
                      <div className="compact-control-group">
                        <span><strong>Placement</strong><small>Preview on press, apply on release</small></span>
                        <span className="control-value">2 × 2 tiles</span>
                      </div>
                    </div>
                  </>
                ) : tool === "door" ? (
                  <>
                    <div className="intro-copy">
                      Configure the doorway, then click a walkable tile. Door
                      placement preserves independent lighting.
                    </div>
                    <div className="form-stack">
                      <label>
                        <span>Door material</span>
                        <select
                          value={doorStyle}
                          onChange={(event) =>
                            setDoorStyle(
                              event.target.value as TileDoorConfig["style"],
                            )
                          }
                        >
                          <option value="wood">Wood</option>
                          <option value="iron">Iron</option>
                          <option value="stone">Stone</option>
                        </select>
                      </label>
                      <label>
                        <span>Door state</span>
                        <select
                          value={doorState}
                          onChange={(event) =>
                            setDoorState(
                              event.target.value as TileDoorConfig["state"],
                            )
                          }
                        >
                          <option value="closed">Closed</option>
                          <option value="open">Open</option>
                          <option value="locked">Locked</option>
                        </select>
                      </label>
                      <label>
                        <span>Orientation</span>
                        <select
                          value={doorOrientation}
                          onChange={(event) =>
                            setDoorOrientation(
                              event.target.value as TileDoorConfig["orientation"],
                            )
                          }
                        >
                          <option value="auto">Auto</option>
                          <option value="north-south">North / south</option>
                          <option value="east-west">East / west</option>
                        </select>
                      </label>
                      <label className="range-control">
                        <span>Rotation <output>{featureRotation}°</output></span>
                        <input
                          type="range"
                          min="0"
                          max="345"
                          step="15"
                          value={featureRotation}
                          onChange={(event) => setFeatureRotation(Number(event.target.value))}
                        />
                      </label>
                      <div className="compact-control-group">
                        <span>
                          <strong>Placement</strong>
                          <small>Preview on press, apply on release</small>
                        </span>
                        <span className="control-value">1 × 1 tile</span>
                      </div>
                    </div>
                  </>
                ) : tool === "connector" ? (
                  <>
                    <div className="intro-copy">
                      Place a paired entrance or exit at the same coordinates on
                      two dungeon levels. Preview the target tile, then release.
                    </div>
                    <div className="form-stack">
                      <label>
                        <span>Connector type</span>
                        <select
                          value={connectorKind}
                          onChange={(event) =>
                            setConnectorKind(event.target.value as ConnectorKind)
                          }
                        >
                          {CONNECTOR_OPTIONS.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Destination level</span>
                        <select
                          value={effectiveConnectorTarget}
                          disabled={floors.length < 2}
                          onChange={(event) =>
                            setConnectorTarget(Number(event.target.value))
                          }
                        >
                          {floors.length < 2 && (
                            <option value={-1}>Create a linked level first</option>
                          )}
                          {floors.map((floor, index) => (
                            <option
                              key={floor.id}
                              value={index}
                              disabled={index === safeFloorIndex}
                            >
                              {index === 0 ? "B1" : "B" + (index + 1)} · {floor.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="range-control">
                        <span>Rotation <output>{featureRotation}°</output></span>
                        <input
                          type="range"
                          min="0"
                          max="345"
                          step="15"
                          value={featureRotation}
                          onChange={(event) => setFeatureRotation(Number(event.target.value))}
                        />
                      </label>
                      <div className="compact-control-group">
                        <span><strong>Footprint</strong><small>Snaps on both linked levels</small></span>
                        <span className="control-value">
                          {rotatedFootprint(connectorKind, featureRotation).width} × {rotatedFootprint(connectorKind, featureRotation).height} tiles
                        </span>
                      </div>
                    </div>
                  </>
                ) : tool === "feature" ? (
                  <>
                    <div className="intro-copy">
                      Choose a category, biome variant, and asset. Hue,
                      saturation, and variation are stored on every placed
                      object so repeated props remain visually distinct.
                    </div>
                    <div className="feature-category-grid">
                      {FEATURE_CATEGORIES.map((category) => {
                        const Icon = CATEGORY_ICONS[category.id];
                        return (
                          <button
                            key={category.id}
                            className={
                              featureCategory === category.id ? "is-active" : ""
                            }
                            onClick={() => {
                              const first = FEATURE_DEFINITIONS.find(
                                (feature) => feature.category === category.id,
                              );
                              setFeatureCategory(category.id);
                              if (first) {
                                setFeatureSelectionKey(first.key);
                                if (first.kind === "light") {
                                  applyLightPresetValues(first.id as LightFeature);
                                }
                              }
                            }}
                            aria-pressed={featureCategory === category.id}
                          >
                            <Icon size={15} />
                            <span>{category.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="asset-library-heading">
                      <span>
                        <strong>{FEATURE_CATEGORIES.find((category) => category.id === featureCategory)?.label} assets</strong>
                        <small>
                          {categoryFeatureDefinitions.length} models
                        </small>
                      </span>
                    </div>
                    <div className="config-section">
                      <div className="config-section-header">
                        <span>
                          <strong>Biome variation</strong>
                          <small>Every asset supports every biome</small>
                        </span>
                      </div>
                      <div className="feature-biome-strip">
                        {BIOMES.map((biome) => (
                          <button
                            key={biome.id}
                            className={featureBiome === biome.id ? "is-active" : ""}
                            onClick={() => setFeatureBiome(biome.id)}
                            aria-pressed={featureBiome === biome.id}
                            title={biome.label}
                            style={{ "--biome": biome.color } as CSSProperties}
                          >
                            <span />
                            {biome.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="feature-grid">
                      {visibleFeatureDefinitions.map((feature) => {
                        const Icon = CATEGORY_ICONS[feature.category];
                        return (
                          <button
                            key={feature.key}
                            data-collection={feature.collection}
                            className={
                              featureSelectionKey === feature.key ? "is-active" : ""
                            }
                            onClick={() => {
                              setFeatureSelectionKey(feature.key);
                              if (feature.kind === "light") {
                                applyLightPresetValues(feature.id as LightFeature);
                              }
                            }}
                            aria-pressed={featureSelectionKey === feature.key}
                          >
                            <Icon size={18} />
                            {feature.collection === "expansion" && <em className="asset-new-badge">New</em>}
                            <span>
                              <strong>{feature.label}</strong>
                              <small>{feature.description} · {feature.footprint.width} × {feature.footprint.height} tiles</small>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="config-section">
                      <div className="config-section-header">
                        <span>
                          <strong>Appearance variation</strong>
                          <small>{BIOME_BY_ID[featureBiome].label} material treatment</small>
                        </span>
                        <Dices size={15} />
                      </div>
                      <div className="form-stack">
                        <label className="range-control">
                          <span>Hue shift <output>{featureHue}°</output></span>
                          <input type="range" min="-180" max="180" value={featureHue} onChange={(event) => setFeatureHue(Number(event.target.value))} />
                        </label>
                        <label className="range-control">
                          <span>Saturation <output>{featureSaturation}%</output></span>
                          <input type="range" min="0" max="200" value={featureSaturation} onChange={(event) => setFeatureSaturation(Number(event.target.value))} />
                        </label>
                        <label className="range-control">
                          <span>Rotation <output>{featureRotation}°</output></span>
                          <input type="range" min="0" max="345" step="15" value={featureRotation} onChange={(event) => setFeatureRotation(Number(event.target.value))} />
                        </label>
                        <label className="range-control">
                          <span>Model variation <output>{featureVariation}%</output></span>
                          <input type="range" min="0" max="100" value={featureVariation} onChange={(event) => setFeatureVariation(Number(event.target.value))} />
                          <small className="field-help">Controls stable changes to scale, proportions, rotation, wear, and component placement.</small>
                        </label>
                      </div>
                    </div>
                    {selectedFeatureDefinition.kind === "light" && (
                      <div className="config-section">
                        <div className="config-section-header">
                          <span><strong>Local light</strong><small>Illumination emitted by this feature</small></span>
                          <Lightbulb size={15} />
                        </div>
                        <div className="form-stack">
                          <label className="color-control">
                            <span>Light color</span>
                            <div className="color-row"><input className="color-input" type="color" value={lightColor} onChange={(event) => setLightColor(event.target.value)} /><output>{lightColor}</output></div>
                          </label>
                          <label className="range-control"><span>Brightness <output>{lightIntensity.toFixed(1)}</output></span><input type="range" min="0.5" max="6" step="0.1" value={lightIntensity} onChange={(event) => setLightIntensity(Number(event.target.value))} /></label>
                          <label className="range-control"><span>Range <output>{lightRadius} tiles</output></span><input type="range" min="2" max="12" value={lightRadius} onChange={(event) => setLightRadius(Number(event.target.value))} /></label>
                          <label className="switch-field"><span><strong>Flame flicker</strong><small>Animate brightness variation</small></span><input type="checkbox" checked={lightFlicker} onChange={(event) => setLightFlicker(event.target.checked)} /></label>
                          <label className="switch-field"><span><strong>Cast shadows</strong><small>Higher fidelity with a GPU cost</small></span><input type="checkbox" checked={lightCastsShadows} onChange={(event) => setLightCastsShadows(event.target.checked)} /></label>
                        </div>
                      </div>
                    )}
                    <div className="compact-control-group">
                      <span><strong>Placement</strong><small>New stable variant on every release</small></span>
                      <span className="control-value">
                        {rotatedFootprint(String(selectedFeatureDefinition.id), featureRotation).width} × {rotatedFootprint(String(selectedFeatureDefinition.id), featureRotation).height} tiles
                      </span>
                    </div>
                  </>
                ) : tool === "lighting" ? (
                  <>
                    {lightingPanel === "fixtures" && (
                      <>
                        <div className="intro-copy">
                          Place an independent light without replacing doors,
                          props, or other room features. Release to apply.
                        </div>
                    <div
                      className="lighting-preset-grid"
                      role="toolbar"
                      aria-label="Light fixture preset"
                    >
                      {LIGHTING_OPTIONS.map((preset) => {
                        const Icon = preset.icon;
                        return (
                          <button
                            key={preset.id}
                            className={
                              "preset-option" +
                              (lightType === preset.id ? " is-active" : "")
                            }
                            onClick={() => chooseLightPreset(preset.id)}
                            aria-pressed={lightType === preset.id}
                          >
                            <Icon size={18} />
                            <span>
                              <strong>{preset.label}</strong>
                              <small>{preset.description}</small>
                            </span>
                          </button>
                        );
                      })}
                        </div>
                        <div className="config-section">
                      <div className="config-section-header">
                        <span>
                          <strong>Fixture light</strong>
                          <small>Settings for the next placed light</small>
                        </span>
                      </div>
                      <div className="form-stack">
                        <label className="color-control">
                          <span>Light color</span>
                          <div className="color-row">
                            <input
                              className="color-input"
                              type="color"
                              value={lightColor}
                              onChange={(event) =>
                                setLightColor(event.target.value)
                              }
                            />
                            <output>{lightColor}</output>
                          </div>
                        </label>
                        <label className="range-control">
                          <span>
                            Brightness <output>{lightIntensity.toFixed(1)}</output>
                          </span>
                          <input
                            type="range"
                            min="0.5"
                            max="6"
                            step="0.1"
                            value={lightIntensity}
                            onChange={(event) =>
                              setLightIntensity(Number(event.target.value))
                            }
                          />
                        </label>
                        <label className="range-control">
                          <span>
                            Range <output>{lightRadius} tiles</output>
                          </span>
                          <input
                            type="range"
                            min="2"
                            max="12"
                            value={lightRadius}
                            onChange={(event) =>
                              setLightRadius(Number(event.target.value))
                            }
                          />
                        </label>
                        <label>
                          <span>Orientation</span>
                          <select
                            value={lightOrientation}
                            onChange={(event) =>
                              setLightOrientation(
                                event.target.value as typeof lightOrientation,
                              )
                            }
                          >
                            <option value="auto">Auto</option>
                            <option value="north">North</option>
                            <option value="east">East</option>
                            <option value="south">South</option>
                            <option value="west">West</option>
                          </select>
                        </label>
                        <label className="switch-field">
                          <span>
                            <strong>Flame flicker</strong>
                            <small>Animate subtle brightness variation</small>
                          </span>
                          <input
                            type="checkbox"
                            checked={lightFlicker}
                            onChange={(event) =>
                              setLightFlicker(event.target.checked)
                            }
                          />
                        </label>
                        <label className="switch-field">
                          <span>
                            <strong>Cast shadows</strong>
                            <small>Higher fidelity with a small GPU cost</small>
                          </span>
                          <input
                            type="checkbox"
                            checked={lightCastsShadows}
                            onChange={(event) =>
                              setLightCastsShadows(event.target.checked)
                            }
                          />
                        </label>
                      </div>
                        </div>
                      </>
                    )}
                    {lightingPanel === "global" && (
                      <>
                        <div className="intro-copy">
                          Adjust the scene-wide illumination and atmosphere.
                          These settings affect every level and do not place a
                          fixture.
                        </div>
                        <div className="config-section">
                      <div className="config-section-header">
                        <span>
                          <strong>Global lighting</strong>
                            <small>Keep the entire dungeon readable</small>
                        </span>
                        <Sun size={16} />
                      </div>
                      <div className="mini-segmented full" aria-label="Global lighting presets">
                        {GLOBAL_LIGHTING_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            onClick={() =>
                              updateGlobalLighting(
                                preset.values,
                                `Apply ${preset.label.toLowerCase()} lighting`,
                              )
                            }
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <div className="form-stack">
                        <label className="range-control">
                          <span>
                            Ambient fill
                            <output>{globalLighting.ambientIntensity.toFixed(1)}</output>
                          </span>
                          <input
                            type="range"
                            min="0.5"
                            max="8"
                            step="0.1"
                            value={globalLighting.ambientIntensity}
                            onChange={(event) =>
                              updateGlobalLighting({
                                ambientIntensity: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label className="range-control">
                          <span>
                            Sky fill
                            <output>{globalLighting.hemisphereIntensity.toFixed(1)}</output>
                          </span>
                          <input
                            type="range"
                            min="0.5"
                            max="10"
                            step="0.1"
                            value={globalLighting.hemisphereIntensity}
                            onChange={(event) =>
                              updateGlobalLighting({
                                hemisphereIntensity: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label className="range-control">
                          <span>
                            Key light
                            <output>{globalLighting.keyIntensity.toFixed(1)}</output>
                          </span>
                          <input
                            type="range"
                            min="0.5"
                            max="12"
                            step="0.1"
                            value={globalLighting.keyIntensity}
                            onChange={(event) =>
                              updateGlobalLighting({
                                keyIntensity: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label className="range-control">
                          <span>
                            Exposure <output>{globalLighting.exposure.toFixed(2)}</output>
                          </span>
                          <input
                            type="range"
                            min="0.7"
                            max="3.2"
                            step="0.05"
                            value={globalLighting.exposure}
                            onChange={(event) =>
                              updateGlobalLighting({
                                exposure: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                        <label className="range-control">
                          <span>
                            Atmosphere haze
                            <output>
                              {globalLighting.fogDensity <= 0.0001
                                ? "Off"
                                : globalLighting.fogDensity.toFixed(3)}
                            </output>
                          </span>
                          <input
                            type="range"
                            min="0"
                            max="0.02"
                            step="0.0005"
                            value={globalLighting.fogDensity}
                            onChange={(event) =>
                              updateGlobalLighting({
                                fogDensity: Number(event.target.value),
                              })
                            }
                          />
                        </label>
                        <div className="compact-control-group color-group">
                          {(
                            [
                              ["Sky", "skyColor"],
                              ["Ground", "groundColor"],
                              ["Key", "keyColor"],
                            ] as const
                          ).map(([label, field]) => (
                            <label key={field} className="color-chip">
                              <span>{label}</span>
                              <input
                                type="color"
                                value={globalLighting[field]}
                                onChange={(event) =>
                                  updateGlobalLighting({
                                    [field]: event.target.value,
                                  })
                                }
                              />
                            </label>
                          ))}
                        </div>
                        <button
                          className="secondary-action full"
                          onClick={() =>
                            updateGlobalLighting(
                              DEFAULT_LIGHTING,
                              "Reset global lighting",
                            )
                          }
                        >
                          <Sun size={14} /> Reset balanced lighting
                        </button>
                      </div>
                        </div>
                      </>
                    )}
                  </>
                ) : [
                    "erase",
                    "erase-features",
                    "erase-lighting",
                    "erase-structures",
                  ].includes(tool) ? (
                  <>
                    <div className="intro-copy">
                      {tool === "erase"
                        ? "Erase tile geometry and everything placed on it."
                        : tool === "erase-features"
                          ? "Remove props and decorations without changing the tile, its lights, or structures."
                          : tool === "erase-lighting"
                            ? "Remove light fixtures and their illumination without changing any other tile content."
                            : "Remove doors and paired level connectors while preserving the floor beneath them."}
                      {" "}The stroke previews first and applies on release.
                    </div>
                    <div className="form-stack">
                      <div className="compact-control-group">
                        <span>
                          <strong>Removal scope</strong>
                          <small>Only the active eraser category is affected</small>
                        </span>
                        <span className="control-value">
                          {tool === "erase"
                            ? "Whole tile"
                            : tool === "erase-features"
                              ? "Features"
                              : tool === "erase-lighting"
                                ? "Lighting"
                                : "Structures"}
                        </span>
                      </div>
                      <label className="range-control">
                        <span>
                          Brush size <output>{brushRadius}</output>
                        </span>
                        <input
                          type="range"
                          min="1"
                          max="6"
                          value={brushRadius}
                          onChange={(event) =>
                            setBrushRadius(Number(event.target.value))
                          }
                        />
                      </label>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="empty-inspector">
                      {(() => {
                        const Icon = activeTool.icon;
                        return <Icon size={30} />;
                      })()}
                      <strong>{activeTool.label}</strong>
                      <p>{activeTool.hint}</p>
                    </div>
                  </>
                )}
              </div>
            )}
          </aside>
        )}
      </section>

      <input
        ref={fileInputRef}
        className="sr-only"
        type="file"
        accept="application/json,.json"
        onChange={importProject}
      />

      {contextMenu && (
        <div
          ref={contextRef}
          className="quick-menu"
          role="menu"
          aria-label="Selected tile actions"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 250),
            top: Math.min(contextMenu.y, window.innerHeight - 360),
          }}
        >
          <header>
            <span>
              <strong>Tile {contextMenu.index % currentFloor.width}, {Math.floor(contextMenu.index / currentFloor.width)}</strong>
              <small>{selected.size} selected</small>
            </span>
            <button onClick={() => setContextMenu(null)} aria-label="Close menu">
              <X size={14} />
            </button>
          </header>
          <button
            role="menuitem"
            onClick={() => {
              changeTool("select");
              setInspectorMode("context");
              setInspectorOpen(true);
              setContextMenu(null);
            }}
          >
            <SlidersHorizontal size={14} /> Edit detailed properties
          </button>
          <button
            role="menuitem"
            onClick={() => {
              commitProject(
                (current) =>
                  clearProjectIndices(
                    current,
                    safeFloorIndex,
                    selectedIndices,
                    {
                      kind: "water",
                      feature: undefined,
                      door: undefined,
                      lightFixture: undefined,
                      light: undefined,
                      connected: true,
                      liquid: {
                        color: waterColor,
                        opacity: waterOpacity,
                        roughness: waterRoughness,
                        edgeStyle: waterEdgeStyle,
                      },
                    },
                  ),
                "Paint water",
              );
              setContextMenu(null);
            }}
          >
            <Droplets size={14} /> Convert to water
          </button>
          <button
            role="menuitem"
            onClick={() => {
              changeTool("elevation");
              commitCurrentFloor(
                (floor) =>
                  paintTiles(floor, selectedIndices, {
                    elevation: paintElevation,
                  }),
                "Set elevation",
              );
              setContextMenu(null);
            }}
          >
            <Mountain size={14} /> Set to {paintElevation * 5} ft
          </button>
          {selectedTiles.some((tile) => tile.lightFixture) && (
            <button
              role="menuitem"
              onClick={() => {
                commitCurrentFloor(
                  (floor) =>
                    paintTiles(floor, selectedIndices, {
                      lightFixture: undefined,
                      light: undefined,
                    }),
                  "Remove selected lights",
                );
                setContextMenu(null);
              }}
            >
              <Lightbulb size={14} /> Remove selected lights
            </button>
          )}
          <button
            role="menuitem"
            className="danger"
            onClick={() => {
              clearIndices(selectedIndices);
              setContextMenu(null);
            }}
          >
            <Trash2 size={14} /> Delete tiles and contents
          </button>
        </div>
      )}

      {shortcutOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setShortcutOpen(false);
          }}
        >
          <section
            className="shortcut-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
            tabIndex={-1}
          >
            <header>
              <span>
                <Keyboard size={18} />
                <strong>Keyboard shortcuts</strong>
              </span>
              <button
                onClick={() => setShortcutOpen(false)}
                aria-label="Close shortcuts"
              >
                <X size={16} />
              </button>
            </header>
            <div className="shortcut-grid">
              {TOOL_GROUPS.flatMap((group) => group.tools).map((definition) => (
                <div key={definition.id}>
                  <span>{definition.label}</span>
                  <kbd>{definition.shortcut}</kbd>
                </div>
              ))}
              <div><span>Top-down view</span><kbd>1</kbd></div>
              <div><span>Isometric view</span><kbd>2</kbd></div>
              <div><span>Orbit view</span><kbd>3</kbd></div>
              <div><span>Previous / next level</span><kbd>PgUp / PgDn</kbd></div>
              <div><span>Fit level</span><kbd>Home</kbd></div>
              <div><span>Undo / redo</span><kbd>Ctrl+Z / Ctrl+Shift+Z</kbd></div>
              <div><span>Pan from any tool</span><kbd>Middle drag</kbd></div>
              <div><span>Rotate in Orbit view</span><kbd>Alt+drag</kbd></div>
              <div><span>Rotate placement preview 15°</span><kbd>Ctrl+wheel</kbd></div>
              <div><span>Move selected-category object</span><kbd>Drag object</kbd></div>
              <div><span>Apply paint stroke</span><kbd>Release pointer</kbd></div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
