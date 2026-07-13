import { BIOMES } from "@/lib/dungeon";
import {
  FEATURE_CATEGORIES,
  FEATURE_DEFINITIONS,
} from "@/lib/editor-catalog";
import {
  MODEL_REVIEW_REFINED_IDS,
  MODEL_REVIEW_REGENERATED_IDS,
} from "@/lib/applied-model-review";
import { runtimeModelSpec } from "@/lib/model-catalog";

export type ModelReviewRenderer = "external" | "procedural";

export interface ModelReviewCatalogItem {
  key: string;
  id: string;
  label: string;
  description: string;
  category: string;
  kind: "object" | "light" | "structure" | "connector";
  collection: "core" | "expansion";
  renderer: ModelReviewRenderer;
  sourceLabel: string;
}

export interface ModelReviewSelection {
  key: string;
  id: string;
  originalName: string;
  rename: {
    enabled: boolean;
    value: string;
  };
  increaseGeometryComplexity: boolean;
  regenerateFromScratch: boolean;
  delete: boolean;
  biome: string;
  category: string;
}

export interface ModelReviewFile {
  schemaVersion: 1;
  kind: "mythgrid-model-review";
  generatedAt: string;
  modelCount: number;
  categories: string[];
  models: Array<
    ModelReviewSelection & {
      renderer: ModelReviewRenderer;
      sourceLabel: string;
    }
  >;
}

const SPECIAL_MODELS: ReadonlyArray<
  Omit<ModelReviewCatalogItem, "renderer" | "sourceLabel">
> = [
  {
    key: "structure:door",
    id: "door",
    label: "Door",
    description: "Configurable dungeon doorway",
    category: "structures",
    kind: "structure",
    collection: "core",
  },
  {
    key: "structure:dungeon-entrance",
    id: "dungeon-entrance",
    label: "Dungeon entrance",
    description: "Fortified dungeon entry structure",
    category: "structures",
    kind: "structure",
    collection: "core",
  },
  {
    key: "structure:dungeon-exit",
    id: "dungeon-exit",
    label: "Dungeon exit",
    description: "Illuminated dungeon exit structure",
    category: "structures",
    kind: "structure",
    collection: "core",
  },
  ...[
    ["stairs-up", "Stairs up", "Ascending linked-level stairs"],
    ["stairs-down", "Stairs down", "Descending linked-level stairs"],
    ["ladder", "Ladder", "Vertical linked-level ladder"],
    ["hole", "Floor opening", "Open vertical passage between levels"],
    ["portal", "Portal", "Magical linked-level passage"],
    ["arch", "Stone arch", "Open architectural passage"],
  ].map(([id, label, description]) => ({
    key: `connector:${id}`,
    id,
    label,
    description,
    category: "connectors",
    kind: "connector" as const,
    collection: "core" as const,
  })),
];

function withRenderer(
  item: Omit<ModelReviewCatalogItem, "renderer" | "sourceLabel">,
): ModelReviewCatalogItem {
  const runtime = runtimeModelSpec(item.id);
  const reviewedProcedural =
    MODEL_REVIEW_REFINED_IDS.has(item.id) ||
    MODEL_REVIEW_REGENERATED_IDS.has(item.id);
  return {
    ...item,
    renderer: runtime && !reviewedProcedural ? "external" : "procedural",
    sourceLabel:
      runtime && !reviewedProcedural
        ? runtime.sourceAssetLabel
        : "MYTHGRID procedural model",
  };
}

export const MODEL_REVIEW_CATALOG: readonly ModelReviewCatalogItem[] = [
  ...FEATURE_DEFINITIONS.map((feature) =>
    withRenderer({
      key: feature.key,
      id: String(feature.id),
      label: feature.label,
      description: feature.description,
      category: feature.category,
      kind: feature.kind,
      collection: feature.collection,
    }),
  ),
  ...SPECIAL_MODELS.map(withRenderer),
].sort(
  (left, right) =>
    left.category.localeCompare(right.category) ||
    left.label.localeCompare(right.label),
);

export const MODEL_REVIEW_BIOMES = [
  { id: "any", label: "Any biome" },
  ...BIOMES.map((biome) => ({ id: biome.id, label: biome.label })),
];

export const MODEL_REVIEW_CATEGORIES = [
  ...FEATURE_CATEGORIES.map((category) => ({
    id: category.id,
    label: category.label,
  })),
  { id: "structures", label: "Structures" },
  { id: "connectors", label: "Connectors" },
];

export function createDefaultModelReviewSelections(
  catalog: readonly ModelReviewCatalogItem[],
): Record<string, ModelReviewSelection> {
  return Object.fromEntries(
    catalog.map((model) => [
      model.key,
      {
        key: model.key,
        id: model.id,
        originalName: model.label,
        rename: { enabled: false, value: model.label },
        increaseGeometryComplexity: false,
        regenerateFromScratch: false,
        delete: false,
        biome: "any",
        category: model.category,
      },
    ]),
  );
}

export function createModelReviewFile(
  catalog: readonly ModelReviewCatalogItem[],
  selections: Record<string, ModelReviewSelection>,
  generatedAt = new Date().toISOString(),
): ModelReviewFile {
  const models = catalog.map((model) => {
    const selection = selections[model.key] ??
      createDefaultModelReviewSelections([model])[model.key];
    return {
      ...selection,
      renderer: model.renderer,
      sourceLabel: model.sourceLabel,
    };
  });
  return {
    schemaVersion: 1,
    kind: "mythgrid-model-review",
    generatedAt,
    modelCount: models.length,
    categories: [...new Set(models.map((model) => model.category))].sort(),
    models,
  };
}
