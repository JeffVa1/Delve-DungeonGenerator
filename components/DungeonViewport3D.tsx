"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import type {
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";

import type {
  BiomeId,
  ConnectorKind,
  DungeonFloor,
  LightFeature,
  SurfaceStyleId,
  Tile,
  TileFeatureConfig,
} from "@/lib/dungeon";
import {
  clearFeatureFootprints,
  connectorPlacementIsValid,
  featurePlacementIndices,
  featurePlacementIsValid,
} from "@/lib/dungeon";
import { SURFACE_STYLES } from "@/lib/editor-catalog";
import { EXPANSION_MODEL_ASSETS } from "@/lib/asset-expansion";
import type { ExpansionProceduralModelId } from "@/lib/asset-expansion";
import {
  APPLIED_MODEL_REVIEW_SOURCE,
  MODEL_REVIEW_DELETED_IDS,
  MODEL_REVIEW_REFINED_IDS,
  MODEL_REVIEW_REFINEMENT_CATEGORY,
  MODEL_REVIEW_REGENERATED_IDS,
} from "@/lib/applied-model-review";
import {
  placementVariant,
  rotatedFootprint,
  runtimeModelSpec,
  type RuntimeModelPart,
} from "@/lib/model-catalog";

export type DungeonViewMode = "top" | "iso" | "orbit";
export type WallVisibility = "auto" | "full" | "hidden";
export type ViewportTool =
  | "select"
  | "select-layout"
  | "select-terrain"
  | "select-structure"
  | "select-feature"
  | "floor"
  | "room"
  | "floor-biome"
  | "wall-biome"
  | "water"
  | "lava"
  | "elevation"
  | "connector"
  | "door"
  | "dungeon-entrance"
  | "dungeon-exit"
  | "feature"
  | "lighting"
  | "pan"
  | "erase"
  | "erase-features"
  | "erase-lighting"
  | "erase-structures";

export interface GlobalLightingOptions {
  ambientIntensity?: number;
  hemisphereIntensity?: number;
  keyIntensity?: number;
  exposure?: number;
  skyColor?: string;
  groundColor?: string;
  keyColor?: string;
  fogDensity?: number;
}

interface TileLightAppearance {
  color: string;
  intensity: number;
  radius: number;
  flicker: boolean;
  castsShadows?: boolean;
  orientation?: "auto" | "north" | "east" | "south" | "west";
}

interface TileLiquidAppearance {
  color: string;
  opacity: number;
  roughness: number;
  edgeStyle: "organic" | "tile";
}

type RenderTile = Tile & {
  light?: TileLightAppearance;
  lightFixture?: LightFeature;
  liquid?: TileLiquidAppearance;
};

export interface HoveredTile {
  index: number;
  x: number;
  y: number;
  tile: Tile;
}

export interface ViewportFeaturePreview {
  id: string;
  kind: "feature" | "light";
  rotation: number;
  appearance?: TileFeatureConfig;
}

export interface ViewportPlacementDescriptor extends ViewportFeaturePreview {
  modelSource: NonNullable<TileFeatureConfig["modelSource"]>;
}

export interface ViewportPaintContext {
  anchorIndex: number;
  placement?: ViewportPlacementDescriptor;
}

export interface ViewportMoveTarget extends ViewportFeaturePreview {
  anchorIndex: number;
  layer: "feature" | "light";
}

export interface DungeonViewport3DProps {
  floor: DungeonFloor;
  selected: ReadonlySet<number>;
  tool: ViewportTool;
  viewMode: DungeonViewMode;
  wallVisibility: WallVisibility;
  showGrid: boolean;
  styles: string[];
  brushRadius: number;
  onSelectionChange: (selected: Set<number>) => void;
  onPaint: (indices: number[], context?: ViewportPaintContext) => void;
  resolveMoveTarget?: (index: number) => ViewportMoveTarget | null;
  onMovePlacement?: (
    sourceAnchorIndex: number,
    targetAnchorIndex: number,
    placement: ViewportPlacementDescriptor,
  ) => void;
  onPreviewRotationChange?: (rotation: number) => void;
  onContextMenu: (state: { index: number; x: number; y: number }) => void;
  onDropRoom: (templateId: string, x: number, y: number) => void;
  onHoverChange: (hovered: HoveredTile | null) => void;
  onCanvasReady: (canvas: HTMLCanvasElement | null) => void;
  cameraCommand?: {
    id: number;
    type: "zoom-in" | "zoom-out" | "fit" | "reset-orbit";
  };
  roomPreview?: {
    width: number;
    height: number;
    shape: "rect" | "round" | "cross";
  };
  featurePreview?: ViewportFeaturePreview;
  selectionMode?: "rectangle" | "room" | "connected";
  globalLighting?: GlobalLightingOptions;
  maxDynamicLights?: number;
  lightingPlacementEnabled?: boolean;
}

const FLOOR_ATLAS_URL = "/assets/mythgrid-floor-material-variants.png";
const WALL_ATLAS_URL = "/assets/mythgrid-wall-material-variants.png";
const FLOOR_EXPANSION_ATLAS_URL = "/assets/surfaces/mythgrid-floor-expansion-atlas.webp";
const WALL_EXPANSION_ATLAS_URL = "/assets/surfaces/mythgrid-wall-expansion-atlas.webp";
const ELEVATION_STEP = 0.38;
const runtimeGltfLoader = new GLTFLoader();
const runtimeObjLoader = new OBJLoader();
const runtimeAssetCache = new Map<string, THREE.Group>();
const runtimeAssetLoads = new Map<string, Promise<THREE.Group>>();
const TILE_SIZE = 1;
const TILE_DEPTH = 0.16;
const WALL_THICKNESS = 0.13;
const WALL_SEGMENT_LENGTH = TILE_SIZE + WALL_THICKNESS;
const WALL_HEIGHT = 1.18;
const CAMERA_DISTANCE = 68;
const MAX_FEATURE_LIGHTS = 24;
const POINT_LIGHT_SCALE = 26;
const CONNECTOR_PREVIEW_IDS = new Set<string>([
  "stairs-up",
  "stairs-down",
  "ladder",
  "hole",
  "portal",
  "arch",
]);

/**
 * Shared production standard for every procedural prop and structure. New
 * models should use the geometry helpers and semantic material roles below so
 * they inherit bevels, readable color contrast, biome tinting, and variation.
 */
const FEATURE_MODEL_STANDARD = {
  version: 4,
  boxBevel: 0.022,
  biomeTint: 0.3,
  accentTint: 0.07,
  minimumRadialSegments: 10,
} as const;

type FeatureColorRole = "biome" | "accent" | "fixed";
type ProceduralModelId = NonNullable<Tile["feature"]> | LightFeature;

interface FeatureModelQualitySpec {
  readableAs: string;
  requiredParts: readonly string[];
}

const reviewedModelRequiredParts = (id: string) =>
  [
    `${id}-review-base`,
    `${id}-review-primary`,
    `${id}-review-detail`,
  ] as const;

function modelHasAppliedGeometryReview(id: string) {
  return (
    MODEL_REVIEW_REFINED_IDS.has(id) ||
    MODEL_REVIEW_REGENERATED_IDS.has(id)
  );
}

/**
 * Exhaustive semantic contract for the procedural model library. This is not
 * descriptive metadata: createFeatureModel validates these named parts after
 * every build so a future asset cannot silently regress into an unrelated or
 * generic primitive.
 */
const CORE_FEATURE_MODEL_QUALITY = {
  "dungeon-entrance": { readableAs: "fortified descending dungeon entrance", requiredParts: ["entrance-pillar", "entrance-lintel", "entrance-step"] },
  "dungeon-exit": { readableAs: "illuminated ascending dungeon exit", requiredParts: ["exit-pillar", "exit-lintel", "exit-beacon"] },
  "stairs-up": { readableAs: "ascending stone stairway", requiredParts: ["stair-0", "stair-handrail"] },
  "stairs-down": { readableAs: "descending stone stairway", requiredParts: ["stair-0", "stair-handrail"] },
  ladder: { readableAs: "hooked rung ladder", requiredParts: ["ladder-rail", "ladder-rung", "ladder-hook"] },
  hole: { readableAs: "broken floor opening", requiredParts: ["hole-disc", "hole-ring", "hole-rubble-0"] },
  portal: { readableAs: "runed magical portal", requiredParts: ["portal-ring", "portal-disc", "portal-rune"] },
  arch: { readableAs: "masonry archway", requiredParts: ["arch-pillar", "arch-curve", "arch-keystone"] },
  door: { readableAs: "reinforced dungeon door", requiredParts: ["door-slab", "door-hinge", "door-knob"] },
  altar: { readableAs: "ritual stone altar", requiredParts: ["altar-slab", "altar-rune", "altar-candle"] },
  crystal: { readableAs: "crystal cluster", requiredParts: ["crystal-base", "crystal-0.65"] },
  brazier: { readableAs: "raised fire brazier", requiredParts: ["brazier-leg", "brazier-bowl", "brazier-flame"] },
  "ritual-brazier": { readableAs: "ornate runed ritual brazier", requiredParts: ["ritual-brazier-base", "ritual-brazier-bowl", "ritual-brazier-rune", "ritual-brazier-flame"] },
  fountain: { readableAs: "tiered water fountain", requiredParts: ["fountain-base", "fountain-upper-bowl", "fountain-stream"] },
  treasure: { readableAs: "reinforced treasure chest", requiredParts: ["chest-base", "chest-lid", "chest-lock"] },
  pillar: { readableAs: "fluted stone pillar", requiredParts: ["pillar-base", "pillar-shaft", "pillar-flute"] },
  bridge: { readableAs: "rope and plank bridge", requiredParts: ["bridge-plank", "bridge-post", "bridge-rope"] },
  trap: { readableAs: "glowing rune trap", requiredParts: ["rune-field", "rune-ring", "rune-glyph"] },
  "stone-table": { readableAs: "four-legged stone table", requiredParts: ["table-top", "table-leg", "table-inlay"] },
  "wooden-bench": { readableAs: "wooden backed bench", requiredParts: ["bench-seat", "bench-back", "bench-brace"] },
  throne: { readableAs: "ornate cushioned throne", requiredParts: ["throne-seat", "throne-back", "throne-crest"] },
  bookcase: { readableAs: "filled wooden bookcase", requiredParts: ["bookcase-frame", "bookcase-shelf", "book"] },
  cot: { readableAs: "made sleeping cot", requiredParts: ["cot-frame", "cot-mattress", "cot-pillow"] },
  "coin-pile": { readableAs: "scattered coin hoard", requiredParts: ["coin", "coin-gem"] },
  "weapon-rack": { readableAs: "rack of complete swords", requiredParts: ["weapon-rack", "weapon-blade", "weapon-handle"] },
  reliquary: { readableAs: "framed glass reliquary", requiredParts: ["reliquary-base", "reliquary-case", "reliquary-gem"] },
  "supply-crates": { readableAs: "braced supply crates", requiredParts: ["crate-large", "crate-small", "crate-brace"] },
  "nature-shrine": { readableAs: "root-wrapped nature shrine", requiredParts: ["shrine-stone", "shrine-root", "shrine-offering"] },
  "arcane-altar": { readableAs: "floating arcane altar", requiredParts: ["arcane-plinth", "arcane-rune", "arcane-focus"] },
  "sacrificial-altar": { readableAs: "restrained sacrificial slab", requiredParts: ["sacrifice-slab", "restraint", "blood-channel"] },
  "blood-pool": { readableAs: "irregular blood pool", requiredParts: ["blood-decal-pool", "blood-highlight"] },
  "blood-trail": { readableAs: "smeared blood trail", requiredParts: ["blood-decal-trail", "blood-drop"] },
  skeleton: { readableAs: "articulated humanoid skeleton", requiredParts: ["skeleton-skull", "skeleton-rib", "skeleton-spine", "skeleton-pelvis", "skeleton-femur"] },
  corpse: { readableAs: "fallen armored humanoid", requiredParts: ["corpse-head", "corpse-torso", "corpse-arm", "corpse-leg", "corpse-boot"] },
  "bone-pile": { readableAs: "heap of skulls and crossed bones", requiredParts: ["bone-pile-skull", "bone-pile-bone", "bone-pile-jaw"] },
  "crystal-spire": { readableAs: "towering crystal spire", requiredParts: ["spire-base", "crystal-spire", "spire-shard"] },
  geode: { readableAs: "split glowing geode", requiredParts: ["geode-shell", "geode-core", "geode-crystal"] },
  "crystal-ring": { readableAs: "ring of crystal shards", requiredParts: ["ring-crystal-0", "ring-crystal-1", "ring-crystal-2"] },
  banner: { readableAs: "heraldic hanging banner", requiredParts: ["banner-rod", "banner-cloth", "banner-emblem"] },
  statue: { readableAs: "armed humanoid statue", requiredParts: ["statue-head", "statue-torso", "statue-arm", "statue-shield"] },
  urns: { readableAs: "handled ceramic urns", requiredParts: ["urn-body", "urn-neck", "urn-handle"] },
  mushrooms: { readableAs: "spotted mushroom patch", requiredParts: ["mushroom-stem", "mushroom-cap", "mushroom-spot"] },
  "spike-trap": { readableAs: "retractable floor spikes", requiredParts: ["spike-trap-plate", "spike", "spike-socket"] },
  "blade-trap": { readableAs: "floor-mounted saw blade trap", requiredParts: ["blade-slot", "saw-blade", "saw-tooth"] },
  "pressure-plate": { readableAs: "hinged pressure plate", requiredParts: ["pressure-frame", "pressure-center", "pressure-hinge"] },
  "acid-vent": { readableAs: "corroded acid vent", requiredParts: ["vent-base", "vent-nozzle", "acid-core"] },
  "broken-pillar": { readableAs: "fractured pillar and rubble", requiredParts: ["broken-base", "broken-shaft", "pillar-rubble"] },
  "carved-column": { readableAs: "gold-ringed carved column", requiredParts: ["carved-base", "carved-shaft", "carved-rune"] },
  "crystal-pillar": { readableAs: "caged luminous crystal pillar", requiredParts: ["crystal-pillar-base", "crystal-pillar-core", "crystal-pillar-prong"] },
  "bone-column": { readableAs: "skull-crowned bone column", requiredParts: ["column-bone", "bone-cap", "bone-skull-eye"] },
  torch: { readableAs: "wrapped standing torch", requiredParts: ["torch-shaft", "torch-collar", "torch-flame"] },
  campfire: { readableAs: "ringed log campfire", requiredParts: ["campfire-stone-0", "campfire-log", "campfire-flame-0.34"] },
  "wall-sconce": { readableAs: "mounted wall sconce", requiredParts: ["sconce-backplate", "sconce-arm", "sconce-flame"] },
  lantern: { readableAs: "framed glass lantern", requiredParts: ["lantern-frame", "lantern-glass", "lantern-core"] },
  candelabra: { readableAs: "three-candle candelabra", requiredParts: ["candelabra-base", "candle", "candle-flame"] },
  "magic-orb": { readableAs: "ringed arcane orb", requiredParts: ["orb-pedestal", "magic-orb", "orb-ring"] },
  "crystal-lamp": { readableAs: "caged crystal lamp", requiredParts: ["crystal-lamp-base", "crystal-lamp-crystal", "crystal-lamp-cage"] },
} as const satisfies Record<
  Exclude<ProceduralModelId, ExpansionProceduralModelId>,
  FeatureModelQualitySpec
>;

const EXPANSION_MODEL_BY_ID = Object.fromEntries(
  EXPANSION_MODEL_ASSETS.map((asset) => [asset.id, asset]),
) as Record<ExpansionProceduralModelId, (typeof EXPANSION_MODEL_ASSETS)[number]>;

const EXPANSION_FEATURE_MODEL_QUALITY = Object.fromEntries(
  EXPANSION_MODEL_ASSETS.map((asset) => [
    asset.id,
    {
      readableAs:
        asset.id === "confiscated-adventurer-packs"
          ? "stacked adventurer bags"
          : asset.label.toLowerCase(),
      requiredParts: MODEL_REVIEW_REGENERATED_IDS.has(asset.id)
        ? reviewedModelRequiredParts(asset.id)
        : ["expansion-base", "expansion-primary", "expansion-detail"],
    },
  ]),
) as unknown as Record<ExpansionProceduralModelId, FeatureModelQualitySpec>;

const EXPANSION_TRAP_MODEL_QUALITY = {
  "concealed-pitfall-cover": { readableAs: "concealed pitfall cover", requiredParts: ["pitfall-cover", "cover-seam"] },
  "open-pit": { readableAs: "open floor pit", requiredParts: ["pit-void", "pit-rim"] },
  "collapsing-floor-section": { readableAs: "hinged collapsing floor section", requiredParts: ["collapsing-panel", "collapse-hinge", "collapse-crack"] },
  "falling-stone-block": { readableAs: "suspended falling stone block", requiredParts: ["falling-block", "suspension-chain"] },
  "rolling-boulder": { readableAs: "rolling boulder on a stone track", requiredParts: ["rolling-boulder", "boulder-track"] },
  "swinging-log": { readableAs: "chain-suspended swinging log", requiredParts: ["swinging-log", "log-chain"] },
  "pendulum-axe": { readableAs: "hanging pendulum axe", requiredParts: ["pendulum-shaft", "pendulum-blade"] },
  "wall-mounted-dart-launcher": { readableAs: "wall-mounted multi-barrel dart launcher", requiredParts: ["dart-launcher-housing", "dart-launcher-barrel", "dart-projectile"] },
  "crossbow-turret": { readableAs: "pedestal-mounted crossbow turret", requiredParts: ["turret-stock", "crossbow-bow", "crossbow-bolt"] },
  "poison-needle-lock": { readableAs: "poison needle lock plate", requiredParts: ["poison-lock-plate", "poison-lock-needle", "poison-lock-keyhole"] },
  tripwire: { readableAs: "taut tripwire between anchor posts", requiredParts: ["tripwire-post", "tripwire-line"] },
  "rope-snare": { readableAs: "coiled rope snare with trigger", requiredParts: ["snare-loop", "snare-trigger"] },
  "bear-trap": { readableAs: "toothed iron bear trap", requiredParts: ["bear-trap-jaw", "bear-trap-tooth"] },
  "falling-net": { readableAs: "weighted falling rope net", requiredParts: ["falling-net-rope", "net-weight"] },
  "crushing-walls": { readableAs: "opposing spiked crushing walls", requiredParts: ["crushing-wall", "wall-spike"] },
  "crushing-ceiling": { readableAs: "descending spiked crushing ceiling", requiredParts: ["crushing-ceiling-slab", "ceiling-spike"] },
  "flame-jet": { readableAs: "floor nozzle emitting a flame jet", requiredParts: ["flame-nozzle", "flame-plume"] },
  "frost-jet": { readableAs: "floor nozzle emitting a frost jet", requiredParts: ["frost-nozzle", "frost-shard"] },
  "lightning-plate": { readableAs: "electrified lightning pressure plate", requiredParts: ["lightning-plate-coil", "lightning-arc"] },
  "poison-gas-grate": { readableAs: "poison gas floor grate", requiredParts: ["poison-grate-slat", "poison-gas-cloud"] },
  "sleep-gas-vent": { readableAs: "sleep gas floor vent", requiredParts: ["sleep-vent-hole", "sleep-gas-cloud"] },
  "teleportation-trap": { readableAs: "concentric teleportation rune trap", requiredParts: ["teleportation-ring", "teleportation-glyph"] },
  "polymorph-rune": { readableAs: "glowing polymorph paw rune", requiredParts: ["polymorph-paw-pad", "polymorph-paw-toe"] },
  "alarm-bell-tripwire": { readableAs: "tripwire attached to an alarm bell", requiredParts: ["alarm-tripwire", "alarm-bell"] },
  "mimic-floor-tile": { readableAs: "toothed mimic floor tile", requiredParts: ["mimic-floor-mouth", "mimic-floor-tooth", "mimic-floor-eye"] },
} as const satisfies Partial<Record<ExpansionProceduralModelId, FeatureModelQualitySpec>>;

const BASE_FEATURE_MODEL_QUALITY: Record<
  ProceduralModelId,
  FeatureModelQualitySpec
> = {
  ...CORE_FEATURE_MODEL_QUALITY,
  ...EXPANSION_FEATURE_MODEL_QUALITY,
  ...EXPANSION_TRAP_MODEL_QUALITY,
};

const FEATURE_MODEL_QUALITY = Object.fromEntries(
  Object.entries(BASE_FEATURE_MODEL_QUALITY).map(([id, quality]) => [
    id,
    MODEL_REVIEW_REGENERATED_IDS.has(id)
      ? { ...quality, requiredParts: reviewedModelRequiredParts(id) }
      : quality,
  ]),
) as Record<ProceduralModelId, FeatureModelQualitySpec>;

const DEFAULT_GLOBAL_LIGHTING = {
  ambientIntensity: 2.35,
  hemisphereIntensity: 4.4,
  keyIntensity: 5.8,
  exposure: 1.72,
  skyColor: "#e4f8ff",
  groundColor: "#60727e",
  keyColor: "#ffffff",
  fogDensity: 0.0015,
} as const;

const DEFAULT_ORBIT_YAW = Math.PI / 4;
const DEFAULT_ORBIT_PITCH = 0.72;

const FLOOR_ATLAS_CELL: Record<BiomeId, number> = {
  stone: 5,
  cavern: 4,
  moss: 13,
  crystal: 9,
  lava: 11,
  swamp: 8,
  ice: 3,
  keep: 0,
  fey: 10,
  blight: 15,
};

const BIOME_TINT: Record<BiomeId, string> = {
  stone: "#d6d9e2",
  cavern: "#aeb8ca",
  moss: "#b0d0b6",
  crystal: "#b8f4ff",
  lava: "#d9b09a",
  swamp: "#bbc7a9",
  ice: "#d9f7ff",
  keep: "#d7cbb2",
  fey: "#ffd0fa",
  blight: "#c34a59",
};

const SURFACE_STYLE_BY_ID = Object.fromEntries(
  SURFACE_STYLES.map((style) => [style.id, style]),
) as Record<SurfaceStyleId, (typeof SURFACE_STYLES)[number]>;

const UP = new THREE.Vector3(0, 1, 0);
const ORIGIN = new THREE.Vector3(0, 0, 0);
const CAMERA_LOOK_MATRIX = new THREE.Matrix4();
const ORBIT_QUATERNION = new THREE.Quaternion();
const TOP_OFFSET = new THREE.Vector3(0, CAMERA_DISTANCE, 0);
const ISO_OFFSET = new THREE.Vector3(1, 0.92, 1)
  .normalize()
  .multiplyScalar(CAMERA_DISTANCE);
const TOP_QUATERNION = cameraQuaternionForOffset(
  TOP_OFFSET,
  new THREE.Vector3(0, 0, -1),
);
const ISO_QUATERNION = cameraQuaternionForOffset(
  ISO_OFFSET,
  new THREE.Vector3(0, 1, 0),
);

interface TileHit {
  index: number;
  x: number;
  y: number;
}

interface WallRecord {
  mesh: THREE.Mesh;
  normal: THREE.Vector3;
  bottom: number;
  height: number;
  kind: "boundary" | "elevation";
}

interface AnimatedObject {
  object: THREE.Object3D;
  kind: "portal" | "crystal" | "flame" | "water";
  phase: number;
  baseY: number;
}

interface AnimatedMaterial {
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  kind: "water" | "lava";
  baseOpacity: number;
  baseEmissiveIntensity: number;
}

interface AnimatedLight {
  light: THREE.PointLight;
  baseIntensity: number;
  phase: number;
  speed: number;
  amount: number;
}

interface SceneState {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  raycaster: THREE.Raycaster;
  floorAtlas: THREE.Texture;
  wallAtlas: THREE.Texture;
  floorExpansionAtlas: THREE.Texture;
  wallExpansionAtlas: THREE.Texture;
  worldRoot: THREE.Group | null;
  selectionRoot: THREE.Group | null;
  paintPreviewRoot: THREE.Group | null;
  previewRoot: THREE.Group | null;
  hoverRoot: THREE.Group;
  pickMesh: THREE.InstancedMesh | null;
  grid: THREE.GridHelper | null;
  walls: WallRecord[];
  animatedObjects: AnimatedObject[];
  animatedMaterials: AnimatedMaterial[];
  animatedLights: AnimatedLight[];
  hemisphereLight: THREE.HemisphereLight;
  ambientLight: THREE.AmbientLight;
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  cameraTarget: THREE.Vector3;
  cameraMode: DungeonViewMode;
  orbitYaw: number;
  orbitPitch: number;
  viewBlend: number;
  desiredViewBlend: number;
  viewHeight: number;
  fitHeight: number;
  projectionDirty: boolean;
  groundHeight: number;
  hoveredIndex: number | null;
  floorKey: string;
  frameId: number;
  resizeObserver: ResizeObserver;
  lastFrameTime: number;
  texturesReady: boolean;
  assetRebuildQueued: boolean;
  requestAssetRebuild: () => void;
}

type SurfaceTextureCache = Map<string, THREE.Texture>;

interface PanDrag {
  mode: "pan";
  pointerId: number;
  startTarget: THREE.Vector3;
  startGround: THREE.Vector3;
  camera: THREE.OrthographicCamera;
}

interface OrbitDrag {
  mode: "orbit";
  pointerId: number;
  startX: number;
  startY: number;
  startYaw: number;
  startPitch: number;
}

interface EditDrag {
  mode: "paint" | "select" | "select-fixed";
  pointerId: number;
  startHit: TileHit;
  lastHit: TileHit;
  baseSelection: Set<number>;
  painted: Set<number>;
  placement?: ViewportPlacementDescriptor;
}

interface MovePlacementDrag {
  mode: "move-placement";
  pointerId: number;
  sourceAnchorIndex: number;
  targetHit: TileHit;
  layer: "feature" | "light";
  placement: ViewportPlacementDescriptor;
  initialRotation: number;
}

type ActiveDrag = PanDrag | OrbitDrag | EditDrag | MovePlacementDrag;

interface FeatureBuildContext {
  materials: ReturnType<typeof createFeatureMaterials>;
  geometries: Map<string, THREE.BufferGeometry>;
  animations: AnimatedObject[];
  lightCount: number;
  allowExternal?: boolean;
  onAssetReady?: () => void;
}

interface FeatureGlow {
  color: THREE.ColorRepresentation;
  intensity: number;
  distance: number;
  flicker?: boolean;
  height?: number;
}

export function DungeonViewport3D(props: DungeonViewport3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<SceneState | null>(null);
  const dragRef = useRef<ActiveDrag | null>(null);
  const keyboardIndexRef = useRef<number>(0);
  const propsRef = useRef<DungeonViewport3DProps>(props);
  const cameraCommandIdRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    propsRef.current = props;
  }, [props]);

  useEffect(() => {
    const featureId = props.featurePreview?.id;
    const spec =
      featureId && featureModelSource(featureId) === "external"
        ? runtimeModelSpec(featureId)
        : undefined;
    if (!featureId || !spec) return;
    let active = true;
    const rebuildWhenComplete = () => {
      if (active && runtimeModelIsReady(featureId)) {
        stateRef.current?.requestAssetRebuild();
      }
    };
    for (const part of spec.parts) requestRuntimeAsset(part, rebuildWhenComplete);
    rebuildWhenComplete();
    return () => {
      active = false;
    };
  }, [props.featurePreview?.id]);

  const rebuildSelection = useCallback((selection: ReadonlySet<number>) => {
    const state = stateRef.current;
    if (!state) return;
    syncSelectionRoot(state, propsRef.current.floor, selection);
  }, []);

  const publishSelection = useCallback(
    (selection: Set<number>) => {
      rebuildSelection(selection);
      propsRef.current.onSelectionChange(selection);
    },
    [rebuildSelection],
  );

  const setHoveredIndex = useCallback((index: number | null) => {
    const state = stateRef.current;
    if (!state || state.hoveredIndex === index) return;
    state.hoveredIndex = index;
    const floor = propsRef.current.floor;
    if (index === null || !floor.tiles[index]) {
      state.hoverRoot.visible = false;
      propsRef.current.onHoverChange(null);
      syncPlacementPreviewRoot(state, floor, null, propsRef.current);
      return;
    }
    const x = index % floor.width;
    const y = Math.floor(index / floor.width);
    const surface = tileSurfaceY(floor.tiles[index], state.groundHeight);
    state.hoverRoot.visible = true;
    state.hoverRoot.position.set(
      tileWorldX(x, floor.width),
      surface + 0.055,
      tileWorldZ(y, floor.height),
    );
    propsRef.current.onHoverChange({ index, x, y, tile: floor.tiles[index] });
    syncPlacementPreviewRoot(state, floor, index, propsRef.current);
  }, []);

  const hitFromClient = useCallback((clientX: number, clientY: number) => {
    const state = stateRef.current;
    if (!state?.pickMesh) return null;
    return raycastTile(state, clientX, clientY, propsRef.current.floor);
  }, []);

  const handleCanvasWheel = useCallback((event: WheelEvent) => {
    event.preventDefault();
    const state = stateRef.current;
    if (!state) return;
    const current = propsRef.current;
    const drag = dragRef.current;
    const activePlacement =
      drag?.mode === "move-placement"
        ? drag.placement
        : snapshotFeaturePlacement(current.featurePreview);
    if (event.ctrlKey && activePlacement) {
      const direction = event.deltaY === 0 ? 0 : event.deltaY > 0 ? 1 : -1;
      if (!direction) return;
      const rotation = normalizePlacementRotation(
        activePlacement.rotation + direction * 15,
      );
      if (drag?.mode === "move-placement") {
        drag.placement = {
          ...drag.placement,
          rotation,
          appearance: drag.placement.appearance
            ? { ...drag.placement.appearance, rotation }
            : drag.placement.appearance,
        };
        syncMovePlacementPreviewRoot(state, current.floor, drag, current);
      } else {
        current.onPreviewRotationChange?.(rotation);
        syncPlacementPreviewRoot(state, current.floor, state.hoveredIndex, {
          ...current,
          featurePreview: current.featurePreview
            ? {
                ...current.featurePreview,
                rotation,
                appearance: current.featurePreview.appearance
                  ? { ...current.featurePreview.appearance, rotation }
                  : current.featurePreview.appearance,
              }
            : undefined,
        });
      }
      return;
    }
    const factor = Math.exp(clamp(event.deltaY, -120, 120) * 0.0018);
    state.viewHeight = clamp(
      state.viewHeight * factor,
      4.5,
      Math.max(140, state.fitHeight * 3),
    );
    state.projectionDirty = true;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = DEFAULT_GLOBAL_LIGHTING.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x071117, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x071117);
    scene.fog = new THREE.FogExp2(
      0x071117,
      DEFAULT_GLOBAL_LIGHTING.fogDensity,
    );

    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 220);
    const initialBlend = propsRef.current.viewMode === "top" ? 0 : 1;
    camera.position.copy(
      initialBlend === 1 ? ISO_OFFSET : TOP_OFFSET,
    );
    camera.quaternion.copy(
      initialBlend === 1 ? ISO_QUATERNION : TOP_QUATERNION,
    );

    const hemisphere = new THREE.HemisphereLight(
      DEFAULT_GLOBAL_LIGHTING.skyColor,
      DEFAULT_GLOBAL_LIGHTING.groundColor,
      DEFAULT_GLOBAL_LIGHTING.hemisphereIntensity,
    );
    scene.add(hemisphere);
    const ambient = new THREE.AmbientLight(
      0xe2edf2,
      DEFAULT_GLOBAL_LIGHTING.ambientIntensity,
    );
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(
      DEFAULT_GLOBAL_LIGHTING.keyColor,
      DEFAULT_GLOBAL_LIGHTING.keyIntensity,
    );
    keyLight.position.set(-18, 30, 13);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.035;
    const shadowCamera = keyLight.shadow.camera;
    shadowCamera.left = -42;
    shadowCamera.right = 42;
    shadowCamera.top = 42;
    shadowCamera.bottom = -42;
    shadowCamera.near = 1;
    shadowCamera.far = 90;
    scene.add(keyLight);
    scene.add(keyLight.target);
    const fillLight = new THREE.DirectionalLight(0xc3ddf0, 2.2);
    fillLight.position.set(18, 18, -16);
    scene.add(fillLight);
    scene.add(fillLight.target);

    const loader = new THREE.TextureLoader();
    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const rebuildAfterTexturesLoad = () => {
      if (
        stateRef.current !== state ||
        !floorAtlas.image ||
        !wallAtlas.image ||
        !floorExpansionAtlas.image ||
        !wallExpansionAtlas.image
      ) {
        return;
      }
      state.texturesReady = true;
      buildDungeonWorld(
        state,
        propsRef.current.floor,
        propsRef.current.styles,
        propsRef.current.showGrid,
        propsRef.current.maxDynamicLights,
      );
      syncSelectionRoot(state, propsRef.current.floor, propsRef.current.selected);
      syncPlacementPreviewRoot(
        state,
        propsRef.current.floor,
        state.hoveredIndex,
        propsRef.current,
      );
    };
    const floorAtlas = loader.load(FLOOR_ATLAS_URL, rebuildAfterTexturesLoad);
    const wallAtlas = loader.load(WALL_ATLAS_URL, rebuildAfterTexturesLoad);
    const floorExpansionAtlas = loader.load(
      FLOOR_EXPANSION_ATLAS_URL,
      rebuildAfterTexturesLoad,
    );
    const wallExpansionAtlas = loader.load(
      WALL_EXPANSION_ATLAS_URL,
      rebuildAfterTexturesLoad,
    );
    floorAtlas.anisotropy = maxAnisotropy;
    wallAtlas.anisotropy = maxAnisotropy;
    floorExpansionAtlas.anisotropy = maxAnisotropy;
    wallExpansionAtlas.anisotropy = maxAnisotropy;

    const hoverRoot = createHoverRoot();
    scene.add(hoverRoot);

    const resizeObserver = new ResizeObserver(() => {
      const state = stateRef.current;
      if (!state) return;
      resizeRenderer(state);
      state.fitHeight = computeFitHeight(state, propsRef.current.floor);
    });

    const state: SceneState = {
      canvas,
      renderer,
      scene,
      camera,
      raycaster: new THREE.Raycaster(),
      floorAtlas,
      wallAtlas,
      floorExpansionAtlas,
      wallExpansionAtlas,
      worldRoot: null,
      selectionRoot: null,
      paintPreviewRoot: null,
      previewRoot: null,
      hoverRoot,
      pickMesh: null,
      grid: null,
      walls: [],
      animatedObjects: [],
      animatedMaterials: [],
      animatedLights: [],
      hemisphereLight: hemisphere,
      ambientLight: ambient,
      keyLight,
      fillLight,
      cameraTarget: new THREE.Vector3(0, 0, 0),
      cameraMode: propsRef.current.viewMode,
      orbitYaw: DEFAULT_ORBIT_YAW,
      orbitPitch: DEFAULT_ORBIT_PITCH,
      viewBlend: initialBlend,
      desiredViewBlend: initialBlend,
      viewHeight: 30,
      fitHeight: 30,
      projectionDirty: true,
      groundHeight: -0.45,
      hoveredIndex: null,
      floorKey: "",
      frameId: 0,
      resizeObserver,
      lastFrameTime: performance.now(),
      texturesReady: false,
      assetRebuildQueued: false,
      requestAssetRebuild: () => undefined,
    };
    state.requestAssetRebuild = () => {
      if (state.assetRebuildQueued || stateRef.current !== state) return;
      state.assetRebuildQueued = true;
      requestAnimationFrame(() => {
        state.assetRebuildQueued = false;
        if (stateRef.current !== state || !state.texturesReady) return;
        const current = propsRef.current;
        buildDungeonWorld(
          state,
          current.floor,
          current.styles,
          current.showGrid,
          current.maxDynamicLights,
        );
        syncSelectionRoot(state, current.floor, current.selected);
        syncPlacementPreviewRoot(state, current.floor, state.hoveredIndex, current);
      });
    };
    stateRef.current = state;
    applyGlobalLighting(state, propsRef.current.globalLighting);
    resizeObserver.observe(canvas);
    resizeRenderer(state);
    state.fitHeight = computeFitHeight(state, propsRef.current.floor);
    state.viewHeight = state.fitHeight;
    state.projectionDirty = true;

    const preventMiddleDefault = (event: MouseEvent) => {
      if (event.button === 1) event.preventDefault();
    };
    canvas.addEventListener("mousedown", preventMiddleDefault, { passive: false });
    canvas.addEventListener("auxclick", preventMiddleDefault, { passive: false });
    canvas.addEventListener("wheel", handleCanvasWheel, { passive: false });

    const animate = (time: number) => {
      const current = stateRef.current;
      if (current !== state) return;
      const delta = Math.min(0.05, Math.max(0, (time - state.lastFrameTime) / 1000));
      state.lastFrameTime = time;
      updateCamera(state, delta);
      updateWalls(state, propsRef.current.wallVisibility);
      updateAnimations(state, time * 0.001);
      if (state.projectionDirty) resizeRenderer(state);
      renderer.render(scene, camera);
      state.frameId = requestAnimationFrame(animate);
    };
    state.frameId = requestAnimationFrame(animate);
    propsRef.current.onCanvasReady(canvas);

    return () => {
      cancelAnimationFrame(state.frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener("mousedown", preventMiddleDefault);
      canvas.removeEventListener("auxclick", preventMiddleDefault);
      canvas.removeEventListener("wheel", handleCanvasWheel);
      if (state.worldRoot) disposeObjectTree(state.worldRoot);
      if (state.selectionRoot) disposeObjectTree(state.selectionRoot);
      if (state.paintPreviewRoot) disposeObjectTree(state.paintPreviewRoot);
      if (state.previewRoot) disposeObjectTree(state.previewRoot);
      disposeObjectTree(state.hoverRoot);
      state.floorAtlas.dispose();
      state.wallAtlas.dispose();
      state.floorExpansionAtlas.dispose();
      state.wallExpansionAtlas.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      scene.clear();
      if (stateRef.current === state) stateRef.current = null;
      propsRef.current.onCanvasReady(null);
    };
  }, [handleCanvasWheel]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state?.texturesReady) return;
    const previousFloorKey = state.floorKey;
    const hoveredIndex = state.hoveredIndex;
    buildDungeonWorld(
      state,
      props.floor,
      props.styles,
      propsRef.current.showGrid,
      props.maxDynamicLights,
    );
    const nextKeyboard = clampIndex(
      keyboardIndexRef.current,
      props.floor.tiles.length,
      Math.floor(props.floor.height / 2) * props.floor.width +
        Math.floor(props.floor.width / 2),
    );
    keyboardIndexRef.current = nextKeyboard;
    if (previousFloorKey !== state.floorKey) {
      setHoveredIndex(null);
    } else if (hoveredIndex !== null) {
      state.hoveredIndex = null;
      setHoveredIndex(hoveredIndex);
    }
  }, [props.floor, props.maxDynamicLights, props.styles, setHoveredIndex]);

  useLayoutEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    state.cameraMode = props.viewMode;
    state.desiredViewBlend = props.viewMode === "top" ? 0 : 1;
  }, [props.viewMode]);

  useEffect(() => {
    const state = stateRef.current;
    if (state?.grid) state.grid.visible = props.showGrid;
  }, [props.showGrid]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    applyGlobalLighting(state, props.globalLighting);
  }, [props.globalLighting]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    syncSelectionRoot(state, props.floor, props.selected);
  }, [props.floor, props.selected]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state) return;
    syncPlacementPreviewRoot(
      state,
      props.floor,
      state.hoveredIndex,
      propsRef.current,
    );
  }, [props.featurePreview, props.floor, props.roomPreview, props.tool]);

  useEffect(() => {
    const state = stateRef.current;
    const command = props.cameraCommand;
    if (!state || !command || cameraCommandIdRef.current === command.id) return;
    cameraCommandIdRef.current = command.id;
    if (command.type === "fit") {
      state.fitHeight = computeFitHeight(state, props.floor);
      state.viewHeight = state.fitHeight;
      state.cameraTarget.set(0, 0, 0);
    } else if (command.type === "reset-orbit") {
      state.orbitYaw = DEFAULT_ORBIT_YAW;
      state.orbitPitch = DEFAULT_ORBIT_PITCH;
    } else {
      state.viewHeight = clamp(
        state.viewHeight * (command.type === "zoom-in" ? 0.8 : 1.25),
        4.5,
        Math.max(140, state.fitHeight * 3),
      );
    }
    state.projectionDirty = true;
  }, [props.cameraCommand, props.floor]);

  const beginPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const middlePan = event.button === 1;
    const leftOrbit =
      event.button === 0 &&
      props.viewMode === "orbit" &&
      (props.tool === "pan" || event.altKey);
    const leftPan =
      event.button === 0 && props.tool === "pan" && props.viewMode !== "orbit";
    if (!middlePan && !leftPan && !leftOrbit && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);

    const state = stateRef.current;
    if (!state) return;
    if (leftOrbit) {
      dragRef.current = {
        mode: "orbit",
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startYaw: state.orbitYaw,
        startPitch: state.orbitPitch,
      };
      return;
    }
    if (middlePan || leftPan) {
      const panCamera = state.camera.clone();
      panCamera.updateMatrixWorld(true);
      const startGround = clientToGround(
        state,
        event.clientX,
        event.clientY,
        panCamera,
      );
      if (!startGround) return;
      dragRef.current = {
        mode: "pan",
        pointerId: event.pointerId,
        startTarget: state.cameraTarget.clone(),
        startGround,
        camera: panCamera,
      };
      return;
    }
    if (props.tool === "lighting" && props.lightingPlacementEnabled === false) {
      return;
    }

    const hit = hitFromClient(event.clientX, event.clientY);
    if (!hit) return;
    setHoveredIndex(hit.index);
    const baseSelection = event.shiftKey
      ? new Set(props.selected)
      : new Set<number>();
    if (isSelectionTool(props.tool)) {
      const moveTarget = event.shiftKey
        ? null
        : props.resolveMoveTarget?.(hit.index) ?? null;
      if (moveTarget) {
        const placement = snapshotFeaturePlacement(moveTarget);
        if (placement) {
          publishSelection(new Set([moveTarget.anchorIndex]));
          dragRef.current = {
            mode: "move-placement",
            pointerId: event.pointerId,
            sourceAnchorIndex: moveTarget.anchorIndex,
            targetHit: hit,
            layer: moveTarget.layer,
            placement,
            initialRotation: placement.rotation,
          };
          return;
        }
      }
      const selectionMode = props.selectionMode ?? "rectangle";
      if (selectionMode !== "rectangle") {
        publishSelection(
          selectByMode(props.floor, hit, selectionMode, baseSelection),
        );
        dragRef.current = {
          mode: "select-fixed",
          pointerId: event.pointerId,
          startHit: hit,
          lastHit: hit,
          baseSelection,
          painted: new Set<number>(),
        };
        return;
      }
      const next = new Set(baseSelection);
      next.add(hit.index);
      publishSelection(next);
      dragRef.current = {
        mode: "select",
        pointerId: event.pointerId,
        startHit: hit,
        lastHit: hit,
        baseSelection,
        painted: new Set<number>(),
      };
      return;
    }

    const drag: EditDrag = {
      mode: "paint",
      pointerId: event.pointerId,
      startHit: hit,
      lastHit: hit,
      baseSelection,
      painted: new Set<number>(),
      placement: snapshotFeaturePlacement(props.featurePreview),
    };
    dragRef.current = drag;
    queuePaintStroke(
      props.floor,
      hit,
      hit,
      brushSizeForTool(props.tool, props.brushRadius),
      drag.painted,
    );
  };

  const movePointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const state = stateRef.current;
    if (!state) return;
    const drag = dragRef.current;
    if (drag?.mode === "orbit") {
      event.preventDefault();
      state.orbitYaw = drag.startYaw - (event.clientX - drag.startX) * 0.008;
      state.orbitPitch = clamp(
        drag.startPitch + (event.clientY - drag.startY) * 0.006,
        0.28,
        1.28,
      );
      return;
    }
    if (drag?.mode === "pan") {
      event.preventDefault();
      const ground = clientToGround(
        state,
        event.clientX,
        event.clientY,
        drag.camera,
      );
      if (!ground) return;
      state.cameraTarget
        .copy(drag.startTarget)
        .add(drag.startGround)
        .sub(ground);
      state.cameraTarget.y = 0;
      clampCameraTarget(state.cameraTarget, props.floor);
      return;
    }

    const hit = hitFromClient(event.clientX, event.clientY);
    setHoveredIndex(hit?.index ?? null);
    if (drag?.mode === "move-placement") {
      if (!hit || hit.index === drag.targetHit.index) return;
      drag.targetHit = hit;
      syncMovePlacementPreviewRoot(state, props.floor, drag, props);
      return;
    }
    if (!drag || drag.mode === "select-fixed" || !hit) return;
    if (hit.index === drag.lastHit.index) return;
    if (drag.mode === "paint") {
      if (supportsPaintStroke(props.tool)) {
        queuePaintStroke(
          props.floor,
          drag.lastHit,
          hit,
          brushSizeForTool(props.tool, props.brushRadius),
          drag.painted,
        );
      } else {
        drag.painted.clear();
        drag.painted.add(hit.index);
        syncPaintPreviewRoot(state, props.floor, drag.painted);
      }
      drag.lastHit = hit;
      return;
    }

    drag.lastHit = hit;
    const next = new Set(drag.baseSelection);
    const minimumX = Math.min(drag.startHit.x, hit.x);
    const maximumX = Math.max(drag.startHit.x, hit.x);
    const minimumY = Math.min(drag.startHit.y, hit.y);
    const maximumY = Math.max(drag.startHit.y, hit.y);
    for (let y = minimumY; y <= maximumY; y += 1) {
      for (let x = minimumX; x <= maximumX; x += 1) {
        next.add(y * props.floor.width + x);
      }
    }
    publishSelection(next);
  };

  const endPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId === event.pointerId) {
      if (drag.mode === "paint") {
        const cancelled = event.type === "pointercancel";
        if (!cancelled && drag.painted.size) {
          const discretePlacement = !supportsPaintStroke(propsRef.current.tool);
          propsRef.current.onPaint(discretePlacement ? [drag.lastHit.index] : [...drag.painted], {
            anchorIndex: discretePlacement ? drag.lastHit.index : drag.startHit.index,
            placement: discretePlacement ? drag.placement : undefined,
          });
        }
        const state = stateRef.current;
        if (state) {
          clearPaintPreviewRoot(state);
        }
      } else if (drag.mode === "move-placement") {
        const cancelled = event.type === "pointercancel";
        if (
          !cancelled &&
          (drag.targetHit.index !== drag.sourceAnchorIndex ||
            drag.placement.rotation !== drag.initialRotation)
        ) {
          propsRef.current.onMovePlacement?.(
            drag.sourceAnchorIndex,
            drag.targetHit.index,
            drag.placement,
          );
        }
        const state = stateRef.current;
        if (state) {
          clearPlacementPreviewRoot(state);
        }
      }
      dragRef.current = null;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const openContextMenu = (event: ReactMouseEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const hit = hitFromClient(event.clientX, event.clientY);
    if (!hit) return;
    if (!props.selected.has(hit.index)) publishSelection(new Set([hit.index]));
    props.onContextMenu({
      index: hit.index,
      x: event.clientX,
      y: event.clientY,
    });
  };

  const roomDrop = (event: ReactDragEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const templateId =
      event.dataTransfer.getData("application/x-mythgrid-room") ||
      event.dataTransfer.getData("text/plain");
    if (!templateId) return;
    const hit = hitFromClient(event.clientX, event.clientY);
    if (hit) props.onDropRoom(templateId, hit.x, hit.y);
  };

  const keyboardControl = (event: ReactKeyboardEvent<HTMLCanvasElement>) => {
    const state = stateRef.current;
    if (!state) return;
    const isArrow = [
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
    ].includes(event.key);
    if (isArrow && props.tool === "pan") {
      event.preventDefault();
      const amount = state.viewHeight * 0.035;
      state.cameraTarget.x +=
        event.key === "ArrowLeft" ? -amount : event.key === "ArrowRight" ? amount : 0;
      state.cameraTarget.z +=
        event.key === "ArrowUp" ? -amount : event.key === "ArrowDown" ? amount : 0;
      clampCameraTarget(state.cameraTarget, props.floor);
      return;
    }
    if (isArrow) {
      event.preventDefault();
      const current = keyboardIndexRef.current;
      const x = current % props.floor.width;
      const y = Math.floor(current / props.floor.width);
      const nextX = clamp(
        x + (event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0),
        0,
        props.floor.width - 1,
      );
      const nextY = clamp(
        y + (event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0),
        0,
        props.floor.height - 1,
      );
      keyboardIndexRef.current = nextY * props.floor.width + nextX;
      setHoveredIndex(keyboardIndexRef.current);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const index = keyboardIndexRef.current;
      const hit = {
        index,
        x: index % props.floor.width,
        y: Math.floor(index / props.floor.width),
      };
      if (isSelectionTool(props.tool)) {
        const base = event.shiftKey ? new Set(props.selected) : new Set<number>();
        publishSelection(
          selectByMode(
            props.floor,
            hit,
            props.selectionMode ?? "rectangle",
            base,
          ),
        );
      } else if (
        props.tool !== "pan" &&
        !(
          props.tool === "lighting" &&
          props.lightingPlacementEnabled === false
        )
      ) {
        props.onPaint(
          brushIndices(
            props.floor,
            hit,
            brushSizeForTool(props.tool, props.brushRadius),
          ),
          {
            anchorIndex: hit.index,
            placement: snapshotFeaturePlacement(props.featurePreview),
          },
        );
      }
      return;
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      state.viewHeight = Math.max(4.5, state.viewHeight * 0.8);
      state.projectionDirty = true;
      return;
    }
    if (event.key === "-") {
      event.preventDefault();
      state.viewHeight = Math.min(
        Math.max(140, state.fitHeight * 3),
        state.viewHeight * 1.25,
      );
      state.projectionDirty = true;
      return;
    }
    if (event.key.toLowerCase() === "c") {
      event.preventDefault();
      const index = keyboardIndexRef.current;
      const tile = props.floor.tiles[index];
      if (!tile) return;
      const world = new THREE.Vector3(
        tileWorldX(index % props.floor.width, props.floor.width),
        tileSurfaceY(tile, state.groundHeight),
        tileWorldZ(Math.floor(index / props.floor.width), props.floor.height),
      );
      world.project(state.camera);
      const rect = state.canvas.getBoundingClientRect();
      props.onContextMenu({
        index,
        x: rect.left + (world.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-world.y * 0.5 + 0.5) * rect.height,
      });
      return;
    }
    if (event.key === "Escape") {
      publishSelection(new Set());
      setHoveredIndex(null);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      className={`dungeon-canvas dungeon-viewport-3d tool-${props.tool}`}
      role="application"
      tabIndex={0}
      aria-label={`${props.floor.name} 3D dungeon editor. Arrow keys navigate, Enter applies the current tool, category Select tools drag placed objects, Ctrl plus wheel rotates placement previews by 15 degrees, middle-mouse drag pans, Alt-drag or the Pan tool rotates in Orbit view, and the wheel zooms.`}
      style={{ display: "block", width: "100%", height: "100%", touchAction: "none" }}
      onPointerDown={beginPointer}
      onPointerMove={movePointer}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onPointerLeave={() => {
        if (!dragRef.current) setHoveredIndex(null);
      }}
      onContextMenu={openContextMenu}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={roomDrop}
      onKeyDown={keyboardControl}
    />
  );

  function queuePaintStroke(
    floor: DungeonFloor,
    from: TileHit,
    to: TileHit,
    radius: number,
    painted: Set<number>,
  ) {
    const additions = new Set<number>();
    for (const hit of tileLine(from, to)) {
      for (const index of brushIndices(floor, hit, radius)) {
        if (!painted.has(index)) additions.add(index);
      }
    }
    if (additions.size === 0) return;
    for (const index of additions) painted.add(index);
    const state = stateRef.current;
    if (state) syncPaintPreviewRoot(state, floor, painted);
  }
}

function buildDungeonWorld(
  state: SceneState,
  floor: DungeonFloor,
  styles: readonly string[],
  showGrid: boolean,
  maxDynamicLights = MAX_FEATURE_LIGHTS,
) {
  if (state.worldRoot) {
    state.scene.remove(state.worldRoot);
    disposeObjectTree(state.worldRoot);
  }
  const root = new THREE.Group();
  root.name = `Dungeon ${floor.name}`;
  state.scene.add(root);
  state.worldRoot = root;
  state.walls = [];
  state.animatedObjects = [];
  state.animatedMaterials = [];
  state.animatedLights = [];
  state.pickMesh = null;
  state.grid = null;

  const elevations = floor.tiles
    .filter((tile) => tile.kind !== "void")
    .map((tile) => tile.elevation);
  const minimumElevation = elevations.length ? Math.min(...elevations) : 0;
  state.groundHeight = Math.min(-0.42, minimumElevation * ELEVATION_STEP - 0.4);

  const mapSize = Math.max(floor.width, floor.height) + 20;
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x071014,
    roughness: 0.96,
    metalness: 0.02,
  });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(mapSize, mapSize),
    groundMaterial,
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = state.groundHeight;
  ground.receiveShadow = true;
  root.add(ground);

  const grid = new THREE.GridHelper(
    Math.max(floor.width, floor.height) + 2,
    Math.max(floor.width, floor.height) + 2,
    0x287e83,
    0x17373c,
  );
  grid.position.y = state.groundHeight + 0.018;
  grid.material.transparent = true;
  grid.material.opacity = 0.3;
  grid.visible = showGrid;
  root.add(grid);
  state.grid = grid;

  const styleSet = new Set(styles);
  const floorGeometry = new THREE.BoxGeometry(TILE_SIZE, TILE_DEPTH, TILE_SIZE);
  const liquidGeometry = new THREE.BoxGeometry(0.94, 0.08, 0.94);
  const organicLiquidGeometry = createOrganicLiquidGeometry();
  const organicJunctionGeometry = new THREE.CylinderGeometry(
    0.24,
    0.24,
    0.08,
    18,
  );
  const floorGroups = new Map<
    string,
    {
      biome: BiomeId;
      kind: Tile["kind"];
      style?: SurfaceStyleId;
      indices: number[];
      liquid?: TileLiquidAppearance;
    }
  >();
  floor.tiles.forEach((tile, index) => {
    if (tile.kind === "void") return;
    const liquid = (tile as RenderTile).liquid;
    const key = [
      tile.kind,
      tile.biome,
      tile.floorStyle ?? "biome-default",
      liquid?.color ?? "default",
      liquid?.opacity ?? "default",
      liquid?.roughness ?? "default",
      liquid?.edgeStyle ?? "tile",
    ].join(":");
    const entry = floorGroups.get(key) ?? {
      biome: tile.biome,
      kind: tile.kind,
      style: tile.floorStyle,
      indices: [],
      liquid,
    };
    entry.indices.push(index);
    floorGroups.set(key, entry);
  });

  const ownedMaterials: THREE.Material[] = [groundMaterial];
  const surfaceTextures: SurfaceTextureCache = new Map();
  for (const entry of floorGroups.values()) {
    const material = createFloorMaterial(
      surfaceTextures,
      state.floorAtlas,
      state.floorExpansionAtlas,
      entry.biome,
      entry.kind,
      styleSet,
      entry.liquid,
      entry.style,
    );
    ownedMaterials.push(material);
    if (entry.kind === "water" || entry.kind === "lava") {
      state.animatedMaterials.push({
        material,
        kind: entry.kind,
        baseOpacity: material.opacity,
        baseEmissiveIntensity: material.emissiveIntensity,
      });
    }
    const geometry =
      entry.kind === "water" || entry.kind === "lava"
        ? entry.liquid?.edgeStyle === "organic"
          ? organicLiquidGeometry
          : liquidGeometry
        : floorGeometry.clone();
    if (entry.kind === "floor") {
      const uvOffsets = new Float32Array(entry.indices.length * 2);
      entry.indices.forEach((index, instanceIndex) => {
        const x = index % floor.width;
        const y = Math.floor(index / floor.width);
        uvOffsets[instanceIndex * 2] = x;
        uvOffsets[instanceIndex * 2 + 1] = -y;
      });
      geometry.setAttribute(
        "surfaceUvOffset",
        new THREE.InstancedBufferAttribute(uvOffsets, 2),
      );
    }
    const mesh = new THREE.InstancedMesh(
      geometry,
      material,
      entry.indices.length,
    );
    mesh.name = `${entry.biome} ${entry.kind} tiles`;
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    entry.indices.forEach((index, instanceIndex) => {
      const tile = floor.tiles[index];
      const x = index % floor.width;
      const y = Math.floor(index / floor.width);
      const top = tile.elevation * ELEVATION_STEP;
      const depth = tile.kind === "water" || tile.kind === "lava" ? 0.08 : TILE_DEPTH;
      const isLiquid = tile.kind === "water" || tile.kind === "lava";
      const organic =
        isLiquid &&
        (tile as RenderTile).liquid?.edgeStyle === "organic";
      const disconnectedLiquid = isLiquid && !tile.connected;
      const joins = (candidate: number) => {
        const neighbor = floor.tiles[candidate];
        return (
          isLiquid &&
          tile.connected &&
          neighbor?.connected &&
          neighbor.elevation === tile.elevation &&
          neighbor.kind === tile.kind &&
          neighbor.biome === tile.biome &&
          neighbor.floorStyle === tile.floorStyle &&
          neighbor.liquid?.edgeStyle === tile.liquid?.edgeStyle &&
          neighbor.liquid?.color === tile.liquid?.color
        );
      };
      const joinsWest = x > 0 && joins(index - 1);
      const joinsEast = x < floor.width - 1 && joins(index + 1);
      const joinsNorth = y > 0 && joins(index - floor.width);
      const joinsSouth = y < floor.height - 1 && joins(index + floor.width);
      const westExtent = joinsWest ? 0.5 : 0.47;
      const eastExtent = joinsEast ? 0.5 : 0.47;
      const northExtent = joinsNorth ? 0.5 : 0.47;
      const southExtent = joinsSouth ? 0.5 : 0.47;
      const clusterScaleX = (westExtent + eastExtent) / 0.94;
      const clusterScaleZ = (northExtent + southExtent) / 0.94;
      const clusterOffsetX = (eastExtent - westExtent) / 2;
      const clusterOffsetZ = (southExtent - northExtent) / 2;
      const scaleX = !isLiquid
        ? 1
        : organic
          ? 0.92 + ((index * 7) % 5) * 0.035
          : disconnectedLiquid
            ? 0.9
            : clusterScaleX;
      const scaleZ = !isLiquid
        ? 1
        : organic
          ? 0.94 + ((index * 11) % 5) * 0.03
          : disconnectedLiquid
            ? 0.9
            : clusterScaleZ;
      const offsetX = isLiquid && !organic && !disconnectedLiquid ? clusterOffsetX : 0;
      const offsetZ = isLiquid && !organic && !disconnectedLiquid ? clusterOffsetZ : 0;
      quaternion.setFromEuler(
        new THREE.Euler(
          disconnectedLiquid ? ((index % 3) - 1) * 0.018 : 0,
          organic
            ? ((index * 37) % 20) * (Math.PI / 10)
            : disconnectedLiquid
              ? (index % 4) * 0.08
              : 0,
          disconnectedLiquid ? (((index * 7) % 3) - 1) * 0.018 : 0,
        ),
      );
      scale.set(scaleX, 1, scaleZ);
      matrix.compose(
        new THREE.Vector3(
          tileWorldX(x, floor.width) + offsetX,
          top - depth / 2 + (tile.kind === "water" ? 0.025 : tile.kind === "lava" ? 0.035 : 0),
          tileWorldZ(y, floor.height) + offsetZ,
        ),
        quaternion,
        scale,
      );
      mesh.setMatrixAt(instanceIndex, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = entry.kind === "floor";
    mesh.receiveShadow = true;
    root.add(mesh);
    if (
      (entry.kind === "water" || entry.kind === "lava") &&
      entry.liquid?.edgeStyle === "organic"
    ) {
      const junctions = createOrganicLiquidJunctionMesh(
        floor,
        entry.indices,
        entry.kind,
        material,
        organicJunctionGeometry,
      );
      if (junctions) root.add(junctions);
    }
  }
  floorGeometry.dispose();

  const pickGeometry = new THREE.BoxGeometry(0.98, 0.025, 0.98);
  const pickMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  pickMaterial.colorWrite = false;
  ownedMaterials.push(pickMaterial);
  const pickMesh = new THREE.InstancedMesh(
    pickGeometry,
    pickMaterial,
    floor.tiles.length,
  );
  const pickMatrix = new THREE.Matrix4();
  floor.tiles.forEach((tile, index) => {
    const x = index % floor.width;
    const y = Math.floor(index / floor.width);
    pickMatrix.makeTranslation(
      tileWorldX(x, floor.width),
      tileSurfaceY(tile, state.groundHeight) + 0.018,
      tileWorldZ(y, floor.height),
    );
    pickMesh.setMatrixAt(index, pickMatrix);
  });
  pickMesh.instanceMatrix.needsUpdate = true;
  pickMesh.computeBoundingSphere();
  pickMesh.name = "Tile interaction surface";
  pickMesh.renderOrder = -10;
  root.add(pickMesh);
  state.pickMesh = pickMesh;

  buildWalls(
    state,
    root,
    floor,
    styleSet,
    ownedMaterials,
    surfaceTextures,
  );

  const featureContext: FeatureBuildContext = {
    materials: createFeatureMaterials(),
    geometries: new Map(),
    animations: state.animatedObjects,
    lightCount: 0,
    allowExternal: true,
    onAssetReady: state.requestAssetRebuild,
  };
  ownedMaterials.push(...Object.values(featureContext.materials));
  const lightLimit = clamp(Math.round(maxDynamicLights), 0, 64);
  const explicitFixtureCount = floor.tiles.reduce(
    (count, tile) => count + (tile.lightFixture ? 1 : 0),
    0,
  );
  const incidentalLightLimit = Math.max(
    0,
    lightLimit - Math.min(explicitFixtureCount, lightLimit),
  );
  let shadowLightCount = 0;
  const addDynamicLight = (
    name: string,
    position: THREE.Vector3,
    configuration: Partial<TileLightAppearance> | undefined,
    fallback: FeatureGlow,
    phase: number,
  ) => {
    if (featureContext.lightCount >= lightLimit) return;
    const baseIntensity = Math.max(
      0,
      configuration?.intensity ?? fallback.intensity,
    ) * POINT_LIGHT_SCALE;
    const light = new THREE.PointLight(
      safeColor(configuration?.color, fallback.color),
      baseIntensity,
      Math.max(0.5, configuration?.radius ?? fallback.distance),
      2,
    );
    light.position.copy(position);
    light.name = name;
    if (configuration?.castsShadows && shadowLightCount < 4) {
      light.castShadow = true;
      light.shadow.mapSize.set(512, 512);
      light.shadow.bias = -0.001;
      light.shadow.normalBias = 0.045;
      light.shadow.camera.near = 0.1;
      light.shadow.camera.far = Math.max(
        2,
        configuration.radius ?? fallback.distance,
      );
      shadowLightCount += 1;
    }
    root.add(light);
    if (configuration?.flicker ?? fallback.flicker) {
      state.animatedLights.push({
        light,
        baseIntensity,
        phase: phase * 1.913,
        speed: 7.8 + (Math.abs(Math.round(phase)) % 5) * 0.37,
        amount: 0.14,
      });
    }
    featureContext.lightCount += 1;
  };

  floor.tiles.forEach((tile, index) => {
    if (tile.kind === "void" || !tile.feature) return;
    const featureRotation =
      tile.featureConfig?.rotation ?? ((index * 13) % 4) * 90;
    const feature = createFeatureModel(
      tile.feature,
      featureContext,
      index,
      tile.featureConfig,
      tile.biome,
    );
    const occupied =
      featurePlacementIndices(floor, index, tile.feature, featureRotation) ?? [index];
    const x =
      occupied.reduce((total, occupiedIndex) => total + (occupiedIndex % floor.width), 0) /
      occupied.length;
    const y =
      occupied.reduce(
        (total, occupiedIndex) => total + Math.floor(occupiedIndex / floor.width),
        0,
      ) / occupied.length;
    feature.position.set(
      tileWorldX(x, floor.width),
      tile.elevation * ELEVATION_STEP + 0.01,
      tileWorldZ(y, floor.height),
    );
    const automaticWallMount =
      tile.feature === "wall-mounted-dart-launcher"
        ? wallSconceMountAngle(floor, index)
        : undefined;
    feature.rotation.y =
      automaticWallMount ?? THREE.MathUtils.degToRad(featureRotation);
    if (automaticWallMount !== undefined) {
      feature.position.x += Math.sin(automaticWallMount) * 0.19;
      feature.position.z += Math.cos(automaticWallMount) * 0.19;
    }
    if (tile.feature === "door" && tile.door) {
      applyDoorAppearance(feature, tile.door, index);
    }
    root.add(feature);
    const glow = feature.userData.glow as FeatureGlow | undefined;
    const tileLight = (tile as RenderTile).light;
    const hasSeparateFixture = Boolean((tile as RenderTile).lightFixture);
    if (glow && featureContext.lightCount < incidentalLightLimit) {
      addDynamicLight(
        `${tile.feature} light`,
        feature.position
          .clone()
          .add(new THREE.Vector3(0, glow.height ?? 0.66, 0)),
        hasSeparateFixture ? undefined : tileLight,
        glow,
        index,
      );
    }
  });

  floor.tiles.forEach((tile, index) => {
    const renderTile = tile as RenderTile;
    if (tile.kind === "void" || !renderTile.lightFixture) return;
    const fixtureRotation = renderTile.lightFeatureConfig?.rotation ?? 0;
    const fixture = createFeatureModel(
      renderTile.lightFixture,
      featureContext,
      index + 10_000,
      tile.lightFeatureConfig,
      tile.biome,
    );
    const occupied =
      featurePlacementIndices(
        floor,
        index,
        renderTile.lightFixture,
        fixtureRotation,
      ) ?? [index];
    const x =
      occupied.reduce((total, occupiedIndex) => total + (occupiedIndex % floor.width), 0) /
      occupied.length;
    const y =
      occupied.reduce(
        (total, occupiedIndex) => total + Math.floor(occupiedIndex / floor.width),
        0,
      ) / occupied.length;
    fixture.position.set(
      tileWorldX(x, floor.width),
      tile.elevation * ELEVATION_STEP + 0.01,
      tileWorldZ(y, floor.height),
    );
    const automaticWallMount =
      renderTile.lightFixture === "wall-sconce" &&
      (!renderTile.light?.orientation || renderTile.light.orientation === "auto")
        ? wallSconceMountAngle(floor, index)
        : undefined;
    fixture.rotation.y =
      orientationAngle(
        renderTile.light?.orientation,
        automaticWallMount ?? ((index * 13) % 4) * (Math.PI / 2),
      ) + THREE.MathUtils.degToRad(fixtureRotation);
    if (automaticWallMount !== undefined) {
      fixture.position.x += Math.sin(automaticWallMount) * 0.09;
      fixture.position.z += Math.cos(automaticWallMount) * 0.09;
    }
    tintFeatureGlow(fixture, renderTile.light?.color);
    root.add(fixture);
    const glow = (fixture.userData.glow as FeatureGlow | undefined) ?? {
      color: 0xff9b50,
      intensity: 2.2,
      distance: 4.8,
      height: 0.62,
    };
    addDynamicLight(
      `${renderTile.lightFixture} light`,
      fixture.position
        .clone()
        .add(new THREE.Vector3(0, glow.height ?? 0.62, 0)),
      renderTile.light,
      glow,
      index + 10_000,
    );
  });

  root.userData.ownedMaterials = ownedMaterials;
  root.userData.ownedGeometries = [...featureContext.geometries.values()];

  const floorKey = `${floor.id}:${floor.width}:${floor.height}`;
  state.fitHeight = computeFitHeight(state, floor);
  if (floorKey !== state.floorKey) {
    state.floorKey = floorKey;
    state.cameraTarget.set(0, 0, 0);
    state.viewHeight = state.fitHeight;
    state.projectionDirty = true;
  }
}

function buildWalls(
  state: SceneState,
  root: THREE.Group,
  floor: DungeonFloor,
  styles: ReadonlySet<string>,
  ownedMaterials: THREE.Material[],
  surfaceTextures: SurfaceTextureCache,
) {
  const wallXGeometry = new THREE.BoxGeometry(
    WALL_THICKNESS,
    1,
    WALL_SEGMENT_LENGTH,
  );
  const wallZGeometry = new THREE.BoxGeometry(
    WALL_SEGMENT_LENGTH,
    1,
    WALL_THICKNESS,
  );
  const exteriorMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const stepMaterials = new Map<string, THREE.Material>();
  const exteriorMaterialFor = (tile: Tile) => {
    const biome = tile.wallBiome ?? tile.biome;
    const key = `${biome}:${tile.wallStyle ?? "biome-default"}`;
    const current = exteriorMaterials.get(key);
    if (current) return current;
    const material = createWallMaterial(
      surfaceTextures,
      state.wallAtlas,
      state.wallExpansionAtlas,
      biome,
      styles,
      tile.wallStyle,
    );
    exteriorMaterials.set(key, material);
    ownedMaterials.push(material);
    return material;
  };
  const stepMaterialFor = (tile: Tile) => {
    const key = [
      tile.kind,
      tile.biome,
      tile.floorStyle ?? "biome-default",
      tile.liquid?.color ?? "default",
      tile.liquid?.opacity ?? "default",
      tile.liquid?.roughness ?? "default",
    ].join(":");
    const current = stepMaterials.get(key);
    if (current) return current;
    const material = createElevationWallMaterial(
      surfaceTextures,
      state.floorAtlas,
      state.floorExpansionAtlas,
      tile,
      styles,
    );
    stepMaterials.set(key, material);
    ownedMaterials.push(material);
    return material;
  };
  const addWall = (
    x: number,
    z: number,
    axis: "x" | "z",
    normalX: number,
    normalZ: number,
    bottom: number,
    height: number,
    material: THREE.Material,
    kind: WallRecord["kind"],
  ) => {
    const mesh = new THREE.Mesh(
      axis === "x" ? wallXGeometry : wallZGeometry,
      material,
    );
    mesh.position.set(x, bottom + height / 2, z);
    mesh.scale.y = height;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    state.walls.push({
      mesh,
      normal: new THREE.Vector3(normalX, 0, normalZ),
      bottom,
      height,
      kind,
    });
  };

  floor.tiles.forEach((tile, index) => {
    if (tile.kind === "void") return;
    const x = index % floor.width;
    const y = Math.floor(index / floor.width);
    const worldX = tileWorldX(x, floor.width);
    const worldZ = tileWorldZ(y, floor.height);
    const top = tile.elevation * ELEVATION_STEP;
    const neighbors = [
      { x: x - 1, y, axis: "x" as const, dx: -0.5, dz: 0, nx: -1, nz: 0 },
      { x: x + 1, y, axis: "x" as const, dx: 0.5, dz: 0, nx: 1, nz: 0 },
      { x, y: y - 1, axis: "z" as const, dx: 0, dz: -0.5, nx: 0, nz: -1 },
      { x, y: y + 1, axis: "z" as const, dx: 0, dz: 0.5, nx: 0, nz: 1 },
    ];
    for (const neighbor of neighbors) {
      const outside =
        neighbor.x < 0 ||
        neighbor.y < 0 ||
        neighbor.x >= floor.width ||
        neighbor.y >= floor.height;
      const neighborTile = outside
        ? undefined
        : floor.tiles[neighbor.y * floor.width + neighbor.x];
      if (neighborTile?.kind !== "void" && neighborTile) continue;
      addWall(
        worldX + neighbor.dx,
        worldZ + neighbor.dz,
        neighbor.axis,
        neighbor.nx,
        neighbor.nz,
        top,
        WALL_HEIGHT,
        exteriorMaterialFor(tile),
        "boundary",
      );
    }

    for (const [neighborX, neighborY, axis] of [
      [x + 1, y, "x"],
      [x, y + 1, "z"],
    ] as const) {
      if (neighborX >= floor.width || neighborY >= floor.height) continue;
      const neighbor = floor.tiles[neighborY * floor.width + neighborX];
      if (neighbor.kind === "void" || neighbor.elevation === tile.elevation) continue;
      const neighborTop = neighbor.elevation * ELEVATION_STEP;
      const currentHigher = top > neighborTop;
      const higherTile = currentHigher ? tile : neighbor;
      const bottom = Math.min(top, neighborTop) - TILE_DEPTH;
      const height = Math.abs(top - neighborTop) + TILE_DEPTH;
      addWall(
        worldX + (axis === "x" ? 0.5 : 0),
        worldZ + (axis === "z" ? 0.5 : 0),
        axis,
        axis === "x" ? (currentHigher ? 1 : -1) : 0,
        axis === "z" ? (currentHigher ? 1 : -1) : 0,
        bottom,
        height,
        stepMaterialFor(higherTile),
        "elevation",
      );
    }
  });
}

function createFloorMaterial(
  surfaceTextures: SurfaceTextureCache,
  atlas: THREE.Texture,
  expansionAtlas: THREE.Texture,
  biome: BiomeId,
  kind: Tile["kind"],
  styles: ReadonlySet<string>,
  liquid?: TileLiquidAppearance,
  surfaceStyle?: SurfaceStyleId,
) {
  const surface = surfaceStyle ? SURFACE_STYLE_BY_ID[surfaceStyle] : undefined;
  const cell =
    kind === "water"
      ? 2
      : kind === "lava"
        ? 11
        : surface
          ? surface.cell
          : FLOOR_ATLAS_CELL[biome];
  const sourceAtlas = surface?.atlas === "expansion" ? expansionAtlas : atlas;
  const gridSize = surface?.atlas === "expansion" ? 5 : 4;
  const map = atlasSlice(surfaceTextures, sourceAtlas, cell, true, gridSize);
  const bumpMap = atlasSlice(surfaceTextures, sourceAtlas, cell, false, gridSize);
  if (kind === "water") {
    return new THREE.MeshPhysicalMaterial({
      color: safeColor(liquid?.color, 0x5ccbd6),
      map,
      bumpMap,
      bumpScale: 0.08,
      transparent: true,
      opacity: clamp(liquid?.opacity ?? 0.8, 0.1, 1),
      roughness: clamp(liquid?.roughness ?? 0.2, 0.02, 1),
      metalness: 0.03,
      transmission: 0.12,
      thickness: 0.18,
      clearcoat: 0.9,
      clearcoatRoughness: 0.18,
      depthWrite: true,
    });
  }
  if (kind === "lava") {
    const lavaColor = safeColor(liquid?.color, 0xff7b3f);
    return new THREE.MeshStandardMaterial({
      color: lavaColor,
      map,
      bumpMap,
      bumpScale: 0.13,
      emissive: lavaColor.clone().multiplyScalar(0.78),
      emissiveMap: map,
      emissiveIntensity: 1.65,
      transparent: (liquid?.opacity ?? 1) < 1,
      opacity: clamp(liquid?.opacity ?? 1, 0.1, 1),
      roughness: clamp(liquid?.roughness ?? 0.5, 0.02, 1),
      metalness: 0.05,
    });
  }
  const haunted = styles.has("Haunted");
  const floorColor = new THREE.Color(BIOME_TINT[biome]).lerp(
      new THREE.Color(0xa88dca),
      haunted ? 0.13 : 0,
    );
  return enableWorldAlignedSurfaceUv(new THREE.MeshStandardMaterial({
    color: floorColor,
    map,
    bumpMap,
    bumpScale: styles.has("Dilapidated") ? 0.2 : 0.14,
    roughness: styles.has("New") ? 0.58 : styles.has("Dilapidated") ? 0.94 : 0.8,
    metalness: biome === "crystal" || biome === "ice" ? 0.13 : 0.03,
    emissive: haunted ? 0x171029 : biome === "crystal" ? 0x08252b : 0x000000,
    emissiveIntensity: haunted || biome === "crystal" ? 0.32 : 0,
  }));
}

function createOrganicLiquidGeometry() {
  const geometry = new THREE.CylinderGeometry(1, 1, 0.08, 28, 1, false);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index += 1) {
    const x = positions.getX(index);
    const z = positions.getZ(index);
    const sourceRadius = Math.hypot(x, z);
    if (sourceRadius < 0.01) continue;
    const angle = Math.atan2(z, x);
    const cosine = Math.abs(Math.cos(angle));
    const sine = Math.abs(Math.sin(angle));
    const superellipse = Math.pow(
      Math.pow(cosine, 4) + Math.pow(sine, 4),
      -0.25,
    );
    const variation =
      1 + Math.sin(angle * 3 + 0.8) * 0.018 + Math.cos(angle * 5 - 0.35) * 0.012;
    const radius = 0.56 * superellipse * variation;
    positions.setX(index, Math.cos(angle) * radius);
    positions.setZ(index, Math.sin(angle) * radius);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function createOrganicLiquidJunctionMesh(
  floor: DungeonFloor,
  indices: readonly number[],
  kind: "water" | "lava",
  material: THREE.Material,
  geometry: THREE.BufferGeometry,
) {
  const included = new Set(indices);
  const junctions: Array<{ x: number; y: number; elevation: number }> = [];
  for (let vertexY = 1; vertexY < floor.height; vertexY += 1) {
    for (let vertexX = 1; vertexX < floor.width; vertexX += 1) {
      const surrounding = [
        (vertexY - 1) * floor.width + vertexX - 1,
        (vertexY - 1) * floor.width + vertexX,
        vertexY * floor.width + vertexX,
        vertexY * floor.width + vertexX - 1,
      ];
      const elevations = new Map<number, number>();
      for (const index of surrounding) {
        const tile = floor.tiles[index];
        if (!included.has(index) || tile.kind !== kind || !tile.connected) continue;
        elevations.set(tile.elevation, (elevations.get(tile.elevation) ?? 0) + 1);
      }
      for (const [elevation, count] of elevations) {
        if (count < 3) continue;
        junctions.push({ x: vertexX, y: vertexY, elevation });
      }
    }
  }
  if (!junctions.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, junctions.length);
  mesh.name = `${kind} organic corner joins`;
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  junctions.forEach((junction, instanceIndex) => {
    quaternion.setFromAxisAngle(
      UP,
      ((junction.x * 13 + junction.y * 7) % 12) * (Math.PI / 6),
    );
    const variation = 0.94 + ((junction.x * 5 + junction.y * 3) % 5) * 0.025;
    scale.set(variation, 1, variation);
    matrix.compose(
      new THREE.Vector3(
        junction.x - floor.width / 2,
        junction.elevation * ELEVATION_STEP - 0.04 +
          (kind === "water" ? 0.025 : 0.035),
        junction.y - floor.height / 2,
      ),
      quaternion,
      scale,
    );
    mesh.setMatrixAt(instanceIndex, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = true;
  return mesh;
}

function applyGlobalLighting(
  state: SceneState,
  options: GlobalLightingOptions | undefined,
) {
  state.ambientLight.intensity = clamp(
    options?.ambientIntensity ?? DEFAULT_GLOBAL_LIGHTING.ambientIntensity,
    0.5,
    8,
  );
  state.hemisphereLight.intensity = clamp(
    options?.hemisphereIntensity ?? DEFAULT_GLOBAL_LIGHTING.hemisphereIntensity,
    0.5,
    10,
  );
  state.keyLight.intensity = clamp(
    options?.keyIntensity ?? DEFAULT_GLOBAL_LIGHTING.keyIntensity,
    0.5,
    12,
  );
  state.fillLight.intensity = Math.max(1.5, state.keyLight.intensity * 0.46);
  state.renderer.toneMappingExposure = clamp(
    options?.exposure ?? DEFAULT_GLOBAL_LIGHTING.exposure,
    0.65,
    3.2,
  );
  state.hemisphereLight.color.copy(
    safeColor(options?.skyColor, DEFAULT_GLOBAL_LIGHTING.skyColor),
  );
  state.hemisphereLight.groundColor.copy(
    safeColor(options?.groundColor, DEFAULT_GLOBAL_LIGHTING.groundColor),
  );
  state.keyLight.color.copy(
    safeColor(options?.keyColor, DEFAULT_GLOBAL_LIGHTING.keyColor),
  );
  if (state.scene.fog instanceof THREE.FogExp2) {
    state.scene.fog.density = clamp(
      options?.fogDensity ?? DEFAULT_GLOBAL_LIGHTING.fogDensity,
      0,
      0.02,
    );
  }
}

function safeColor(
  value: THREE.ColorRepresentation | undefined,
  fallback: THREE.ColorRepresentation,
) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
      return new THREE.Color(fallback);
    }
    return new THREE.Color(trimmed);
  }
  return new THREE.Color(value ?? fallback);
}

function orientationAngle(
  orientation: TileLightAppearance["orientation"],
  automatic: number,
) {
  if (!orientation || orientation === "auto") return automatic;
  return {
    north: 0,
    east: Math.PI / 2,
    south: Math.PI,
    west: -Math.PI / 2,
  }[orientation];
}

function tintFeatureGlow(root: THREE.Object3D, color: string | undefined) {
  if (!color) return;
  const tint = safeColor(color, 0xff9b50);
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    let changed = false;
    const next = materials.map((material) => {
      if (
        !(material instanceof THREE.MeshStandardMaterial) ||
        material.emissiveIntensity <= 0
      ) {
        return material;
      }
      const clone = material.clone();
      clone.color.copy(tint).lerp(new THREE.Color(0xffffff), 0.12);
      clone.emissive.copy(tint);
      changed = true;
      return clone;
    });
    if (changed) object.material = Array.isArray(object.material) ? next : next[0];
  });
}

function applyDoorAppearance(
  root: THREE.Object3D,
  door: NonNullable<Tile["door"]>,
  index: number,
) {
  root.rotation.y =
    door.orientation === "north-south"
      ? 0
      : door.orientation === "east-west"
        ? Math.PI / 2
        : ((index * 13) % 4) * (Math.PI / 2);
  const styleColor = {
    wood: new THREE.Color(0x5b3526),
    iron: new THREE.Color(0x87949d),
    stone: new THREE.Color(0x8d9292),
  }[door.style];
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object.name.includes("door-slab")) {
      const source = Array.isArray(object.material)
        ? object.material[0]
        : object.material;
      if (source instanceof THREE.MeshStandardMaterial) {
        const material = source.clone();
        material.color.copy(styleColor);
        material.roughness = door.style === "iron" ? 0.34 : 0.82;
        material.metalness = door.style === "iron" ? 0.76 : 0.04;
        object.material = material;
      }
      if (door.state === "open") {
        object.rotation.y = -Math.PI * 0.38;
        object.position.x += 0.2;
        object.position.z += 0.12;
      }
    }
    if (door.state === "locked" && object.name.includes("door-band")) {
      const source = Array.isArray(object.material)
        ? object.material[0]
        : object.material;
      if (source instanceof THREE.MeshStandardMaterial) {
        const material = source.clone();
        material.color.set(0xb46b3e);
        material.emissive.set(0x321008);
        material.emissiveIntensity = 0.35;
        object.material = material;
      }
    }
  });
}

function createWallMaterial(
  surfaceTextures: SurfaceTextureCache,
  atlas: THREE.Texture,
  expansionAtlas: THREE.Texture,
  biome: BiomeId,
  styles: ReadonlySet<string>,
  surfaceStyle?: SurfaceStyleId,
) {
  const ancientCell: Partial<Record<BiomeId, number>> = {
    stone: 8,
    cavern: 9,
    moss: 13,
    crystal: 15,
    keep: 13,
    fey: 10,
    blight: 15,
  };
  const surface = surfaceStyle ? SURFACE_STYLE_BY_ID[surfaceStyle] : undefined;
  const cell =
    surface
      ? surface.cell
      : styles.has("Ancient") || styles.has("Dilapidated")
      ? ancientCell[biome] ?? FLOOR_ATLAS_CELL[biome]
      : FLOOR_ATLAS_CELL[biome];
  const sourceAtlas = surface?.atlas === "expansion" ? expansionAtlas : atlas;
  const gridSize = surface?.atlas === "expansion" ? 5 : 4;
  const map = atlasSlice(surfaceTextures, sourceAtlas, cell, true, gridSize);
  const bumpMap = atlasSlice(surfaceTextures, sourceAtlas, cell, false, gridSize);
  const wallColor = new THREE.Color(BIOME_TINT[biome]);
  return new THREE.MeshStandardMaterial({
    color: wallColor,
    map,
    bumpMap,
    bumpScale: styles.has("Dilapidated") ? 0.24 : 0.17,
    roughness: styles.has("New") ? 0.65 : 0.9,
    metalness: biome === "crystal" ? 0.11 : 0.02,
  });
}

function createElevationWallMaterial(
  surfaceTextures: SurfaceTextureCache,
  floorAtlas: THREE.Texture,
  floorExpansionAtlas: THREE.Texture,
  tile: Tile,
  styles: ReadonlySet<string>,
) {
  if (tile.kind === "water") {
    const color = safeColor(tile.liquid?.color, 0x5ccbd6);
    const map = createLiquidSideTexture("water", color);
    return new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map,
      emissive: color.clone().multiplyScalar(0.22),
      emissiveMap: map,
      emissiveIntensity: 0.48,
      transparent: true,
      opacity: clamp(tile.liquid?.opacity ?? 0.8, 0.35, 0.92),
      roughness: clamp(tile.liquid?.roughness ?? 0.2, 0.04, 1),
      transmission: 0.08,
      clearcoat: 0.8,
      clearcoatRoughness: 0.2,
      depthWrite: true,
    });
  }
  if (tile.kind === "lava") {
    const color = safeColor(tile.liquid?.color, 0xff642e);
    const map = createLiquidSideTexture("lava", color);
    return new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map,
      emissive: color.clone().multiplyScalar(0.82),
      emissiveMap: map,
      emissiveIntensity: 1.55,
      roughness: clamp(tile.liquid?.roughness ?? 0.48, 0.04, 1),
      metalness: 0.04,
    });
  }
  return createWallMaterial(
    surfaceTextures,
    floorAtlas,
    floorExpansionAtlas,
    tile.biome,
    styles,
    tile.floorStyle,
  );
}

export function wallSconceMountAngle(
  floor: DungeonFloor,
  index: number,
): number | undefined {
  const tile = floor.tiles[index];
  if (!tile || tile.kind === "void") return undefined;
  const x = index % floor.width;
  const y = Math.floor(index / floor.width);
  const directions = [
    { x, y: y - 1, angle: Math.PI },
    { x: x + 1, y, angle: Math.PI / 2 },
    { x, y: y + 1, angle: 0 },
    { x: x - 1, y, angle: -Math.PI / 2 },
  ];
  const wall = directions.find((direction) => {
    if (
      direction.x < 0 ||
      direction.y < 0 ||
      direction.x >= floor.width ||
      direction.y >= floor.height
    ) {
      return true;
    }
    const neighbor = floor.tiles[direction.y * floor.width + direction.x];
    return neighbor.kind === "void" || neighbor.elevation !== tile.elevation;
  });
  return wall?.angle;
}

function createLiquidSideTexture(kind: "water" | "lava", color: THREE.Color) {
  const width = 48;
  const height = 64;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const wave =
        Math.sin(x * 0.34 + y * 0.08) * 0.16 +
        Math.sin(x * 0.12 - y * 0.31) * 0.1 +
        Math.sin(y * (kind === "water" ? 0.78 : 0.43)) * 0.08;
      const vein = kind === "lava" ? Math.pow(Math.max(0, Math.sin(x * 0.42 + y * 0.16)), 8) : 0;
      const brightness = clamp(0.72 + wave + vein * 0.58, 0.34, 1.35);
      const offset = (y * width + x) * 4;
      data[offset] = Math.round(clamp(color.r * brightness, 0, 1) * 255);
      data[offset + 1] = Math.round(clamp(color.g * brightness, 0, 1) * 255);
      data[offset + 2] = Math.round(clamp(color.b * brightness, 0, 1) * 255);
      data[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1.4);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function enableWorldAlignedSurfaceUv(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
#ifdef USE_INSTANCING
attribute vec2 surfaceUvOffset;
#endif`,
      )
      .replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>
#ifdef USE_INSTANCING
  #ifdef USE_MAP
    vMapUv += surfaceUvOffset;
  #endif
  #ifdef USE_BUMPMAP
    vBumpMapUv += surfaceUvOffset;
  #endif
#endif`,
      );
  };
  material.customProgramCacheKey = () => "world-aligned-mirrored-surface-v1";
  return material;
}

function atlasSlice(
  cache: SurfaceTextureCache,
  atlas: THREE.Texture,
  cell: number,
  colorTexture: boolean,
  gridSize = 4,
) {
  const key = `${atlas.uuid}:${gridSize}:${cell}:${colorTexture ? "color" : "data"}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const image = atlas.image as CanvasImageSource & {
    naturalWidth?: number;
    naturalHeight?: number;
    width?: number;
    height?: number;
  };
  const imageWidth = image?.naturalWidth ?? image?.width ?? 0;
  const imageHeight = image?.naturalHeight ?? image?.height ?? 0;
  if (typeof document === "undefined" || !image || !imageWidth || !imageHeight) {
    const texture = atlas.clone();
    texture.colorSpace = colorTexture ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    const scale = 1 / gridSize;
    const insetX = imageWidth ? 0.5 / imageWidth : 0;
    const insetY = imageHeight ? 0.5 / imageHeight : 0;
    texture.repeat.set(scale - insetX * 2, scale - insetY * 2);
    texture.offset.set(
      (cell % gridSize) * scale + insetX,
      (gridSize - 1 - Math.floor(cell / gridSize)) * scale + insetY,
    );
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    cache.set(key, texture);
    return texture;
  }

  const column = cell % gridSize;
  const row = Math.floor(cell / gridSize);
  const sourceX = Math.round((column * imageWidth) / gridSize);
  const sourceY = Math.round((row * imageHeight) / gridSize);
  const sourceRight = Math.round(((column + 1) * imageWidth) / gridSize);
  const sourceBottom = Math.round(((row + 1) * imageHeight) / gridSize);
  const gutter = Math.max(
    1,
    Math.round(Math.min(sourceRight - sourceX, sourceBottom - sourceY) / 160),
  );
  const sourceWidth = Math.max(1, sourceRight - sourceX - gutter * 2);
  const sourceHeight = Math.max(1, sourceBottom - sourceY - gutter * 2);
  const canvas = document.createElement("canvas");
  canvas.width = sourceWidth;
  canvas.height = sourceHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not isolate a dungeon surface texture");
  context.drawImage(
    image,
    sourceX + gutter,
    sourceY + gutter,
    sourceWidth,
    sourceHeight,
    0,
    0,
    sourceWidth,
    sourceHeight,
  );

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = colorTexture ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.MirroredRepeatWrapping;
  texture.wrapT = THREE.MirroredRepeatWrapping;
  texture.anisotropy = atlas.anisotropy;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  cache.set(key, texture);
  return texture;
}

function createFeatureMaterials() {
  const tagged = <T extends THREE.MeshStandardMaterial>(
    material: T,
    colorRole: FeatureColorRole,
  ) => {
    material.userData.featureColorRole = colorRole;
    return material;
  };
  const standard = (
    color: THREE.ColorRepresentation,
    roughness = 0.7,
    metalness = 0.05,
    colorRole: FeatureColorRole = "fixed",
  ) => tagged(new THREE.MeshStandardMaterial({ color, roughness, metalness }), colorRole);
  const glow = (color: THREE.ColorRepresentation, intensity = 2.3) =>
    tagged(
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: intensity,
        roughness: 0.28,
        metalness: 0.08,
      }),
      "fixed",
    );
  const water = tagged(
    new THREE.MeshPhysicalMaterial({
      color: 0x48cbd9,
      emissive: 0x0a6674,
      emissiveIntensity: 0.7,
      transparent: true,
      opacity: 0.72,
      roughness: 0.12,
      transmission: 0.2,
      clearcoat: 1,
    }),
    "fixed",
  );
  const glass = tagged(
    new THREE.MeshPhysicalMaterial({
      color: 0x72b6c8,
      transparent: true,
      opacity: 0.52,
      roughness: 0.12,
      metalness: 0.04,
      transmission: 0.22,
      clearcoat: 0.9,
    }),
    "fixed",
  );
  return {
    stone: standard(0x74869a, 0.9, 0.03, "biome"),
    darkStone: standard(0x253344, 0.96, 0.04, "biome"),
    paleStone: standard(0x9faec2, 0.82, 0.03, "biome"),
    wood: standard(0x8b542f, 0.82, 0.02, "accent"),
    darkWood: standard(0x482719, 0.9, 0.02, "accent"),
    metal: standard(0x71899a, 0.31, 0.78),
    silver: standard(0xc3d0d8, 0.24, 0.86),
    bronze: standard(0xa86b35, 0.42, 0.66),
    rust: standard(0x7d3d27, 0.78, 0.34),
    gold: standard(0xe0aa32, 0.3, 0.72),
    bone: standard(0xd1bf91, 0.8, 0.01),
    blood: standard(0x8f1025, 0.3, 0.01),
    freshBlood: standard(0xd23a4d, 0.2, 0.01),
    cloth: standard(0x6c355c, 0.88, 0.01, "accent"),
    redCloth: standard(0x8b3044, 0.86, 0.01),
    blueCloth: standard(0x315b82, 0.86, 0.01),
    leather: standard(0x6c3b22, 0.86, 0.01),
    paper: standard(0xc8ad73, 0.92, 0.01),
    linen: standard(0xd1bea0, 0.92, 0.01),
    ceramic: standard(0x3f7e88, 0.58, 0.02),
    green: standard(0x3f7b43, 0.86, 0.01),
    acid: standard(0x79cf42, 0.34, 0.02),
    black: standard(0x05080d, 0.98, 0.01),
    marble: standard(0xd7d8dc, 0.34, 0.05),
    obsidian: standard(0x171426, 0.16, 0.18),
    cyanGlow: glow(0x55e8e2, 2.45),
    violetGlow: glow(0x9c6cff, 2.7),
    amethystGlow: glow(0xa46cff, 2.45),
    rubyGlow: glow(0xff365f, 2.5),
    emeraldGlow: glow(0x36e28a, 2.35),
    topazGlow: glow(0xffb83e, 2.4),
    opalGlow: glow(0x8ff4e2, 2.15),
    shadowGlow: glow(0x473c7a, 1.65),
    sunGlow: glow(0xffd35a, 2.8),
    emberGlow: glow(0xff522a, 3.15),
    water,
    glass,
  };
}

function createFeatureBoxGeometry(size: [number, number, number]) {
  const [width, height, depth] = size;
  const bevel = Math.min(
    FEATURE_MODEL_STANDARD.boxBevel,
    Math.min(width, height, depth) * 0.18,
  );
  const halfWidth = Math.max(bevel, width / 2 - bevel);
  const halfHeight = Math.max(bevel, height / 2 - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-halfWidth + bevel, -halfHeight);
  shape.lineTo(halfWidth - bevel, -halfHeight);
  shape.lineTo(halfWidth, -halfHeight + bevel);
  shape.lineTo(halfWidth, halfHeight - bevel);
  shape.lineTo(halfWidth - bevel, halfHeight);
  shape.lineTo(-halfWidth + bevel, halfHeight);
  shape.lineTo(-halfWidth, halfHeight - bevel);
  shape.lineTo(-halfWidth, -halfHeight + bevel);
  shape.closePath();
  const result = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.002, depth - bevel * 2),
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 1,
    bevelSize: bevel,
    bevelThickness: bevel,
    curveSegments: 2,
  });
  result.center();
  result.computeVertexNormals();
  return result;
}

function requestRuntimeAsset(
  part: RuntimeModelPart,
  onReady?: () => void,
): THREE.Group | null {
  const cached = runtimeAssetCache.get(part.url);
  if (cached) return cached;
  let pending = runtimeAssetLoads.get(part.url);
  if (!pending) {
    pending =
      part.format === "gltf"
        ? runtimeGltfLoader.loadAsync(part.url).then((result) => result.scene)
        : runtimeObjLoader.loadAsync(part.url);
    pending = pending.then((source) => {
      source.name = `CC0 source ${part.url}`;
      source.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
      });
      runtimeAssetCache.set(part.url, source);
      runtimeAssetLoads.delete(part.url);
      return source;
    });
    runtimeAssetLoads.set(part.url, pending);
  }
  if (onReady) pending.then(onReady).catch(() => undefined);
  return null;
}

function roleColor(role: RuntimeModelPart["materialRole"]) {
  if (role === "bone") return 0xd1bf91;
  if (role === "blood") return 0x9f1830;
  if (role === "crystal") return 0x63e8eb;
  if (role === "metal") return 0x71899a;
  if (role === "accent") return 0x82502f;
  return 0x8798a8;
}

function cloneRuntimePart(source: THREE.Group, part: RuntimeModelPart) {
  const clone = source.clone(true);
  clone.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.userData.sharedExternalGeometry = true;
    const sourceMaterials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    const materials = sourceMaterials.map((sourceMaterial) => {
      const material =
        part.format === "obj" || !(sourceMaterial instanceof THREE.MeshStandardMaterial)
          ? new THREE.MeshStandardMaterial({
              color: roleColor(part.materialRole),
              roughness: part.materialRole === "metal" ? 0.36 : 0.72,
              metalness: part.materialRole === "metal" ? 0.72 : 0.04,
              emissive:
                part.materialRole === "crystal" ? roleColor(part.materialRole) : 0x000000,
              emissiveIntensity: part.materialRole === "crystal" ? 0.72 : 0,
            })
          : sourceMaterial.clone();
      material.userData = {
        ...material.userData,
        retainTextures: true,
        featureColorRole:
          part.materialRole === "biome"
            ? "biome"
            : part.materialRole === "accent"
              ? "accent"
              : "fixed",
      };
      return material;
    });
    object.material = Array.isArray(object.material) ? materials : materials[0];
  });
  if (part.offset) clone.position.set(...part.offset);
  if (part.rotation) clone.rotation.set(...part.rotation);
  if (part.scale) clone.scale.setScalar(part.scale);
  return clone;
}

function runtimeGlow(feature: string): FeatureGlow | undefined {
  if (/crystal|orb|portal|rune|glyph|wisp|beacon|soul|lightning|magic/.test(feature)) {
    return { color: 0x69e8ef, intensity: 2.5, distance: 5.5, height: 0.68 };
  }
  if (/torch|fire|flame|brazier|candle|lantern|hearth|ember|forge/.test(feature)) {
    return { color: 0xff8b45, intensity: 2.7, distance: 5.2, flicker: true, height: 0.62 };
  }
  if (/fungus|flower|foxfire/.test(feature)) {
    return { color: 0xb878ff, intensity: 1.8, distance: 4.2, height: 0.4 };
  }
  return undefined;
}

function createRuntimeFeatureModel(
  feature: string,
  context: FeatureBuildContext,
  index: number,
  appearance: TileFeatureConfig | undefined,
  fallbackBiome: BiomeId,
) {
  const spec = runtimeModelSpec(feature);
  if (!spec) return null;
  const loaded = spec.parts.map((part) => ({
    part,
    source: requestRuntimeAsset(part, context.onAssetReady),
  }));
  if (loaded.some((entry) => !entry.source)) return null;
  const group = new THREE.Group();
  const content = new THREE.Group();
  for (const entry of loaded) {
    content.add(cloneRuntimePart(entry.source as THREE.Group, entry.part));
  }
  content.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(content);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  for (const child of content.children) {
    child.position.x -= center.x;
    child.position.z -= center.z;
    child.position.y -= bounds.min.y;
  }
  const targetWidth = Math.max(0.72, spec.footprint.width * 0.86);
  const targetDepth = Math.max(0.72, spec.footprint.height * 0.86);
  const targetHeight = spec.maxHeight ?? Math.max(0.78, Math.min(1.25, Math.max(spec.footprint.width, spec.footprint.height)));
  const scale = Math.min(
    targetWidth / Math.max(size.x, 0.001),
    targetDepth / Math.max(size.z, 0.001),
    targetHeight / Math.max(size.y, 0.001),
  );
  content.scale.setScalar(scale);
  group.add(content);
  group.name = feature;
  group.userData.featureId = feature;
  group.userData.modelSource = "external";
  group.userData.modelProvider = spec.source;
  group.userData.modelLicense = "CC0-1.0";
  group.userData.glow = runtimeGlow(feature);
  applyFeatureVariation(group, appearance, fallbackBiome, index);
  return group;
}

function runtimeModelIsReady(feature: string) {
  const spec = runtimeModelSpec(feature);
  return Boolean(spec?.parts.length && spec.parts.every((part) => runtimeAssetCache.has(part.url)));
}

export function featureModelSource(
  feature: string,
): NonNullable<TileFeatureConfig["modelSource"]> {
  if (modelHasAppliedGeometryReview(feature)) {
    return "procedural";
  }
  return runtimeModelSpec(feature) ? "external" : "procedural";
}

export function snapshotFeaturePlacement(
  preview: ViewportFeaturePreview | undefined,
): ViewportPlacementDescriptor | undefined {
  if (!preview) return undefined;
  const reviewedSource = featureModelSource(preview.id);
  return {
    id: preview.id,
    kind: preview.kind,
    rotation: preview.rotation,
    appearance: preview.appearance ? { ...preview.appearance } : undefined,
    modelSource: modelHasAppliedGeometryReview(preview.id)
      ? reviewedSource
      : (preview.appearance?.modelSource ?? reviewedSource),
  };
}

function createFeatureModel(
  feature: NonNullable<Tile["feature"]> | LightFeature,
  context: FeatureBuildContext,
  index: number,
  appearance?: TileFeatureConfig,
  fallbackBiome: BiomeId = "stone",
) {
  const requestedModelSource =
    appearance?.modelSource ?? featureModelSource(String(feature));
  if (
    context.allowExternal &&
    !modelHasAppliedGeometryReview(String(feature)) &&
    requestedModelSource === "external" &&
    runtimeModelSpec(String(feature))
  ) {
    const external = createRuntimeFeatureModel(
      String(feature),
      context,
      index,
      appearance,
      fallbackBiome,
    );
    if (external) return external;
    const pending = new THREE.Group();
    pending.name = `${String(feature)} exact model loading`;
    pending.userData.featureId = String(feature);
    pending.userData.modelSource = "external";
    pending.userData.modelPending = true;
    return pending;
  }
  const group = new THREE.Group();
  group.name = feature;
  group.userData.featureId = String(feature);
  group.userData.modelSource = "procedural";
  const m = context.materials;
  const geometry = (key: string, factory: () => THREE.BufferGeometry) => {
    const modelScopedKey = `${feature}:${key}`;
    let result = context.geometries.get(modelScopedKey);
    if (!result) {
      result = factory();
      context.geometries.set(modelScopedKey, result);
    }
    return result;
  };
  const mesh = (
    key: string,
    factory: () => THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1],
  ) => {
    const object = new THREE.Mesh(geometry(key, factory), material);
    object.name = key;
    object.position.set(...position);
    object.rotation.set(...rotation);
    object.scale.set(...scale);
    object.castShadow = true;
    object.receiveShadow = true;
    group.add(object);
    return object;
  };
  const box = (
    key: string,
    size: [number, number, number],
    material: THREE.Material,
    position: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
  ) => {
    const geometryKey = `feature-box:${size.map((value) => value.toFixed(3)).join(":")}`;
    const object = mesh(
      geometryKey,
      () => createFeatureBoxGeometry(size),
      material,
      position,
      rotation,
    );
    object.name = key;
    return object;
  };
  const segment = (
    key: string,
    start: [number, number, number],
    end: [number, number, number],
    radius: number,
    material: THREE.Material,
    radialSegments = 10,
  ) => {
    const startVector = new THREE.Vector3(...start);
    const endVector = new THREE.Vector3(...end);
    const direction = endVector.clone().sub(startVector);
    const length = direction.length();
    const geometryKey = `feature-segment:${radius.toFixed(3)}:${length.toFixed(3)}:${radialSegments}`;
    const object = mesh(
      geometryKey,
      () => new THREE.CylinderGeometry(radius * 0.88, radius, length, radialSegments),
      material,
      startVector.clone().add(endVector).multiplyScalar(0.5).toArray() as [number, number, number],
    );
    object.name = key;
    object.quaternion.setFromUnitVectors(UP, direction.normalize());
    return object;
  };
  const addSkull = (
    prefix: string,
    position: [number, number, number],
    scale = 1,
  ) => {
    const [x, y, z] = position;
    mesh(
      `${prefix}-skull`,
      () => new THREE.SphereGeometry(0.12, 16, 12),
      m.bone,
      [x, y, z],
      [0, 0, 0],
      [scale, scale * 0.86, scale * 0.82],
    );
    for (const eyeZ of [-0.045, 0.045]) {
      mesh(
        `${prefix}-eye-socket`,
        () => new THREE.SphereGeometry(0.028, 9, 7),
        m.black,
        [x + 0.046 * scale, y + 0.073 * scale, z + eyeZ * scale],
        [0, 0, 0],
        [scale, scale * 0.45, scale],
      );
    }
    box(
      `${prefix}-jaw`,
      [0.09 * scale, 0.045 * scale, 0.1 * scale],
      m.bone,
      [x + 0.07 * scale, y - 0.055 * scale, z],
    );
  };
  const addUrn = (
    position: [number, number, number],
    scale: number,
    rotation: number,
  ) => {
    const [x, y, z] = position;
    const body = mesh(
      "urn-lathe-geometry",
      () =>
        new THREE.LatheGeometry(
          [
            new THREE.Vector2(0.08, 0),
            new THREE.Vector2(0.15, 0.035),
            new THREE.Vector2(0.19, 0.14),
            new THREE.Vector2(0.18, 0.25),
            new THREE.Vector2(0.125, 0.34),
            new THREE.Vector2(0.09, 0.39),
          ],
          18,
        ),
      m.ceramic,
      [x, y, z],
      [0, rotation, 0],
      [scale, scale, scale],
    );
    body.name = "urn-body";
    mesh("urn-neck", () => new THREE.CylinderGeometry(0.09, 0.105, 0.1, 16), m.ceramic, [x, y + 0.42 * scale, z], [0, rotation, 0], [scale, scale, scale]);
    mesh("urn-rim", () => new THREE.TorusGeometry(0.1, 0.022, 8, 18), m.gold, [x, y + 0.47 * scale, z], [Math.PI / 2, 0, 0], [scale, scale, scale]);
    for (const handleZ of [-1, 1]) {
      mesh("urn-handle", () => new THREE.TorusGeometry(0.09, 0.018, 8, 16, Math.PI), m.bronze, [x, y + 0.34 * scale, z + handleZ * 0.12 * scale], [0, handleZ > 0 ? 0 : Math.PI, Math.PI / 2], [scale, scale, scale]);
    }
  };
  const addExpansionSemanticDetails = (modelId: ExpansionProceduralModelId) => {
    const orb = (
      name: string,
      material: THREE.Material,
      position: [number, number, number] = [0, 0.62, 0],
      radius = 0.09,
    ) => mesh(name, () => new THREE.SphereGeometry(radius, 12, 9), material, position);
    const spike = (
      name: string,
      material: THREE.Material,
      position: [number, number, number] = [0, 0.68, 0],
      radius = 0.055,
      height = 0.28,
      sides = 7,
      rotation: [number, number, number] = [0, 0, 0],
    ) => mesh(name, () => new THREE.ConeGeometry(radius, height, sides), material, position, rotation);
    const ring = (
      name: string,
      material: THREE.Material,
      position: [number, number, number] = [0, 0.58, 0],
      radius = 0.15,
      rotation: [number, number, number] = [Math.PI / 2, 0, 0],
      arc = Math.PI * 2,
    ) => mesh(name, () => new THREE.TorusGeometry(radius, 0.022, 8, 22, arc), material, position, rotation);

    switch (modelId) {
      case "long-banquet-table":
        for (const x of [-0.24, 0, 0.24]) orb("banquet-serving-plate", x === 0 ? m.gold : m.ceramic, [x, 0.59, 0], 0.055);
        break;
      case "writing-desk":
        orb("writing-inkwell", m.black, [-0.22, 0.61, -0.08], 0.055);
        segment("writing-quill", [-0.18, 0.64, -0.05], [0.03, 0.83, 0.03], 0.012, m.paper, 6);
        break;
      case "jailers-desk":
        for (const x of [-0.12, 0, 0.12]) ring("jailer-key-ring", m.metal, [x, 0.61, 0], 0.055, [Math.PI / 2, 0, 0]);
        break;
      case "alchemist-workbench":
        for (const x of [-0.2, 0, 0.2]) orb("alchemist-flask", x === 0 ? m.acid : m.violetGlow, [x, 0.69, 0], 0.06);
        break;
      case "weapon-cleaning-bench":
        segment("cleaning-sword", [-0.32, 0.61, 0], [0.32, 0.66, 0], 0.025, m.silver, 8);
        box("cleaning-cloth", [0.22, 0.025, 0.18], m.redCloth, [0.15, 0.62, 0.14]);
        break;
      case "simple-dining-chair":
        box("dining-chair-back-slat", [0.08, 0.4, 0.035], m.wood, [0, 0.61, 0.19]);
        break;
      case "upholstered-armchair":
        for (const x of [-0.25, 0.25]) box("armchair-arm", [0.1, 0.26, 0.42], m.redCloth, [x, 0.48, 0]);
        box("armchair-cushion", [0.42, 0.1, 0.36], m.redCloth, [0, 0.45, 0]);
        break;
      case "standing-wardrobe":
        for (const x of [-0.18, 0.18]) box("wardrobe-door-panel", [0.3, 0.58, 0.035], m.wood, [x, 0.48, -0.19]);
        break;
      case "storage-cabinet":
        for (const x of [-0.16, 0.16]) orb("cabinet-door-knob", m.bronze, [x, 0.48, -0.2], 0.03);
        break;
      case "apothecary-shelf":
        for (const x of [-0.22, -0.07, 0.09, 0.24]) orb("apothecary-bottle", x < 0 ? m.acid : m.violetGlow, [x, 0.54 + Math.abs(x) * 0.25, -0.2], 0.04);
        break;
      case "chest-of-drawers":
        for (const y of [0.24, 0.45, 0.66]) {
          box("drawer-front", [0.58, 0.15, 0.04], m.wood, [0, y, -0.2]);
          orb("drawer-pull", m.bronze, [0, y, -0.235], 0.025);
        }
        break;

      case "iron-strongbox":
        for (const x of [-0.25, 0.25]) box("strongbox-iron-band", [0.06, 0.5, 0.47], m.metal, [x, 0.27, 0]);
        break;
      case "pirate-coffer":
        for (const side of [-1, 1]) spike("pirate-coffer-skull-tooth", m.bone, [side * 0.06, 0.42, -0.26], 0.025, 0.11, 5, [Math.PI / 2, 0, 0]);
        orb("pirate-coffer-skull", m.bone, [0, 0.46, -0.25], 0.07);
        break;
      case "arcane-lockbox":
        ring("arcane-lock-rune", m.violetGlow, [0, 0.36, -0.26], 0.1, [0, 0, 0]);
        break;
      case "merchants-lockbox":
        box("merchant-coin-slot", [0.18, 0.025, 0.045], m.gold, [0, 0.54, 0]);
        break;
      case "loose-gemstone-mound":
        for (const x of [-0.18, 0, 0.18]) spike("loose-gemstone", x === 0 ? m.rubyGlow : m.amethystGlow, [x, 0.27, 0], 0.07, 0.18, 6);
        break;
      case "chalice-collection":
        for (const x of [-0.2, 0, 0.2]) {
          segment("chalice-stem", [x, 0.12, 0], [x, 0.3, 0], 0.018, m.gold, 8);
          mesh("chalice-cup", () => new THREE.CylinderGeometry(0.08, 0.035, 0.13, 12), m.gold, [x, 0.34, 0]);
        }
        break;
      case "jewelry-tray":
        for (const x of [-0.18, 0, 0.18]) ring("jewelry-ring", x === 0 ? m.rubyGlow : m.gold, [x, 0.14, 0], 0.055);
        break;
      case "confiscated-adventurer-packs":
        for (const x of [-0.2, 0.2]) box("adventurer-pack", [0.28, 0.32, 0.2], x < 0 ? m.leather : m.green, [x, 0.2, 0]);
        break;
      case "vault-deposit-boxes":
        for (const x of [-0.22, 0, 0.22]) for (const y of [0.15, 0.32]) box("vault-deposit-drawer", [0.18, 0.12, 0.22], m.metal, [x, y, 0]);
        break;
      case "crown-display":
        for (let ray = 0; ray < 5; ray += 1) spike("crown-point", m.gold, [-0.2 + ray * 0.1, 0.72 + (ray % 2) * 0.05, 0], 0.035, 0.18, 5);
        break;
      case "royal-regalia-stand":
        orb("regalia-orb", m.rubyGlow, [-0.15, 0.58, 0], 0.11);
        segment("regalia-scepter", [0.16, 0.3, 0], [0.16, 0.82, 0], 0.025, m.gold, 8);
        break;
      case "golden-idol-collection":
        for (const x of [-0.2, 0, 0.2]) {
          orb("golden-idol-head", m.gold, [x, 0.62, 0], 0.065);
          box("golden-idol-body", [0.1, 0.22, 0.08], m.gold, [x, 0.45, 0]);
        }
        break;

      case "sun-altar":
        orb("sun-altar-disc", m.sunGlow, [0, 0.57, 0], 0.11);
        for (let ray = 0; ray < 8; ray += 1) spike("sun-altar-ray", m.gold, [Math.sin(ray * Math.PI / 4) * 0.2, 0.57, Math.cos(ray * Math.PI / 4) * 0.2], 0.025, 0.13, 5, [Math.PI / 2, ray * Math.PI / 4, 0]);
        break;
      case "moon-altar":
        ring("moon-altar-crescent", m.silver, [0, 0.58, 0], 0.16, [0, 0, 0], Math.PI * 1.45);
        break;
      case "necromantic-altar":
        orb("necromantic-skull", m.bone, [0, 0.6, 0], 0.1);
        for (const x of [-0.045, 0.045]) orb("necromantic-eye-socket", m.black, [x, 0.62, -0.08], 0.022);
        break;
      case "infernal-shrine":
        for (const x of [-0.12, 0.12]) spike("infernal-horn", m.emberGlow, [x, 0.65, 0], 0.055, 0.3, 7, [0, 0, x < 0 ? 0.4 : -0.4]);
        break;
      case "celestial-altar":
        ring("celestial-halo", m.sunGlow, [0, 0.65, 0], 0.18, [0, 0, 0]);
        orb("celestial-star", m.opalGlow, [0, 0.65, 0], 0.07);
        break;
      case "frozen-altar":
        for (const x of [-0.18, 0, 0.18]) spike("frozen-altar-icicle", m.cyanGlow, [x, 0.62 + Math.abs(x) * 0.25, 0], 0.05, 0.35 - Math.abs(x) * 0.4, 6);
        break;
      case "plague-altar":
        for (const x of [-0.15, 0, 0.15]) orb("plague-pustule", m.acid, [x, 0.55 + Math.abs(x), 0], 0.055 + Math.abs(x) * 0.1);
        break;
      case "blood-moon-altar":
        ring("blood-moon-crescent", m.freshBlood, [0, 0.58, 0], 0.17, [0, 0, 0], Math.PI * 1.45);
        orb("blood-moon-drop", m.blood, [0, 0.37, 0], 0.045);
        break;
      case "elemental-fire-shrine":
        for (const x of [-0.1, 0, 0.1]) spike("elemental-fire-flame", m.emberGlow, [x, 0.59 + Math.abs(x), 0], 0.06, 0.3, 8);
        break;
      case "volcanic-forge-shrine":
        box("forge-anvil-top", [0.42, 0.12, 0.2], m.metal, [0, 0.57, 0]);
        segment("forge-hammer", [-0.2, 0.62, 0], [0.2, 0.75, 0], 0.025, m.wood, 8);
        break;
      case "sacred-water-basin":
        ring("sacred-water-halo", m.sunGlow, [0, 0.39, 0], 0.12);
        break;
      case "sea-god-shrine":
        for (const side of [-1, 1]) ring("sea-shell-ridge", m.cyanGlow, [side * 0.1, 0.4, 0], 0.1, [Math.PI / 2, 0, side * 0.5], Math.PI);
        break;
      case "prophecy-pool":
        orb("prophecy-vision-orb", m.violetGlow, [0, 0.48, 0], 0.13);
        break;
      case "earthen-monolith":
        for (const x of [-0.16, 0.16]) orb("earthen-monolith-rock", m.darkStone, [x, 0.18, 0], 0.1);
        break;
      case "oath-stone":
        for (const y of [0.37, 0.58, 0.79]) ring("oath-stone-band", m.gold, [0, y, 0], 0.17);
        break;

      case "cocooned-victim":
        for (const y of [0.18, 0.3, 0.42]) ring("cocoon-wrap", m.linen, [0, y, 0], 0.2);
        break;
      case "mummified-body":
        for (const z of [-0.18, 0, 0.18]) box("mummy-bandage", [0.44, 0.04, 0.09], m.linen, [0, 0.27, z]);
        break;
      case "decomposed-body":
        for (const x of [-0.13, 0.12]) orb("decomposition-cavity", m.black, [x, 0.25, 0], 0.06);
        break;
      case "fallen-adventurer-remains":
        box("fallen-adventurer-pack", [0.26, 0.22, 0.18], m.leather, [0.24, 0.22, 0.08]);
        segment("fallen-adventurer-sword", [-0.3, 0.16, 0.18], [0.3, 0.18, 0.18], 0.02, m.silver, 8);
        break;
      case "chained-corpse":
        for (const x of [-0.22, 0.22]) for (const y of [0.19, 0.38]) ring("corpse-chain-link", m.metal, [x, y, 0], 0.055, [0, 0, 0]);
        break;
      case "impaled-corpse":
        segment("impalement-spike", [0, 0.05, 0], [0, 0.95, 0], 0.035, m.metal, 8);
        break;
      case "hanging-body":
        segment("hanging-rope", [0, 0.42, 0], [0, 1.05, 0], 0.018, m.leather, 7);
        ring("hanging-noose", m.leather, [0, 0.46, 0], 0.11, [0, 0, 0]);
        break;
      case "burned-remains":
        for (const x of [-0.12, 0.12]) spike("burned-ember", m.emberGlow, [x, 0.24, 0], 0.035, 0.16, 7);
        break;
      case "frozen-remains":
        for (const x of [-0.14, 0, 0.14]) spike("frozen-remains-icicle", m.cyanGlow, [x, 0.31, 0], 0.035, 0.22, 6);
        break;
      case "animal-carcass":
        for (const x of [-0.22, 0.22]) segment("animal-carcass-leg", [x, 0.18, -0.1], [x, 0.12, 0.25], 0.035, m.bone, 7);
        break;
      case "monster-carcass":
        for (const x of [-0.16, 0.16]) spike("monster-carcass-horn", m.bone, [x, 0.32, -0.15], 0.045, 0.26, 7, [Math.PI / 2, 0, x < 0 ? -0.3 : 0.3]);
        segment("monster-carcass-tail", [0, 0.17, 0.18], [0.35, 0.12, 0.35], 0.035, m.freshBlood, 7);
        break;

      case "amethyst-fan":
        for (const x of [-0.16, 0, 0.16]) spike("amethyst-fan-blade", m.amethystGlow, [x, 0.42, 0], 0.07, 0.55 - Math.abs(x), 6, [0, 0, -x * 1.8]);
        break;
      case "quartz-garden":
        for (let crystal = 0; crystal < 6; crystal += 1) spike("quartz-garden-point", m.opalGlow, [Math.sin(crystal) * 0.24, 0.28 + (crystal % 3) * 0.08, Math.cos(crystal) * 0.2], 0.045, 0.34, 6);
        break;
      case "ruby-shard-cluster":
        for (const x of [-0.18, 0, 0.18]) spike("ruby-cluster-shard", m.rubyGlow, [x, 0.34 + (x === 0 ? 0.12 : 0), 0], 0.07, 0.45, 5);
        break;
      case "sapphire-needles":
        for (const x of [-0.2, -0.1, 0, 0.1, 0.2]) spike("sapphire-needle", m.cyanGlow, [x, 0.38 + Math.abs(x), 0], 0.025, 0.62 - Math.abs(x), 8);
        break;
      case "emerald-growth":
        segment("emerald-growth-stem", [0, 0.08, 0], [0, 0.68, 0], 0.045, m.green, 8);
        for (const side of [-1, 1]) spike("emerald-growth-leaf", m.emeraldGlow, [side * 0.15, 0.45, 0], 0.07, 0.32, 6, [0, 0, side * 0.8]);
        break;
      case "topaz-columns":
        for (const x of [-0.18, 0, 0.18]) mesh("topaz-column", () => new THREE.CylinderGeometry(0.065, 0.09, 0.5 + (x === 0 ? 0.18 : 0), 6), m.topazGlow, [x, 0.34 + (x === 0 ? 0.09 : 0), 0]);
        break;
      case "obsidian-shard-formation":
        for (const x of [-0.17, 0, 0.17]) spike("obsidian-blade-shard", m.obsidian, [x, 0.42, 0], 0.08, 0.58 - Math.abs(x), 4, [0, 0, x]);
        break;
      case "ice-crystal-bloom":
        for (let petal = 0; petal < 7; petal += 1) spike("ice-bloom-petal", m.cyanGlow, [Math.sin(petal) * 0.18, 0.3, Math.cos(petal) * 0.18], 0.055, 0.35, 6, [0.8, petal, 0]);
        break;
      case "lightning-crystal":
        segment("lightning-crystal-bolt", [-0.16, 0.25, 0], [0.1, 0.72, 0], 0.025, m.cyanGlow, 6);
        break;
      case "fire-crystal":
        spike("fire-crystal-flame", m.emberGlow, [0, 0.55, 0], 0.1, 0.48, 9);
        break;
      case "poison-crystal":
        orb("poison-crystal-droplet", m.acid, [0, 0.7, 0], 0.09);
        break;
      case "shadow-crystal":
        ring("shadow-crystal-orbit", m.shadowGlow, [0, 0.55, 0], 0.21, [0.5, 0.2, 0]);
        break;
      case "sun-crystal":
        for (let ray = 0; ray < 6; ray += 1) spike("sun-crystal-ray", m.sunGlow, [Math.sin(ray) * 0.18, 0.55, Math.cos(ray) * 0.18], 0.035, 0.22, 6, [Math.PI / 2, ray, 0]);
        break;
      case "moon-crystal":
        ring("moon-crystal-crescent", m.opalGlow, [0, 0.58, 0], 0.18, [0, 0, 0], Math.PI * 1.45);
        break;
      case "exposed-crystal-vein":
        for (const x of [-0.28, -0.12, 0.04, 0.2]) spike("crystal-vein-outcrop", m.cyanGlow, [x, 0.16 + Math.abs(x) * 0.2, 0], 0.035, 0.24, 6, [0, 0, x]);
        break;
      case "shattered-crystal-debris":
        for (const [x, z] of [[-0.24, -0.14], [0.2, -0.1], [-0.08, 0.17], [0.25, 0.2]] as const) spike("shattered-crystal-fragment", m.cyanGlow, [x, 0.1, z], 0.045, 0.16, 5, [1.1, x, z]);
        break;

      case "wall-map":
        box("wall-map-parchment", [0.58, 0.42, 0.02], m.paper, [0, 0.49, 0.14]);
        for (const x of [-0.18, 0.12]) orb("wall-map-pin", x < 0 ? m.redCloth : m.gold, [x, 0.52, 0.12], 0.025);
        break;
      case "notice-board":
        for (const [x, y] of [[-0.18, 0.58], [0.14, 0.49], [-0.05, 0.32]] as const) box("notice-sheet", [0.2, 0.16, 0.015], m.paper, [x, y, 0.14], [0, 0, x * 0.3]);
        break;
      case "hanging-cage":
        for (const x of [-0.22, 0.22]) segment("hanging-cage-chain", [x, 0.78, 0], [0, 1.08, 0], 0.016, m.metal, 7);
        break;
      case "empty-floor-cage":
        for (const x of [-0.24, 0.24]) box("floor-cage-foot", [0.12, 0.06, 0.12], m.metal, [x, 0.04, 0]);
        break;
      case "barrel-cluster":
        for (const x of [-0.2, 0, 0.2]) mesh("clustered-barrel", () => new THREE.CylinderGeometry(0.12, 0.12, 0.34, 12), m.wood, [x, 0.18 + (x === 0 ? 0.1 : 0), 0]);
        break;
      case "supply-sacks":
        for (const x of [-0.2, 0, 0.2]) orb("supply-sack", m.linen, [x, 0.18 + (x === 0 ? 0.07 : 0), 0], 0.14);
        break;
      case "rubble-pile":
        for (const [x, z] of [[-0.2, -0.1], [0.16, -0.12], [0.02, 0.18]] as const) mesh("rubble-stone", () => new THREE.DodecahedronGeometry(0.13, 0), m.darkStone, [x, 0.14, z], [x, z, 0]);
        break;
      case "feast-spread":
        for (const x of [-0.2, 0, 0.2]) {
          mesh("feast-plate", () => new THREE.CylinderGeometry(0.1, 0.1, 0.02, 16), m.ceramic, [x, 0.13, 0]);
          orb("feast-food", x === 0 ? m.green : m.emberGlow, [x, 0.18, 0], 0.055);
        }
        break;

      case "chain-wrapped-column":
        for (let link = 0; link < 7; link += 1) ring("column-chain-link", m.metal, [0, 0.22 + link * 0.13, 0], 0.22, [Math.PI / 2, link * 0.35, 0]);
        break;
      case "vine-covered-pillar":
        for (let leaf = 0; leaf < 6; leaf += 1) orb("pillar-vine-leaf", m.green, [Math.sin(leaf) * 0.23, 0.25 + leaf * 0.12, Math.cos(leaf) * 0.23], 0.045);
        break;
      case "root-grown-pillar":
        for (let root = 0; root < 5; root += 1) segment("pillar-root", [0, 0.12, 0], [Math.sin(root) * 0.36, 0.03, Math.cos(root) * 0.36], 0.035, m.darkWood, 7);
        break;
      case "square-masonry-pier":
        for (const y of [0.3, 0.54, 0.78]) box("masonry-pier-joint", [0.42, 0.025, 0.03], m.darkStone, [0, y, -0.23]);
        break;
      case "wooden-support-post":
        for (const side of [-1, 1]) box("support-post-brace", [0.07, 0.5, 0.08], m.darkWood, [side * 0.17, 0.35, 0], [0, 0, side * 0.55]);
        break;
      case "iron-structural-column":
        for (const y of [0.2, 0.5, 0.8]) box("iron-column-flange", [0.5, 0.055, 0.5], m.metal, [0, y, 0]);
        break;
      case "frozen-ice-column":
        for (const x of [-0.17, 0, 0.17]) spike("ice-column-icicle", m.cyanGlow, [x, 1.0, 0], 0.045, 0.3 - Math.abs(x) * 0.4, 6, [Math.PI, 0, 0]);
        break;
      case "lava-veined-column":
        for (const y of [0.28, 0.5, 0.72]) ring("lava-column-vein", m.emberGlow, [0, y, 0], 0.21, [Math.PI / 2, y * 1.7, 0]);
        break;
      case "mosaic-tiled-column":
        for (const y of [0.3, 0.52, 0.74]) for (const x of [-0.16, 0.16]) box("mosaic-column-tile", [0.12, 0.12, 0.035], y === 0.52 ? m.cyanGlow : m.gold, [x, y, -0.2]);
        break;
      case "fluted-marble-column":
        for (let flute = 0; flute < 8; flute += 1) segment("marble-column-flute", [Math.sin(flute) * 0.2, 0.18, Math.cos(flute) * 0.2], [Math.sin(flute) * 0.2, 0.94, Math.cos(flute) * 0.2], 0.018, m.marble, 7);
        break;
      case "magical-water-column":
        for (let drop = 0; drop < 5; drop += 1) orb("water-column-droplet", m.water, [Math.sin(drop) * 0.22, 0.25 + drop * 0.15, Math.cos(drop) * 0.22], 0.045);
        break;
      case "statue-topped-column":
        orb("column-statue-head", m.paleStone, [0, 1.18, 0], 0.1);
        box("column-statue-torso", [0.2, 0.28, 0.12], m.paleStone, [0, 1.0, 0]);
        break;
      case "gargoyle-column":
        orb("gargoyle-head", m.darkStone, [0, 1.15, 0], 0.11);
        for (const side of [-1, 1]) spike("gargoyle-wing", m.darkStone, [side * 0.18, 1.05, 0], 0.08, 0.32, 3, [0, 0, side * 0.7]);
        break;

      case "dwarven-forge-lamp":
        box("forge-lamp-cage", [0.34, 0.38, 0.34], m.metal, [0, 0.38, 0]);
        for (const side of [-1, 1]) spike("forge-lamp-rivet", m.gold, [side * 0.18, 0.4, 0], 0.025, 0.08, 6, [Math.PI / 2, 0, 0]);
        break;
      case "hooded-miner-lamp":
        mesh("miner-lamp-hood", () => new THREE.SphereGeometry(0.22, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.metal, [0, 0.55, 0]);
        segment("miner-lamp-handle", [-0.16, 0.65, 0], [0.16, 0.65, 0], 0.02, m.metal, 7);
        break;
      case "lava-glass-lamp":
        orb("lava-glass-globe", m.emberGlow, [0, 0.47, 0], 0.2);
        for (const y of [0.35, 0.49, 0.61]) ring("lava-glass-band", m.obsidian, [0, y, 0], 0.2);
        break;
      case "rune-floor-light":
        ring("floor-light-rune", m.violetGlow, [0, 0.12, 0], 0.31);
        break;
      case "ceiling-rune-light":
        ring("ceiling-light-rune", m.cyanGlow, [0, 0.9, 0], 0.31, [Math.PI / 2, 0, 0]);
        segment("ceiling-rune-chain", [0, 0.9, 0], [0, 1.18, 0], 0.014, m.metal, 7);
        break;
      case "glowing-wall-glyph":
        ring("wall-glyph-ring", m.violetGlow, [0, 0.55, 0.2], 0.27, [0, 0, 0]);
        box("wall-glyph-stroke", [0.04, 0.38, 0.025], m.cyanGlow, [0, 0.55, 0.18], [0, 0, 0.45]);
        break;
      case "iron-chandelier":
        for (const x of [-0.24, 0, 0.24]) segment("iron-chandelier-arm", [0, 0.66, 0], [x, 0.5, 0], 0.02, m.metal, 7);
        break;
      case "hanging-candle-wheel":
        for (let candle = 0; candle < 8; candle += 1) spike("candle-wheel-flame", m.emberGlow, [Math.sin(candle) * 0.29, 0.73, Math.cos(candle) * 0.29], 0.025, 0.09, 7);
        break;
      case "will-o-wisp":
        orb("wisp-core", m.cyanGlow, [0, 0.58, 0], 0.12);
        segment("wisp-tail", [0, 0.52, 0], [-0.18, 0.26, 0.08], 0.022, m.cyanGlow, 7);
        break;
      case "coal-ember-mound":
        for (const [x, z] of [[-0.16, -0.08], [0.12, -0.12], [0.02, 0.14]] as const) mesh("coal-ember", () => new THREE.DodecahedronGeometry(0.1, 0), x === 0.02 ? m.emberGlow : m.black, [x, 0.13, z]);
        break;
      case "glowing-fungus-lantern":
        segment("fungus-lantern-stem", [0, 0.1, 0], [0, 0.48, 0], 0.045, m.linen, 8);
        mesh("fungus-lantern-cap", () => new THREE.SphereGeometry(0.2, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2), m.violetGlow, [0, 0.52, 0]);
        break;
      case "bioluminescent-flower":
        segment("flower-light-stem", [0, 0.08, 0], [0, 0.45, 0], 0.025, m.green, 7);
        for (let petal = 0; petal < 6; petal += 1) orb("flower-light-petal", m.opalGlow, [Math.sin(petal) * 0.12, 0.5, Math.cos(petal) * 0.12], 0.065);
        break;
      case "stone-fireplace":
        for (const x of [-0.28, 0.28]) box("fireplace-pillar", [0.18, 0.58, 0.24], m.darkStone, [x, 0.32, 0]);
        box("fireplace-mantle", [0.76, 0.14, 0.3], m.paleStone, [0, 0.66, 0]);
        break;
      case "forge-hearth":
        box("forge-hearth-bed", [0.72, 0.18, 0.5], m.darkStone, [0, 0.18, 0]);
        for (const x of [-0.18, 0, 0.18]) orb("forge-hearth-coal", m.emberGlow, [x, 0.31, 0], 0.07);
        break;
    }
  };
  const buildExpansionModel = (modelId: ExpansionProceduralModelId) => {
    const asset = EXPANSION_MODEL_BY_ID[modelId];
    const seed = [...modelId].reduce((value, character) => value + character.charCodeAt(0), 0);
    const variant = seed % 4;
    const theme = asset.theme;
    const accent =
      theme.includes("amethyst")
        ? m.amethystGlow
        : theme.includes("ruby")
          ? m.rubyGlow
          : theme.includes("emerald")
            ? m.emeraldGlow
            : theme.includes("topaz")
              ? m.topazGlow
              : theme.includes("opal")
                ? m.opalGlow
                : theme.includes("obsidian")
                  ? m.obsidian
                  : theme.includes("marble")
                    ? m.marble
                    : theme.includes("silver")
                      ? m.silver
                      : theme.includes("iron") || theme.includes("chain") || theme.includes("vault")
                        ? m.metal
                        : theme.includes("bone")
                          ? m.bone
                          : ["fire", "lava", "infernal", "forge", "hearth", "coal", "burned"].some((value) => theme.includes(value))
                            ? m.emberGlow
                            : ["ice", "water", "sea", "crystal", "quartz", "sapphire", "lightning", "frozen"].some((value) => theme.includes(value))
                              ? m.cyanGlow
                              : ["arcane", "moon", "prophecy", "shadow", "spirit", "teleport", "polymorph", "sleep", "soul"].some((value) => theme.includes(value))
                                ? theme.includes("shadow") ? m.shadowGlow : m.violetGlow
                                : ["poison", "plague", "fey", "foxfire", "harvest", "vine", "root"].some((value) => theme.includes(value))
                                  ? m.acid
                                  : ["blood", "flesh", "necrotic", "monster", "organs"].some((value) => theme.includes(value))
                                    ? m.freshBlood
                                    : ["gold", "royal", "sun", "celestial", "jewels"].some((value) => theme.includes(value))
                                      ? theme.includes("sun") ? m.sunGlow : m.gold
                                      : ["wood", "rustic", "domestic", "camp", "barrels", "timber"].some((value) => theme.includes(value))
                                        ? m.wood
                                        : theme.includes("ceramic") || theme.includes("mosaic")
                                          ? m.ceramic
                                          : m.bronze;
    const secondary =
      accent === m.emberGlow || accent === m.freshBlood
        ? m.darkStone
        : accent === m.cyanGlow || accent === m.violetGlow
          ? m.metal
          : m.paleStone;
    const archetype = asset.archetype;

    if (asset.category === "furniture") {
      if (archetype === "round-table") {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.15, 0.22, 0.42, 14), m.darkWood, [0, 0.22, 0]);
        mesh("expansion-primary", () => new THREE.CylinderGeometry(0.43, 0.43, 0.1, 24), m.wood, [0, 0.47, 0]);
        for (let place = 0; place < 6; place += 1) {
          const angle = (place / 6) * Math.PI * 2;
          mesh("expansion-detail", () => new THREE.CylinderGeometry(0.065, 0.065, 0.018, 14), place % 2 ? m.gold : m.ceramic, [Math.sin(angle) * 0.28, 0.53, Math.cos(angle) * 0.28]);
        }
      } else if (["long-table", "desk", "workbench", "map-table", "restraint-table", "lectern"].includes(archetype)) {
        const lectern = archetype === "lectern";
        for (const x of [-0.28, 0.28]) box("expansion-base", [0.09, lectern ? 0.66 : 0.44, 0.42], m.darkWood, [x, (lectern ? 0.66 : 0.44) / 2, 0]);
        box("expansion-primary", [lectern ? 0.58 : 0.82, 0.11, lectern ? 0.46 : 0.58], archetype === "restraint-table" ? m.darkStone : m.wood, [0, lectern ? 0.68 : 0.5, 0], [lectern ? -0.28 : 0, 0, 0]);
        if (archetype === "map-table") {
          box("expansion-detail", [0.64, 0.018, 0.42], m.paper, [0, 0.565, 0]);
          for (const marker of [-0.2, 0, 0.2]) mesh("map-marker", () => new THREE.ConeGeometry(0.035, 0.09, 6), m.redCloth, [marker, 0.62, marker * 0.5]);
        } else if (archetype === "workbench") {
          for (const x of [-0.25, 0, 0.25]) mesh("expansion-detail", () => new THREE.CylinderGeometry(0.045, 0.065, 0.18 + (x === 0 ? 0.08 : 0), 12), x === 0 ? accent : m.glass, [x, 0.65, 0]);
        } else if (archetype === "restraint-table") {
          for (const x of [-0.25, 0.25]) mesh("expansion-detail", () => new THREE.TorusGeometry(0.08, 0.02, 8, 14), m.metal, [x, 0.58, 0], [Math.PI / 2, 0, 0]);
        } else {
          box("expansion-detail", [0.28, 0.025, 0.22], m.paper, [0.08, lectern ? 0.76 : 0.57, -0.03], [lectern ? -0.28 : 0, 0, 0]);
        }
      } else if (["high-chair", "chair", "stool", "armchair", "pew"].includes(archetype)) {
        const wide = archetype === "pew";
        const width = wide ? 0.86 : 0.48;
        box("expansion-primary", [width, 0.11, wide ? 0.34 : 0.42], archetype === "armchair" ? m.redCloth : m.wood, [0, 0.36, 0]);
        for (const x of wide ? [-0.36, 0.36] : [-0.17, 0.17]) box("expansion-base", [0.075, 0.36, 0.26], m.darkWood, [x, 0.18, 0]);
        if (archetype !== "stool") box("expansion-detail", [width, archetype === "high-chair" ? 0.68 : 0.48, 0.075], archetype === "armchair" ? m.redCloth : m.wood, [0, archetype === "high-chair" ? 0.68 : 0.57, 0.17]);
        else mesh("expansion-detail", () => new THREE.TorusGeometry(0.17, 0.025, 8, 18), m.bronze, [0, 0.24, 0], [Math.PI / 2, 0, 0]);
      } else if (["bunk-bed", "canopy-bed", "bedroll"].includes(archetype)) {
        const bedroll = archetype === "bedroll";
        box("expansion-base", [0.56, bedroll ? 0.08 : 0.18, 0.9], bedroll ? m.leather : m.darkWood, [0, bedroll ? 0.06 : 0.12, 0]);
        box("expansion-primary", [0.5, 0.12, 0.82], archetype === "canopy-bed" ? m.redCloth : m.blueCloth, [0, bedroll ? 0.13 : 0.26, 0]);
        box("expansion-detail", [0.34, 0.08, 0.2], m.linen, [0, bedroll ? 0.2 : 0.36, 0.29]);
        if (!bedroll) for (const [x, z] of [[-0.25, -0.4], [0.25, -0.4], [-0.25, 0.4], [0.25, 0.4]] as const) box("bed-post", [0.045, archetype === "canopy-bed" ? 1.0 : 0.56, 0.045], m.bronze, [x, archetype === "canopy-bed" ? 0.5 : 0.28, z]);
        if (archetype === "bunk-bed") box("upper-bunk", [0.5, 0.12, 0.82], m.green, [0, 0.72, 0]);
      } else if (["wardrobe", "cabinet", "bottle-shelf", "scroll-rack", "drawers"].includes(archetype)) {
        box("expansion-base", [0.72, 0.86, 0.3], m.darkWood, [0, 0.43, 0.12]);
        for (const y of [0.2, 0.43, 0.66]) box("expansion-primary", [0.66, 0.045, 0.34], m.wood, [0, y, 0]);
        for (const x of [-0.22, 0, 0.22]) {
          const material = archetype === "bottle-shelf" ? (x === 0 ? accent : m.glass) : archetype === "scroll-rack" ? m.paper : m.bronze;
          mesh("expansion-detail", () => archetype === "scroll-rack" ? new THREE.CylinderGeometry(0.035, 0.035, 0.24, 10) : new THREE.CylinderGeometry(0.045, 0.065, 0.18, 10), material, [x, 0.55 + (x === 0 ? 0.08 : 0), -0.1], archetype === "scroll-rack" ? [0, 0, Math.PI / 2] : [0, 0, 0]);
        }
      } else if (archetype === "screen") {
        for (const x of [-0.3, 0, 0.3]) box(x === 0 ? "expansion-primary" : "expansion-base", [0.28, 0.82, 0.055], x === 0 ? m.redCloth : m.wood, [x, 0.42, Math.abs(x) * 0.16], [0, -x * 0.7, 0]);
        for (const x of [-0.15, 0.15]) mesh("expansion-detail", () => new THREE.CylinderGeometry(0.018, 0.018, 0.78, 8), m.bronze, [x, 0.42, 0.05]);
      } else if (archetype === "washstand") {
        for (const [x, z] of [[-0.25, -0.18], [0.25, -0.18], [-0.25, 0.18], [0.25, 0.18]] as const) {
          box("expansion-base", [0.06, 0.44, 0.06], m.darkWood, [x, 0.22, z]);
        }
        box("expansion-primary", [0.64, 0.09, 0.5], m.wood, [0, 0.47, 0]);
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.2, 0.045, 10, 24), m.ceramic, [0, 0.54, 0], [Math.PI / 2, 0, 0]);
        mesh("washbasin-water", () => new THREE.CircleGeometry(0.16, 24), m.water, [0, 0.545, 0], [-Math.PI / 2, 0, 0]);
        mesh("washstand-pitcher", () => new THREE.CylinderGeometry(0.075, 0.11, 0.25, 14), m.ceramic, [0.21, 0.66, 0.05]);
      } else if (archetype === "torture-rack") {
        for (const x of [-0.36, 0.36]) box("expansion-base", [0.08, 0.18, 0.96], m.darkWood, [x, 0.13, 0]);
        for (const z of [-0.42, 0.42]) box("rack-crossbeam", [0.8, 0.16, 0.08], m.wood, [0, 0.14, z]);
        box("expansion-primary", [0.62, 0.07, 0.72], m.leather, [0, 0.25, 0]);
        for (const z of [-0.3, 0.3]) for (const x of [-0.24, 0.24]) {
          mesh("expansion-detail", () => new THREE.TorusGeometry(0.07, 0.018, 8, 16), m.metal, [x, 0.32, z], [Math.PI / 2, 0, 0]);
        }
        mesh("rack-crank", () => new THREE.CylinderGeometry(0.08, 0.08, 0.32, 12), m.bronze, [0.48, 0.2, 0.36], [0, 0, Math.PI / 2]);
      } else {
        box("expansion-base", [0.82, 0.12, 0.48], m.darkWood, [0, 0.16, 0]);
        for (const x of [-0.32, 0.32]) mesh("expansion-primary", () => new THREE.CylinderGeometry(0.12, 0.12, 0.62, 14), m.wood, [x, 0.28, 0], [0, 0, Math.PI / 2]);
        for (const x of [-0.25, 0.25]) mesh("expansion-detail", () => new THREE.TorusGeometry(0.09, 0.022, 8, 16), m.metal, [x, 0.38, 0], [Math.PI / 2, 0, 0]);
      }
    } else if (asset.category === "treasure") {
      if (["chest", "magic-box", "casket", "mimic", "lockbox"].includes(archetype)) {
        const shellMaterial = theme === "iron" || archetype === "lockbox" ? m.metal : m.darkWood;
        box("expansion-base", [0.62, 0.3, 0.44], shellMaterial, [0, 0.17, 0]);
        box("expansion-primary", [0.64, 0.18, 0.46], archetype === "magic-box" ? m.violetGlow : shellMaterial, [0, 0.42, 0], [-0.12, 0, 0]);
        box("expansion-detail", [0.12, 0.15, 0.05], accent, [0, 0.3, -0.24]);
        for (const x of [-0.27, 0.27]) box("chest-band", [0.055, 0.48, 0.47], archetype === "casket" ? m.gold : m.bronze, [x, 0.26, 0]);
        if (archetype === "casket") for (const x of [-0.2, 0, 0.2]) mesh("casket-jewel", () => new THREE.OctahedronGeometry(0.045), x === 0 ? m.rubyGlow : m.amethystGlow, [x, 0.48, -0.22]);
        if (archetype === "mimic") {
          for (const x of [-0.22, -0.08, 0.08, 0.22]) mesh("mimic-tooth", () => new THREE.ConeGeometry(0.035, 0.13, 5), m.bone, [x, 0.39, -0.24], [Math.PI / 2, 0, 0]);
          for (const x of [-0.16, 0.16]) mesh("mimic-eye", () => new THREE.SphereGeometry(0.055, 10, 8), m.freshBlood, [x, 0.54, -0.2]);
        }
      } else if (["gem-pile", "ingots", "collection", "jewelry-tray", "pack-pile", "deposit-boxes"].includes(archetype)) {
        box("expansion-base", [0.72, 0.09, 0.52], m.darkStone, [0, 0.05, 0]);
        for (let item = 0; item < 9; item += 1) {
          const angle = item * 2.1;
          const geometryFactory = archetype === "ingots" || archetype === "deposit-boxes"
            ? () => new THREE.BoxGeometry(0.18, 0.08, 0.1)
            : () => new THREE.OctahedronGeometry(0.08 + (item % 3) * 0.018);
          mesh(item === 0 ? "expansion-primary" : "treasure-piece", geometryFactory, item % 2 ? accent : m.gold, [Math.sin(angle) * 0.27, 0.12 + (item % 3) * 0.055, Math.cos(angle) * 0.2], [item * 0.15, angle, 0]);
        }
        mesh("expansion-detail", () => new THREE.OctahedronGeometry(0.11), m.violetGlow, [0.05, 0.3, 0]);
      } else if (archetype === "weapon-display") {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.3, 0.38, 0.2, 10), m.darkStone, [0, 0.1, 0]);
        segment("expansion-primary", [0, 0.23, 0], [0, 0.88, 0], 0.035, m.silver, 10);
        mesh("sword-tip", () => new THREE.ConeGeometry(0.08, 0.2, 4), m.silver, [0, 0.98, 0]);
        box("expansion-detail", [0.34, 0.055, 0.07], m.gold, [0, 0.36, 0]);
        box("sword-grip", [0.07, 0.2, 0.07], m.leather, [0, 0.22, 0]);
        mesh("sword-aura", () => new THREE.TorusGeometry(0.23, 0.018, 8, 24), m.violetGlow, [0, 0.62, 0]);
      } else if (archetype === "shield-display") {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.28, 0.34, 0.18, 10), m.darkStone, [0, 0.09, 0]);
        mesh("expansion-primary", () => new THREE.CylinderGeometry(0.3, 0.3, 0.075, 18), m.metal, [0, 0.52, 0], [Math.PI / 2, 0, 0]);
        mesh("expansion-detail", () => new THREE.SphereGeometry(0.09, 12, 9), m.gold, [0, 0.52, -0.055]);
        for (const angle of [0, Math.PI / 2]) box("shield-brace", [0.04, 0.52, 0.04], m.redCloth, [0, 0.52, -0.06], [0, 0, angle]);
      } else if (archetype === "armor-display") {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.16, 12), m.darkStone, [0, 0.08, 0]);
        box("expansion-primary", [0.38, 0.46, 0.22], m.metal, [0, 0.52, 0]);
        mesh("armor-helmet", () => new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.silver, [0, 0.87, 0]);
        for (const x of [-0.25, 0.25]) mesh("expansion-detail", () => new THREE.SphereGeometry(0.13, 12, 9, 0, Math.PI * 2, 0, Math.PI / 2), m.bronze, [x, 0.68, 0]);
        box("armor-tabard", [0.25, 0.38, 0.025], m.redCloth, [0, 0.43, -0.13]);
      } else if (["scroll-bundle", "map-tube"].includes(archetype)) {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.28, 0.34, 0.14, 12), m.darkStone, [0, 0.07, 0]);
        for (let roll = 0; roll < 6; roll += 1) {
          const angle = (roll / 6) * Math.PI * 2;
          mesh(roll === 0 ? "expansion-primary" : "scroll-roll", () => new THREE.CylinderGeometry(0.055, 0.055, archetype === "map-tube" ? 0.58 : 0.34, 12), archetype === "map-tube" ? m.leather : m.paper, [Math.sin(angle) * 0.17, 0.2 + (roll % 2) * 0.07, Math.cos(angle) * 0.15], [0, 0, Math.PI / 2 + angle * 0.15]);
        }
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.12, 0.02, 8, 18), m.redCloth, [0, 0.25, 0], [Math.PI / 2, 0, 0]);
      } else if (archetype === "potion-cache") {
        box("expansion-base", [0.7, 0.08, 0.5], m.darkWood, [0, 0.04, 0]);
        for (let bottle = 0; bottle < 7; bottle += 1) {
          const x = -0.24 + (bottle % 4) * 0.16;
          const z = bottle < 4 ? -0.11 : 0.12;
          mesh(bottle === 0 ? "expansion-primary" : "potion-bottle", () => new THREE.SphereGeometry(0.065, 12, 9), bottle % 3 === 0 ? m.rubyGlow : bottle % 3 === 1 ? m.cyanGlow : m.acid, [x, 0.16, z]);
          mesh("bottle-neck", () => new THREE.CylinderGeometry(0.024, 0.03, 0.12, 10), m.glass, [x, 0.25, z]);
        }
        box("expansion-detail", [0.64, 0.04, 0.045], m.bronze, [0, 0.12, -0.25]);
      } else if (archetype === "book-display") {
        box("expansion-base", [0.72, 0.11, 0.48], m.darkWood, [0, 0.06, 0]);
        for (let book = 0; book < 5; book += 1) box(book === 0 ? "expansion-primary" : "rare-book", [0.42 - book * 0.035, 0.075, 0.3], [m.redCloth, m.blueCloth, m.green, m.leather, m.violetGlow][book], [0, 0.15 + book * 0.075, 0], [0, book * 0.08 - 0.14, 0]);
        for (const x of [-0.22, 0.22]) mesh("expansion-detail", () => new THREE.CylinderGeometry(0.025, 0.025, 0.34, 10), m.gold, [x, 0.25, 0], [0, 0, Math.PI / 2]);
      } else if (archetype === "offering-bowl") {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.16, 14), m.darkStone, [0, 0.08, 0]);
        mesh("expansion-primary", () => new THREE.SphereGeometry(0.25, 18, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.gold, [0, 0.3, 0], [Math.PI, 0, 0]);
        for (const [x, z] of [[-0.1, 0], [0.1, 0], [0, 0.1]] as const) mesh("expansion-detail", () => new THREE.SphereGeometry(0.07, 10, 8), x === 0 ? m.rubyGlow : m.gold, [x, 0.38, z]);
      } else if (["egg", "idol-display", "display"].includes(archetype)) {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.28, 0.36, 0.22, 12), m.darkStone, [0, 0.11, 0]);
        if (archetype === "egg") {
          mesh("expansion-primary", () => new THREE.SphereGeometry(0.22, 18, 13), accent, [0, 0.48, 0], [0, 0.12, 0], [0.85, 1.35, 0.85]);
          for (const angle of [0, 1.25, 2.5, 3.75, 5]) mesh("expansion-detail", () => new THREE.ConeGeometry(0.035, 0.11, 5), m.gold, [Math.sin(angle) * 0.16, 0.47 + Math.cos(angle) * 0.08, Math.cos(angle) * 0.13], [Math.PI / 2, angle, 0]);
        } else {
          mesh("expansion-primary", () => new THREE.TorusGeometry(0.18, 0.055, 9, 24), m.gold, [0, 0.5, 0]);
          for (let point = 0; point < 5; point += 1) mesh("expansion-detail", () => new THREE.ConeGeometry(0.055, 0.22, 5), point % 2 ? m.rubyGlow : m.gold, [-0.22 + point * 0.11, 0.69 + (point % 2) * 0.04, 0]);
        }
      } else {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.28, 0.36, 0.22, 12), m.darkStone, [0, 0.11, 0]);
        const primaryGeometry = ["egg", "idol-display", "crown-display"].includes(archetype)
          ? () => new THREE.OctahedronGeometry(0.22, 1)
          : ["weapon-display", "shield-display"].includes(archetype)
            ? () => new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16)
            : () => new THREE.BoxGeometry(0.38, 0.46, 0.22);
        mesh("expansion-primary", primaryGeometry, accent, [0, 0.47, 0]);
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.24, 0.025, 8, 22), m.gold, [0, 0.47, 0], [Math.PI / 2, 0, 0]);
      }
    } else if (asset.category === "altars") {
      mesh("expansion-base", () => new THREE.CylinderGeometry(0.38, 0.46, 0.16, archetype === "monolith" ? 8 : 16), m.darkStone, [0, 0.08, 0]);
      if (["basin-shrine", "pool-shrine"].includes(archetype)) {
        mesh("expansion-primary", () => new THREE.CylinderGeometry(0.31, 0.36, 0.18, 18), secondary, [0, 0.22, 0]);
        mesh("expansion-detail", () => new THREE.CylinderGeometry(0.26, 0.26, 0.035, 18), theme.includes("water") || theme.includes("sea") ? m.water : accent, [0, 0.325, 0]);
      } else if (["monolith", "effigy-altar", "portrait-shrine"].includes(archetype)) {
        mesh("expansion-primary", () => new THREE.DodecahedronGeometry(0.3, 0), secondary, [0, 0.48, 0], [0, variant * 0.2, 0], [0.72, 1.45, 0.58]);
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.14, 0.025, 8, 20), accent, [0, 0.53, -0.19]);
        if (theme === "dragon") {
          for (const side of [-1, 1]) {
            mesh("dragon-wing", () => new THREE.ConeGeometry(0.15, 0.38, 3), m.rubyGlow, [side * 0.28, 0.65, 0], [0, 0, side * 0.72]);
            mesh("dragon-horn", () => new THREE.ConeGeometry(0.035, 0.2, 7), m.bone, [side * 0.1, 0.83, -0.03], [0, 0, side * 0.35]);
          }
        } else if (theme === "serpent") {
          for (const y of [0.28, 0.42, 0.56, 0.7]) mesh("serpent-coil", () => new THREE.TorusGeometry(0.22 - y * 0.08, 0.035, 8, 20), m.acid, [0, y, 0], [Math.PI / 2, y * 2.4, 0]);
          mesh("serpent-head", () => new THREE.SphereGeometry(0.1, 12, 8), m.green, [0.13, 0.78, 0]);
        } else if (theme === "spider") {
          mesh("spider-abdomen", () => new THREE.SphereGeometry(0.15, 12, 9), m.black, [0, 0.58, -0.13]);
          for (const side of [-1, 1]) for (let leg = 0; leg < 4; leg += 1) segment("spider-leg", [side * 0.08, 0.58, 0], [side * (0.32 + leg * 0.02), 0.4 + leg * 0.07, -0.12 + leg * 0.08], 0.018, m.black, 7);
        } else if (archetype === "portrait-shrine") {
          box("ancestor-frame", [0.38, 0.48, 0.05], m.gold, [0, 0.56, -0.22]);
          mesh("ancestor-face", () => new THREE.SphereGeometry(0.11, 12, 9), m.bone, [0, 0.58, -0.26], [0, 0, 0], [0.8, 1.1, 0.45]);
        }
      } else if (archetype === "portal-dais") {
        mesh("expansion-primary", () => new THREE.TorusGeometry(0.3, 0.065, 10, 30), accent, [0, 0.42, 0]);
        mesh("expansion-detail", () => new THREE.CircleGeometry(0.25, 24), m.cyanGlow, [0, 0.42, -0.01]);
      } else if (archetype === "hanging-shrine") {
        box("expansion-primary", [0.72, 0.12, 0.38], m.wood, [0, 0.42, 0]);
        for (const x of [-0.24, -0.08, 0.08, 0.24]) {
          segment("wind-chime-string", [x, 0.4, 0], [x, 0.18 + Math.abs(x) * 0.2, 0], 0.008, m.linen, 6);
          mesh("expansion-detail", () => new THREE.CylinderGeometry(0.025, 0.045, 0.24, 10), x < 0 ? m.silver : m.bronze, [x, 0.15, 0]);
        }
      } else if (archetype === "nature-shrine") {
        box("expansion-primary", [0.68, 0.16, 0.48], m.paleStone, [0, 0.25, 0]);
        for (let flower = 0; flower < 7; flower += 1) {
          const angle = (flower / 7) * Math.PI * 2;
          segment("flower-stem", [Math.sin(angle) * 0.25, 0.28, Math.cos(angle) * 0.18], [Math.sin(angle) * 0.3, 0.52 + (flower % 2) * 0.08, Math.cos(angle) * 0.2], 0.012, m.green, 7);
          mesh("expansion-detail", () => new THREE.SphereGeometry(0.055, 10, 8), flower % 2 ? m.amethystGlow : m.opalGlow, [Math.sin(angle) * 0.3, 0.55 + (flower % 2) * 0.08, Math.cos(angle) * 0.2], [0, 0, 0], [1.25, 0.55, 1.25]);
        }
      } else if (archetype === "reliquary-shrine") {
        box("expansion-primary", [0.56, 0.18, 0.42], m.paleStone, [0, 0.25, 0]);
        box("reliquary-glass", [0.34, 0.4, 0.28], m.glass, [0, 0.55, 0]);
        mesh("expansion-detail", () => new THREE.OctahedronGeometry(0.11), m.sunGlow, [0, 0.56, -0.16]);
        for (const x of [-0.18, 0.18]) box("reliquary-frame", [0.025, 0.44, 0.32], m.gold, [x, 0.55, 0]);
      } else if (archetype === "weapon-altar") {
        box("expansion-primary", [0.72, 0.18, 0.52], m.darkStone, [0, 0.26, 0]);
        for (const rotation of [-0.58, 0.58]) {
          segment("expansion-detail", [-Math.sin(rotation) * 0.26, 0.42, 0], [Math.sin(rotation) * 0.26, 0.82, 0], 0.025, m.silver, 9);
          box("weapon-altar-hilt", [0.2, 0.035, 0.05], m.gold, [Math.sin(rotation) * 0.17, 0.69, 0], [0, 0, rotation]);
        }
      } else if (archetype === "offering-shrine") {
        box("expansion-primary", [0.72, 0.18, 0.52], m.paleStone, [0, 0.26, 0]);
        mesh("expansion-detail", () => new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.bronze, [0, 0.43, 0], [Math.PI, 0, 0]);
        for (const [x, z] of [[-0.16, 0.08], [0.16, 0.08], [0, -0.08]] as const) mesh("harvest-offering", () => new THREE.SphereGeometry(0.07, 10, 8), x === 0 ? m.gold : m.green, [x, 0.49, z]);
      } else {
        box("expansion-primary", [0.72, 0.18, 0.52], secondary, [0, 0.26, 0]);
        mesh("expansion-detail", () => archetype === "flame-shrine" || archetype === "forge-shrine" ? new THREE.ConeGeometry(0.15, 0.38, 10) : new THREE.TorusGeometry(0.17, 0.028, 8, 22), accent, [0, 0.48, 0], archetype === "flame-shrine" || archetype === "forge-shrine" ? [0, 0, 0] : [Math.PI / 2, 0, 0]);
        for (const x of [-0.24, 0.24]) mesh("altar-offering", () => new THREE.OctahedronGeometry(0.07), x < 0 ? m.gold : accent, [x, 0.42, 0.1]);
      }
      group.userData.glow = { color: (accent as THREE.MeshStandardMaterial).color?.getHex?.() ?? 0x8c6cff, intensity: 1.2, distance: 3.4 };
    } else if (asset.category === "gore") {
      if (archetype.includes("decal") || archetype === "ritual-decal") {
        if (archetype === "footprint-decal") {
          mesh("expansion-base", () => new THREE.CircleGeometry(0.085, 14), m.blood, [-0.16, 0.02, -0.25], [-Math.PI / 2, 0, -0.22], [0.62, 1.55, 1]);
          for (let step = 0; step < 5; step += 1) {
            const side = step % 2 ? 1 : -1;
            mesh(step === 0 ? "expansion-primary" : "blood-footprint", () => new THREE.CircleGeometry(0.08, 14), step % 3 ? m.blood : m.freshBlood, [side * 0.13, 0.021, -0.2 + step * 0.12], [-Math.PI / 2, 0, side * 0.24], [0.58, 1.5, 1]);
          }
          for (const toe of [-0.04, 0, 0.04]) mesh("expansion-detail", () => new THREE.CircleGeometry(0.018, 9), m.freshBlood, [-0.13 + toe, 0.022, 0.35], [-Math.PI / 2, 0, 0]);
        } else if (archetype === "handprint-decal") {
          mesh("expansion-base", () => new THREE.CircleGeometry(0.14, 16), m.blood, [0, 0.02, 0], [-Math.PI / 2, 0, 0], [0.85, 1.1, 1]);
          for (let finger = 0; finger < 5; finger += 1) {
            mesh(finger === 0 ? "expansion-primary" : "blood-finger", () => new THREE.CircleGeometry(0.045, 12), m.freshBlood, [-0.12 + finger * 0.06, 0.021, 0.16 + Math.abs(finger - 2) * -0.02], [-Math.PI / 2, 0, 0], [0.62, 1.7, 1]);
          }
          mesh("expansion-detail", () => new THREE.CircleGeometry(0.09, 14), m.freshBlood, [0, 0.022, -0.1], [-Math.PI / 2, 0, 0], [0.6, 1.8, 1]);
        } else {
          const wallDecal = archetype === "wall-decal";
          mesh("expansion-base", () => new THREE.CircleGeometry(0.4, 28), m.blood, wallDecal ? [0, 0.42, 0.22] : [0, 0.018, 0], wallDecal ? [0, Math.PI, 0] : [-Math.PI / 2, 0, variant * 0.2], [archetype === "drag-decal" ? 1.6 : 1, archetype === "spray-decal" ? 0.45 : 0.82, 1]);
          mesh("expansion-primary", () => new THREE.CircleGeometry(0.22, 20), m.freshBlood, wallDecal ? [-0.08, 0.44, 0.215] : [-0.08, 0.021, 0.03], wallDecal ? [0, Math.PI, 0] : [-Math.PI / 2, 0, 0], [1.3, 0.45, 1]);
          for (const offset of [-0.32, 0.3]) mesh("expansion-detail", () => new THREE.CircleGeometry(0.065, 12), offset < 0 ? m.blood : m.freshBlood, wallDecal ? [offset, 0.42 + offset * 0.4, 0.21] : [offset, 0.022, offset * 0.4], wallDecal ? [0, Math.PI, 0] : [-Math.PI / 2, 0, 0]);
          if (archetype === "ritual-decal") mesh("ritual-ring", () => new THREE.TorusGeometry(0.34, 0.025, 8, 28), m.violetGlow, [0, 0.03, 0], [Math.PI / 2, 0, 0]);
        }
      } else if (["body-part", "remains", "bone-display", "gore-pile"].includes(archetype)) {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.06, 18), m.blood, [0, 0.03, 0]);
        if (theme === "head" || theme === "skulls") {
          const skullPositions = theme === "skulls"
            ? [[-0.25, 0.15, 0], [0, 0.17, -0.02], [0.25, 0.15, 0]] as const
            : [[0, 0.16, 0]] as const;
          skullPositions.forEach((position, skullIndex) => {
            addSkull(`expansion-${skullIndex}`, [...position], skullIndex === 1 ? 1.08 : 1.0);
          });
          const primarySkull = group.getObjectByName("expansion-0-skull");
          if (primarySkull) primarySkull.name = "expansion-primary";
        } else if (theme === "arm") {
          segment("expansion-primary", [-0.3, 0.11, 0], [0.06, 0.14, 0.04], 0.065, m.freshBlood, 12);
          segment("severed-forearm", [0.06, 0.14, 0.04], [0.33, 0.1, -0.04], 0.05, m.bone, 11);
          mesh("severed-hand", () => new THREE.SphereGeometry(0.075, 12, 9), m.freshBlood, [0.37, 0.1, -0.05], [0, 0, 0], [1.2, 0.45, 0.8]);
          for (let finger = 0; finger < 4; finger += 1) segment("expansion-detail", [0.39, 0.1, -0.1 + finger * 0.035], [0.5, 0.09, -0.11 + finger * 0.04], 0.01, m.bone, 7);
        } else if (theme === "legs") {
          for (const side of [-1, 1]) {
            segment(side < 0 ? "expansion-primary" : "severed-leg", [-0.3, 0.12, side * 0.11], [0.08, 0.1, side * 0.08], 0.075, m.freshBlood, 12);
            segment("severed-shin", [0.08, 0.1, side * 0.08], [0.36, 0.08, side * 0.14], 0.055, m.bone, 11);
            box("expansion-detail", [0.18, 0.07, 0.11], m.darkWood, [0.44, 0.07, side * 0.14]);
          }
        } else if (theme === "ribs") {
          segment("expansion-primary", [-0.36, 0.09, 0], [0.36, 0.09, 0], 0.025, m.bone, 10);
          for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) mesh("expansion-detail", () => new THREE.TorusGeometry(0.13, 0.018, 8, 18, Math.PI), m.bone, [x, 0.11, 0], [Math.PI / 2, 0, Math.PI / 2]);
        } else if (theme === "organs") {
          for (let organ = 0; organ < 8; organ += 1) {
            const angle = organ * 1.7;
            mesh(organ === 0 ? "expansion-primary" : "organ", () => new THREE.SphereGeometry(0.09 + (organ % 3) * 0.025, 12, 9), organ % 2 ? m.freshBlood : m.blood, [Math.sin(angle) * 0.2, 0.11 + (organ % 3) * 0.035, Math.cos(angle) * 0.17], [0, angle, 0], [1.4, 0.8, 0.9]);
          }
          mesh("expansion-detail", () => new THREE.TorusKnotGeometry(0.12, 0.018, 40, 7, 2, 3), m.freshBlood, [0, 0.2, 0]);
        } else for (let part = 0; part < 6; part += 1) {
          const angle = part * 1.17;
          segment(part === 0 ? "expansion-primary" : "gore-bone", [Math.sin(angle) * 0.12, 0.08, Math.cos(angle) * 0.12], [Math.sin(angle) * 0.32, 0.1, Math.cos(angle) * 0.28], 0.035, theme === "organs" ? m.freshBlood : m.bone, 10);
        }
        mesh("expansion-detail", () => new THREE.SphereGeometry(0.09, 12, 9), theme === "organs" ? m.freshBlood : accent, [0.12, 0.15, -0.08]);
      } else if (["corpse", "displayed-corpse", "carcass"].includes(archetype)) {
        box("expansion-base", [0.58, 0.06, 0.34], m.blood, [0, 0.03, 0]);
        box("expansion-primary", [0.42, 0.15, archetype === "carcass" ? 0.46 : 0.3], theme === "frozen" ? m.cyanGlow : theme === "burned" ? m.black : m.redCloth, [0, 0.14, 0]);
        mesh("expansion-detail", () => new THREE.SphereGeometry(0.11, 14, 10), theme === "monster" ? m.green : m.bone, [-0.32, 0.13, 0]);
        for (const side of [-1, 1]) segment("corpse-limb", [0.05, 0.1, side * 0.14], [0.38, 0.07, side * 0.25], 0.045, theme === "cocoon" ? m.linen : m.bone, 10);
        if (["chains", "hanging", "impaled"].includes(theme)) segment("display-support", [-0.42, 0.08, 0], [0.42, 0.5, 0], 0.025, theme === "impaled" ? m.wood : m.metal, 10);
      } else {
        mesh("expansion-base", () => new THREE.TorusGeometry(0.28, 0.025, 8, 24), m.metal, [0, 0.22, 0]);
        for (const x of [-0.24, 0, 0.24]) segment(x === 0 ? "expansion-primary" : "hook-chain", [x, 0.15, 0], [x, 0.66, 0], 0.018, m.metal, 8);
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.08, 0.02, 7, 14, Math.PI), m.blood, [0, 0.08, 0], [0, 0, Math.PI]);
      }
    } else if (asset.category === "crystals") {
      mesh("expansion-base", () => new THREE.CylinderGeometry(0.32, 0.4, 0.11, 10), m.darkStone, [0, 0.055, 0]);
      if (["arch", "bridge", "throne", "cage", "tree"].includes(archetype)) {
        if (archetype === "arch") {
          for (const x of [-0.3, 0.3]) mesh("expansion-primary", () => new THREE.ConeGeometry(0.1, 0.72, 7), accent, [x, 0.36, 0]);
          mesh("expansion-detail", () => new THREE.TorusGeometry(0.3, 0.075, 8, 24, Math.PI), accent, [0, 0.68, 0]);
        } else if (archetype === "bridge") {
          for (let plank = -2; plank <= 2; plank += 1) box(plank === 0 ? "expansion-primary" : "crystal-bridge-slab", [0.82, 0.08, 0.16], plank % 2 ? m.cyanGlow : accent, [0, 0.1, plank * 0.17]);
          mesh("expansion-detail", () => new THREE.TorusGeometry(0.38, 0.025, 8, 24), m.violetGlow, [0, 0.18, 0], [Math.PI / 2, 0, 0], [1.3, 1, 0.8]);
        } else if (archetype === "throne") {
          box("expansion-primary", [0.48, 0.2, 0.44], accent, [0, 0.24, 0]);
          for (const x of [-0.25, 0, 0.25]) mesh("expansion-detail", () => new THREE.ConeGeometry(0.11, 0.78 - Math.abs(x) * 0.5, 7), x === 0 ? m.cyanGlow : accent, [x, 0.65, 0.18]);
        } else if (archetype === "tree") {
          segment("expansion-primary", [0, 0.1, 0], [0, 0.78, 0], 0.1, accent, 8);
          for (const angle of [0, 1.25, 2.5, 3.75, 5]) segment("expansion-detail", [0, 0.55, 0], [Math.sin(angle) * 0.38, 0.92, Math.cos(angle) * 0.38], 0.05, angle > 3 ? m.violetGlow : m.cyanGlow, 7);
        } else {
          for (let bar = 0; bar < 8; bar += 1) {
            const angle = (bar / 8) * Math.PI * 2;
            mesh(bar === 0 ? "expansion-primary" : "crystal-cage-bar", () => new THREE.ConeGeometry(0.055, 0.78, 7), accent, [Math.sin(angle) * 0.28, 0.42, Math.cos(angle) * 0.28]);
          }
          mesh("expansion-detail", () => new THREE.TorusGeometry(0.29, 0.04, 8, 24), m.metal, [0, 0.76, 0], [Math.PI / 2, 0, 0]);
        }
      } else if (archetype === "egg") {
        mesh("expansion-primary", () => new THREE.SphereGeometry(0.25, 18, 14), accent, [0, 0.4, 0], [0, variant * 0.17, 0], [0.78, 1.35, 0.78]);
        for (const angle of [0, 1.25, 2.5, 3.75, 5]) mesh("expansion-detail", () => new THREE.ConeGeometry(0.045, 0.16, 6), m.cyanGlow, [Math.sin(angle) * 0.19, 0.38 + Math.cos(angle) * 0.11, Math.cos(angle) * 0.16], [Math.PI / 2, angle, 0]);
      } else if (archetype === "stalactites") {
        for (let shard = 0; shard < 8; shard += 1) {
          const angle = shard * 1.7;
          const length = 0.28 + (shard % 4) * 0.1;
          mesh(shard === 0 ? "expansion-primary" : "crystal-stalactite", () => new THREE.ConeGeometry(0.065 + (shard % 3) * 0.02, length, 7), shard % 2 ? accent : m.cyanGlow, [Math.sin(angle) * 0.3, 0.75 - length / 2, Math.cos(angle) * 0.25], [0, angle, Math.PI]);
        }
        mesh("expansion-detail", () => new THREE.CylinderGeometry(0.32, 0.38, 0.08, 10), m.darkStone, [0, 0.79, 0]);
      } else if (["vein", "debris"].includes(archetype)) {
        for (let shard = 0; shard < 9; shard += 1) {
          const angle = shard * 1.7;
          mesh(shard === 0 ? "expansion-primary" : "crystal-fragment", () => new THREE.ConeGeometry(0.06 + (shard % 3) * 0.025, 0.22 + (shard % 4) * 0.09, 7), shard % 2 ? accent : m.cyanGlow, [Math.sin(angle) * 0.31, 0.14 + (shard % 4) * 0.045, Math.cos(angle) * 0.27], [shard * 0.05, angle, 0]);
        }
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.3, 0.025, 8, 24), m.violetGlow, [0, 0.1, 0], [Math.PI / 2, 0, 0]);
      } else {
        const shardCount = archetype === "floating" ? 6 : 8;
        for (let shard = 0; shard < shardCount; shard += 1) {
          const angle = (shard / shardCount) * Math.PI * 2;
          const height = 0.34 + (shard % 4) * 0.12;
          const crystal = mesh(shard === 0 ? "expansion-primary" : "crystal-shard", () => archetype === "nodule-cluster" ? new THREE.OctahedronGeometry(0.12) : new THREE.ConeGeometry(0.085, height, 7), shard % 2 ? accent : m.cyanGlow, [Math.sin(angle) * 0.24, archetype === "floating" ? 0.48 + (shard % 3) * 0.12 : height / 2 + 0.08, Math.cos(angle) * 0.24], [0.12, angle, 0]);
          if (archetype === "floating") context.animations.push({ object: crystal, kind: "crystal", phase: index + shard, baseY: crystal.position.y });
        }
        mesh("expansion-detail", () => new THREE.OctahedronGeometry(0.11), m.violetGlow, [0, archetype === "floating" ? 0.72 : 0.22, 0]);
      }
      group.userData.glow = { color: (accent as THREE.MeshStandardMaterial).color?.getHex?.() ?? 0x55e8e2, intensity: 1.6, distance: 4.2 };
    } else if (asset.category === "decoration") {
      if (["wall-hanging", "wall-display", "trophy", "wall-art", "wall-board", "wall-fixture"].includes(archetype)) {
        box("expansion-base", [0.72, 0.62, 0.08], archetype === "wall-hanging" ? m.redCloth : m.darkWood, [0, 0.46, 0.2]);
        if (theme === "shield") {
          mesh("expansion-primary", () => new THREE.CylinderGeometry(0.2, 0.2, 0.055, 16), m.metal, [0, 0.48, 0.12], [Math.PI / 2, 0, 0]);
          mesh("expansion-detail", () => new THREE.SphereGeometry(0.07, 10, 8), m.gold, [0, 0.48, 0.08]);
        } else if (theme === "weapons") {
          for (const rotation of [-0.62, 0.62]) {
            segment("expansion-primary", [-Math.sin(rotation) * 0.24, 0.25, 0.1], [Math.sin(rotation) * 0.24, 0.73, 0.1], 0.022, m.silver, 9);
            box("expansion-detail", [0.18, 0.035, 0.045], m.gold, [Math.sin(rotation) * 0.13, 0.62, 0.08], [0, 0, rotation]);
          }
        } else if (theme === "monster") {
          mesh("expansion-primary", () => new THREE.SphereGeometry(0.19, 14, 10), m.green, [0, 0.5, 0.1], [0, 0, 0], [1.1, 0.9, 0.8]);
          for (const x of [-0.14, 0.14]) {
            mesh("expansion-detail", () => new THREE.ConeGeometry(0.045, 0.2, 7), m.bone, [x, 0.68, 0.1], [0, 0, x * 2]);
            mesh("monster-eye", () => new THREE.SphereGeometry(0.035, 9, 7), m.rubyGlow, [x * 0.5, 0.53, 0.02]);
          }
        } else if (theme === "portrait") {
          box("expansion-primary", [0.42, 0.48, 0.035], m.blueCloth, [0, 0.48, 0.12]);
          mesh("portrait-face", () => new THREE.SphereGeometry(0.1, 12, 9), m.bone, [0, 0.53, 0.08], [0, 0, 0], [0.8, 1.1, 0.42]);
          for (const x of [-0.23, 0.23]) box("expansion-detail", [0.045, 0.54, 0.06], m.gold, [x, 0.48, 0.09]);
        } else if (theme === "map" || theme === "notices") {
          box("expansion-primary", [0.54, 0.42, 0.025], m.paper, [0, 0.48, 0.12]);
          for (let mark = 0; mark < 5; mark += 1) box("expansion-detail", [0.1 + (mark % 2) * 0.08, 0.018, 0.02], mark % 2 ? m.redCloth : m.bronze, [-0.16 + (mark % 3) * 0.16, 0.36 + Math.floor(mark / 3) * 0.18, 0.08], [0, 0, mark * 0.25]);
        } else if (theme === "prison") {
          for (const x of [-0.2, 0.2]) {
            mesh("expansion-primary", () => new THREE.TorusGeometry(0.09, 0.022, 8, 16), m.metal, [x, 0.5, 0.1]);
            segment("expansion-detail", [x, 0.41, 0.1], [x, 0.25, 0.1], 0.018, m.rust, 8);
          }
        } else {
          box("expansion-primary", [0.56, 0.48, 0.035], m.redCloth, [0, 0.46, 0.12]);
          for (const x of [-0.23, 0.23]) box("expansion-detail", [0.05, 0.5, 0.1], m.bronze, [x, 0.46, 0.14]);
        }
      } else if (archetype === "hanging") {
        mesh("expansion-base", () => new THREE.TorusGeometry(0.28, 0.035, 8, 20), m.metal, [0, 0.82, 0], [Math.PI / 2, 0, 0]);
        for (const x of [-0.25, -0.08, 0.08, 0.25]) {
          segment(x === -0.25 ? "expansion-primary" : "hanging-chain", [x, 0.12, 0], [x, 0.82, 0], 0.018, m.metal, 8);
          for (let link = 0; link < 5; link += 1) mesh("expansion-detail", () => new THREE.TorusGeometry(0.035, 0.01, 6, 12), m.rust, [x, 0.2 + link * 0.13, 0], [0, link % 2 ? Math.PI / 2 : 0, 0]);
        }
      } else if (archetype === "cage") {
        mesh("expansion-base", () => new THREE.TorusGeometry(0.31, 0.035, 8, 22), m.metal, [0, 0.08, 0], [Math.PI / 2, 0, 0]);
        for (let bar = 0; bar < 8; bar += 1) {
          const angle = (bar / 8) * Math.PI * 2;
          segment(bar === 0 ? "expansion-primary" : "cage-bar", [Math.sin(angle) * 0.28, 0.08, Math.cos(angle) * 0.28], [Math.sin(angle) * 0.23, 0.82, Math.cos(angle) * 0.23], 0.025, m.metal, 8);
        }
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.24, 0.035, 8, 22), m.rust, [0, 0.82, 0], [Math.PI / 2, 0, 0]);
      } else if (["tree", "organic-arch", "web"].includes(archetype)) {
        if (archetype === "web") {
          mesh("expansion-base", () => new THREE.TorusGeometry(0.36, 0.012, 8, 28), m.linen, [0, 0.4, 0]);
          for (const angle of [0, Math.PI / 4, Math.PI / 2, Math.PI * 3 / 4]) box("expansion-primary", [0.018, 0.72, 0.018], m.linen, [0, 0.4, 0], [0, 0, angle]);
          mesh("expansion-detail", () => new THREE.SphereGeometry(0.075, 10, 8), m.black, [0.18, 0.32, -0.02]);
        } else {
          for (const x of archetype === "organic-arch" ? [-0.28, 0.28] : [0]) segment("expansion-base", [x, 0.04, 0], [x * 0.65, 0.78, 0], 0.09, m.darkWood, 9);
          for (const angle of [0, 1.4, 2.8, 4.2]) segment("expansion-primary", [0, 0.5, 0], [Math.sin(angle) * 0.38, 0.9, Math.cos(angle) * 0.28], 0.045, m.wood, 8);
          for (const angle of [0.4, 2.4, 4.4]) mesh("expansion-detail", () => new THREE.SphereGeometry(0.09, 10, 8), m.green, [Math.sin(angle) * 0.32, 0.72, Math.cos(angle) * 0.22]);
        }
      } else {
        mesh("expansion-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.09, 16), m.darkStone, [0, 0.045, 0]);
        if (archetype === "coil") {
          mesh("expansion-primary", () => new THREE.TorusKnotGeometry(0.18, 0.025, 72, 10, 2, 3), m.leather, [0, 0.16, 0], [Math.PI / 2, 0, 0], [1, 1, 0.28]);
          mesh("expansion-detail", () => new THREE.TorusGeometry(0.24, 0.02, 8, 24), m.bronze, [0, 0.12, 0], [Math.PI / 2, 0, 0]);
          return;
        }
        const count = 5 + variant;
        for (let item = 0; item < count; item += 1) {
          const angle = item * 1.9;
          const geometryFactory = archetype === "container-cluster" || archetype === "cauldron"
            ? () => new THREE.CylinderGeometry(0.1, 0.14, 0.28, 12)
            : archetype === "paper-cluster"
              ? () => new THREE.BoxGeometry(0.2, 0.025, 0.14)
              : archetype === "tool-cluster"
                ? () => new THREE.CylinderGeometry(0.025, 0.035, 0.36, 8)
                : archetype === "wax-cluster"
                  ? () => new THREE.CylinderGeometry(0.045, 0.06, 0.18 + (item % 3) * 0.08, 10)
              : () => new THREE.DodecahedronGeometry(0.1, 0);
          const material = archetype === "paper-cluster" ? (item % 2 ? m.paper : m.leather) : archetype === "tool-cluster" ? (item % 2 ? m.metal : m.wood) : archetype === "wax-cluster" ? m.linen : item % 2 ? accent : secondary;
          mesh(item === 0 ? "expansion-primary" : "decoration-piece", geometryFactory, material, [Math.sin(angle) * 0.24, 0.11 + (item % 3) * 0.06, Math.cos(angle) * 0.22], [item * 0.2, angle, archetype === "tool-cluster" ? Math.PI / 2 : 0]);
          if (archetype === "wax-cluster") mesh("wax-flame", () => new THREE.ConeGeometry(0.025, 0.08, 8), m.emberGlow, [Math.sin(angle) * 0.24, 0.25 + (item % 3) * 0.1, Math.cos(angle) * 0.22]);
        }
        mesh("expansion-detail", () => new THREE.OctahedronGeometry(0.075), m.gold, [0.05, 0.28, -0.04]);
      }
    } else if (asset.category === "traps") {
      switch (modelId) {
        case "concealed-pitfall-cover":
          box("expansion-base", [0.88, 0.06, 0.88], m.darkStone, [0, 0.03, 0]);
          for (const x of [-0.3, -0.1, 0.1, 0.3]) box("pitfall-cover", [0.18, 0.045, 0.74], m.wood, [x, 0.08, 0]);
          for (const rotation of [-0.55, 0.42]) box("cover-seam", [0.025, 0.018, 0.58], m.black, [0, 0.11, 0], [0, rotation, 0]);
          break;
        case "open-pit":
          mesh("pit-rim", () => new THREE.TorusGeometry(0.39, 0.08, 8, 28), m.stone, [0, 0.09, 0], [Math.PI / 2, 0, 0]);
          mesh("pit-void", () => new THREE.CircleGeometry(0.32, 28), m.black, [0, 0.055, 0], [-Math.PI / 2, 0, 0]);
          for (let stone = 0; stone < 6; stone += 1) {
            const angle = (stone / 6) * Math.PI * 2;
            box("pit-rim-stone", [0.2, 0.09, 0.13], stone % 2 ? m.darkStone : m.paleStone, [Math.sin(angle) * 0.36, 0.1, Math.cos(angle) * 0.36], [0, angle, 0]);
          }
          break;
        case "collapsing-floor-section":
          box("expansion-base", [0.9, 0.045, 0.9], m.darkStone, [0, 0.025, 0]);
          for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]] as const) box("collapsing-panel", [0.4, 0.055, 0.4], m.stone, [x, 0.08, z], [0, x * z, 0]);
          for (const x of [-0.25, 0.25]) mesh("collapse-hinge", () => new THREE.CylinderGeometry(0.025, 0.025, 0.32, 8), m.rust, [x, 0.13, 0.39], [0, 0, Math.PI / 2]);
          for (const rotation of [-0.7, 0.5]) box("collapse-crack", [0.025, 0.025, 0.62], m.black, [0, 0.12, 0], [0, rotation, 0]);
          break;
        case "falling-stone-block":
          box("expansion-base", [0.5, 0.12, 0.38], m.metal, [0, 1.02, 0]);
          box("falling-block", [0.64, 0.58, 0.62], m.darkStone, [0, 0.52, 0]);
          for (const x of [-0.18, 0.18]) segment("suspension-chain", [x, 0.8, 0], [x, 1.02, 0], 0.02, m.metal, 8);
          for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]] as const) box("falling-block-corner", [0.1, 0.64, 0.1], m.stone, [x, 0.52, z]);
          break;
        case "rolling-boulder":
          for (const x of [-0.34, 0.34]) box("boulder-track", [0.12, 0.12, 0.92], m.darkStone, [x, 0.07, 0]);
          mesh("rolling-boulder", () => new THREE.DodecahedronGeometry(0.38, 1), m.stone, [0, 0.43, 0]);
          box("boulder-chock", [0.38, 0.16, 0.16], m.wood, [0, 0.12, 0.38], [0.2, 0, 0]);
          break;
        case "swinging-log":
          box("expansion-base", [0.9, 0.1, 0.16], m.metal, [0, 0.98, 0]);
          mesh("swinging-log", () => new THREE.CylinderGeometry(0.17, 0.2, 0.82, 14), m.wood, [0, 0.46, 0], [0, 0, Math.PI / 2]);
          for (const x of [-0.31, 0.31]) segment("log-chain", [x, 0.5, 0], [x, 0.98, 0], 0.02, m.metal, 8);
          for (const x of [-0.2, 0.2]) mesh("log-iron-band", () => new THREE.TorusGeometry(0.19, 0.025, 8, 18), m.rust, [x, 0.46, 0], [0, Math.PI / 2, 0]);
          break;
        case "pendulum-axe":
          mesh("expansion-base", () => new THREE.CylinderGeometry(0.14, 0.18, 0.18, 12), m.metal, [0, 1.02, 0], [0, 0, Math.PI / 2]);
          segment("pendulum-shaft", [0, 0.98, 0], [0, 0.36, 0], 0.035, m.darkWood, 9);
          mesh("pendulum-blade", () => new THREE.ConeGeometry(0.26, 0.58, 4), m.silver, [0, 0.28, 0], [Math.PI / 2, 0, 0]);
          box("axe-collar", [0.28, 0.08, 0.1], m.bronze, [0, 0.42, 0]);
          break;
        case "wall-mounted-dart-launcher":
          box("expansion-base", [0.76, 0.72, 0.1], m.darkStone, [0, 0.46, 0.31]);
          box("dart-launcher-housing", [0.62, 0.52, 0.3], m.metal, [0, 0.46, 0.14]);
          for (const x of [-0.18, 0, 0.18]) {
            mesh("dart-launcher-barrel", () => new THREE.CylinderGeometry(0.055, 0.065, 0.42, 12), m.black, [x, 0.47, -0.12], [Math.PI / 2, 0, 0]);
            mesh("dart-launcher-muzzle", () => new THREE.TorusGeometry(0.067, 0.018, 8, 16), m.bronze, [x, 0.47, -0.34]);
            segment("dart-projectile", [x, 0.47, -0.25], [x, 0.47, -0.62], 0.012, m.silver, 7);
            mesh("dart-tip", () => new THREE.ConeGeometry(0.025, 0.1, 6), m.silver, [x, 0.47, -0.66], [Math.PI / 2, 0, 0]);
          }
          for (const [x, y] of [[-0.31, 0.2], [0.31, 0.2], [-0.31, 0.72], [0.31, 0.72]] as const) mesh("launcher-mounting-bolt", () => new THREE.CylinderGeometry(0.025, 0.025, 0.04, 10), m.bronze, [x, y, 0.24], [Math.PI / 2, 0, 0]);
          break;
        case "crossbow-turret":
          mesh("expansion-base", () => new THREE.CylinderGeometry(0.32, 0.38, 0.14, 14), m.darkStone, [0, 0.07, 0]);
          segment("turret-pedestal", [0, 0.1, 0], [0, 0.38, 0], 0.08, m.metal, 10);
          box("turret-stock", [0.14, 0.16, 0.72], m.wood, [0, 0.46, -0.08]);
          mesh("crossbow-bow", () => new THREE.TorusGeometry(0.34, 0.025, 8, 24, Math.PI), m.metal, [0, 0.47, -0.38], [0, 0, Math.PI / 2]);
          segment("crossbow-string", [-0.34, 0.47, -0.38], [0, 0.47, -0.04], 0.008, m.linen, 6);
          segment("crossbow-string", [0.34, 0.47, -0.38], [0, 0.47, -0.04], 0.008, m.linen, 6);
          segment("crossbow-bolt", [0, 0.51, 0.02], [0, 0.51, -0.52], 0.012, m.silver, 7);
          break;
        case "poison-needle-lock":
          box("poison-lock-plate", [0.46, 0.54, 0.08], m.metal, [0, 0.42, 0.28]);
          mesh("poison-lock-keyhole", () => new THREE.TorusGeometry(0.065, 0.018, 8, 16), m.black, [0, 0.42, 0.23]);
          for (const x of [-0.16, 0.16]) {
            mesh("poison-lock-needle", () => new THREE.ConeGeometry(0.018, 0.32, 7), m.acid, [x, 0.42, 0.02], [Math.PI / 2, 0, 0]);
            mesh("needle-spring", () => new THREE.TorusGeometry(0.035, 0.009, 6, 14), m.rust, [x, 0.42, 0.17]);
          }
          break;
        case "tripwire":
          for (const x of [-0.42, 0.42]) segment("tripwire-post", [x, 0.02, 0], [x, 0.34, 0], 0.035, m.metal, 8);
          segment("tripwire-line", [-0.42, 0.15, 0], [0.42, 0.15, 0], 0.009, m.silver, 6);
          for (const x of [-0.42, 0.42]) mesh("tripwire-anchor", () => new THREE.TorusGeometry(0.055, 0.012, 6, 12), m.rust, [x, 0.15, 0]);
          break;
        case "rope-snare":
          mesh("snare-loop", () => new THREE.TorusGeometry(0.34, 0.025, 8, 28), m.leather, [0, 0.1, 0], [Math.PI / 2, 0, 0]);
          segment("snare-trigger", [0.28, 0.06, 0.18], [0.4, 0.34, 0.28], 0.025, m.wood, 8);
          segment("snare-rope-tail", [0.27, 0.1, 0.16], [0.4, 0.34, 0.28], 0.018, m.leather, 7);
          box("snare-pressure-stick", [0.48, 0.04, 0.06], m.darkWood, [0, 0.09, 0]);
          break;
        case "bear-trap":
          mesh("expansion-base", () => new THREE.TorusGeometry(0.3, 0.035, 8, 28), m.rust, [0, 0.08, 0], [Math.PI / 2, 0, 0]);
          for (const rotation of [-0.58, 0.58]) mesh("bear-trap-jaw", () => new THREE.TorusGeometry(0.28, 0.035, 8, 20, Math.PI), m.metal, [0, 0.17, 0], [Math.PI / 2, rotation, 0]);
          for (let tooth = 0; tooth < 12; tooth += 1) {
            const angle = (tooth / 12) * Math.PI * 2;
            mesh("bear-trap-tooth", () => new THREE.ConeGeometry(0.025, 0.14, 5), m.silver, [Math.sin(angle) * 0.27, 0.22, Math.cos(angle) * 0.27], [0, 0, angle]);
          }
          mesh("bear-trap-trigger", () => new THREE.CylinderGeometry(0.1, 0.1, 0.035, 14), m.bronze, [0, 0.1, 0]);
          break;
        case "falling-net":
          box("expansion-base", [0.78, 0.07, 0.08], m.wood, [0, 0.92, 0]);
          for (const offset of [-0.3, -0.15, 0, 0.15, 0.3]) {
            segment("falling-net-rope", [offset, 0.88, 0], [offset, 0.14, 0], 0.009, m.linen, 6);
            segment("falling-net-crossrope", [-0.36, 0.2 + (offset + 0.3), 0], [0.36, 0.2 + (offset + 0.3), 0], 0.009, m.linen, 6);
          }
          for (const x of [-0.36, 0.36]) mesh("net-weight", () => new THREE.SphereGeometry(0.055, 10, 8), m.metal, [x, 0.12, 0]);
          break;
        case "crushing-walls":
          box("expansion-base", [0.94, 0.06, 0.8], m.darkStone, [0, 0.03, 0]);
          for (const x of [-0.38, 0.38]) {
            box("crushing-wall", [0.2, 0.78, 0.76], m.stone, [x, 0.42, 0]);
            for (const y of [0.24, 0.48, 0.72]) for (const z of [-0.22, 0.22]) mesh("wall-spike", () => new THREE.ConeGeometry(0.045, 0.24, 7), m.metal, [x * 0.67, y, z], [0, 0, x < 0 ? -Math.PI / 2 : Math.PI / 2]);
          }
          break;
        case "crushing-ceiling":
          for (const x of [-0.32, 0.32]) segment("ceiling-guide", [x, 0.05, 0], [x, 0.98, 0], 0.025, m.metal, 8);
          box("crushing-ceiling-slab", [0.82, 0.16, 0.78], m.darkStone, [0, 0.82, 0]);
          for (const x of [-0.25, 0, 0.25]) for (const z of [-0.22, 0.22]) mesh("ceiling-spike", () => new THREE.ConeGeometry(0.045, 0.3, 7), m.metal, [x, 0.62, z], [Math.PI, 0, 0]);
          break;
        case "flame-jet":
          mesh("expansion-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.1, 16), m.darkStone, [0, 0.05, 0]);
          mesh("flame-nozzle", () => new THREE.CylinderGeometry(0.12, 0.2, 0.2, 14), m.rust, [0, 0.18, 0]);
          for (const x of [-0.1, 0, 0.1]) mesh("flame-plume", () => new THREE.ConeGeometry(0.09, 0.58 - Math.abs(x), 9), m.emberGlow, [x, 0.52, 0]);
          group.userData.glow = { color: 0xff642e, intensity: 1.5, distance: 3.4 };
          break;
        case "frost-jet":
          mesh("expansion-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.1, 16), m.darkStone, [0, 0.05, 0]);
          mesh("frost-nozzle", () => new THREE.CylinderGeometry(0.12, 0.2, 0.2, 14), m.metal, [0, 0.18, 0]);
          for (const x of [-0.15, -0.05, 0.05, 0.15]) mesh("frost-shard", () => new THREE.ConeGeometry(0.045, 0.56 - Math.abs(x), 6), m.cyanGlow, [x, 0.49 + Math.abs(x), 0], [0, 0, x]);
          group.userData.glow = { color: 0x76e8ff, intensity: 1.4, distance: 3.2 };
          break;
        case "lightning-plate":
          box("expansion-base", [0.82, 0.06, 0.82], m.metal, [0, 0.03, 0]);
          for (const radius of [0.14, 0.27, 0.36]) mesh("lightning-plate-coil", () => new THREE.TorusGeometry(radius, 0.022, 8, 24), radius === 0.27 ? m.cyanGlow : m.bronze, [0, 0.1, 0], [Math.PI / 2, 0, 0]);
          for (const x of [-0.2, 0, 0.2]) segment("lightning-arc", [x - 0.08, 0.13, -0.23], [x + 0.08, 0.21, 0.23], 0.012, m.cyanGlow, 6);
          group.userData.glow = { color: 0x64efff, intensity: 1.5, distance: 3.5 };
          break;
        case "poison-gas-grate":
          box("expansion-base", [0.82, 0.06, 0.82], m.darkStone, [0, 0.03, 0]);
          for (const x of [-0.3, -0.15, 0, 0.15, 0.3]) box("poison-grate-slat", [0.08, 0.05, 0.7], m.metal, [x, 0.09, 0]);
          for (const [x, y, z] of [[-0.16, 0.25, 0], [0.12, 0.35, 0.08], [0, 0.48, -0.08]] as const) mesh("poison-gas-cloud", () => new THREE.SphereGeometry(0.11, 10, 8), m.acid, [x, y, z]);
          group.userData.glow = { color: 0x7df264, intensity: 1.1, distance: 2.8 };
          break;
        case "sleep-gas-vent":
          mesh("expansion-base", () => new THREE.CylinderGeometry(0.34, 0.38, 0.08, 20), m.metal, [0, 0.04, 0]);
          for (let vent = 0; vent < 7; vent += 1) {
            const angle = (vent / 7) * Math.PI * 2;
            mesh("sleep-vent-hole", () => new THREE.CylinderGeometry(0.035, 0.035, 0.05, 10), m.black, [Math.sin(angle) * 0.22, 0.1, Math.cos(angle) * 0.22]);
          }
          for (const [x, y] of [[-0.12, 0.25], [0.1, 0.36], [0, 0.48]] as const) mesh("sleep-gas-cloud", () => new THREE.SphereGeometry(0.1, 10, 8), m.violetGlow, [x, y, 0]);
          group.userData.glow = { color: 0xa778ff, intensity: 1.1, distance: 2.8 };
          break;
        case "teleportation-trap":
          mesh("expansion-base", () => new THREE.CircleGeometry(0.4, 32), m.darkStone, [0, 0.06, 0], [-Math.PI / 2, 0, 0]);
          for (const radius of [0.13, 0.25, 0.36]) mesh("teleportation-ring", () => new THREE.TorusGeometry(radius, 0.024, 8, 28), radius === 0.25 ? m.cyanGlow : m.violetGlow, [0, 0.1 + radius * 0.08, 0], [Math.PI / 2, 0, 0]);
          for (const rotation of [0, Math.PI / 3, Math.PI * 2 / 3]) box("teleportation-glyph", [0.035, 0.02, 0.62], rotation === 0 ? m.cyanGlow : m.violetGlow, [0, 0.11, 0], [0, rotation, 0]);
          group.userData.glow = { color: 0x8c6cff, intensity: 1.5, distance: 3.5 };
          break;
        case "polymorph-rune":
          mesh("expansion-base", () => new THREE.CircleGeometry(0.4, 32), m.darkStone, [0, 0.06, 0], [-Math.PI / 2, 0, 0]);
          mesh("polymorph-paw-pad", () => new THREE.SphereGeometry(0.13, 14, 10), m.violetGlow, [0, 0.12, -0.05], [0, 0, 0], [1.35, 0.18, 1]);
          for (const [x, z] of [[-0.17, 0.15], [-0.06, 0.23], [0.06, 0.23], [0.17, 0.15]] as const) mesh("polymorph-paw-toe", () => new THREE.SphereGeometry(0.055, 10, 8), m.cyanGlow, [x, 0.12, z], [0, 0, 0], [1, 0.2, 1]);
          break;
        case "alarm-bell-tripwire":
          for (const x of [-0.42, 0.42]) segment("alarm-post", [x, 0.02, 0], [x, 0.42, 0], 0.035, m.wood, 8);
          segment("alarm-tripwire", [-0.42, 0.14, 0], [0.42, 0.14, 0], 0.009, m.silver, 6);
          segment("bell-pull-cord", [0.42, 0.14, 0], [0.28, 0.52, 0], 0.012, m.leather, 7);
          mesh("alarm-bell", () => new THREE.ConeGeometry(0.13, 0.22, 14), m.gold, [0.28, 0.58, 0], [Math.PI, 0, 0]);
          mesh("bell-clapper", () => new THREE.SphereGeometry(0.035, 9, 7), m.bronze, [0.28, 0.46, 0]);
          break;
        case "mimic-floor-tile":
          box("expansion-base", [0.84, 0.08, 0.84], m.darkStone, [0, 0.04, 0]);
          box("mimic-floor-mouth", [0.7, 0.05, 0.22], m.black, [0, 0.12, -0.14]);
          box("mimic-floor-lid", [0.72, 0.08, 0.36], m.stone, [0, 0.24, 0.18], [-0.38, 0, 0]);
          for (const x of [-0.28, -0.14, 0, 0.14, 0.28]) mesh("mimic-floor-tooth", () => new THREE.ConeGeometry(0.035, 0.16, 5), m.bone, [x, 0.19, -0.19], [Math.PI, 0, 0]);
          for (const x of [-0.2, 0.2]) mesh("mimic-floor-eye", () => new THREE.SphereGeometry(0.055, 10, 8), m.rubyGlow, [x, 0.3, 0.06]);
          break;
      }
    } else if (asset.category === "pillars") {
      const square = archetype === "pier" || archetype === "support" || archetype === "braced" || archetype === "structural";
      if (square) box("expansion-base", [0.5, 0.14, 0.5], secondary, [0, 0.07, 0]);
      else mesh("expansion-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.14, 12), secondary, [0, 0.07, 0]);
      if (archetype === "floating") {
        for (let segmentIndex = 0; segmentIndex < 5; segmentIndex += 1) {
          const segmentMesh = mesh(segmentIndex === 0 ? "expansion-primary" : "floating-pillar-segment", () => new THREE.CylinderGeometry(0.18 - segmentIndex * 0.012, 0.21 - segmentIndex * 0.012, 0.15, 10), accent, [0, 0.26 + segmentIndex * 0.2, 0]);
          context.animations.push({ object: segmentMesh, kind: "crystal", phase: index + segmentIndex, baseY: segmentMesh.position.y });
        }
      } else if (archetype === "elemental" && theme === "water") {
        mesh("expansion-primary", () => new THREE.CylinderGeometry(0.19, 0.22, 0.86, 18), m.water, [0, 0.54, 0]);
      } else {
        const shaftMaterial = ["wood", "root", "vine", "mushroom"].includes(theme) ? m.wood : accent;
        if (square) box("expansion-primary", [0.3, 0.82, 0.3], shaftMaterial, [0, 0.5, 0]);
        else mesh("expansion-primary", () => new THREE.CylinderGeometry(0.18, 0.22, 0.86, archetype === "fluted" ? 18 : 10), shaftMaterial, [0, 0.54, 0], [0, archetype === "twisted" ? 0.35 : 0, 0]);
      }
      if (["coiled", "wrapped", "organic", "gearwork"].includes(archetype)) {
        for (let ornament = 0; ornament < 5; ornament += 1) mesh("expansion-detail", () => new THREE.TorusGeometry(0.22 + ornament * 0.006, 0.025, 8, 18), archetype === "organic" ? m.green : m.bronze, [0, 0.28 + ornament * 0.15, 0], [Math.PI / 2, ornament * 0.25, 0]);
        if (archetype === "coiled") {
          mesh("coiled-creature-head", () => new THREE.SphereGeometry(0.1, 12, 9), theme === "dragon" ? m.rubyGlow : m.green, [0.2, 0.95, 0], [0, 0, 0], [1.3, 0.75, 0.8]);
          for (const side of [-1, 1]) mesh("coiled-creature-horn", () => new THREE.ConeGeometry(0.028, theme === "dragon" ? 0.2 : 0.11, 7), m.bone, [0.18, 1.04, side * 0.07], [0, 0, side * 0.3]);
        } else if (archetype === "gearwork") {
          for (const y of [0.34, 0.62, 0.88]) mesh("column-gear", () => new THREE.TorusGeometry(0.27, 0.055, 6, 16), y === 0.62 ? m.gold : m.bronze, [0, y, 0], [Math.PI / 2, y * 2, 0]);
        } else if (theme === "mushroom") {
          mesh("mushroom-cap", () => new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.redCloth, [0, 1.0, 0], [0, 0, 0], [1.2, 0.45, 1.2]);
        } else if (theme === "flesh") {
          for (const y of [0.34, 0.58, 0.82]) {
            mesh("flesh-eye", () => new THREE.SphereGeometry(0.075, 12, 9), m.bone, [0, y, -0.2]);
            mesh("flesh-pupil", () => new THREE.SphereGeometry(0.028, 9, 7), y === 0.58 ? m.violetGlow : m.black, [0, y, -0.265]);
          }
        }
      } else if (["topped", "bearing"].includes(archetype)) {
        mesh("expansion-detail", () => theme === "torch" ? new THREE.ConeGeometry(0.12, 0.34, 9) : new THREE.DodecahedronGeometry(0.22, 0), theme === "torch" ? m.emberGlow : accent, [0, 1.08, 0]);
      } else if (archetype === "cage") {
        for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) segment("expansion-detail", [Math.sin(angle) * 0.23, 0.12, Math.cos(angle) * 0.23], [Math.sin(angle) * 0.23, 1.0, Math.cos(angle) * 0.23], 0.022, m.metal, 8);
      } else {
        mesh("expansion-detail", () => new THREE.CylinderGeometry(0.31, 0.24, 0.16, 12), secondary, [0, 1.03, 0]);
        if (["obelisk", "blade"].includes(archetype)) mesh("pillar-tip", () => new THREE.ConeGeometry(0.2, 0.38, archetype === "blade" ? 4 : 8), accent, [0, 1.28, 0]);
        if (archetype === "braced") for (const rotation of [-0.58, 0.58]) box("timber-brace", [0.07, 0.68, 0.09], m.darkWood, [0, 0.48, 0], [0, 0, rotation]);
        if (archetype === "twisted") for (let band = 0; band < 7; band += 1) mesh("twisted-marble-band", () => new THREE.TorusGeometry(0.21, 0.025, 8, 18), m.gold, [0, 0.23 + band * 0.12, 0], [Math.PI / 2, band * 0.5, 0]);
        if (theme === "mosaic") for (let tile = 0; tile < 10; tile += 1) {
          const angle = (tile / 10) * Math.PI * 2;
          box("mosaic-inlay", [0.08, 0.09, 0.025], tile % 3 === 0 ? m.rubyGlow : tile % 3 === 1 ? m.cyanGlow : m.gold, [Math.sin(angle) * 0.19, 0.23 + (tile % 5) * 0.16, Math.cos(angle) * 0.19], [0, angle, 0]);
        }
      }
    } else {
      const lightAsset = asset;
      mesh("expansion-base", () => ["chandelier", "floating", "candle-row"].includes(archetype) ? new THREE.TorusGeometry(0.3, 0.035, 9, 24) : new THREE.CylinderGeometry(0.25, 0.32, 0.14, 14), secondary, [0, archetype === "chandelier" ? 0.66 : 0.07, 0], archetype === "chandelier" ? [Math.PI / 2, 0, 0] : [0, 0, 0]);
      if (archetype === "chandelier") {
        segment("expansion-primary", [0, 0.7, 0], [0, 1.05, 0], 0.025, theme === "bone" ? m.bone : m.metal, 9);
        for (let flame = 0; flame < 6; flame += 1) {
          const angle = (flame / 6) * Math.PI * 2;
          mesh("expansion-detail", () => new THREE.ConeGeometry(0.045, 0.16, 8), accent, [Math.sin(angle) * 0.3, 0.82, Math.cos(angle) * 0.3]);
          if (theme === "bone") segment("chandelier-bone", [Math.sin(angle) * 0.12, 0.72, Math.cos(angle) * 0.12], [Math.sin(angle) * 0.31, 0.82, Math.cos(angle) * 0.31], 0.018, m.bone, 8);
          if (theme === "crystal") mesh("chandelier-crystal", () => new THREE.OctahedronGeometry(0.07), flame % 2 ? m.amethystGlow : m.cyanGlow, [Math.sin(angle) * 0.31, 0.67, Math.cos(angle) * 0.31]);
        }
      } else if (archetype === "floating" && theme === "candle") {
        for (let candle = 0; candle < 7; candle += 1) {
          const angle = (candle / 7) * Math.PI * 2;
          const y = 0.28 + (candle % 3) * 0.17;
          mesh(candle === 0 ? "expansion-primary" : "floating-candle", () => new THREE.CylinderGeometry(0.035, 0.045, 0.2 + (candle % 2) * 0.08, 10), m.linen, [Math.sin(angle) * 0.25, y, Math.cos(angle) * 0.22]);
          const flame = mesh("expansion-detail", () => new THREE.ConeGeometry(0.035, 0.11, 8), m.emberGlow, [Math.sin(angle) * 0.25, y + 0.16, Math.cos(angle) * 0.22]);
          context.animations.push({ object: flame, kind: "flame", phase: index + candle, baseY: flame.position.y });
        }
      } else if (archetype === "candle-row") {
        box("expansion-primary", [0.78, 0.08, 0.22], m.darkStone, [0, 0.08, 0]);
        for (let candle = 0; candle < 6; candle += 1) {
          const x = -0.3 + candle * 0.12;
          mesh("floor-candle", () => new THREE.CylinderGeometry(0.035, 0.045, 0.18 + (candle % 3) * 0.05, 10), m.linen, [x, 0.2 + (candle % 3) * 0.025, 0]);
          mesh("expansion-detail", () => new THREE.ConeGeometry(0.03, 0.1, 8), m.emberGlow, [x, 0.34 + (candle % 3) * 0.05, 0]);
        }
      } else if (["fireplace", "hearth"].includes(archetype)) {
        box("expansion-primary", [0.74, 0.52, 0.38], m.stone, [0, 0.3, 0.14]);
        for (const x of [-0.14, 0, 0.14]) mesh("expansion-detail", () => new THREE.ConeGeometry(0.09, 0.34 + Math.abs(x), 9), m.emberGlow, [x, 0.28, -0.08]);
        box("hearth-lintel", [0.82, 0.14, 0.44], m.darkStone, [0, 0.62, 0.14]);
      } else if (["rune", "glyph", "beam"].includes(archetype)) {
        mesh("expansion-primary", () => archetype === "beam" ? new THREE.CylinderGeometry(0.08, 0.18, 0.9, 16) : new THREE.TorusGeometry(0.27, 0.03, 8, 28), accent, [0, archetype === "beam" ? 0.52 : 0.12, 0], archetype === "beam" ? [0, 0, 0] : [Math.PI / 2, 0, 0]);
        for (const angle of [0, Math.PI / 3, Math.PI * 2 / 3]) box("expansion-detail", [0.035, 0.02, 0.48], m.cyanGlow, [0, 0.13, 0], [0, angle, 0]);
      } else if (["wisp", "floating", "flower", "fungus", "embers"].includes(archetype)) {
        for (let light = 0; light < 6; light += 1) {
          const angle = (light / 6) * Math.PI * 2;
          const orb = mesh(light === 0 ? "expansion-primary" : "floating-light", () => archetype === "flower" || archetype === "fungus" ? new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2) : new THREE.SphereGeometry(0.075 + (light % 2) * 0.025, 12, 9), accent, [Math.sin(angle) * 0.24, 0.32 + (light % 3) * 0.15, Math.cos(angle) * 0.22]);
          context.animations.push({ object: orb, kind: archetype === "embers" ? "flame" : "crystal", phase: index + light, baseY: orb.position.y });
        }
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.26, 0.02, 8, 22), secondary, [0, 0.12, 0], [Math.PI / 2, 0, 0]);
      } else if (archetype === "coil") {
        mesh("expansion-primary", () => new THREE.TorusKnotGeometry(0.2, 0.035, 64, 10, 2, 3), m.metal, [0, 0.5, 0]);
        mesh("expansion-detail", () => new THREE.SphereGeometry(0.14, 14, 10), accent, [0, 0.5, 0]);
      } else if (archetype === "jar") {
        mesh("expansion-primary", () => new THREE.SphereGeometry(0.19, 16, 12), m.glass, [0, 0.36, 0], [0, 0, 0], [0.82, 1.15, 0.82]);
        mesh("jar-foxfire", () => new THREE.SphereGeometry(0.11, 12, 9), accent, [0, 0.36, 0]);
        mesh("expansion-detail", () => new THREE.CylinderGeometry(0.1, 0.12, 0.08, 12), m.bronze, [0, 0.58, 0]);
        for (let mote = 0; mote < 4; mote += 1) mesh("foxfire-mote", () => new THREE.SphereGeometry(0.025, 8, 6), m.acid, [Math.sin(mote * 1.7) * 0.09, 0.34 + mote * 0.05, Math.cos(mote * 1.7) * 0.08]);
      } else if (archetype === "skull") {
        addSkull("lamp", [0, 0.42, 0], 1.45);
        const skull = group.getObjectByName("lamp-skull");
        if (skull) skull.name = "expansion-primary";
        mesh("expansion-detail", () => new THREE.SphereGeometry(0.055, 10, 8), accent, [0.07, 0.52, -0.065]);
        mesh("skull-flame", () => new THREE.ConeGeometry(0.07, 0.24, 9), accent, [0, 0.72, 0]);
      } else if (archetype === "obelisk") {
        mesh("expansion-primary", () => new THREE.CylinderGeometry(0.17, 0.23, 0.72, 4), m.darkStone, [0, 0.44, 0], [0, Math.PI / 4, 0]);
        mesh("expansion-detail", () => new THREE.OctahedronGeometry(0.14), accent, [0, 0.92, 0]);
        for (const y of [0.3, 0.5, 0.7]) mesh("beacon-rune", () => new THREE.TorusGeometry(0.12, 0.018, 7, 18), m.cyanGlow, [0, y, -0.17]);
      } else if (archetype === "pedestal") {
        mesh("expansion-primary", () => new THREE.CylinderGeometry(0.2, 0.3, 0.58, 10), m.darkStone, [0, 0.35, 0]);
        mesh("expansion-detail", () => new THREE.ConeGeometry(0.13, 0.38, 10), accent, [0, 0.82, 0]);
        mesh("soul-flame-core", () => new THREE.SphereGeometry(0.07, 10, 8), m.cyanGlow, [0, 0.75, 0]);
      } else if (["lamp", "lightbox"].includes(archetype)) {
        const boxLamp = archetype === "lightbox";
        if (boxLamp) box("expansion-primary", [0.52, 0.5, 0.18], m.glass, [0, 0.42, 0]);
        else mesh("expansion-primary", () => new THREE.CylinderGeometry(0.16, 0.22, 0.46, 10), m.metal, [0, 0.36, 0]);
        mesh("lamp-core", () => boxLamp ? new THREE.BoxGeometry(0.38, 0.34, 0.12) : new THREE.SphereGeometry(0.11, 12, 9), accent, [0, 0.42, -0.05]);
        for (const x of [-0.23, 0.23]) box("expansion-detail", [0.035, boxLamp ? 0.52 : 0.44, 0.22], boxLamp ? m.gold : m.bronze, [x, 0.42, 0]);
      } else {
        mesh("expansion-primary", () => new THREE.ConeGeometry(0.18, 0.58, 8), accent, [0, 0.42, 0]);
        mesh("expansion-detail", () => new THREE.TorusGeometry(0.23, 0.025, 8, 22), m.metal, [0, 0.42, 0], [Math.PI / 2, 0, 0]);
      }
      group.userData.glow = { color: safeColor((lightAsset as { color?: string }).color, 0xffb266).getHex(), intensity: 2.4, distance: 5.5, flicker: (lightAsset as { flicker?: boolean }).flicker ?? false };
    }
  };

  const reviewSeed = (id: string, salt = 0) => {
    let hash = 2166136261 ^ salt;
    for (let cursor = 0; cursor < id.length; cursor += 1) {
      hash ^= id.charCodeAt(cursor);
      hash = Math.imul(hash, 16777619);
    }
    return ((hash >>> 0) % 1000) / 1000;
  };

  const addReviewMarkers = (id: string) => {
    const [baseName, primaryName, detailName] = reviewedModelRequiredParts(id);
    mesh(baseName, () => new THREE.CylinderGeometry(0.34, 0.4, 0.08, 18), m.darkStone, [0, 0.04, 0]);
    mesh(primaryName, () => new THREE.TorusGeometry(0.31, 0.025, 9, 28), m.bronze, [0, 0.095, 0], [Math.PI / 2, 0, 0]);
    mesh(detailName, () => new THREE.OctahedronGeometry(0.055, 1), m.cyanGlow, [0.27, 0.12, -0.18]);
  };

  const buildReviewedCoreRegeneration = (id: string) => {
    if (!MODEL_REVIEW_REGENERATED_IDS.has(id)) return false;
    if (id === "ritual-brazier") {
      mesh("ritual-brazier-base", () => new THREE.CylinderGeometry(0.3, 0.4, 0.18, 18), m.obsidian, [0, 0.09, 0]);
      for (let leg = 0; leg < 4; leg += 1) {
        const angle = (leg / 4) * Math.PI * 2 + Math.PI / 4;
        segment("ritual-brazier-leg", [Math.sin(angle) * 0.17, 0.12, Math.cos(angle) * 0.17], [Math.sin(angle) * 0.28, 0.48, Math.cos(angle) * 0.28], 0.035, m.bronze, 10);
      }
      mesh("ritual-brazier-bowl", () => new THREE.SphereGeometry(0.34, 24, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.metal, [0, 0.5, 0], [Math.PI, 0, 0]);
      for (let rune = 0; rune < 8; rune += 1) {
        const angle = (rune / 8) * Math.PI * 2;
        mesh("ritual-brazier-rune", () => new THREE.OctahedronGeometry(0.04, 0), rune % 2 ? m.violetGlow : m.cyanGlow, [Math.sin(angle) * 0.31, 0.47, Math.cos(angle) * 0.31]);
      }
      for (const [height, radius] of [[0.69, 0.17], [0.84, 0.12], [0.96, 0.065]] as const) {
        mesh("ritual-brazier-flame", () => new THREE.ConeGeometry(radius, 0.34, 12), m.emberGlow, [0, height, 0], [0, height * 1.7, 0]);
      }
      group.userData.glow = { color: 0xff5830, intensity: 2.2, distance: 5.2, flicker: true };
    } else if (id === "ladder") {
      for (const x of [-0.29, 0.29]) {
        mesh("ladder-rail", () => new THREE.CylinderGeometry(0.045, 0.052, 1.12, 14), m.darkWood, [x, 0.56, 0]);
        mesh("ladder-hook", () => new THREE.TorusGeometry(0.13, 0.045, 10, 22, Math.PI), m.metal, [x, 1.08, -0.12], [0, 0, x < 0 ? -Math.PI / 2 : Math.PI / 2]);
      }
      for (let rung = 0; rung < 7; rung += 1) {
        segment("ladder-rung", [-0.29, 0.15 + rung * 0.14, 0], [0.29, 0.15 + rung * 0.14, 0], 0.035, rung % 2 ? m.wood : m.darkWood, 12);
        for (const x of [-0.29, 0.29]) mesh("ladder-rung-rivet", () => new THREE.SphereGeometry(0.05, 12, 9), m.bronze, [x, 0.15 + rung * 0.14, -0.035]);
      }
    } else if (id === "stone-table") {
      box("table-top", [0.94, 0.17, 0.7], m.paleStone, [0, 0.67, 0]);
      for (const x of [-0.34, 0.34]) for (const z of [-0.23, 0.23]) {
        mesh("table-leg", () => new THREE.CylinderGeometry(0.09, 0.13, 0.6, 10), m.stone, [x, 0.32, z]);
        mesh("table-foot", () => new THREE.CylinderGeometry(0.14, 0.17, 0.08, 10), m.darkStone, [x, 0.04, z]);
      }
      mesh("table-inlay", () => new THREE.TorusGeometry(0.22, 0.025, 8, 28), m.gold, [0, 0.77, 0], [Math.PI / 2, 0, 0]);
      for (let glyph = 0; glyph < 6; glyph += 1) {
        const angle = (glyph / 6) * Math.PI * 2;
        box("table-glyph", [0.025, 0.02, 0.16], glyph % 2 ? m.violetGlow : m.cyanGlow, [Math.sin(angle) * 0.22, 0.775, Math.cos(angle) * 0.22], [0, angle, 0]);
      }
    } else if (id === "campfire") {
      for (let stone = 0; stone < 12; stone += 1) {
        const angle = (stone / 12) * Math.PI * 2;
        mesh("campfire-stone-0", () => new THREE.DodecahedronGeometry(0.105 + (stone % 3) * 0.008, 0), stone % 2 ? m.stone : m.darkStone, [Math.sin(angle) * 0.34, 0.08, Math.cos(angle) * 0.34], [stone * 0.17, angle, 0]);
      }
      for (const angle of [-0.7, 0.7, Math.PI / 2]) {
        mesh("campfire-log", () => new THREE.CylinderGeometry(0.075, 0.09, 0.62, 14), m.darkWood, [0, 0.16, 0], [Math.PI / 2, 0, angle]);
        for (const end of [-1, 1]) mesh("campfire-log-ring", () => new THREE.CylinderGeometry(0.077, 0.077, 0.012, 14), m.wood, [Math.sin(angle) * end * 0.3, 0.16, Math.cos(angle) * end * 0.3], [Math.PI / 2, 0, angle]);
      }
      for (const [height, radius] of [[0.34, 0.19], [0.53, 0.13], [0.68, 0.075]] as const) {
        mesh("campfire-flame-0.34", () => new THREE.ConeGeometry(radius, 0.38, 12), height > 0.5 ? m.sunGlow : m.emberGlow, [0, height, 0], [0, height * 2.1, 0]);
      }
      group.userData.glow = { color: 0xff6a35, intensity: 2.8, distance: 6.5, flicker: true };
    } else if (id === "acid-vent") {
      mesh("vent-base", () => new THREE.CylinderGeometry(0.38, 0.45, 0.11, 18), m.rust, [0, 0.055, 0]);
      for (let nozzle = 0; nozzle < 8; nozzle += 1) {
        const angle = (nozzle / 8) * Math.PI * 2;
        mesh("vent-nozzle", () => new THREE.CylinderGeometry(0.042, 0.065, 0.24 + (nozzle % 2) * 0.05, 12), m.metal, [Math.sin(angle) * 0.25, 0.17, Math.cos(angle) * 0.25], [Math.sin(angle) * 0.22, 0, Math.cos(angle) * 0.22]);
        mesh("vent-corrosion", () => new THREE.TorusGeometry(0.055, 0.012, 7, 14), m.acid, [Math.sin(angle) * 0.25, 0.3, Math.cos(angle) * 0.25], [Math.PI / 2, 0, 0]);
      }
      mesh("acid-core", () => new THREE.CylinderGeometry(0.19, 0.19, 0.035, 24), m.acid, [0, 0.14, 0]);
      group.userData.glow = { color: 0x7de35f, intensity: 1.2, distance: 3.4 };
    } else {
      return false;
    }
    addReviewMarkers(id);
    return true;
  };

  const addReviewedTrapParts = (id: ExpansionProceduralModelId) => {
    if (id === "open-pit") {
      mesh("pit-void", () => new THREE.CylinderGeometry(0.34, 0.38, 0.05, 28), m.black, [0, 0.03, 0]);
      mesh("pit-rim", () => new THREE.TorusGeometry(0.39, 0.065, 8, 30), m.stone, [0, 0.075, 0], [Math.PI / 2, 0, 0]);
    } else if (id === "bear-trap") {
      for (const side of [-1, 1]) {
        mesh("bear-trap-jaw", () => new THREE.TorusGeometry(0.3, 0.045, 9, 22, Math.PI), m.metal, [0, 0.14, side * 0.05], [Math.PI / 2, side > 0 ? 0 : Math.PI, 0]);
        for (let tooth = 0; tooth < 7; tooth += 1) mesh("bear-trap-tooth", () => new THREE.ConeGeometry(0.035, 0.15, 6), m.silver, [-0.24 + tooth * 0.08, 0.22, side * 0.08], [side * 0.45, 0, 0]);
      }
    } else if (id === "crossbow-turret") {
      box("turret-stock", [0.14, 0.18, 0.72], m.darkWood, [0, 0.46, 0]);
      mesh("crossbow-bow", () => new THREE.TorusGeometry(0.34, 0.035, 9, 26, Math.PI), m.metal, [0, 0.56, -0.25], [0, 0, Math.PI / 2]);
      segment("crossbow-bolt", [0, 0.57, -0.42], [0, 0.57, 0.38], 0.018, m.silver, 8);
    } else if (id === "lightning-plate") {
      for (const x of [-0.24, 0.24]) mesh("lightning-plate-coil", () => new THREE.TorusGeometry(0.13, 0.025, 8, 24), m.bronze, [x, 0.16, 0], [Math.PI / 2, 0, 0]);
      for (let arc = 0; arc < 5; arc += 1) segment("lightning-arc", [-0.2 + arc * 0.04, 0.22 + (arc % 2) * 0.06, 0], [0.2 - arc * 0.04, 0.28 - (arc % 2) * 0.04, 0], 0.012, m.cyanGlow, 6);
    } else if (id === "pendulum-axe") {
      segment("pendulum-shaft", [0, 0.12, 0], [0, 1.04, 0], 0.035, m.metal, 12);
      mesh("pendulum-blade", () => new THREE.CylinderGeometry(0.31, 0.31, 0.055, 24, 1, false, 0, Math.PI), m.silver, [0, 0.18, 0], [Math.PI / 2, 0, 0]);
    } else if (id === "poison-needle-lock") {
      box("poison-lock-plate", [0.62, 0.46, 0.08], m.metal, [0, 0.35, 0]);
      segment("poison-lock-needle", [0, 0.34, -0.08], [0, 0.34, -0.44], 0.018, m.acid, 8);
      mesh("poison-lock-keyhole", () => new THREE.TorusGeometry(0.055, 0.016, 7, 16), m.black, [0, 0.24, -0.055]);
    }
  };

  const buildReviewedExpansionRegeneration = (id: ExpansionProceduralModelId) => {
    const asset = EXPANSION_MODEL_BY_ID[id];
    const [baseName, primaryName, detailName] = reviewedModelRequiredParts(id);
    const variance = reviewSeed(id);
    const angleOffset = variance * Math.PI * 2;
    mesh(baseName, () => new THREE.CylinderGeometry(0.34, 0.43, 0.12, 18), asset.category === "gore" ? m.blood : m.darkStone, [0, 0.06, 0], [0, angleOffset, 0]);

    if (asset.category === "crystals") {
      const crystalMaterial = asset.theme === "amethyst"
        ? m.amethystGlow
        : asset.theme === "emerald" || asset.theme === "poison"
          ? m.emeraldGlow
          : asset.theme === "sun" || asset.theme === "topaz"
            ? m.topazGlow
            : asset.theme === "obsidian"
              ? m.shadowGlow
              : m.cyanGlow;
      const addShard = (
        name: string,
        position: [number, number, number],
        height: number,
        tilt: [number, number, number] = [0, 0, 0],
        radius = 0.07,
      ) => mesh(name, () => new THREE.ConeGeometry(radius, height, 7), crystalMaterial, position, tilt);
      if (asset.archetype === "bridge") {
        for (let slab = 0; slab < 7; slab += 1) {
          box(slab === 0 ? primaryName : `${id}-bridge-slab-${slab}`, [0.2, 0.11 + (slab % 2) * 0.035, 0.68], slab % 2 ? m.opalGlow : crystalMaterial, [-0.6 + slab * 0.2, 0.2 + Math.sin((slab / 6) * Math.PI) * 0.12, 0], [0, (slab - 3) * 0.025, 0]);
        }
        for (const x of [-0.6, -0.2, 0.2, 0.6]) {
          addShard(x === -0.6 ? detailName : `${id}-bridge-rail-${x}`, [x, 0.48 + (1 - Math.abs(x)) * 0.08, -0.28], 0.35, [0, 0, x * 0.22], 0.055);
          addShard(`${id}-bridge-rail-opposite-${x}`, [x, 0.48 + (1 - Math.abs(x)) * 0.08, 0.28], 0.35, [0, 0, x * 0.22], 0.055);
        }
      } else if (asset.archetype === "arch") {
        mesh(primaryName, () => new THREE.TorusGeometry(0.38, 0.095, 10, 32, Math.PI), crystalMaterial, [0, 0.62, 0]);
        for (const x of [-0.38, 0.38]) {
          addShard(x < 0 ? detailName : `${id}-arch-pillar`, [x, 0.32, 0], 0.66, [0, 0, x * 0.18], 0.1);
          for (const z of [-0.12, 0.12]) addShard(`${id}-arch-buttress-${x}-${z}`, [x * 1.15, 0.18, z], 0.34, [z, 0, x * 0.35], 0.06);
        }
      } else if (asset.archetype === "vein") {
        box(primaryName, [0.92, 0.08, 0.38], m.darkStone, [0, 0.12, 0], [0, angleOffset * 0.12, 0]);
        for (let shard = 0; shard < 9; shard += 1) {
          const x = -0.38 + shard * 0.095;
          addShard(shard === 0 ? detailName : `${id}-vein-shard-${shard}`, [x, 0.18 + (shard % 3) * 0.04, Math.sin(shard * 2.4) * 0.12], 0.2 + (shard % 4) * 0.06, [Math.sin(shard) * 0.22, shard * 0.31, Math.cos(shard) * 0.18], 0.04 + (shard % 2) * 0.014);
        }
      } else if (asset.archetype === "floating") {
        mesh(primaryName, () => new THREE.OctahedronGeometry(0.24, 1), crystalMaterial, [0, 0.7, 0], [0, angleOffset, 0], [0.82, 1.55, 0.82]);
        for (let shard = 0; shard < 7; shard += 1) {
          const angle = angleOffset + (shard / 7) * Math.PI * 2;
          mesh(shard === 0 ? detailName : `${id}-floating-shard-${shard}`, () => new THREE.OctahedronGeometry(0.09 + (shard % 2) * 0.025, 0), shard % 2 ? m.opalGlow : crystalMaterial, [Math.sin(angle) * 0.36, 0.42 + (shard % 3) * 0.17, Math.cos(angle) * 0.36], [angle, angle * 0.7, 0]);
        }
        mesh(`${id}-floating-orbit`, () => new THREE.TorusGeometry(0.4, 0.018, 8, 30), m.violetGlow, [0, 0.62, 0], [Math.PI / 2.4, 0, angleOffset]);
      } else if (asset.archetype === "bloom") {
        mesh(primaryName, () => new THREE.OctahedronGeometry(0.17, 1), crystalMaterial, [0, 0.34, 0]);
        for (let petal = 0; petal < 10; petal += 1) {
          const angle = (petal / 10) * Math.PI * 2;
          addShard(petal === 0 ? detailName : `${id}-bloom-petal-${petal}`, [Math.sin(angle) * 0.24, 0.3 + (petal % 2) * 0.06, Math.cos(angle) * 0.24], 0.38, [Math.cos(angle) * 0.75, angle, -Math.sin(angle) * 0.75], 0.075);
        }
      } else if (asset.archetype === "energy-crystal") {
        mesh(primaryName, () => new THREE.OctahedronGeometry(0.25, 2), crystalMaterial, [0, 0.53, 0], [0, angleOffset, 0], [0.72, 1.75, 0.72]);
        mesh(detailName, () => new THREE.TorusGeometry(0.29, 0.024, 9, 30), asset.theme === "lightning" ? m.cyanGlow : m.violetGlow, [0, 0.58, 0], [Math.PI / 2.2, 0, angleOffset]);
        for (let spark = 0; spark < 7; spark += 1) {
          const angle = (spark / 7) * Math.PI * 2;
          mesh(`${id}-energy-spark-${spark}`, () => new THREE.TetrahedronGeometry(0.045, 0), m.opalGlow, [Math.sin(angle) * 0.34, 0.35 + (spark % 3) * 0.17, Math.cos(angle) * 0.34]);
        }
      } else if (asset.archetype === "debris") {
        box(primaryName, [0.78, 0.045, 0.58], m.darkStone, [0, 0.1, 0]);
        for (let shard = 0; shard < 12; shard += 1) {
          const angle = angleOffset + shard * 2.15;
          addShard(shard === 0 ? detailName : `${id}-debris-${shard}`, [Math.sin(angle) * (0.12 + (shard % 4) * 0.08), 0.14, Math.cos(angle) * (0.12 + (shard % 3) * 0.09)], 0.12 + (shard % 4) * 0.05, [Math.cos(angle) * 1.15, angle, -Math.sin(angle) * 1.15], 0.035 + (shard % 2) * 0.015);
        }
      } else {
        const tall = asset.archetype === "needle-cluster" || asset.archetype === "column-cluster";
        mesh(primaryName, () => new THREE.OctahedronGeometry(tall ? 0.18 : 0.23 + variance * 0.04, 1), crystalMaterial, [0, tall ? 0.57 : 0.46, 0], [0, angleOffset, 0], [0.8, tall ? 2.25 : 1.7, 0.8]);
        const shardCount = asset.archetype === "nodule-cluster" ? 12 : 9;
        for (let shard = 0; shard < shardCount; shard += 1) {
          const angle = angleOffset + (shard / shardCount) * Math.PI * 2;
          const short = asset.archetype === "nodule-cluster";
          if (short) {
            mesh(shard === 0 ? detailName : `${id}-nodule-${shard}`, () => new THREE.DodecahedronGeometry(0.07 + (shard % 3) * 0.018, 0), shard % 2 ? m.opalGlow : crystalMaterial, [Math.sin(angle) * 0.28, 0.16 + (shard % 3) * 0.055, Math.cos(angle) * 0.24]);
          } else {
            addShard(shard === 0 ? detailName : `${id}-cluster-shard-${shard}`, [Math.sin(angle) * (0.2 + (shard % 2) * 0.08), 0.24 + (shard % 4) * 0.065, Math.cos(angle) * (0.2 + (shard % 2) * 0.08)], (tall ? 0.42 : 0.3) + (shard % 4) * 0.07, [Math.cos(angle) * 0.28, angle, -Math.sin(angle) * 0.28], tall ? 0.045 : 0.065);
          }
        }
      }
      group.userData.glow = { color: 0x65e7ed, intensity: 1.4, distance: 4.2 };
    } else if (asset.category === "gore") {
      if (asset.archetype === "hook-array") {
        box(primaryName, [0.9, 0.1, 0.12], m.metal, [0, 0.9, 0]);
        for (let hook = 0; hook < 6; hook += 1) {
          const x = -0.38 + hook * 0.15;
          segment(`${id}-hook-chain-${hook}`, [x, 0.88, 0], [x, 0.38 + (hook % 3) * 0.09, 0], 0.014, m.rust, 8);
          mesh(hook === 0 ? detailName : `${id}-butcher-hook-${hook}`, () => new THREE.TorusGeometry(0.075, 0.018, 8, 18, Math.PI * 1.35), hook % 2 ? m.silver : m.rust, [x + 0.035, 0.31 + (hook % 3) * 0.09, 0], [0, 0, Math.PI]);
        }
      } else if (asset.archetype === "displayed-corpse") {
        box(primaryName, [0.3, 0.5, 0.2], asset.theme === "cocoon" ? m.linen : m.redCloth, [0, 0.55, 0], [0, angleOffset * 0.15, asset.theme === "hanging" ? 0.08 : -0.08]);
        mesh(detailName, () => new THREE.SphereGeometry(0.12, 18, 13), asset.theme === "cocoon" ? m.linen : m.bone, [0, 0.88, 0], [0, angleOffset, 0], [0.9, 1.05, 0.82]);
        for (const side of [-1, 1]) {
          segment(`${id}-displayed-arm-${side}`, [side * 0.12, 0.68, 0], [side * 0.32, 0.48 + (asset.theme === "chains" ? 0.16 : 0), 0], 0.034, asset.theme === "cocoon" ? m.linen : m.bone, 9);
          segment(`${id}-displayed-leg-${side}`, [side * 0.08, 0.34, 0], [side * 0.13, 0.08, 0], 0.045, asset.theme === "cocoon" ? m.linen : m.bone, 9);
        }
        if (asset.theme === "impaled") {
          segment(`${id}-impaling-stake`, [0, 0.02, 0.08], [0, 1.12, -0.08], 0.035, m.darkWood, 10);
          mesh(`${id}-stake-tip`, () => new THREE.ConeGeometry(0.065, 0.22, 7), m.metal, [0, 1.18, -0.1]);
        } else {
          for (const side of [-1, 1]) segment(`${id}-suspension-${side}`, [side * 0.3, 1.08, 0], [side * 0.18, 0.72, 0], 0.014, asset.theme === "chains" ? m.metal : m.leather, 8);
        }
        if (asset.theme === "cocoon") for (let wrap = 0; wrap < 6; wrap += 1) mesh(`${id}-cocoon-wrap-${wrap}`, () => new THREE.TorusGeometry(0.17 - wrap * 0.008, 0.018, 7, 18), m.linen, [0, 0.38 + wrap * 0.09, 0], [Math.PI / 2, 0, wrap * 0.18]);
      } else if (asset.archetype === "carcass") {
        mesh(primaryName, () => new THREE.SphereGeometry(0.28, 18, 13), m.redCloth, [0, 0.3, 0], [0, angleOffset, 0], [1.65, 0.75, 0.9]);
        mesh(detailName, () => new THREE.SphereGeometry(0.16, 16, 11), m.bone, [0.45, 0.34, -0.02], [0, angleOffset, 0], [1.15, 0.75, 0.85]);
        for (let limb = 0; limb < 6; limb += 1) {
          const angle = angleOffset + (limb / 6) * Math.PI * 2;
          segment(`${id}-carcass-limb-${limb}`, [Math.sin(angle) * 0.18, 0.25, Math.cos(angle) * 0.1], [Math.sin(angle) * 0.55, 0.09 + (limb % 2) * 0.06, Math.cos(angle) * 0.38], 0.05, limb % 2 ? m.bone : m.blood, 10);
        }
      } else {
        box(primaryName, [0.34, 0.24, 0.72], asset.theme === "frozen" ? m.paleStone : asset.theme === "mummy" ? m.linen : m.redCloth, [0, 0.27, 0], [0.12, angleOffset, -0.15]);
        mesh(detailName, () => new THREE.SphereGeometry(0.12, 18, 13), m.bone, [0.03, 0.55, -0.24], [0, angleOffset, 0], [1, 0.86, 0.82]);
        addSkull(`${id}-corpse`, [0.03, 0.55, -0.24], 0.88);
        for (let limb = 0; limb < 6; limb += 1) {
          const angle = angleOffset + limb * 1.17;
          segment(`${id}-regenerated-limb-${limb}`, [Math.sin(angle) * 0.08, 0.28, Math.cos(angle) * 0.08], [Math.sin(angle) * (0.32 + limb % 2 * 0.08), 0.1 + (limb % 3) * 0.08, Math.cos(angle) * (0.32 + limb % 2 * 0.08)], 0.035, limb % 2 ? m.bone : asset.theme === "frozen" ? m.cyanGlow : m.blood, 9);
        }
      }
    } else if (asset.category === "treasure") {
      if (asset.archetype === "egg") {
        mesh(primaryName, () => new THREE.SphereGeometry(0.24, 24, 18), m.amethystGlow, [0, 0.45, 0], [0, angleOffset, 0], [0.82, 1.38, 0.82]);
        for (let scale = 0; scale < 8; scale += 1) {
          const angle = (scale / 8) * Math.PI * 2;
          mesh(scale === 0 ? detailName : `${id}-egg-scale-${scale}`, () => new THREE.ConeGeometry(0.035, 0.11, 6), m.gold, [Math.sin(angle) * 0.19, 0.46 + Math.cos(angle) * 0.12, Math.cos(angle) * 0.15], [Math.PI / 2, angle, 0]);
        }
      } else if (asset.archetype === "weapon-display") {
        segment(primaryName, [0, 0.23, 0], [0, 0.9, 0], 0.035, m.silver, 12);
        mesh(`${id}-sword-tip`, () => new THREE.ConeGeometry(0.085, 0.22, 4), m.silver, [0, 1.0, 0]);
        box(detailName, [0.38, 0.055, 0.08], m.gold, [0, 0.36, 0]);
        box(`${id}-sword-grip`, [0.075, 0.22, 0.075], m.leather, [0, 0.2, 0]);
        for (const side of [-1, 1]) mesh(`${id}-sword-aura-${side}`, () => new THREE.TorusGeometry(0.23, 0.018, 8, 24), side > 0 ? m.violetGlow : m.cyanGlow, [0, 0.62, 0], [Math.PI / 2 + side * 0.3, 0, side * 0.2]);
      } else if (asset.archetype === "ingots") {
        const ingotMaterial = asset.theme === "silver" ? m.silver : m.gold;
        for (let ingot = 0; ingot < 11; ingot += 1) {
          const row = ingot < 6 ? 0 : ingot < 10 ? 1 : 2;
          const indexInRow = row === 0 ? ingot : row === 1 ? ingot - 6 : 0;
          const count = row === 0 ? 6 : row === 1 ? 4 : 1;
          box(ingot === 0 ? primaryName : `${id}-ingot-${ingot}`, [0.2, 0.09, 0.13], ingotMaterial, [(indexInRow - (count - 1) / 2) * 0.16, 0.16 + row * 0.09, row % 2 ? 0.035 : -0.035], [0, row % 2 ? 0.1 : -0.08, 0]);
        }
        mesh(detailName, () => new THREE.OctahedronGeometry(0.06, 0), asset.theme === "silver" ? m.cyanGlow : m.rubyGlow, [0.18, 0.36, -0.08]);
      } else if (asset.archetype === "jewelry-tray" || asset.archetype === "gem-pile") {
        box(primaryName, [0.68, 0.08, 0.48], asset.archetype === "jewelry-tray" ? m.redCloth : m.darkStone, [0, 0.14, 0]);
        for (let jewel = 0; jewel < 13; jewel += 1) {
          const angle = angleOffset + jewel * 2.05;
          mesh(jewel === 0 ? detailName : `${id}-jewel-${jewel}`, () => jewel % 3 === 0 ? new THREE.TorusGeometry(0.045, 0.012, 7, 14) : new THREE.OctahedronGeometry(0.045 + (jewel % 3) * 0.012, 0), jewel % 3 === 0 ? m.gold : jewel % 3 === 1 ? m.rubyGlow : m.cyanGlow, [Math.sin(angle) * (0.09 + (jewel % 4) * 0.06), 0.2 + (jewel % 3) * 0.035, Math.cos(angle) * (0.08 + (jewel % 4) * 0.045)], [Math.PI / 2, angle, 0]);
        }
      } else if (asset.archetype === "map-tube") {
        for (let tube = 0; tube < 5; tube += 1) {
          const angle = -0.28 + tube * 0.14;
          mesh(tube === 0 ? primaryName : `${id}-map-tube-${tube}`, () => new THREE.CylinderGeometry(0.065, 0.065, 0.58 - tube * 0.025, 14), m.leather, [-0.22 + tube * 0.11, 0.24 + (tube % 2) * 0.06, 0], [0, 0, Math.PI / 2 + angle]);
          mesh(`${id}-map-cap-${tube}`, () => new THREE.CylinderGeometry(0.072, 0.072, 0.035, 14), m.bronze, [-0.22 + tube * 0.11 + Math.cos(angle) * 0.28, 0.24 + (tube % 2) * 0.06 + Math.sin(angle) * 0.28, 0], [0, 0, Math.PI / 2 + angle]);
        }
        mesh(detailName, () => new THREE.TorusGeometry(0.15, 0.022, 8, 18), m.redCloth, [0, 0.29, 0], [Math.PI / 2, 0, 0]);
      } else if (asset.archetype === "offering-bowl") {
        mesh(primaryName, () => new THREE.SphereGeometry(0.3, 24, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.gold, [0, 0.34, 0], [Math.PI, 0, 0]);
        mesh(detailName, () => new THREE.TorusGeometry(0.3, 0.025, 9, 28), m.bronze, [0, 0.35, 0], [Math.PI / 2, 0, 0]);
        for (let offering = 0; offering < 8; offering += 1) {
          const angle = (offering / 8) * Math.PI * 2;
          mesh(`${id}-offering-${offering}`, () => new THREE.SphereGeometry(0.045 + (offering % 2) * 0.012, 10, 8), offering % 3 === 0 ? m.rubyGlow : offering % 3 === 1 ? m.gold : m.emeraldGlow, [Math.sin(angle) * 0.17, 0.38 + (offering % 2) * 0.04, Math.cos(angle) * 0.14]);
        }
      } else if (id === "crown-display") {
        mesh(primaryName, () => new THREE.TorusGeometry(0.2, 0.055, 10, 28), m.gold, [0, 0.46, 0]);
        for (let point = 0; point < 7; point += 1) {
          const angle = (point / 7) * Math.PI * 2;
          mesh(point === 0 ? detailName : `${id}-crown-point-${point}`, () => new THREE.ConeGeometry(0.055, 0.28 + (point % 2) * 0.08, 5), point % 2 ? m.rubyGlow : m.gold, [Math.sin(angle) * 0.19, 0.62 + (point % 2) * 0.04, Math.cos(angle) * 0.19], [Math.cos(angle) * 0.16, angle, -Math.sin(angle) * 0.16]);
        }
      } else {
        segment(primaryName, [0, 0.15, 0], [0, 0.88, 0], 0.055, m.gold, 12);
        box(`${id}-regalia-mantle`, [0.44, 0.52, 0.08], m.redCloth, [0, 0.58, 0.06], [0.08, 0, 0]);
        mesh(detailName, () => new THREE.TorusGeometry(0.18, 0.05, 9, 24), m.gold, [0, 0.94, 0]);
        for (let jewel = 0; jewel < 7; jewel += 1) {
          const angle = (jewel / 7) * Math.PI * 2;
          mesh(`${id}-regalia-jewel-${jewel}`, () => new THREE.OctahedronGeometry(0.045, 0), jewel % 2 ? m.rubyGlow : m.cyanGlow, [Math.sin(angle) * 0.17, 0.95, Math.cos(angle) * 0.17]);
        }
      }
    } else if (asset.category === "furniture") {
      if (asset.archetype === "drawers") {
        box(primaryName, [0.7, 0.72, 0.44], m.darkWood, [0, 0.42, 0]);
        for (let drawer = 0; drawer < 4; drawer += 1) {
          box(drawer === 0 ? detailName : `${id}-drawer-front-${drawer}`, [0.58, 0.13, 0.045], drawer % 2 ? m.wood : m.darkWood, [0, 0.2 + drawer * 0.16, -0.235]);
          for (const x of [-0.16, 0.16]) mesh(`${id}-drawer-pull-${drawer}-${x}`, () => new THREE.SphereGeometry(0.025, 10, 8), m.bronze, [x, 0.2 + drawer * 0.16, -0.27]);
        }
        box(`${id}-drawer-top`, [0.76, 0.08, 0.5], m.wood, [0, 0.82, 0]);
      } else if (asset.archetype === "wardrobe") {
        box(primaryName, [0.78, 1.05, 0.5], m.darkWood, [0, 0.58, 0]);
        for (const x of [-0.2, 0.2]) {
          box(`${id}-wardrobe-door-${x}`, [0.34, 0.88, 0.04], m.wood, [x, 0.58, -0.27]);
          box(`${id}-wardrobe-panel-${x}`, [0.25, 0.62, 0.035], m.darkWood, [x, 0.58, -0.3]);
        }
        mesh(detailName, () => new THREE.TorusGeometry(0.045, 0.012, 7, 16), m.gold, [0, 0.58, -0.32], [0, 0, 0]);
        box(`${id}-wardrobe-crown`, [0.88, 0.11, 0.58], m.bronze, [0, 1.14, 0]);
      } else if (asset.archetype === "torture-rack") {
        for (const x of [-0.38, 0.38]) box(x < 0 ? primaryName : `${id}-rack-rail`, [0.1, 0.18, 1.02], m.darkWood, [x, 0.15, 0]);
        for (const z of [-0.46, 0.46]) box(`${id}-rack-crossbeam-${z}`, [0.86, 0.16, 0.1], m.wood, [0, 0.15, z]);
        box(detailName, [0.64, 0.07, 0.76], m.leather, [0, 0.26, 0]);
        for (const z of [-0.34, 0.34]) for (const x of [-0.25, 0.25]) mesh(`${id}-restraint-${x}-${z}`, () => new THREE.TorusGeometry(0.07, 0.018, 8, 16), m.metal, [x, 0.34, z], [Math.PI / 2, 0, 0]);
        mesh(`${id}-rack-crank`, () => new THREE.CylinderGeometry(0.08, 0.08, 0.34, 12), m.bronze, [0.52, 0.22, 0.38], [0, 0, Math.PI / 2]);
      } else {
        box(primaryName, [0.5, 0.12, 0.48], m.redCloth, [0, 0.44, 0]);
        box(`${id}-chair-back`, [0.5, 0.62, 0.12], m.redCloth, [0, 0.72, 0.18], [-0.12, 0, 0]);
        for (const x of [-0.3, 0.3]) {
          box(`${id}-chair-arm-${x}`, [0.1, 0.28, 0.5], m.wood, [x, 0.52, 0]);
          segment(`${id}-chair-leg-front-${x}`, [x, 0.05, -0.16], [x, 0.42, -0.16], 0.04, m.darkWood, 10);
          segment(`${id}-chair-leg-back-${x}`, [x, 0.05, 0.16], [x, 0.42, 0.16], 0.04, m.darkWood, 10);
        }
        box(detailName, [0.42, 0.08, 0.38], m.blueCloth, [0, 0.51, -0.02]);
        for (let stud = 0; stud < 8; stud += 1) mesh(`${id}-chair-stud-${stud}`, () => new THREE.SphereGeometry(0.024, 10, 8), m.gold, [-0.2 + (stud % 4) * 0.135, 0.64 + Math.floor(stud / 4) * 0.24, 0.11]);
      }
    } else if (asset.category === "lighting") {
      if (asset.archetype === "embers") {
        mesh(primaryName, () => new THREE.SphereGeometry(0.29, 18, 12), m.black, [0, 0.15, 0], [0, angleOffset, 0], [1.35, 0.45, 1]);
        for (let coal = 0; coal < 13; coal += 1) {
          const angle = angleOffset + coal * 2.2;
          mesh(coal === 0 ? detailName : `${id}-coal-${coal}`, () => new THREE.DodecahedronGeometry(0.055 + (coal % 3) * 0.018, 0), coal % 3 === 0 ? m.emberGlow : coal % 3 === 1 ? m.rust : m.black, [Math.sin(angle) * (0.08 + (coal % 4) * 0.06), 0.14 + (coal % 3) * 0.045, Math.cos(angle) * (0.08 + (coal % 4) * 0.05)], [coal, angle, 0]);
        }
        for (let flame = 0; flame < 4; flame += 1) {
          const angle = (flame / 4) * Math.PI * 2;
          mesh(`${id}-ember-flame-${flame}`, () => new THREE.ConeGeometry(0.055, 0.2 + flame * 0.025, 8), flame % 2 ? m.sunGlow : m.emberGlow, [Math.sin(angle) * 0.11, 0.32, Math.cos(angle) * 0.11], [0, angle, 0]);
        }
      } else {
        segment(primaryName, [0, 0.12, 0], [0, 0.7, 0], 0.065, m.bronze, 14);
        mesh(detailName, () => new THREE.SphereGeometry(0.17, 20, 15), m.bone, [0, 0.84, 0], [0, angleOffset, 0], [0.86, 1, 0.82]);
        for (const x of [-0.065, 0.065]) mesh(`${id}-skull-eye-${x}`, () => new THREE.SphereGeometry(0.034, 10, 8), m.violetGlow, [x, 0.86, -0.14]);
        box(`${id}-skull-jaw`, [0.16, 0.08, 0.12], m.bone, [0, 0.72, -0.02]);
        for (let cage = 0; cage < 6; cage += 1) {
          const angle = (cage / 6) * Math.PI * 2;
          segment(`${id}-regenerated-cage-${cage}`, [Math.sin(angle) * 0.16, 0.58, Math.cos(angle) * 0.16], [Math.sin(angle) * 0.12, 1.02, Math.cos(angle) * 0.12], 0.016, m.metal, 8);
        }
      }
      group.userData.glow = { color: asset.archetype === "skull" ? 0x9c6cff : 0xff7a3f, intensity: 2.1, distance: 5.2, flicker: asset.archetype === "embers" };
    } else if (asset.category === "altars") {
      if (asset.archetype === "hanging-shrine") {
        for (const x of [-0.38, 0.38]) segment(`${id}-shrine-post-${x}`, [x, 0.08, 0], [x, 0.92, 0], 0.045, m.darkWood, 12);
        box(primaryName, [0.92, 0.12, 0.22], m.wood, [0, 0.9, 0]);
        for (let chime = 0; chime < 7; chime += 1) {
          const x = -0.3 + chime * 0.1;
          segment(`${id}-chime-string-${chime}`, [x, 0.86, 0], [x, 0.42 - (chime % 3) * 0.06, 0], 0.008, m.linen, 6);
          mesh(chime === 0 ? detailName : `${id}-wind-chime-${chime}`, () => new THREE.CylinderGeometry(0.025, 0.045, 0.24 + (chime % 3) * 0.06, 12, 1, true), chime % 2 ? m.silver : m.bronze, [x, 0.31 - (chime % 3) * 0.06, 0]);
        }
        mesh(`${id}-chime-sail`, () => new THREE.OctahedronGeometry(0.09, 0), m.violetGlow, [0, 0.16, 0]);
      } else {
        box(primaryName, [0.74, 0.2, 0.52], m.paleStone, [0, 0.24, 0]);
        mesh(detailName, () => new THREE.TorusGeometry(0.21, 0.035, 9, 28), m.violetGlow, [0, 0.36, 0], [Math.PI / 2, 0, 0]);
        for (let ornament = 0; ornament < 8; ornament += 1) {
          const angle = (ornament / 8) * Math.PI * 2;
          segment(`${id}-regenerated-ornament-${ornament}`, [Math.sin(angle) * 0.29, 0.18, Math.cos(angle) * 0.2], [Math.sin(angle) * 0.29, 0.58 + (ornament % 2) * 0.12, Math.cos(angle) * 0.2], 0.016, ornament % 2 ? m.silver : m.gold, 8);
        }
      }
    } else if (asset.category === "traps") {
      box(primaryName, [0.72, 0.09, 0.72], m.metal, [0, 0.12, 0]);
      mesh(detailName, () => new THREE.TorusGeometry(0.29, 0.035, 9, 26), m.rust, [0, 0.18, 0], [Math.PI / 2, 0, 0]);
      addReviewedTrapParts(id);
    } else {
      mesh(primaryName, () => new THREE.DodecahedronGeometry(0.28, 1), m.stone, [0, 0.36, 0]);
      mesh(detailName, () => new THREE.TorusGeometry(0.25, 0.03, 9, 26), m.gold, [0, 0.38, 0]);
    }
  };

  const addReviewedRefinement = (id: string) => {
    const category = MODEL_REVIEW_REFINEMENT_CATEGORY.get(id);
    if (!category) return;
    const before = group.children.length;
    const offset = reviewSeed(id, 41) * Math.PI * 2;
    for (let detail = 0; detail < 6; detail += 1) {
      const angle = offset + (detail / 6) * Math.PI * 2;
      const x = Math.sin(angle) * (0.27 + (detail % 2) * 0.07);
      const z = Math.cos(angle) * (0.24 + (detail % 2) * 0.06);
      const name = `${id}-refinement-${category}-${detail}`;
      if (category === "crystals") {
        mesh(name, () => new THREE.ConeGeometry(0.035 + (detail % 2) * 0.012, 0.2 + (detail % 3) * 0.05, 7), detail % 2 ? m.opalGlow : m.cyanGlow, [x, 0.16 + (detail % 3) * 0.08, z], [Math.cos(angle) * 0.2, angle, -Math.sin(angle) * 0.2]);
      } else if (category === "gore") {
        if (detail % 2) segment(name, [x * 0.55, 0.08, z * 0.55], [x, 0.13 + (detail % 3) * 0.05, z], 0.018, m.bone, 8);
        else mesh(name, () => new THREE.SphereGeometry(0.045 + detail * 0.003, 10, 8), m.freshBlood, [x, 0.07, z], [0, angle, 0], [1.4, 0.35, 0.8]);
      } else if (category === "lighting") {
        mesh(name, () => detail % 2 ? new THREE.TorusGeometry(0.055, 0.012, 7, 16) : new THREE.SphereGeometry(0.04, 10, 8), detail % 2 ? m.bronze : m.emberGlow, [x * 0.72, 0.32 + (detail % 3) * 0.14, z * 0.72], [Math.PI / 2, angle, 0]);
      } else if (category === "pillars") {
        segment(name, [x * 0.62, 0.16, z * 0.62], [x * 0.62, 0.86, z * 0.62], 0.018 + (detail % 2) * 0.006, detail % 2 ? m.gold : m.paleStone, 8);
      } else if (category === "traps") {
        mesh(name, () => detail % 2 ? new THREE.ConeGeometry(0.035, 0.16, 6) : new THREE.CylinderGeometry(0.035, 0.045, 0.06, 10), detail % 2 ? m.silver : m.bronze, [x, 0.14 + (detail % 2) * 0.08, z], [detail % 2 ? 0.3 : 0, angle, 0]);
      } else if (category === "treasure") {
        mesh(name, () => detail % 2 ? new THREE.OctahedronGeometry(0.055, 0) : new THREE.CylinderGeometry(0.065, 0.065, 0.018, 16), detail % 3 === 0 ? m.rubyGlow : detail % 3 === 1 ? m.gold : m.cyanGlow, [x, 0.16 + (detail % 3) * 0.04, z], [0, angle, detail % 2 ? 0 : Math.PI / 2]);
      } else if (category === "altars") {
        mesh(name, () => detail % 2 ? new THREE.TorusGeometry(0.055, 0.012, 7, 16) : new THREE.OctahedronGeometry(0.05, 0), detail % 2 ? m.gold : m.violetGlow, [x, 0.2 + (detail % 3) * 0.1, z], [Math.PI / 2, angle, 0]);
      } else if (category === "connectors") {
        mesh(name, () => new THREE.SphereGeometry(0.038, 10, 8), detail % 2 ? m.bronze : m.metal, [x, 0.2 + detail * 0.12, z * 0.32]);
      } else {
        box(name, [0.055, 0.055 + (detail % 2) * 0.04, 0.055], detail % 2 ? m.bronze : m.darkWood, [x, 0.18 + (detail % 3) * 0.15, z], [0, angle, 0]);
      }
    }
    group.userData.reviewDetailCount = group.children.length - before;
  };

  if (buildReviewedCoreRegeneration(String(feature))) {
    // The review explicitly requested a clean rebuild for these core models.
  } else if (feature === "dungeon-entrance") {
    for (const x of [-0.34, 0.34]) {
      box("entrance-pillar", [0.18, 0.9, 0.2], m.darkStone, [x, 0.45, 0.2]);
      box("entrance-foot", [0.25, 0.12, 0.28], m.stone, [x, 0.06, 0.2]);
    }
    box("entrance-lintel", [0.86, 0.2, 0.24], m.stone, [0, 0.94, 0.2]);
    for (let step = 0; step < 4; step += 1) {
      box("entrance-step", [0.58, 0.06, 0.18], step % 2 ? m.stone : m.darkStone, [0, 0.03 + step * 0.035, -0.3 + step * 0.17]);
    }
    box("entrance-threshold", [0.72, 0.08, 0.16], m.bronze, [0, 0.08, 0.35]);
  } else if (feature === "dungeon-exit") {
    for (const x of [-0.34, 0.34]) {
      box("exit-pillar", [0.17, 0.86, 0.2], m.stone, [x, 0.43, 0.18]);
      mesh("exit-finial", () => new THREE.ConeGeometry(0.11, 0.28, 8), m.gold, [x, 1, 0.18]);
    }
    box("exit-lintel", [0.84, 0.18, 0.24], m.darkStone, [0, 0.9, 0.18]);
    for (let step = 0; step < 4; step += 1) {
      box("exit-step", [0.58, 0.06 + step * 0.025, 0.18], m.stone, [0, 0.03 + step * 0.025, 0.3 - step * 0.17]);
    }
    const beacon = mesh("exit-beacon", () => new THREE.OctahedronGeometry(0.12), m.cyanGlow, [0, 1.02, 0.18]);
    context.animations.push({ object: beacon, kind: "crystal", phase: index, baseY: 1.02 });
    group.userData.glow = { color: 0x64eef4, intensity: 1.8, distance: 4.2, height: 1.02 };
  } else if (feature === "stairs-up" || feature === "stairs-down") {
    for (let step = 0; step < 5; step += 1) {
      const visualStep = feature === "stairs-up" ? step : 4 - step;
      box(
        `stair-${step}`,
        [0.72, 0.07 + visualStep * 0.055, 0.16],
        m.stone,
        [0, 0.035 + visualStep * 0.0275, -0.32 + step * 0.16],
      );
    }
    for (const x of [-0.4, 0.4]) {
      box("stair-stringer", [0.055, 0.1, 0.84], m.darkStone, [x, 0.09, 0]);
      for (const z of [-0.32, 0, 0.32]) {
        mesh("stair-post", () => new THREE.CylinderGeometry(0.026, 0.032, 0.32, 10), m.bronze, [x, 0.24, z]);
      }
      mesh("stair-handrail", () => new THREE.CylinderGeometry(0.025, 0.025, 0.84, 10), m.bronze, [x, 0.4, 0], [Math.PI / 2, 0, 0]);
    }
  } else if (feature === "ladder") {
    for (const x of [-0.22, 0.22]) {
      mesh(
        "ladder-rail",
        () => new THREE.CylinderGeometry(0.035, 0.045, 0.78, 8),
        m.wood,
        [x, 0.42, 0.2],
        [0.12, 0, 0],
      );
    }
    for (let rung = 0; rung < 5; rung += 1) {
      mesh(
        "ladder-rung",
        () => new THREE.CylinderGeometry(0.025, 0.025, 0.46, 8),
        m.metal,
        [0, 0.17 + rung * 0.13, 0.2],
        [0, 0, Math.PI / 2],
      );
    }
    box("ladder-foot", [0.58, 0.07, 0.1], m.darkWood, [0, 0.07, 0.18]);
    for (const x of [-0.22, 0.22]) {
      mesh("ladder-hook", () => new THREE.TorusGeometry(0.085, 0.022, 8, 18, Math.PI), m.bronze, [x, 0.83, 0.16], [0, 0, Math.PI / 2]);
    }
  } else if (feature === "hole") {
    mesh(
      "hole-disc",
      () => new THREE.CylinderGeometry(0.31, 0.34, 0.035, 24),
      m.black,
      [0, 0.02, 0],
    );
    mesh(
      "hole-ring",
      () => new THREE.TorusGeometry(0.33, 0.055, 8, 24),
      m.darkStone,
      [0, 0.05, 0],
      [Math.PI / 2, 0, 0],
    );
    for (let rock = 0; rock < 7; rock += 1) {
      const angle = (rock / 7) * Math.PI * 2;
      mesh(`hole-rubble-${rock % 2}`, () => new THREE.DodecahedronGeometry(0.075 + (rock % 2) * 0.018, 0), rock % 2 ? m.stone : m.darkStone, [Math.sin(angle) * 0.37, 0.07, Math.cos(angle) * 0.37], [rock * 0.2, angle, 0]);
    }
  } else if (feature === "portal") {
    box("portal-base", [0.24, 0.15, 0.24], m.stone, [-0.31, 0.075, 0]);
    box("portal-base", [0.24, 0.15, 0.24], m.stone, [0.31, 0.075, 0]);
    const ring = mesh(
      "portal-ring",
      () => new THREE.TorusGeometry(0.31, 0.07, 9, 32),
      m.violetGlow,
      [0, 0.48, 0],
    );
    const portalSurfaceMaterial = m.cyanGlow.clone();
    portalSurfaceMaterial.transparent = true;
    portalSurfaceMaterial.opacity = 0.42;
    portalSurfaceMaterial.depthWrite = false;
    portalSurfaceMaterial.side = THREE.DoubleSide;
    mesh(
      "portal-disc",
      () => new THREE.CircleGeometry(0.27, 28),
      portalSurfaceMaterial,
      [0, 0.48, 0.005],
      [0, 0, 0],
      [1, 1, 0.15],
    );
    (ring.material as THREE.MeshStandardMaterial).transparent = false;
    for (let rune = 0; rune < 6; rune += 1) {
      const angle = (rune / 6) * Math.PI * 2;
      mesh("portal-rune", () => new THREE.OctahedronGeometry(0.055, 0), rune % 2 ? m.cyanGlow : m.violetGlow, [Math.sin(angle) * 0.39, 0.48 + Math.cos(angle) * 0.39, -0.015]);
    }
    context.animations.push({
      object: ring,
      kind: "portal",
      phase: index * 0.31,
      baseY: ring.position.y,
    });
    group.userData.glow = { color: 0x9b69ff, intensity: 2.4, distance: 5.5 };
  } else if (feature === "arch") {
    box("arch-foot", [0.25, 0.1, 0.26], m.darkStone, [-0.3, 0.05, 0]);
    box("arch-foot", [0.25, 0.1, 0.26], m.darkStone, [0.3, 0.05, 0]);
    box("arch-pillar", [0.16, 0.52, 0.18], m.stone, [-0.3, 0.26, 0]);
    box("arch-pillar", [0.16, 0.52, 0.18], m.stone, [0.3, 0.26, 0]);
    mesh(
      "arch-curve",
      () => new THREE.TorusGeometry(0.3, 0.08, 8, 22, Math.PI),
      m.stone,
      [0, 0.52, 0],
    );
    mesh("arch-keystone", () => new THREE.DodecahedronGeometry(0.11, 0), m.paleStone, [0, 0.82, 0], [0, 0, Math.PI / 4], [0.9, 1.2, 0.8]);
  } else if (feature === "door") {
    box("door-frame-side", [0.13, 0.7, 0.13], m.stone, [-0.32, 0.35, 0]);
    box("door-frame-side", [0.13, 0.7, 0.13], m.stone, [0.32, 0.35, 0]);
    box("door-frame-top", [0.76, 0.13, 0.16], m.stone, [0, 0.73, 0]);
    box("door-slab", [0.52, 0.62, 0.08], m.wood, [0, 0.31, 0]);
    for (const x of [-0.2, 0, 0.2]) {
      box("door-band", [0.035, 0.58, 0.095], m.metal, [x, 0.31, 0]);
    }
    for (const y of [0.18, 0.48]) {
      box("door-hinge", [0.13, 0.055, 0.13], m.bronze, [-0.25, y, -0.055]);
    }
    box("door-crossbar", [0.46, 0.055, 0.105], m.darkWood, [0, 0.42, -0.055]);
    mesh(
      "door-knob",
      () => new THREE.SphereGeometry(0.045, 10, 8),
      m.gold,
      [0.16, 0.34, -0.065],
    );
  } else if (feature === "stone-table") {
    box("table-top", [0.78, 0.12, 0.56], m.stone, [0, 0.48, 0]);
    box("table-apron", [0.66, 0.13, 0.42], m.darkStone, [0, 0.39, 0]);
    for (const [x, z] of [[-0.28, -0.18], [0.28, -0.18], [-0.28, 0.18], [0.28, 0.18]] as const) {
      box("table-leg", [0.1, 0.46, 0.1], m.darkStone, [x, 0.23, z]);
    }
    mesh("table-inlay", () => new THREE.TorusGeometry(0.15, 0.018, 8, 24), m.bronze, [0, 0.55, 0], [Math.PI / 2, 0, 0]);
  } else if (feature === "wooden-bench") {
    box("bench-seat", [0.78, 0.1, 0.28], m.wood, [0, 0.34, 0]);
    box("bench-back", [0.78, 0.38, 0.08], m.darkWood, [0, 0.5, 0.14], [-0.12, 0, 0]);
    for (const x of [-0.29, 0.29]) box("bench-leg", [0.09, 0.34, 0.2], m.wood, [x, 0.17, 0]);
    box("bench-brace", [0.62, 0.06, 0.06], m.bronze, [0, 0.18, 0]);
  } else if (feature === "throne") {
    box("throne-seat", [0.48, 0.16, 0.45], m.darkStone, [0, 0.3, 0]);
    box("throne-back", [0.56, 0.76, 0.14], m.stone, [0, 0.6, 0.18]);
    for (const x of [-0.32, 0.32]) {
      box("throne-arm", [0.14, 0.36, 0.42], m.gold, [x, 0.4, 0]);
      mesh("throne-finial", () => new THREE.SphereGeometry(0.09, 10, 8), m.gold, [x, 0.88, 0.18]);
    }
    box("throne-cushion", [0.4, 0.1, 0.34], m.redCloth, [0, 0.42, -0.02]);
    mesh("throne-crest", () => new THREE.ConeGeometry(0.18, 0.28, 5), m.gold, [0, 1.02, 0.18], [0, 0, Math.PI]);
  } else if (feature === "bookcase") {
    box("bookcase-frame", [0.72, 0.86, 0.18], m.darkWood, [0, 0.43, 0.2]);
    for (const y of [0.18, 0.43, 0.68]) {
      box("bookcase-shelf", [0.68, 0.055, 0.25], m.wood, [0, y, 0.12]);
      for (let book = -2; book <= 2; book += 1) {
        const bookMaterials = [m.redCloth, m.blueCloth, m.green, m.leather, m.paper];
        box("book", [0.07, 0.16 + ((book + 3) % 2) * 0.04, 0.08], bookMaterials[book + 2], [book * 0.11, y + 0.11, 0.04]);
      }
    }
    for (const x of [-0.33, 0.33]) box("bookcase-trim", [0.045, 0.9, 0.25], m.bronze, [x, 0.45, 0.1]);
  } else if (feature === "cot") {
    box("cot-frame", [0.52, 0.16, 0.84], m.wood, [0, 0.14, 0]);
    box("cot-mattress", [0.46, 0.12, 0.76], m.blueCloth, [0, 0.25, 0]);
    box("cot-blanket", [0.45, 0.07, 0.34], m.redCloth, [0, 0.34, -0.18]);
    box("cot-pillow", [0.34, 0.09, 0.2], m.linen, [0, 0.35, 0.26]);
    for (const [x, z] of [[-0.22, -0.36], [0.22, -0.36], [-0.22, 0.36], [0.22, 0.36]] as const) box("cot-leg", [0.055, 0.24, 0.055], m.darkWood, [x, 0.12, z]);
  } else if (feature === "coin-pile") {
    for (let coin = 0; coin < 13; coin += 1) {
      const angle = coin * 2.4;
      mesh("coin", () => new THREE.CylinderGeometry(0.065, 0.065, 0.018, 12), m.gold, [Math.sin(angle) * 0.27, 0.03 + (coin % 3) * 0.022, Math.cos(angle) * 0.24], [Math.PI / 2, 0, angle]);
    }
    mesh("coin-gem", () => new THREE.OctahedronGeometry(0.075), m.violetGlow, [0.07, 0.12, -0.04], [0.2, 0.4, 0]);
  } else if (feature === "weapon-rack") {
    box("weapon-rack", [0.72, 0.64, 0.12], m.wood, [0, 0.38, 0.2]);
    box("weapon-rack-bar", [0.78, 0.07, 0.18], m.bronze, [0, 0.54, 0.12]);
    for (const x of [-0.23, 0, 0.23]) {
      mesh("weapon-blade", () => new THREE.BoxGeometry(0.045, 0.55, 0.035), m.metal, [x, 0.46, 0.08], [0, 0, x]);
      mesh("weapon-tip", () => new THREE.ConeGeometry(0.055, 0.14, 4), m.metal, [x, 0.77, 0.08], [0, 0, x]);
      box("weapon-grip", [0.12, 0.055, 0.05], m.gold, [x, 0.2, 0.06]);
      box("weapon-handle", [0.04, 0.18, 0.04], m.leather, [x, 0.1, 0.06]);
    }
  } else if (feature === "reliquary") {
    mesh("reliquary-base", () => new THREE.CylinderGeometry(0.26, 0.32, 0.16, 8), m.gold, [0, 0.08, 0]);
    box("reliquary-case", [0.38, 0.5, 0.32], m.glass, [0, 0.4, 0]);
    for (const [x, z] of [[-0.2, -0.17], [0.2, -0.17], [-0.2, 0.17], [0.2, 0.17]] as const) box("reliquary-frame", [0.035, 0.54, 0.035], m.gold, [x, 0.4, z]);
    mesh("reliquary-gem", () => new THREE.OctahedronGeometry(0.15), m.violetGlow, [0, 0.42, -0.18]);
  } else if (feature === "supply-crates") {
    box("crate-large", [0.48, 0.42, 0.46], m.wood, [-0.14, 0.21, 0.08]);
    box("crate-small", [0.34, 0.3, 0.34], m.darkWood, [0.24, 0.15, -0.18], [0, 0.22, 0]);
    for (const y of [0.08, 0.34]) box("crate-band", [0.5, 0.045, 0.48], m.metal, [-0.14, y, 0.08]);
    for (const rotation of [-0.72, 0.72]) box("crate-brace", [0.055, 0.48, 0.5], m.darkWood, [-0.14, 0.22, 0.08], [0, 0, rotation]);
  } else if (feature === "altar") {
    box("altar-step-a", [0.72, 0.1, 0.58], m.darkStone, [0, 0.05, 0]);
    box("altar-step-b", [0.6, 0.12, 0.45], m.stone, [0, 0.15, 0]);
    box("altar-slab", [0.66, 0.14, 0.5], m.paleStone, [0, 0.28, 0]);
    const rune = mesh(
      "altar-rune",
      () => new THREE.TorusGeometry(0.13, 0.025, 6, 18),
      m.violetGlow,
      [0, 0.365, 0],
      [Math.PI / 2, 0, 0],
    );
    context.animations.push({ object: rune, kind: "portal", phase: index, baseY: rune.position.y });
    for (const x of [-0.2, 0.2]) {
      box("altar-candle", [0.055, 0.14, 0.055], m.linen, [x, 0.42, 0.1]);
      mesh("altar-flame", () => new THREE.ConeGeometry(0.032, 0.1, 8), m.emberGlow, [x, 0.54, 0.1]);
    }
    group.userData.glow = { color: 0x8c6cff, intensity: 1.25, distance: 3.5 };
  } else if (feature === "nature-shrine") {
    mesh("shrine-stone", () => new THREE.DodecahedronGeometry(0.3, 0), m.stone, [0, 0.28, 0]);
    for (const angle of [0, 1.4, 2.8, 4.2]) {
      mesh("shrine-root", () => new THREE.CylinderGeometry(0.035, 0.06, 0.56, 7), m.darkWood, [Math.sin(angle) * 0.22, 0.17, Math.cos(angle) * 0.22], [0.35, angle, 0.18]);
    }
    for (const angle of [0.5, 2.2, 3.8, 5.4]) {
      mesh("shrine-leaf", () => new THREE.ConeGeometry(0.07, 0.24, 5), m.green, [Math.sin(angle) * 0.29, 0.18, Math.cos(angle) * 0.29], [Math.PI / 2.6, angle, 0]);
    }
    mesh("shrine-offering", () => new THREE.SphereGeometry(0.11, 14, 10), m.gold, [0, 0.58, 0]);
  } else if (feature === "arcane-altar") {
    mesh("arcane-plinth", () => new THREE.CylinderGeometry(0.36, 0.42, 0.24, 8), m.darkStone, [0, 0.12, 0]);
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      mesh("arcane-support", () => new THREE.CylinderGeometry(0.045, 0.065, 0.34, 10), m.bronze, [Math.sin(angle) * 0.26, 0.34, Math.cos(angle) * 0.26], [0.18 * Math.cos(angle), angle, 0.18 * Math.sin(angle)]);
    }
    const ring = mesh("arcane-rune", () => new THREE.TorusGeometry(0.24, 0.035, 8, 28), m.violetGlow, [0, 0.31, 0], [Math.PI / 2, 0, 0]);
    mesh("arcane-focus", () => new THREE.OctahedronGeometry(0.16), m.cyanGlow, [0, 0.57, 0]);
    context.animations.push({ object: ring, kind: "portal", phase: index, baseY: 0.31 });
    group.userData.glow = { color: 0x8c6cff, intensity: 1.8, distance: 4.2 };
  } else if (feature === "sacrificial-altar") {
    box("sacrifice-base", [0.78, 0.18, 0.52], m.darkStone, [0, 0.1, 0]);
    box("sacrifice-slab", [0.72, 0.14, 0.46], m.paleStone, [0, 0.28, 0]);
    for (const x of [-0.25, 0.25]) mesh("restraint", () => new THREE.TorusGeometry(0.08, 0.025, 7, 12), m.metal, [x, 0.37, 0], [Math.PI / 2, 0, 0]);
    box("blood-channel", [0.055, 0.025, 0.46], m.blood, [0, 0.36, 0]);
    mesh("sacrifice-bowl", () => new THREE.CylinderGeometry(0.12, 0.08, 0.08, 14), m.bronze, [0, 0.4, -0.16]);
  } else if (feature === "blood-pool" || feature === "blood-trail") {
    const trail = feature === "blood-trail";
    mesh(`blood-decal-${trail ? "trail" : "pool"}`, () => new THREE.CircleGeometry(trail ? 0.28 : 0.42, 24), m.blood, [0, 0.018, 0], [-Math.PI / 2, 0, trail ? 0.4 : 0], [trail ? 1.7 : 1, trail ? 0.5 : 0.82, 1]);
    if (trail) {
      for (const offset of [-0.32, 0.32]) mesh("blood-drop", () => new THREE.CircleGeometry(0.08, 12), m.blood, [offset, 0.019, offset * 0.35], [-Math.PI / 2, 0, 0]);
      mesh("blood-smear-highlight", () => new THREE.CircleGeometry(0.16, 16), m.freshBlood, [-0.05, 0.021, 0.01], [-Math.PI / 2, 0, 0.2], [1.55, 0.24, 1]);
    } else {
      mesh("blood-highlight", () => new THREE.CircleGeometry(0.24, 18), m.freshBlood, [-0.08, 0.021, -0.04], [-Math.PI / 2, 0, 0], [1.15, 0.62, 1]);
      for (const [x, z, scale] of [[-0.36, 0.2, 0.6], [0.32, -0.25, 0.45], [0.38, 0.17, 0.3]] as const) {
        mesh("blood-pool-drop", () => new THREE.CircleGeometry(0.08, 12), scale > 0.5 ? m.freshBlood : m.blood, [x, 0.02, z], [-Math.PI / 2, 0, 0], [scale, scale * 0.7, 1]);
      }
    }
  } else if (feature === "skeleton") {
    addSkull("skeleton", [-0.36, 0.14, 0], 1);
    segment("skeleton-spine", [-0.23, 0.095, 0], [0.18, 0.095, 0], 0.024, m.bone, 10);
    segment("skeleton-clavicle", [-0.17, 0.1, -0.16], [-0.17, 0.1, 0.16], 0.022, m.bone, 10);
    for (const [ribX, ribScale] of [[-0.13, 1], [-0.05, 0.92], [0.03, 0.82], [0.11, 0.7]] as const) {
      mesh("skeleton-rib", () => new THREE.TorusGeometry(0.13, 0.018, 8, 18), m.bone, [ribX, 0.105, 0], [Math.PI / 2, 0, 0], [0.48, 1, ribScale]);
    }
    mesh("skeleton-pelvis", () => new THREE.TorusGeometry(0.13, 0.032, 9, 20, Math.PI), m.bone, [0.22, 0.1, 0], [Math.PI / 2, 0, Math.PI / 2], [0.9, 1, 1.15]);
    for (const side of [-1, 1]) {
      const shoulder: [number, number, number] = [-0.16, 0.09, side * 0.15];
      const elbow: [number, number, number] = [0.01, 0.07, side * 0.28];
      const hand: [number, number, number] = [0.2, 0.055, side * 0.33];
      segment("skeleton-humerus", shoulder, elbow, 0.025, m.bone, 10);
      segment("skeleton-radius", elbow, hand, 0.02, m.bone, 9);
      mesh("skeleton-elbow", () => new THREE.SphereGeometry(0.037, 10, 7), m.bone, elbow);
      for (const fingerOffset of [-0.025, 0, 0.025]) {
        segment("skeleton-finger", hand, [hand[0] + 0.07, hand[1], hand[2] + fingerOffset], 0.008, m.bone, 7);
      }
      const hip: [number, number, number] = [0.22, 0.085, side * 0.075];
      const knee: [number, number, number] = [0.44, 0.07, side * 0.13];
      const ankle: [number, number, number] = [0.66, 0.055, side * 0.15];
      segment("skeleton-femur", hip, knee, 0.032, m.bone, 11);
      segment("skeleton-tibia", knee, ankle, 0.025, m.bone, 10);
      mesh("skeleton-knee", () => new THREE.SphereGeometry(0.042, 10, 7), m.bone, knee);
      box("skeleton-foot", [0.16, 0.035, 0.07], m.bone, [0.73, 0.045, side * 0.15]);
    }
  } else if (feature === "corpse") {
    mesh("corpse-head", () => new THREE.SphereGeometry(0.11, 16, 11), m.bone, [-0.35, 0.14, 0], [0, 0, 0], [1, 0.92, 0.9]);
    mesh("corpse-helmet", () => new THREE.SphereGeometry(0.125, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.metal, [-0.35, 0.17, 0], [0, 0, 0], [1, 0.75, 1]);
    box("corpse-torso", [0.4, 0.15, 0.34], m.redCloth, [-0.08, 0.12, 0]);
    box("corpse-armor", [0.3, 0.075, 0.3], m.metal, [-0.11, 0.22, 0]);
    box("corpse-belt", [0.08, 0.1, 0.36], m.leather, [0.15, 0.13, 0]);
    for (const side of [-1, 1]) {
      segment("corpse-arm", [-0.2, 0.11, side * 0.17], [0.07, 0.075, side * 0.31], 0.055, m.redCloth, 12);
      mesh("corpse-gauntlet", () => new THREE.SphereGeometry(0.065, 10, 8), m.metal, [0.1, 0.07, side * 0.33]);
      segment("corpse-leg", [0.15, 0.1, side * 0.1], [0.48, 0.075, side * 0.14], 0.07, m.leather, 12);
      box("corpse-boot", [0.22, 0.11, 0.12], m.darkWood, [0.58, 0.07, side * 0.14]);
    }
    box("corpse-sword", [0.52, 0.035, 0.05], m.metal, [0.16, 0.05, -0.34], [0, 0.28, 0]);
    box("corpse-sword-grip", [0.13, 0.05, 0.045], m.leather, [-0.14, 0.05, -0.43], [0, 0.28, 0]);
  } else if (feature === "bone-pile") {
    addSkull("bone-pile", [-0.14, 0.16, 0.06], 1.05);
    addSkull("bone-pile", [0.16, 0.13, -0.08], 0.82);
    for (let bone = 0; bone < 10; bone += 1) {
      const angle = bone * 1.17;
      const centerX = Math.sin(angle) * 0.14;
      const centerZ = Math.cos(angle) * 0.17;
      const dx = Math.cos(angle) * 0.18;
      const dz = Math.sin(angle) * 0.18;
      segment("bone-pile-bone", [centerX - dx, 0.055 + (bone % 3) * 0.025, centerZ - dz], [centerX + dx, 0.055 + (bone % 3) * 0.025, centerZ + dz], 0.026, m.bone, 9);
    }
  } else if (feature === "crystal") {
    mesh("crystal-base", () => new THREE.CylinderGeometry(0.32, 0.38, 0.1, 9), m.darkStone, [0, 0.05, 0]);
    const crystals = [
      [-0.17, 0.27, 0.05, 0.48, -0.14] as const,
      [0.06, 0.34, -0.02, 0.65, 0.08] as const,
      [0.22, 0.21, 0.11, 0.38, 0.2] as const,
      [-0.02, 0.16, 0.2, 0.28, -0.08] as const,
    ];
    for (const [x, y, z, height, tilt] of crystals) {
      const crystal = mesh(
        `crystal-${height}`,
        () => new THREE.ConeGeometry(0.11, height, 7),
        m.cyanGlow,
        [x, y, z],
        [tilt, 0, -tilt * 0.7],
      );
      context.animations.push({
        object: crystal,
        kind: "crystal",
        phase: index * 0.27 + x,
        baseY: y,
      });
    }
    group.userData.glow = { color: 0x42e8e5, intensity: 1.85, distance: 4.2 };
  } else if (feature === "crystal-spire") {
    mesh("spire-base", () => new THREE.CylinderGeometry(0.33, 0.4, 0.12, 8), m.metal, [0, 0.06, 0]);
    const spire = mesh("crystal-spire", () => new THREE.ConeGeometry(0.24, 1.08, 8), m.cyanGlow, [0, 0.54, 0], [0.05, 0.2, -0.04]);
    for (const x of [-0.25, 0.25]) mesh("spire-shard", () => new THREE.ConeGeometry(0.1, 0.48, 7), m.violetGlow, [x, 0.24, 0.06], [x, 0, -x]);
    context.animations.push({ object: spire, kind: "crystal", phase: index, baseY: 0.54 });
    group.userData.glow = { color: 0x42e8e5, intensity: 2.2, distance: 5 };
  } else if (feature === "geode") {
    for (const x of [-0.18, 0.18]) {
      mesh("geode-shell", () => new THREE.SphereGeometry(0.34, 16, 12, 0, Math.PI), m.darkStone, [x, 0.28, 0], [0, x < 0 ? -Math.PI / 2 : Math.PI / 2, 0]);
      mesh("geode-core", () => new THREE.CircleGeometry(0.25, 18), x < 0 ? m.violetGlow : m.cyanGlow, [x * 0.8, 0.28, 0], [0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]);
    }
    for (const x of [-0.2, -0.08, 0.08, 0.2]) mesh("geode-crystal", () => new THREE.ConeGeometry(0.045, 0.2, 6), x < 0 ? m.violetGlow : m.cyanGlow, [x, 0.3 + Math.abs(x) * 0.25, -0.08], [0.2, 0, x]);
    group.userData.glow = { color: 0x7f75ff, intensity: 1.5, distance: 3.8 };
  } else if (feature === "crystal-ring") {
    for (let shard = 0; shard < 8; shard += 1) {
      const angle = (shard / 8) * Math.PI * 2;
      mesh(`ring-crystal-${shard % 3}`, () => new THREE.ConeGeometry(0.085, 0.32 + (shard % 3) * 0.06, 7), shard % 2 ? m.violetGlow : m.cyanGlow, [Math.sin(angle) * 0.34, 0.18, Math.cos(angle) * 0.34], [0.12, angle, -Math.sin(angle) * 0.16]);
    }
    group.userData.glow = { color: 0x8d7cff, intensity: 1.7, distance: 4.1 };
  } else if (feature === "torch") {
    mesh(
      "torch-shaft",
      () => new THREE.CylinderGeometry(0.026, 0.04, 0.66, 8),
      m.darkWood,
      [0, 0.34, 0],
    );
    mesh(
      "torch-collar",
      () => new THREE.CylinderGeometry(0.085, 0.055, 0.11, 10),
      m.metal,
      [0, 0.69, 0],
    );
    mesh("torch-wrap", () => new THREE.TorusGeometry(0.05, 0.012, 7, 16), m.leather, [0, 0.58, 0], [Math.PI / 2, 0, 0]);
    const flame = mesh(
      "torch-flame",
      () => new THREE.ConeGeometry(0.085, 0.24, 9),
      m.emberGlow,
      [0, 0.86, 0],
      [0, 0, 0],
      [0.9, 1, 0.9],
    );
    context.animations.push({ object: flame, kind: "flame", phase: index, baseY: 0.86 });
    group.userData.glow = {
      color: 0xff8a3d,
      intensity: 2.8,
      distance: 5.2,
      flicker: true,
      height: 0.83,
    };
  } else if (feature === "campfire") {
    for (let stone = 0; stone < 9; stone += 1) {
      const angle = (stone / 9) * Math.PI * 2;
      mesh(`campfire-stone-${stone % 2}`, () => new THREE.DodecahedronGeometry(0.085 + (stone % 2) * 0.012, 0), stone % 2 ? m.stone : m.darkStone, [Math.sin(angle) * 0.34, 0.07, Math.cos(angle) * 0.34], [stone * 0.3, angle, 0]);
    }
    for (const rotation of [-Math.PI / 4, Math.PI / 4]) {
      mesh(
        "campfire-log",
        () => new THREE.CylinderGeometry(0.065, 0.075, 0.66, 9),
        m.wood,
        [0, 0.09, 0],
        [Math.PI / 2, rotation, 0],
      );
    }
    for (const [x, z, height, phase] of [
      [-0.1, 0.04, 0.34, 0] as const,
      [0.08, 0.02, 0.42, 1.7] as const,
      [0, -0.09, 0.3, 3.1] as const,
    ]) {
      const flame = mesh(
        `campfire-flame-${height}`,
        () => new THREE.ConeGeometry(0.12, height, 9),
        m.emberGlow,
        [x, 0.18 + height / 2, z],
      );
      context.animations.push({
        object: flame,
        kind: "flame",
        phase: index + phase,
        baseY: flame.position.y,
      });
    }
    group.userData.glow = {
      color: 0xff7133,
      intensity: 3.5,
      distance: 6.3,
      flicker: true,
      height: 0.48,
    };
  } else if (feature === "wall-sconce") {
    box("sconce-backplate", [0.22, 0.42, 0.08], m.metal, [0, 0.58, 0.3]);
    mesh("sconce-medallion", () => new THREE.TorusGeometry(0.085, 0.018, 8, 18), m.bronze, [0, 0.63, 0.245]);
    mesh(
      "sconce-arm",
      () => new THREE.CylinderGeometry(0.035, 0.045, 0.34, 8),
      m.metal,
      [0, 0.5, 0.14],
      [Math.PI / 2, 0, 0],
    );
    mesh(
      "sconce-cup",
      () => new THREE.CylinderGeometry(0.12, 0.07, 0.12, 10),
      m.gold,
      [0, 0.55, -0.03],
    );
    const flame = mesh(
      "sconce-flame",
      () => new THREE.ConeGeometry(0.09, 0.26, 9),
      m.emberGlow,
      [0, 0.74, -0.03],
    );
    context.animations.push({ object: flame, kind: "flame", phase: index, baseY: 0.74 });
    group.userData.glow = {
      color: 0xffa04d,
      intensity: 2.7,
      distance: 5,
      flicker: true,
      height: 0.72,
    };
  } else if (feature === "lantern") {
    for (const y of [0.15, 0.58]) {
      mesh(
        "lantern-cap",
        () => new THREE.CylinderGeometry(0.19, 0.19, 0.07, 8),
        m.metal,
        [0, y, 0],
      );
    }
    for (const [x, z] of [
      [-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14],
    ] as const) {
      box("lantern-frame", [0.035, 0.42, 0.035], m.metal, [x, 0.36, z]);
    }
    for (const rotation of [0, Math.PI / 2]) mesh("lantern-glass", () => new THREE.PlaneGeometry(0.24, 0.34), m.glass, [0, 0.36, 0], [0, rotation, 0]);
    const core = mesh(
      "lantern-core",
      () => new THREE.SphereGeometry(0.13, 12, 9),
      m.emberGlow,
      [0, 0.36, 0],
      [0, 0, 0],
      [1, 1.25, 1],
    );
    mesh(
      "lantern-handle",
      () => new THREE.TorusGeometry(0.16, 0.025, 7, 16, Math.PI),
      m.metal,
      [0, 0.62, 0],
    );
    context.animations.push({ object: core, kind: "flame", phase: index, baseY: 0.36 });
    group.userData.glow = {
      color: 0xffbd66,
      intensity: 2.25,
      distance: 4.8,
      flicker: true,
      height: 0.4,
    };
  } else if (feature === "candelabra") {
    mesh(
      "candelabra-base",
      () => new THREE.CylinderGeometry(0.2, 0.25, 0.08, 12),
      m.gold,
      [0, 0.04, 0],
    );
    mesh(
      "candelabra-post",
      () => new THREE.CylinderGeometry(0.035, 0.05, 0.54, 8),
      m.gold,
      [0, 0.34, 0],
    );
    for (const [x, y] of [[-0.24, 0.56], [0, 0.68], [0.24, 0.56]] as const) {
      if (x !== 0) {
        mesh(
          "candelabra-arm",
          () => new THREE.CylinderGeometry(0.025, 0.025, 0.28, 7),
          m.gold,
          [x / 2, 0.51, 0],
          [0, 0, Math.PI / 2 + (x < 0 ? -0.34 : 0.34)],
        );
      }
      box("candle", [0.075, 0.2, 0.075], m.linen, [x, y, 0]);
      mesh("candle-wax", () => new THREE.SphereGeometry(0.045, 10, 6), m.linen, [x, y + 0.1, 0], [0, 0, 0], [1, 0.35, 1]);
      const flame = mesh(
        "candle-flame",
        () => new THREE.ConeGeometry(0.042, 0.14, 8),
        m.emberGlow,
        [x, y + 0.17, 0],
      );
      context.animations.push({
        object: flame,
        kind: "flame",
        phase: index + x * 7,
        baseY: y + 0.17,
      });
    }
    group.userData.glow = {
      color: 0xffc77a,
      intensity: 2.15,
      distance: 4.6,
      flicker: true,
      height: 0.68,
    };
  } else if (feature === "magic-orb") {
    mesh(
      "orb-base",
      () => new THREE.CylinderGeometry(0.22, 0.3, 0.13, 12),
      m.darkStone,
      [0, 0.065, 0],
    );
    mesh(
      "orb-pedestal",
      () => new THREE.CylinderGeometry(0.08, 0.15, 0.38, 10),
      m.stone,
      [0, 0.31, 0],
    );
    const orb = mesh(
      "magic-orb",
      () => new THREE.SphereGeometry(0.22, 18, 12),
      m.violetGlow,
      [0, 0.68, 0],
    );
    mesh(
      "orb-ring",
      () => new THREE.TorusGeometry(0.29, 0.025, 7, 24),
      m.cyanGlow,
      [0, 0.68, 0],
      [Math.PI / 2.8, 0.25, 0],
    );
    context.animations.push({ object: orb, kind: "crystal", phase: index, baseY: 0.68 });
    group.userData.glow = {
      color: 0xa478ff,
      intensity: 3.05,
      distance: 6,
      height: 0.7,
    };
  } else if (feature === "crystal-lamp") {
    mesh(
      "crystal-lamp-base",
      () => new THREE.CylinderGeometry(0.23, 0.3, 0.14, 10),
      m.metal,
      [0, 0.07, 0],
    );
    const crystal = mesh(
      "crystal-lamp-crystal",
      () => new THREE.ConeGeometry(0.2, 0.66, 6),
      m.cyanGlow,
      [0, 0.48, 0],
    );
    mesh(
      "crystal-lamp-cage",
      () => new THREE.TorusGeometry(0.24, 0.025, 7, 18),
      m.metal,
      [0, 0.42, 0],
      [Math.PI / 2, 0, 0],
    );
    context.animations.push({ object: crystal, kind: "crystal", phase: index, baseY: 0.48 });
    group.userData.glow = {
      color: 0x4fe9f2,
      intensity: 3,
      distance: 5.8,
      height: 0.52,
    };
  } else if (feature === "ritual-brazier") {
    mesh(
      "ritual-brazier-base",
      () => new THREE.CylinderGeometry(0.3, 0.38, 0.16, 8),
      m.darkStone,
      [0, 0.08, 0],
    );
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      const x = Math.sin(angle) * 0.24;
      const z = Math.cos(angle) * 0.24;
      box("ritual-brazier-rune", [0.1, 0.035, 0.04], m.violetGlow, [x, 0.14, z], [0, angle, 0]);
      segment("ritual-brazier-support", [x, 0.16, z], [x * 0.72, 0.42, z * 0.72], 0.025, m.bronze, 7);
    }
    mesh(
      "ritual-brazier-bowl",
      () => new THREE.SphereGeometry(0.26, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      m.bronze,
      [0, 0.47, 0],
      [Math.PI, 0, 0],
    );
    const ritualFlame = mesh(
      "ritual-brazier-flame",
      () => new THREE.ConeGeometry(0.14, 0.42, 10),
      m.violetGlow,
      [0, 0.7, 0],
    );
    context.animations.push({ object: ritualFlame, kind: "flame", phase: index, baseY: 0.7 });
    group.userData.glow = { color: 0x9b6dff, intensity: 2.2, distance: 4.6, flicker: true, height: 0.68 };
  } else if (feature === "brazier") {
    for (const x of [-0.16, 0.16]) {
      box("brazier-leg", [0.06, 0.28, 0.06], m.metal, [x, 0.15, 0]);
    }
    mesh(
      "brazier-bowl",
      () => new THREE.CylinderGeometry(0.22, 0.13, 0.13, 10),
      m.metal,
      [0, 0.31, 0],
    );
    mesh("brazier-rim", () => new THREE.TorusGeometry(0.22, 0.025, 9, 20), m.bronze, [0, 0.38, 0], [Math.PI / 2, 0, 0]);
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) mesh("brazier-coal", () => new THREE.DodecahedronGeometry(0.055, 0), m.emberGlow, [Math.sin(angle) * 0.1, 0.4, Math.cos(angle) * 0.1]);
    const flame = mesh(
      "brazier-flame",
      () => new THREE.ConeGeometry(0.12, 0.3, 8),
      m.emberGlow,
      [0, 0.52, 0],
    );
    context.animations.push({ object: flame, kind: "flame", phase: index, baseY: 0.52 });
    group.userData.glow = {
      color: 0xff552d,
      intensity: 3.15,
      distance: 5.8,
      flicker: true,
      height: 0.53,
    };
  } else if (feature === "fountain") {
    mesh(
      "fountain-base",
      () => new THREE.CylinderGeometry(0.38, 0.42, 0.14, 18),
      m.stone,
      [0, 0.07, 0],
    );
    mesh(
      "fountain-water",
      () => new THREE.CylinderGeometry(0.32, 0.32, 0.025, 18),
      m.water,
      [0, 0.15, 0],
    );
    mesh(
      "fountain-column",
      () => new THREE.CylinderGeometry(0.07, 0.11, 0.36, 10),
      m.paleStone,
      [0, 0.33, 0],
    );
    mesh("fountain-upper-bowl", () => new THREE.CylinderGeometry(0.16, 0.08, 0.1, 18), m.paleStone, [0, 0.53, 0]);
    for (const angle of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      mesh("fountain-stream", () => new THREE.CylinderGeometry(0.018, 0.025, 0.26, 8), m.water, [Math.sin(angle) * 0.14, 0.4, Math.cos(angle) * 0.14], [0.45 * Math.cos(angle), angle, 0.45 * Math.sin(angle)]);
    }
    const water = mesh(
      "fountain-spray",
      () => new THREE.SphereGeometry(0.1, 12, 8),
      m.water,
      [0, 0.57, 0],
      [0, 0, 0],
      [1, 1.4, 1],
    );
    context.animations.push({ object: water, kind: "water", phase: index, baseY: 0.57 });
    group.userData.glow = { color: 0x3ac8d6, intensity: 0.9, distance: 3.2 };
  } else if (feature === "banner") {
    mesh("banner-rod", () => new THREE.CylinderGeometry(0.025, 0.025, 0.8, 8), m.metal, [0, 0.82, 0], [0, 0, Math.PI / 2]);
    box("banner-cloth", [0.58, 0.72, 0.04], m.cloth, [0, 0.47, 0]);
    mesh("banner-point", () => new THREE.ConeGeometry(0.29, 0.32, 3), m.cloth, [0, 0.05, 0], [0, 0, Math.PI]);
    mesh("banner-emblem", () => new THREE.CircleGeometry(0.16, 18), m.gold, [0, 0.5, -0.025]);
    mesh("banner-emblem-cutout", () => new THREE.TorusGeometry(0.075, 0.018, 8, 18), m.redCloth, [0, 0.5, -0.035]);
  } else if (feature === "statue") {
    mesh("statue-base", () => new THREE.CylinderGeometry(0.34, 0.4, 0.18, 14), m.darkStone, [0, 0.09, 0]);
    box("statue-pedestal", [0.48, 0.16, 0.42], m.stone, [0, 0.23, 0]);
    box("statue-pelvis", [0.3, 0.16, 0.22], m.paleStone, [0, 0.4, 0]);
    mesh("statue-torso", () => new THREE.CylinderGeometry(0.17, 0.22, 0.36, 10), m.stone, [0, 0.62, 0], [0, 0, 0], [1, 1, 0.78]);
    mesh("statue-chestplate", () => new THREE.CylinderGeometry(0.185, 0.21, 0.2, 10, 1, false, 0, Math.PI), m.bronze, [0, 0.66, -0.02], [0, Math.PI / 2, 0]);
    mesh("statue-head", () => new THREE.SphereGeometry(0.14, 16, 11), m.paleStone, [0, 0.9, 0], [0, 0, 0], [0.86, 1.05, 0.88]);
    mesh("statue-nose", () => new THREE.ConeGeometry(0.03, 0.1, 5), m.paleStone, [0, 0.91, -0.12], [Math.PI / 2, 0, 0]);
    mesh("statue-helmet", () => new THREE.SphereGeometry(0.155, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2), m.bronze, [0, 0.96, 0]);
    mesh("statue-plume", () => new THREE.ConeGeometry(0.065, 0.28, 6), m.redCloth, [0, 1.16, 0]);
    for (const side of [-1, 1]) {
      segment("statue-leg", [side * 0.09, 0.41, 0], [side * 0.12, 0.21, 0], 0.065, m.stone, 12);
      box("statue-foot", [0.15, 0.08, 0.23], m.paleStone, [side * 0.12, 0.23, -0.06]);
      segment("statue-arm", [side * 0.19, 0.73, 0], [side * 0.28, 0.52, -0.01], 0.058, m.stone, 12);
      segment("statue-forearm", [side * 0.28, 0.52, -0.01], [side * 0.23, 0.36, -0.05], 0.05, m.paleStone, 11);
    }
    mesh("statue-shield", () => new THREE.CylinderGeometry(0.25, 0.25, 0.055, 16), m.bronze, [-0.3, 0.55, -0.08], [Math.PI / 2, 0, 0], [0.84, 1, 1.14]);
    mesh("statue-shield-boss", () => new THREE.SphereGeometry(0.075, 12, 8), m.gold, [-0.3, 0.55, -0.12], [0, 0, 0], [1, 0.5, 1]);
    box("statue-sword", [0.055, 0.65, 0.045], m.metal, [0.24, 0.36, -0.08], [0, 0, -0.13]);
    box("statue-sword-guard", [0.2, 0.05, 0.055], m.gold, [0.28, 0.52, -0.08], [0, 0, -0.13]);
  } else if (feature === "urns") {
    addUrn([-0.24, 0.02, 0.05], 1, -0.18);
    addUrn([0.14, 0.02, -0.14], 0.78, 0.24);
    addUrn([0.25, 0.02, 0.2], 0.62, -0.32);
  } else if (feature === "mushrooms") {
    for (const [x, z, size] of [[-0.22, 0.12, 0.8], [0.02, -0.12, 1.15], [0.24, 0.16, 0.65], [-0.05, 0.24, 0.55]] as const) {
      mesh("mushroom-stem", () => new THREE.CylinderGeometry(0.04, 0.065, 0.3, 8), m.paleStone, [x, 0.15 * size, z], [0, 0, 0], [size, size, size]);
      mesh("mushroom-cap", () => new THREE.SphereGeometry(0.14, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), size > 1 ? m.violetGlow : m.cyanGlow, [x, 0.3 * size, z], [0, 0, 0], [size, size * 0.65, size]);
      for (const angle of [0.6, 2.7, 4.8]) mesh("mushroom-spot", () => new THREE.SphereGeometry(0.022, 8, 5), m.linen, [x + Math.sin(angle) * 0.08 * size, 0.34 * size, z + Math.cos(angle) * 0.08 * size], [0, 0, 0], [size, 0.45 * size, size]);
    }
    group.userData.glow = { color: 0x8e75ff, intensity: 1.1, distance: 3.4 };
  } else if (feature === "treasure") {
    box("chest-base", [0.56, 0.28, 0.38], m.darkWood, [0, 0.16, 0]);
    box("chest-lid", [0.58, 0.18, 0.4], m.wood, [0, 0.37, 0], [-0.12, 0, 0]);
    for (const x of [-0.22, 0.22]) {
      box("chest-band", [0.055, 0.48, 0.42], m.gold, [x, 0.25, 0]);
    }
    box("chest-lock", [0.11, 0.14, 0.045], m.gold, [0, 0.28, -0.215]);
    for (const x of [-0.16, -0.05, 0.07, 0.18]) mesh("chest-coins", () => new THREE.CylinderGeometry(0.045, 0.045, 0.014, 10), m.gold, [x, 0.5 + Math.abs(x) * 0.1, -0.02], [Math.PI / 2, 0, x * 2]);
  } else if (feature === "pillar") {
    mesh(
      "pillar-base",
      () => new THREE.CylinderGeometry(0.29, 0.34, 0.12, 12),
      m.stone,
      [0, 0.06, 0],
    );
    mesh(
      "pillar-shaft",
      () => new THREE.CylinderGeometry(0.17, 0.21, 0.7, 12),
      m.paleStone,
      [0, 0.47, 0],
    );
    mesh(
      "pillar-capital",
      () => new THREE.CylinderGeometry(0.32, 0.24, 0.16, 12),
      m.stone,
      [0, 0.9, 0],
    );
    for (let flute = 0; flute < 8; flute += 1) {
      const angle = (flute / 8) * Math.PI * 2;
      mesh("pillar-flute", () => new THREE.CylinderGeometry(0.014, 0.018, 0.68, 6), m.paleStone, [Math.sin(angle) * 0.19, 0.47, Math.cos(angle) * 0.19]);
    }
  } else if (feature === "broken-pillar") {
    mesh("broken-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.14, 9), m.stone, [0, 0.07, 0]);
    mesh("broken-shaft", () => new THREE.CylinderGeometry(0.18, 0.22, 0.48, 9), m.paleStone, [0, 0.36, 0], [0.08, 0, -0.1]);
    for (const angle of [0, 2.1, 4.2]) mesh("broken-cap-shard", () => new THREE.ConeGeometry(0.09, 0.18, 5), m.darkStone, [Math.sin(angle) * 0.1, 0.64, Math.cos(angle) * 0.1], [0.3, angle, 0.2]);
    for (const [x, z] of [[0.28, 0.18], [-0.24, 0.24], [0.18, -0.28]] as const) mesh("pillar-rubble", () => new THREE.DodecahedronGeometry(0.11, 0), m.stone, [x, 0.08, z]);
  } else if (feature === "carved-column") {
    mesh("carved-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.14, 8), m.darkStone, [0, 0.07, 0]);
    mesh("carved-shaft", () => new THREE.CylinderGeometry(0.2, 0.22, 0.78, 8), m.stone, [0, 0.52, 0]);
    for (const y of [0.3, 0.52, 0.74]) mesh("carved-ring", () => new THREE.TorusGeometry(0.22, 0.035, 7, 12), m.gold, [0, y, 0], [Math.PI / 2, 0, 0]);
    for (const y of [0.38, 0.62]) mesh("carved-rune", () => new THREE.TorusGeometry(0.11, 0.015, 7, 14), m.violetGlow, [0, y, -0.19]);
    mesh("carved-cap", () => new THREE.CylinderGeometry(0.34, 0.25, 0.16, 8), m.paleStone, [0, 0.98, 0]);
  } else if (feature === "crystal-pillar") {
    mesh("crystal-pillar-base", () => new THREE.CylinderGeometry(0.3, 0.36, 0.14, 6), m.metal, [0, 0.07, 0]);
    const core = mesh("crystal-pillar-core", () => new THREE.CylinderGeometry(0.18, 0.24, 0.86, 6), m.cyanGlow, [0, 0.55, 0]);
    mesh("crystal-pillar-cap", () => new THREE.OctahedronGeometry(0.28), m.violetGlow, [0, 1.02, 0]);
    for (let prong = 0; prong < 6; prong += 1) {
      const angle = (prong / 6) * Math.PI * 2;
      mesh("crystal-pillar-prong", () => new THREE.ConeGeometry(0.055, 0.32, 6), m.metal, [Math.sin(angle) * 0.24, 0.22, Math.cos(angle) * 0.24], [0.32 * Math.cos(angle), angle, 0.32 * Math.sin(angle)]);
    }
    context.animations.push({ object: core, kind: "crystal", phase: index, baseY: 0.55 });
    group.userData.glow = { color: 0x56e4e5, intensity: 1.65, distance: 4.4 };
  } else if (feature === "bone-column") {
    for (let bone = 0; bone < 8; bone += 1) {
      const angle = (bone / 8) * Math.PI * 2;
      mesh("column-bone", () => new THREE.CylinderGeometry(0.04, 0.055, 0.88, 7), m.bone, [Math.sin(angle) * 0.15, 0.48, Math.cos(angle) * 0.15], [0.06 * Math.sin(angle), angle, 0.06 * Math.cos(angle)]);
    }
    mesh("bone-cap", () => new THREE.TorusGeometry(0.23, 0.075, 7, 14), m.bone, [0, 0.92, 0], [Math.PI / 2, 0, 0]);
    mesh("bone-skull", () => new THREE.SphereGeometry(0.16, 10, 8), m.bone, [0, 1.06, 0]);
    for (const x of [-0.06, 0.06]) mesh("bone-skull-eye", () => new THREE.SphereGeometry(0.032, 8, 6), m.black, [x, 1.08, -0.13]);
  } else if (feature === "bridge") {
    for (let plank = -2; plank <= 2; plank += 1) {
      box(
        "bridge-plank",
        [0.86, 0.07, 0.15],
        plank % 2 === 0 ? m.wood : m.darkWood,
        [0, 0.06 + Math.abs(plank % 2) * 0.015, plank * 0.18],
        [0, plank * 0.012, 0],
      );
    }
    for (const x of [-0.43, 0.43]) {
      for (const z of [-0.36, 0, 0.36]) mesh("bridge-post", () => new THREE.CylinderGeometry(0.022, 0.03, 0.28, 8), m.wood, [x, 0.2, z]);
      mesh("bridge-rope", () => new THREE.CylinderGeometry(0.018, 0.018, 0.82, 8), m.leather, [x, 0.3, 0], [Math.PI / 2, 0, 0]);
    }
  } else if (feature === "trap") {
    mesh("rune-base", () => new THREE.CylinderGeometry(0.39, 0.43, 0.055, 28), m.darkStone, [0, 0.03, 0]);
    const runeSurface = m.violetGlow.clone();
    runeSurface.transparent = true;
    runeSurface.opacity = 0.34;
    runeSurface.depthWrite = false;
    mesh("rune-field", () => new THREE.CircleGeometry(0.35, 32), runeSurface, [0, 0.064, 0], [-Math.PI / 2, 0, 0]);
    for (const radius of [0.18, 0.32]) {
      mesh(`rune-ring-${radius}`, () => new THREE.TorusGeometry(radius, 0.018, 8, 32), radius > 0.2 ? m.violetGlow : m.cyanGlow, [0, 0.075, 0], [Math.PI / 2, 0, 0]).name = "rune-ring";
    }
    for (const angle of [0, Math.PI / 3, Math.PI * 2 / 3]) {
      box("rune-glyph", [0.035, 0.018, 0.55], angle === 0 ? m.cyanGlow : m.violetGlow, [0, 0.078, 0], [0, angle, 0]);
    }
    mesh("rune-core", () => new THREE.OctahedronGeometry(0.095, 0), m.cyanGlow, [0, 0.13, 0], [0, Math.PI / 4, 0], [1, 0.45, 1]);
    for (let rune = 0; rune < 8; rune += 1) {
      const angle = (rune / 8) * Math.PI * 2;
      mesh("rune-marker", () => new THREE.DodecahedronGeometry(0.045, 0), rune % 2 ? m.paleStone : m.bronze, [Math.sin(angle) * 0.4, 0.075, Math.cos(angle) * 0.4], [0, angle, 0]);
    }
    group.userData.glow = { color: 0x916fff, intensity: 1.45, distance: 3.6 };
  } else if (feature === "spike-trap") {
    box("spike-trap-plate", [0.82, 0.045, 0.82], m.darkStone, [0, 0.025, 0]);
    for (const x of [-0.25, 0, 0.25]) {
      for (const z of [-0.25, 0, 0.25]) {
        mesh("spike-socket", () => new THREE.CylinderGeometry(0.075, 0.085, 0.035, 12), m.rust, [x, 0.065, z]);
        mesh("spike", () => new THREE.ConeGeometry(0.052, 0.36, 8), m.metal, [x, 0.245, z]);
      }
    }
    for (const axis of [0, Math.PI / 2]) box("spike-trap-brace", [0.72, 0.025, 0.045], m.bronze, [0, 0.06, 0], [0, axis, 0]);
  } else if (feature === "blade-trap") {
    box("blade-slot", [0.82, 0.055, 0.44], m.darkStone, [0, 0.03, 0]);
    mesh("saw-blade", () => new THREE.CylinderGeometry(0.28, 0.28, 0.045, 24), m.metal, [0, 0.12, 0]);
    mesh("saw-hub", () => new THREE.CylinderGeometry(0.075, 0.09, 0.075, 14), m.bronze, [0, 0.16, 0]);
    for (let tooth = 0; tooth < 16; tooth += 1) {
      const angle = (tooth / 16) * Math.PI * 2;
      const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const toothMesh = mesh("saw-tooth", () => new THREE.ConeGeometry(0.035, 0.13, 4), m.metal, [direction.x * 0.32, 0.13, direction.z * 0.32], [0, 0, 0]);
      toothMesh.quaternion.setFromUnitVectors(UP, direction);
    }
    for (const x of [-0.33, 0.33]) mesh("saw-gear", () => new THREE.CylinderGeometry(0.095, 0.095, 0.035, 12), m.rust, [x, 0.09, 0]);
  } else if (feature === "pressure-plate") {
    box("pressure-frame", [0.78, 0.04, 0.78], m.darkStone, [0, 0.02, 0]);
    box("pressure-center", [0.58, 0.055, 0.58], m.stone, [0, 0.055, 0]);
    for (const x of [-0.24, 0.24]) box("pressure-hinge", [0.08, 0.07, 0.18], m.metal, [x, 0.08, 0.3]);
  } else if (feature === "acid-vent") {
    mesh("vent-base", () => new THREE.CylinderGeometry(0.34, 0.4, 0.09, 12), m.metal, [0, 0.045, 0]);
    for (const [x, z] of [[-0.16, -0.16], [0.16, -0.16], [-0.16, 0.16], [0.16, 0.16]] as const) mesh("vent-nozzle", () => new THREE.CylinderGeometry(0.055, 0.08, 0.18, 10), m.rust, [x, 0.13, z]);
    mesh("acid-core", () => new THREE.CylinderGeometry(0.18, 0.18, 0.035, 16), m.acid, [0, 0.11, 0]);
    group.userData.glow = { color: 0x7de35f, intensity: 0.9, distance: 2.8 };
  } else if (EXPANSION_MODEL_BY_ID[feature as ExpansionProceduralModelId]) {
    const expansionFeature = feature as ExpansionProceduralModelId;
    if (MODEL_REVIEW_REGENERATED_IDS.has(expansionFeature)) {
      buildReviewedExpansionRegeneration(expansionFeature);
    } else {
      buildExpansionModel(expansionFeature);
      if (EXPANSION_MODEL_BY_ID[expansionFeature].category !== "traps") {
        addExpansionSemanticDetails(expansionFeature);
      }
    }
  }

  const reviewId = String(feature);
  if (MODEL_REVIEW_REFINED_IDS.has(reviewId)) addReviewedRefinement(reviewId);
  group.userData.reviewRefined = MODEL_REVIEW_REFINED_IDS.has(reviewId);
  group.userData.reviewRegenerated = MODEL_REVIEW_REGENERATED_IDS.has(reviewId);
  group.userData.reviewRevision = APPLIED_MODEL_REVIEW_SOURCE;

  const quality = FEATURE_MODEL_QUALITY[feature];
  const missingParts = quality.requiredParts.filter(
    (part) => group.getObjectByName(part) === undefined,
  );
  if (missingParts.length > 0) {
    throw new Error(
      `Procedural model ${feature} does not satisfy v${FEATURE_MODEL_STANDARD.version}: missing ${missingParts.join(", ")}`,
    );
  }
  group.userData.modelStandard = FEATURE_MODEL_STANDARD.version;
  group.userData.readableAs = quality.readableAs;
  applyFeatureVariation(group, appearance, fallbackBiome, index);
  return group;
}

export function auditProceduralModelLibrary() {
  const context: FeatureBuildContext = {
    materials: createFeatureMaterials(),
    geometries: new Map<string, THREE.BufferGeometry>(),
    animations: [],
    lightCount: 0,
    allowExternal: false,
  };
  const root = new THREE.Group();
  const auditAppearance: TileFeatureConfig = {
    biome: "stone",
    hue: 0,
    saturation: 100,
    rotation: 0,
    variation: 0,
    variant: 0,
  };
  const results = (Object.keys(FEATURE_MODEL_QUALITY) as ProceduralModelId[]).map(
    (modelId, modelIndex) => {
      const model = createFeatureModel(
        modelId,
        context,
        modelIndex,
        auditAppearance,
        "stone",
      );
      root.add(model);
      let meshCount = 0;
      let vertexCount = 0;
      const materialColors = new Set<number>();
      const geometryParts: string[] = [];
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        meshCount += 1;
        vertexCount += object.geometry.getAttribute("position")?.count ?? 0;
        object.geometry.computeBoundingBox();
        const geometrySize = object.geometry.boundingBox?.getSize(new THREE.Vector3());
        const rounded = (value: number) => Math.round(value * 1000) / 1000;
        geometryParts.push(
          JSON.stringify({
            name: object.name,
            type: object.geometry.type,
            size: geometrySize
              ? [rounded(geometrySize.x), rounded(geometrySize.y), rounded(geometrySize.z)]
              : [],
            vertices: object.geometry.getAttribute("position")?.count ?? 0,
            indices: object.geometry.index?.count ?? 0,
            position: object.position.toArray().map(rounded),
            quaternion: object.quaternion.toArray().map(rounded),
            scale: object.scale.toArray().map(rounded),
          }),
        );
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (material instanceof THREE.MeshStandardMaterial) {
            materialColors.add(material.color.getHex());
          }
        }
      });
      if (meshCount < FEATURE_MODEL_QUALITY[modelId].requiredParts.length) {
        throw new Error(`Procedural model ${modelId} does not contain enough modeled parts`);
      }
      return {
        id: modelId,
        readableAs: FEATURE_MODEL_QUALITY[modelId].readableAs,
        requiredParts: [...FEATURE_MODEL_QUALITY[modelId].requiredParts],
        meshCount,
        vertexCount,
        distinctMaterialColors: materialColors.size,
        geometrySignature: geometryParts.sort().join("|"),
        reviewRefined: model.userData.reviewRefined === true,
        reviewRegenerated: model.userData.reviewRegenerated === true,
        reviewDetailCount: Number(model.userData.reviewDetailCount ?? 0),
        reviewRevision: String(model.userData.reviewRevision ?? ""),
      };
    },
  );
  root.userData.ownedMaterials = Object.values(context.materials);
  root.userData.ownedGeometries = [...context.geometries.values()];
  disposeObjectTree(root);
  return results;
}

export function auditFeatureModelAssignments() {
  return (Object.keys(FEATURE_MODEL_QUALITY) as ProceduralModelId[])
    .filter((id) => !MODEL_REVIEW_DELETED_IDS.has(String(id)))
    .map((id) => {
      const renderer = featureModelSource(String(id));
      const exactModel =
        renderer === "external" ? runtimeModelSpec(String(id)) : undefined;
      const expansion = EXPANSION_MODEL_BY_ID[id as ExpansionProceduralModelId];
      return {
        id: String(id),
        renderer,
        modelName:
          exactModel?.sourceAssetLabel ?? FEATURE_MODEL_QUALITY[id].readableAs,
        readableAs: FEATURE_MODEL_QUALITY[id].readableAs,
        category: expansion?.category ?? "core",
        archetype: expansion?.archetype ?? "bespoke-core",
      };
    });
}

export async function renderModelPreviewDataUrl(
  feature: string,
  biome: BiomeId = "stone",
  rotationDegrees = 0,
): Promise<string> {
  const runtime =
    featureModelSource(feature) === "external"
      ? runtimeModelSpec(feature)
      : undefined;
  if (runtime) {
    await Promise.all(
      runtime.parts.map((part) => {
        const loaded = requestRuntimeAsset(part);
        if (loaded) return Promise.resolve(loaded);
        const pending = runtimeAssetLoads.get(part.url);
        if (!pending) {
          return Promise.reject(
            new Error(`Unable to start preview asset load for ${part.url}`),
          );
        }
        return pending;
      }),
    );
  }

  const width = 360;
  const height = 240;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x081117);
  const camera = new THREE.PerspectiveCamera(34, width / height, 0.01, 120);
  const hemisphere = new THREE.HemisphereLight(0xdaf6ff, 0x17232a, 2.45);
  const key = new THREE.DirectionalLight(0xfff2d5, 4.2);
  key.position.set(-3.5, 6.5, 4.5);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  const fill = new THREE.DirectionalLight(0x65d9ff, 2.1);
  fill.position.set(4.5, 3.5, -3.5);
  scene.add(hemisphere, key, fill);

  const context: FeatureBuildContext = {
    materials: createFeatureMaterials(),
    geometries: new Map<string, THREE.BufferGeometry>(),
    animations: [],
    lightCount: 0,
    allowExternal: true,
  };
  const appearance: TileFeatureConfig = {
    biome,
    hue: 0,
    saturation: 100,
    rotation: 0,
    variation: 12,
    variant: placementVariant(feature, 0),
    modelSource: featureModelSource(feature),
  };
  const model = createFeatureModel(
    feature as NonNullable<Tile["feature"]> | LightFeature,
    context,
    0,
    appearance,
    biome,
  );
  model.rotation.y += THREE.MathUtils.degToRad(rotationDegrees) - 0.58;
  scene.add(model);
  model.updateMatrixWorld(true);
  let bounds = new THREE.Box3().setFromObject(model);
  if (bounds.isEmpty()) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw new Error(`Model ${feature} produced an empty preview`);
  }
  const center = bounds.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= bounds.min.y;
  model.updateMatrixWorld(true);
  bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z, 0.55);

  const groundMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(BIOME_TINT[biome]).multiplyScalar(0.32),
    roughness: 0.92,
    metalness: 0,
  });
  const groundGeometry = new THREE.CircleGeometry(radius * 1.28, 48);
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.025;
  ground.receiveShadow = true;
  scene.add(ground);

  camera.position.set(radius * 1.55, radius * 1.18, radius * 1.85);
  camera.lookAt(0, Math.max(0.18, size.y * 0.42), 0);
  renderer.render(scene, camera);
  const result = canvas.toDataURL("image/webp", 0.88);

  scene.remove(model, ground);
  model.userData.ownedMaterials = Object.values(context.materials);
  model.userData.ownedGeometries = [...context.geometries.values()];
  disposeObjectTree(model);
  groundGeometry.dispose();
  groundMaterial.dispose();
  key.shadow.map?.dispose();
  renderer.renderLists.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return result;
}

function applyFeatureVariation(
  group: THREE.Group,
  appearance: TileFeatureConfig | undefined,
  fallbackBiome: BiomeId,
  index: number,
) {
  const biome = appearance?.biome ?? fallbackBiome;
  const variant = appearance?.variant ?? index * 17 + 11;
  const strength = clamp((appearance?.variation ?? 45) / 100, 0, 1);
  const hueShift = clamp(appearance?.hue ?? 0, -180, 180) / 360;
  const saturationScale = clamp((appearance?.saturation ?? 100) / 100, 0, 2);
  const random = (salt: number) => {
    const value = Math.sin((variant + salt * 97.13) * 12.9898) * 43758.5453;
    return value - Math.floor(value);
  };
  const width = 1 + (random(1) - 0.5) * 0.24 * strength;
  const height = 1 + (random(2) - 0.5) * 0.28 * strength;
  const depth = 1 + (random(3) - 0.5) * 0.24 * strength;
  group.scale.multiply(new THREE.Vector3(width, height, depth));
  group.rotation.y += (random(4) - 0.5) * 0.34 * strength;

  const biomeTint = new THREE.Color(BIOME_TINT[biome]);
  let childIndex = 0;
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    childIndex += 1;
    const materials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    const varied = materials.map((source) => {
      if (!(source instanceof THREE.MeshStandardMaterial)) return source;
      const material = source.clone();
      const hsl = { h: 0, s: 0, l: 0 };
      material.color.getHSL(hsl);
      material.color.setHSL(
        (hsl.h + hueShift + 1) % 1,
        clamp(hsl.s * saturationScale, 0, 1),
        clamp(hsl.l * (0.9 + random(childIndex + 12) * 0.2), 0.03, 0.92),
      );
      const colorRole = (source.userData.featureColorRole ?? "fixed") as FeatureColorRole;
      const biomeInfluence =
        colorRole === "biome"
          ? FEATURE_MODEL_STANDARD.biomeTint +
            (biome === "fey" || biome === "blight" ? 0.12 : 0) +
            strength * 0.08
          : colorRole === "accent"
            ? FEATURE_MODEL_STANDARD.accentTint + strength * 0.03
            : 0;
      if (biomeInfluence > 0) material.color.lerp(biomeTint, biomeInfluence);
      if (material.emissive.getHex() !== 0) {
        material.emissive.offsetHSL(hueShift, (saturationScale - 1) * 0.18, 0);
      } else if (biome === "fey" || biome === "crystal") {
        material.emissive.copy(biomeTint).multiplyScalar(0.16);
        material.emissiveIntensity = 0.42;
      }
      if (biome === "blight") material.color.multiplyScalar(0.78);
      material.roughness = clamp(
        material.roughness + (random(childIndex + 31) - 0.5) * 0.18 * strength,
        0.04,
        1,
      );
      return material;
    });
    object.material = Array.isArray(object.material) ? varied : varied[0];
    object.rotation.y += (random(childIndex + 60) - 0.5) * 0.08 * strength;
    object.position.x += (random(childIndex + 80) - 0.5) * 0.035 * strength;
    object.position.z += (random(childIndex + 100) - 0.5) * 0.035 * strength;
  });
}

function createHoverRoot() {
  const root = new THREE.Group();
  root.name = "Hovered tile";
  const geometry = new THREE.BoxGeometry(0.98, 0.035, 0.98);
  const fill = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: 0x6affee,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  fill.renderOrder = 20;
  root.add(fill);
  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry),
    new THREE.LineBasicMaterial({
      color: 0x8ffff4,
      transparent: true,
      opacity: 0.95,
    }),
  );
  outline.renderOrder = 21;
  root.add(outline);
  root.visible = false;
  return root;
}

function syncSelectionRoot(
  state: SceneState,
  floor: DungeonFloor,
  selected: ReadonlySet<number>,
) {
  if (state.selectionRoot) {
    state.scene.remove(state.selectionRoot);
    disposeObjectTree(state.selectionRoot);
  }
  const root = createTileOverlayRoot(
    state,
    floor,
    selected,
    "Selection overlays",
    0x56e4dd,
    0xc7fffb,
    0.24,
  );
  state.scene.add(root);
  state.selectionRoot = root;
}

function syncPaintPreviewRoot(
  state: SceneState,
  floor: DungeonFloor,
  selected: ReadonlySet<number>,
) {
  clearPaintPreviewRoot(state);
  const root = createTileOverlayRoot(
    state,
    floor,
    selected,
    "Pending paint stroke",
    0x58bfff,
    0xe2f6ff,
    0.3,
  );
  state.scene.add(root);
  state.paintPreviewRoot = root;
}

function clearPaintPreviewRoot(state: SceneState) {
  if (!state.paintPreviewRoot) return;
  state.scene.remove(state.paintPreviewRoot);
  disposeObjectTree(state.paintPreviewRoot);
  state.paintPreviewRoot = null;
}

function createTileOverlayRoot(
  state: SceneState,
  floor: DungeonFloor,
  selected: ReadonlySet<number>,
  name: string,
  fillColor: THREE.ColorRepresentation,
  outlineColor: THREE.ColorRepresentation,
  opacity: number,
) {
  const root = new THREE.Group();
  root.name = name;
  const indices = [...selected].filter(
    (index) => Number.isInteger(index) && index >= 0 && index < floor.tiles.length,
  );
  if (indices.length === 0) return root;
  const geometry = new THREE.BoxGeometry(0.9, 0.038, 0.9);
  const fillMaterial = new THREE.MeshBasicMaterial({
    color: fillColor,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const outlineMaterial = new THREE.MeshBasicMaterial({
    color: outlineColor,
    transparent: true,
    opacity: 0.82,
    wireframe: true,
    depthWrite: false,
  });
  const fill = new THREE.InstancedMesh(geometry, fillMaterial, indices.length);
  const outline = new THREE.InstancedMesh(geometry, outlineMaterial, indices.length);
  const matrix = new THREE.Matrix4();
  indices.forEach((index, instanceIndex) => {
    const x = index % floor.width;
    const y = Math.floor(index / floor.width);
    matrix.makeTranslation(
      tileWorldX(x, floor.width),
      tileSurfaceY(floor.tiles[index], state.groundHeight) + 0.06,
      tileWorldZ(y, floor.height),
    );
    fill.setMatrixAt(instanceIndex, matrix);
    outline.setMatrixAt(instanceIndex, matrix);
  });
  fill.instanceMatrix.needsUpdate = true;
  outline.instanceMatrix.needsUpdate = true;
  fill.renderOrder = 12;
  outline.renderOrder = 13;
  root.add(fill, outline);
  return root;
}

function syncPlacementPreviewRoot(
  state: SceneState,
  floor: DungeonFloor,
  hoveredIndex: number | null,
  props: DungeonViewport3DProps,
) {
  if (state.previewRoot) {
    state.scene.remove(state.previewRoot);
    disposeObjectTree(state.previewRoot);
    state.previewRoot = null;
  }
  if (hoveredIndex === null) return;
  const isRoomPreview = props.tool === "room" && Boolean(props.roomPreview);
  const isFeaturePreview =
    Boolean(props.featurePreview) &&
    ["feature", "lighting", "door", "connector", "dungeon-entrance", "dungeon-exit"].includes(
      props.tool,
    );
  if (!isRoomPreview && !isFeaturePreview) return;
  const centerX = hoveredIndex % floor.width;
  const centerY = Math.floor(hoveredIndex / floor.width);
  const preview = props.roomPreview;
  const featurePreview = props.featurePreview;
  const placement = snapshotFeaturePlacement(featurePreview);
  const previewFootprint = featurePreview
    ? rotatedFootprint(featurePreview.id, featurePreview.rotation)
    : { width: preview?.width ?? 1, height: preview?.height ?? 1 };
  const startX = centerX - Math.floor((previewFootprint.width - 1) / 2);
  const startY = centerY - Math.floor((previewFootprint.height - 1) / 2);
  const cells: Array<{ x: number; y: number }> = [];
  let valid = featurePreview
    ? props.tool === "connector"
      ? connectorPlacementIsValid(
          floor,
          hoveredIndex,
          featurePreview.id as ConnectorKind,
          true,
          featurePreview.rotation,
        )
      : featurePlacementIsValid(
          floor,
          hoveredIndex,
          featurePreview.id,
          featurePreview.rotation,
          featurePreview.kind,
        )
    : true;
  for (let y = 0; y < previewFootprint.height; y += 1) {
    for (let x = 0; x < previewFootprint.width; x += 1) {
      if (
        preview &&
        !insidePreviewShape(x, y, previewFootprint.width, previewFootprint.height, preview.shape)
      ) {
        continue;
      }
      const mapX = startX + x;
      const mapY = startY + y;
      cells.push({ x: mapX, y: mapY });
      if (mapX < 0 || mapY < 0 || mapX >= floor.width || mapY >= floor.height) valid = false;
    }
  }
  const root = new THREE.Group();
  root.name = featurePreview ? `${featurePreview.id} placement preview` : "Room placement preview";
  if (placement) {
    root.userData.featureId = placement.id;
    root.userData.modelSource = placement.modelSource;
  }
  const material = new THREE.MeshBasicMaterial({
    color: valid ? 0x52e4d6 : 0xff5f63,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.9, 0.045, 0.9),
    material,
    cells.length,
  );
  const matrix = new THREE.Matrix4();
  cells.forEach((cell, instanceIndex) => {
    const inside =
      cell.x >= 0 && cell.y >= 0 && cell.x < floor.width && cell.y < floor.height;
    const tile = inside ? floor.tiles[cell.y * floor.width + cell.x] : undefined;
    matrix.makeTranslation(
      tileWorldX(cell.x, floor.width),
      tile ? tileSurfaceY(tile, state.groundHeight) + 0.085 : state.groundHeight + 0.085,
      tileWorldZ(cell.y, floor.height),
    );
    mesh.setMatrixAt(instanceIndex, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.renderOrder = 18;
  root.add(mesh);
  if (featurePreview && placement) {
    const previewContext: FeatureBuildContext = {
      materials: createFeatureMaterials(),
      geometries: new Map(),
      animations: [],
      lightCount: 0,
      allowExternal: true,
      onAssetReady: state.requestAssetRebuild,
    };
    const anchorTile = floor.tiles[hoveredIndex];
    const ghost = createFeatureModel(
      placement.id as NonNullable<Tile["feature"]> | LightFeature,
      previewContext,
      hoveredIndex,
      placement.appearance
        ? {
            ...placement.appearance,
            variant: placementVariant(placement.id, hoveredIndex),
            modelSource: placement.modelSource,
          }
        : {
            biome: anchorTile?.biome ?? "stone",
            hue: 0,
            saturation: 100,
            rotation: placement.rotation,
            variation: 0,
            variant: placementVariant(placement.id, hoveredIndex),
            modelSource: placement.modelSource,
          },
      anchorTile?.biome ?? "stone",
    );
    ghost.position.set(
      (tileWorldX(startX, floor.width) +
        tileWorldX(startX + previewFootprint.width - 1, floor.width)) /
        2,
      anchorTile ? tileSurfaceY(anchorTile, state.groundHeight) + 0.02 : state.groundHeight,
      (tileWorldZ(startY, floor.height) +
        tileWorldZ(startY + previewFootprint.height - 1, floor.height)) /
        2,
    );
    const automaticWallMount =
      placement.id === "wall-mounted-dart-launcher"
        ? wallSconceMountAngle(floor, hoveredIndex)
        : undefined;
    ghost.rotation.y =
      automaticWallMount ?? THREE.MathUtils.degToRad(placement.rotation);
    if (automaticWallMount !== undefined) {
      ghost.position.x += Math.sin(automaticWallMount) * 0.19;
      ghost.position.z += Math.cos(automaticWallMount) * 0.19;
    }
    const tint = new THREE.Color(valid ? 0x73fff0 : 0xff7075);
    ghost.traverse((object) => {
      const renderable = object as THREE.Object3D & {
        material?: THREE.Material | THREE.Material[];
      };
      if (!renderable.material) return;
      const materials = Array.isArray(renderable.material)
        ? renderable.material
        : [renderable.material];
      const ghostMaterials = materials.map((source) => {
        const material = source.clone();
        material.transparent = true;
        material.opacity = 0.48;
        material.depthWrite = false;
        if ("color" in material && material.color instanceof THREE.Color) {
          material.color.lerp(tint, 0.42);
        }
        return material;
      });
      renderable.material = Array.isArray(renderable.material)
        ? ghostMaterials
        : ghostMaterials[0];
      object.renderOrder = 19;
    });
    root.add(ghost);
  }
  state.scene.add(root);
  state.previewRoot = root;
}

function clearPlacementPreviewRoot(state: SceneState) {
  if (!state.previewRoot) return;
  state.scene.remove(state.previewRoot);
  disposeObjectTree(state.previewRoot);
  state.previewRoot = null;
}

function syncMovePlacementPreviewRoot(
  state: SceneState,
  floor: DungeonFloor,
  drag: MovePlacementDrag,
  props: DungeonViewport3DProps,
) {
  const previewFloor = clearFeatureFootprints(
    floor,
    [drag.sourceAnchorIndex],
    drag.layer,
  );
  syncPlacementPreviewRoot(state, previewFloor, drag.targetHit.index, {
    ...props,
    floor: previewFloor,
    tool: CONNECTOR_PREVIEW_IDS.has(drag.placement.id)
      ? "connector"
      : "feature",
    featurePreview: drag.placement,
  });
}

function updateCamera(state: SceneState, delta: number) {
  const difference = state.desiredViewBlend - state.viewBlend;
  if (Math.abs(difference) < 0.0001) {
    state.viewBlend = state.desiredViewBlend;
  } else {
    state.viewBlend += difference * (1 - Math.exp(-delta * 8.5));
  }
  const blend = smoothstep(state.viewBlend);
  const orbitDistance = CAMERA_DISTANCE;
  const orbitOffset = new THREE.Vector3(
    Math.sin(state.orbitYaw) * Math.cos(state.orbitPitch) * orbitDistance,
    Math.sin(state.orbitPitch) * orbitDistance,
    Math.cos(state.orbitYaw) * Math.cos(state.orbitPitch) * orbitDistance,
  );
  const threeDimensionalOffset =
    state.cameraMode === "orbit" ? orbitOffset : ISO_OFFSET;
  const offset = TOP_OFFSET.clone().lerp(threeDimensionalOffset, blend);
  const threeDimensionalQuaternion =
    state.cameraMode === "orbit"
      ? ORBIT_QUATERNION.setFromRotationMatrix(
          CAMERA_LOOK_MATRIX.lookAt(threeDimensionalOffset, ORIGIN, UP),
        )
      : ISO_QUATERNION;
  state.camera.position.copy(state.cameraTarget).add(offset);
  state.camera.quaternion.slerpQuaternions(
    TOP_QUATERNION,
    threeDimensionalQuaternion,
    blend,
  );
  state.camera.updateMatrixWorld();
}

function updateWalls(state: SceneState, visibility: WallVisibility) {
  const topPlanScale = 0.35;
  const heightScale = THREE.MathUtils.lerp(topPlanScale, 1, smoothstep(state.viewBlend));
  const toCamera = state.camera.position.clone().sub(state.cameraTarget);
  toCamera.y = 0;
  if (toCamera.lengthSq() > 0.0001) toCamera.normalize();
  for (const wall of state.walls) {
    if (wall.kind === "elevation") {
      wall.mesh.scale.y = wall.height;
      wall.mesh.position.y = wall.bottom + wall.height / 2;
      wall.mesh.visible = true;
      continue;
    }
    wall.mesh.scale.y = wall.height * heightScale;
    wall.mesh.position.y = wall.bottom + (wall.height * heightScale) / 2;
    if (visibility === "hidden") {
      wall.mesh.visible = false;
    } else if (visibility === "full") {
      wall.mesh.visible = true;
    } else if (state.viewBlend < 0.16) {
      wall.mesh.visible = true;
    } else {
      wall.mesh.visible = wall.normal.dot(toCamera) <= 0.08;
    }
  }
}

function updateAnimations(state: SceneState, time: number) {
  for (const animation of state.animatedObjects) {
    const wave = Math.sin(time * 2.2 + animation.phase);
    if (animation.kind === "portal") {
      animation.object.rotation.z = time * 0.42 + animation.phase;
    } else if (animation.kind === "crystal") {
      animation.object.scale.y = 1 + wave * 0.025;
      animation.object.position.y = animation.baseY + wave * 0.012;
    } else if (animation.kind === "flame") {
      animation.object.scale.set(1 - wave * 0.08, 1 + wave * 0.12, 1 - wave * 0.08);
      animation.object.position.y = animation.baseY + wave * 0.018;
    } else {
      animation.object.position.y = animation.baseY + wave * 0.022;
      animation.object.scale.x = 1 + wave * 0.06;
      animation.object.scale.z = 1 + wave * 0.06;
    }
  }
  for (const animation of state.animatedMaterials) {
    if (animation.kind === "water" && animation.material instanceof THREE.MeshPhysicalMaterial) {
      const ripple = Math.sin(time * 1.3) * Math.min(0.035, animation.baseOpacity * 0.08);
      animation.material.opacity = clamp(animation.baseOpacity + ripple, 0.1, 1);
    } else if (animation.kind === "lava") {
      animation.material.emissiveIntensity =
        animation.baseEmissiveIntensity * (1 + Math.sin(time * 2.1) * 0.1);
    }
  }
  for (const animation of state.animatedLights) {
    const broadWave = Math.sin(time * animation.speed + animation.phase);
    const fineWave = Math.sin(time * animation.speed * 2.71 + animation.phase * 0.53);
    const variation = broadWave * 0.7 + fineWave * 0.3;
    animation.light.intensity =
      animation.baseIntensity * (1 + variation * animation.amount);
  }
}

function resizeRenderer(state: SceneState) {
  const rect = state.canvas.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  state.renderer.setPixelRatio(pixelRatio);
  state.renderer.setSize(width, height, false);
  const aspect = width / height;
  state.camera.left = (-state.viewHeight * aspect) / 2;
  state.camera.right = (state.viewHeight * aspect) / 2;
  state.camera.top = state.viewHeight / 2;
  state.camera.bottom = -state.viewHeight / 2;
  state.camera.updateProjectionMatrix();
  state.projectionDirty = false;
}

function computeFitHeight(state: SceneState, floor: DungeonFloor) {
  const rect = state.canvas.getBoundingClientRect();
  const aspect = Math.max(0.4, rect.width / Math.max(1, rect.height));
  const topFit = Math.max(floor.height + 7, (floor.width + 7) / aspect);
  const isoFit = Math.max(
    (floor.width + floor.height) * 0.54,
    ((floor.width + floor.height) * 0.72) / aspect,
  );
  return Math.max(10, topFit, isoFit);
}

function raycastTile(
  state: SceneState,
  clientX: number,
  clientY: number,
  floor: DungeonFloor,
): TileHit | null {
  if (!state.pickMesh) return null;
  const rect = state.canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const pointer = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  state.raycaster.setFromCamera(pointer, state.camera);
  const intersection = state.raycaster.intersectObject(state.pickMesh, false)[0];
  const index = intersection?.instanceId;
  if (index === undefined || index < 0 || index >= floor.tiles.length) return null;
  return {
    index,
    x: index % floor.width,
    y: Math.floor(index / floor.width),
  };
}

function clientToGround(
  state: SceneState,
  clientX: number,
  clientY: number,
  camera: THREE.Camera,
) {
  const rect = state.canvas.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  state.raycaster.setFromCamera(pointer, camera);
  return state.raycaster.ray.intersectPlane(
    new THREE.Plane(UP, 0),
    new THREE.Vector3(),
  );
}

function brushIndices(floor: DungeonFloor, center: TileHit, brushRadius: number) {
  const radius = Math.max(0, Math.round(brushRadius) - 1);
  const result: number[] = [];
  for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
    for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
      if (offsetX * offsetX + offsetY * offsetY > radius * radius) continue;
      const x = center.x + offsetX;
      const y = center.y + offsetY;
      if (x < 0 || y < 0 || x >= floor.width || y >= floor.height) continue;
      result.push(y * floor.width + x);
    }
  }
  return result;
}

function brushSizeForTool(tool: ViewportTool, brushRadius: number) {
  return ["room", "connector", "door", "dungeon-entrance", "dungeon-exit", "feature", "lighting"].includes(tool)
    ? 1
    : brushRadius;
}

function supportsPaintStroke(tool: ViewportTool) {
  return !["room", "connector", "door", "dungeon-entrance", "dungeon-exit", "feature", "lighting"].includes(tool);
}

function isSelectionTool(tool: ViewportTool) {
  return tool === "select" || tool.startsWith("select-");
}

function tileLine(from: TileHit, to: TileHit) {
  const result: TileHit[] = [];
  let x = from.x;
  let y = from.y;
  const deltaX = Math.abs(to.x - from.x);
  const deltaY = Math.abs(to.y - from.y);
  const stepX = from.x < to.x ? 1 : -1;
  const stepY = from.y < to.y ? 1 : -1;
  let error = deltaX - deltaY;
  while (true) {
    result.push({ index: -1, x, y });
    if (x === to.x && y === to.y) break;
    const doubled = error * 2;
    if (doubled > -deltaY) {
      error -= deltaY;
      x += stepX;
    }
    if (doubled < deltaX) {
      error += deltaX;
      y += stepY;
    }
  }
  return result;
}

function selectByMode(
  floor: DungeonFloor,
  hit: TileHit,
  mode: "rectangle" | "room" | "connected",
  base: Set<number>,
) {
  const result = new Set(base);
  const tile = floor.tiles[hit.index];
  if (!tile) return result;
  if (mode === "room") {
    if (!tile.roomId) {
      result.add(hit.index);
      return result;
    }
    floor.tiles.forEach((candidate, index) => {
      if (candidate.roomId === tile.roomId) result.add(index);
    });
    return result;
  }
  if (mode === "connected") {
    if (tile.kind === "void") return result;
    const queue = [hit.index];
    const visited = new Set<number>();
    while (queue.length) {
      const index = queue.pop();
      if (index === undefined || visited.has(index)) continue;
      visited.add(index);
      const candidate = floor.tiles[index];
      if (
        candidate.kind === "void" ||
        candidate.kind !== tile.kind ||
        candidate.biome !== tile.biome ||
        candidate.floorStyle !== tile.floorStyle ||
        candidate.elevation !== tile.elevation
      ) {
        continue;
      }
      result.add(index);
      const x = index % floor.width;
      const y = Math.floor(index / floor.width);
      if (x > 0) queue.push(index - 1);
      if (x < floor.width - 1) queue.push(index + 1);
      if (y > 0) queue.push(index - floor.width);
      if (y < floor.height - 1) queue.push(index + floor.width);
    }
    return result;
  }
  result.add(hit.index);
  return result;
}

function insidePreviewShape(
  x: number,
  y: number,
  width: number,
  height: number,
  shape: "rect" | "round" | "cross",
) {
  if (shape === "rect") return true;
  if (shape === "cross") {
    const verticalWidth = Math.max(1, Math.ceil(width / 3));
    const horizontalHeight = Math.max(1, Math.ceil(height / 3));
    return (
      Math.abs(x - (width - 1) / 2) < verticalWidth / 2 ||
      Math.abs(y - (height - 1) / 2) < horizontalHeight / 2
    );
  }
  const radiusX = Math.max(1, (width - 1) / 2);
  const radiusY = Math.max(1, (height - 1) / 2);
  const normalizedX = (x - (width - 1) / 2) / radiusX;
  const normalizedY = (y - (height - 1) / 2) / radiusY;
  return normalizedX * normalizedX + normalizedY * normalizedY <= 1.08;
}

function disposeObjectTree(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (object instanceof THREE.PointLight) {
      object.shadow.map?.dispose();
    }
    const renderable = object as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (renderable.geometry && !object.userData.sharedExternalGeometry) {
      geometries.add(renderable.geometry);
    }
    if (Array.isArray(renderable.material)) {
      for (const material of renderable.material) materials.add(material);
    } else if (renderable.material) {
      materials.add(renderable.material);
    }
  });
  for (const material of (root.userData.ownedMaterials ?? []) as THREE.Material[]) {
    materials.add(material);
  }
  for (const geometry of (root.userData.ownedGeometries ?? []) as THREE.BufferGeometry[]) {
    geometries.add(geometry);
  }
  for (const material of materials) {
    if (!material.userData.retainTextures) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
  for (const geometry of geometries) geometry.dispose();
}

function cameraQuaternionForOffset(offset: THREE.Vector3, up: THREE.Vector3) {
  const camera = new THREE.PerspectiveCamera();
  camera.position.copy(offset);
  camera.up.copy(up);
  camera.lookAt(0, 0, 0);
  return camera.quaternion.clone();
}

function tileWorldX(x: number, width: number) {
  return x - (width - 1) / 2;
}

function tileWorldZ(y: number, height: number) {
  return y - (height - 1) / 2;
}

function tileSurfaceY(tile: Tile, groundHeight: number) {
  return tile.kind === "void" ? groundHeight + 0.025 : tile.elevation * ELEVATION_STEP;
}

function clampCameraTarget(target: THREE.Vector3, floor: DungeonFloor) {
  target.x = clamp(target.x, -floor.width / 2 - 8, floor.width / 2 + 8);
  target.z = clamp(target.z, -floor.height / 2 - 8, floor.height / 2 + 8);
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function normalizePlacementRotation(rotation: number) {
  return ((Math.round(rotation / 15) * 15) % 360 + 360) % 360;
}

function smoothstep(value: number) {
  const normalized = clamp(value, 0, 1);
  return normalized * normalized * (3 - 2 * normalized);
}

function clampIndex(value: number, length: number, fallback: number) {
  if (!Number.isInteger(value) || value < 0 || value >= length) return fallback;
  return value;
}

export default DungeonViewport3D;
