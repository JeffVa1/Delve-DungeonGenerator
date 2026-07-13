"use client";

import Link from "next/link";
import { ArrowLeft, Download, Save } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { ModelPreviewImage } from "./ModelPreviewImage";
import type { BiomeId } from "@/lib/dungeon";
import {
  createDefaultModelReviewSelections,
  createModelReviewFile,
  type ModelReviewCatalogItem,
  type ModelReviewSelection,
} from "@/lib/model-review";
import styles from "./model-browser.module.css";

const MODEL_REVIEW_STORAGE_KEY = "mythgrid_model_review_draft_v1";
const MODEL_PAGE_SIZE = 10;

interface Option {
  id: string;
  label: string;
}

function downloadReviewFile(content: string, fileName: string) {
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ModelBrowserClient({
  catalog,
  biomes,
  categories,
}: {
  catalog: readonly ModelReviewCatalogItem[];
  biomes: readonly Option[];
  categories: readonly Option[];
}) {
  const defaults = useMemo(
    () => createDefaultModelReviewSelections(catalog),
    [catalog],
  );
  const [selections, setSelections] =
    useState<Record<string, ModelReviewSelection>>(defaults);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [previewRotations, setPreviewRotations] = useState<Record<string, number>>({});
  const modelListRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    let restored = { ...defaults };
    try {
      const stored = localStorage.getItem(MODEL_REVIEW_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as {
          schemaVersion?: number;
          models?: ModelReviewSelection[];
        };
        if (parsed.schemaVersion === 1 && Array.isArray(parsed.models)) {
          for (const model of parsed.models) {
            if (!model?.key || !restored[model.key]) continue;
            restored[model.key] = {
              ...restored[model.key],
              ...model,
              rename: {
                ...restored[model.key].rename,
                ...model.rename,
              },
            };
          }
        }
      }
    } catch {
      localStorage.removeItem(MODEL_REVIEW_STORAGE_KEY);
      restored = { ...defaults };
    }
    queueMicrotask(() => {
      if (!active) return;
      setSelections(restored);
      setDraftLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [defaults]);

  useEffect(() => {
    if (!draftLoaded) return;
    localStorage.setItem(
      MODEL_REVIEW_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        models: catalog.map((model) => selections[model.key]),
      }),
    );
  }, [catalog, draftLoaded, selections]);

  const patchSelection = useCallback(
    (key: string, patch: Partial<ModelReviewSelection>) => {
      setSelections((current) => ({
        ...current,
        [key]: {
          ...current[key],
          ...patch,
        },
      }));
      setSavedAt(null);
    },
    [],
  );

  const saveReview = useCallback(() => {
    const review = createModelReviewFile(catalog, selections);
    downloadReviewFile(
      `${JSON.stringify(review, null, 2)}\n`,
      `mythgrid-model-review-${review.generatedAt.slice(0, 10)}.json`,
    );
    setSavedAt(new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
  }, [catalog, selections]);

  const categoryOptions = useMemo(() => {
    const labels = new Map(categories.map((category) => [category.id, category.label]));
    for (const selection of Object.values(selections)) {
      const value = selection.category.trim();
      if (value && !labels.has(value)) labels.set(value, value);
    }
    return [...labels.entries()].sort((left, right) =>
      left[1].localeCompare(right[1]),
    );
  }, [categories, selections]);

  const flaggedCount = useMemo(
    () =>
      catalog.filter((model) => {
        const selection = selections[model.key];
        return Boolean(
          selection?.rename.enabled ||
            selection?.increaseGeometryComplexity ||
            selection?.regenerateFromScratch ||
            selection?.delete ||
            selection?.biome !== "any" ||
            selection?.category !== model.category,
        );
      }).length,
    [catalog, selections],
  );

  const pageCount = Math.max(1, Math.ceil(catalog.length / MODEL_PAGE_SIZE));
  const pageStart = pageIndex * MODEL_PAGE_SIZE;
  const visibleCatalog = useMemo(
    () => catalog.slice(pageStart, pageStart + MODEL_PAGE_SIZE),
    [catalog, pageStart],
  );

  const changePage = useCallback(
    (nextPage: number) => {
      setPageIndex(Math.max(0, Math.min(pageCount - 1, nextPage)));
      modelListRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    },
    [pageCount],
  );

  const rotatePreview = useCallback((key: string, delta: number) => {
    setPreviewRotations((current) => ({
      ...current,
      [key]: (((current[key] ?? 0) + delta) % 360 + 360) % 360,
    }));
  }, []);

  const saveButton = (position: "top" | "bottom") => (
    <button
      type="button"
      className={styles.saveButton}
      onClick={saveReview}
      data-position={position}
    >
      <Save size={16} />
      Save review file
    </button>
  );

  const pagination = (position: "top" | "bottom") => (
    <nav className={styles.pagination} aria-label={`${position} model pagination`}>
      <button
        type="button"
        onClick={() => changePage(pageIndex - 1)}
        disabled={pageIndex === 0}
      >
        Previous
      </button>
      <span aria-live="polite">
        Page <strong>{pageIndex + 1}</strong> of <strong>{pageCount}</strong>
        <small>
          Models {pageStart + 1}–{Math.min(pageStart + MODEL_PAGE_SIZE, catalog.length)}
        </small>
      </span>
      <button
        type="button"
        onClick={() => changePage(pageIndex + 1)}
        disabled={pageIndex >= pageCount - 1}
      >
        Next
      </button>
    </nav>
  );

  return (
    <main className={styles.browserShell}>
      <header className={styles.browserHeader}>
        <div className={styles.headerIdentity}>
          <Link href="/" className={styles.backLink}>
            <ArrowLeft size={16} />
            Dungeon editor
          </Link>
          <div>
            <span className={styles.eyebrow}>MYTHGRID asset review</span>
            <h1>3D model browser</h1>
            <p>
              Review every model in use, then download one JSON file for Codex to apply.
            </p>
          </div>
        </div>
        <div className={styles.headerActions}>
          <div className={styles.reviewCount}>
            <strong>{catalog.length}</strong>
            <span>models</span>
            <strong>{flaggedCount}</strong>
            <span>flagged</span>
          </div>
          {saveButton("top")}
          <span className={styles.saveStatus} role="status" aria-live="polite">
            {savedAt ? `Downloaded at ${savedAt}` : "Draft saves in this browser automatically"}
          </span>
        </div>
      </header>

      <section className={styles.instructions} aria-label="Review file instructions">
        <Download size={17} />
        <p>
          Save downloads <code>mythgrid-model-review-YYYY-MM-DD.json</code>. Attach that
          file in a future task, or place it in this repository and tell Codex its path.
        </p>
      </section>

      <section ref={modelListRef} className={styles.modelList} aria-label="3D models">
        <datalist id="model-review-categories">
          {categoryOptions.map(([id, label]) => (
            <option key={id} value={id}>{label}</option>
          ))}
        </datalist>

        {pagination("top")}

        {visibleCatalog.map((model, index) => {
          const selection = selections[model.key] ?? defaults[model.key];
          const previewBiome =
            selection.biome === "any" ? "stone" : (selection.biome as BiomeId);
          const previewRotation = previewRotations[model.key] ?? 0;
          return (
            <article className={styles.modelCard} key={model.key}>
              <div className={styles.modelNumber}>
                {String(pageStart + index + 1).padStart(3, "0")}
              </div>
              <ModelPreviewImage
                key={`${model.key}:${previewBiome}:${previewRotation}`}
                modelId={model.id}
                label={model.label}
                biome={previewBiome}
                rotation={previewRotation}
                onRotateLeft={() => rotatePreview(model.key, -15)}
                onRotateRight={() => rotatePreview(model.key, 15)}
              />
              <div className={styles.modelIdentity}>
                <div className={styles.badges}>
                  <span>{model.renderer}</span>
                  <span>{model.collection}</span>
                  <span>{model.kind}</span>
                </div>
                <h2>{model.label}</h2>
                <code>{model.id}</code>
                <p>{model.description}</p>
                <small>{model.sourceLabel}</small>
              </div>

              <div className={styles.reviewControls}>
                <div className={styles.renameControl}>
                  <label className={styles.checkControl}>
                    <input
                      type="checkbox"
                      checked={selection.rename.enabled}
                      onChange={(event) =>
                        patchSelection(model.key, {
                          rename: {
                            ...selection.rename,
                            enabled: event.target.checked,
                          },
                        })
                      }
                    />
                    <span>Rename</span>
                  </label>
                  <input
                    type="text"
                    value={selection.rename.value}
                    disabled={!selection.rename.enabled}
                    aria-label={`New name for ${model.label}`}
                    onChange={(event) =>
                      patchSelection(model.key, {
                        rename: {
                          ...selection.rename,
                          value: event.target.value,
                        },
                      })
                    }
                  />
                </div>

                <label className={styles.checkControl}>
                  <input
                    type="checkbox"
                    checked={selection.increaseGeometryComplexity}
                    onChange={(event) =>
                      patchSelection(model.key, {
                        increaseGeometryComplexity: event.target.checked,
                      })
                    }
                  />
                  <span>Increase geometry complexity and quality</span>
                </label>
                <label className={styles.checkControl}>
                  <input
                    type="checkbox"
                    checked={selection.regenerateFromScratch}
                    onChange={(event) =>
                      patchSelection(model.key, {
                        regenerateFromScratch: event.target.checked,
                      })
                    }
                  />
                  <span>Regenerate from scratch</span>
                </label>
                <label className={`${styles.checkControl} ${styles.deleteControl}`}>
                  <input
                    type="checkbox"
                    checked={selection.delete}
                    onChange={(event) =>
                      patchSelection(model.key, { delete: event.target.checked })
                    }
                  />
                  <span>Delete</span>
                </label>

                <div className={styles.taxonomyControls}>
                  <label>
                    <span>Biome</span>
                    <select
                      value={selection.biome}
                      onChange={(event) =>
                        patchSelection(model.key, { biome: event.target.value })
                      }
                    >
                      {biomes.map((biome) => (
                        <option key={biome.id} value={biome.id}>{biome.label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Category</span>
                    <input
                      type="text"
                      list="model-review-categories"
                      value={selection.category}
                      onChange={(event) =>
                        patchSelection(model.key, { category: event.target.value })
                      }
                    />
                  </label>
                </div>
              </div>
            </article>
          );
        })}

        {pagination("bottom")}

        <footer className={styles.listFooter}>
          <div>
            <strong>Review complete?</strong>
            <span>The downloaded JSON includes all {catalog.length} models and every selection.</span>
          </div>
          {saveButton("bottom")}
        </footer>
      </section>
    </main>
  );
}
