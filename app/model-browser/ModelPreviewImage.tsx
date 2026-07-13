"use client";

import Image from "next/image";
import { RotateCcw, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { BiomeId } from "@/lib/dungeon";
import styles from "./model-browser.module.css";

const previewCache = new Map<string, string>();

export function ModelPreviewImage({
  modelId,
  label,
  biome,
  rotation,
  onRotateLeft,
  onRotateRight,
}: {
  modelId: string;
  label: string;
  biome: BiomeId;
  rotation: number;
  onRotateLeft: () => void;
  onRotateRight: () => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const cacheKey = `${modelId}:${biome}:${rotation}`;
  const [visible, setVisible] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(
    previewCache.get(cacheKey) ?? null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || visible || imageUrl) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setVisible(true);
        observer.disconnect();
      },
      { rootMargin: "360px 0px" },
    );
    observer.observe(frame);
    return () => observer.disconnect();
  }, [imageUrl, visible]);

  useEffect(() => {
    if (!visible || imageUrl || failed) return;
    let active = true;
    void import("@/components/DungeonViewport3D")
      .then(({ renderModelPreviewDataUrl }) =>
        renderModelPreviewDataUrl(modelId, biome, rotation),
      )
      .then((url) => {
        previewCache.set(cacheKey, url);
        if (active) setImageUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [biome, cacheKey, failed, imageUrl, modelId, rotation, visible]);

  return (
    <div ref={frameRef} className={styles.previewFrame}>
      {imageUrl ? (
        <Image
          src={imageUrl}
          alt={`${label} 3D model preview`}
          fill
          sizes="220px"
          unoptimized
        />
      ) : (
        <div className={failed ? styles.previewError : styles.previewLoading}>
          {failed ? "Preview unavailable" : visible ? "Rendering model…" : "Preview queued"}
        </div>
      )}
      <div className={styles.previewControls}>
        <button
          type="button"
          onClick={onRotateLeft}
          disabled={!imageUrl}
          aria-label={`Rotate ${label} preview left 15 degrees`}
          title="Rotate left 15°"
        >
          <RotateCcw size={14} />
        </button>
        <output aria-label={`${label} preview rotation`}>{rotation}°</output>
        <button
          type="button"
          onClick={onRotateRight}
          disabled={!imageUrl}
          aria-label={`Rotate ${label} preview right 15 degrees`}
          title="Rotate right 15°"
        >
          <RotateCw size={14} />
        </button>
      </div>
    </div>
  );
}
