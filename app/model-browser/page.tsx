import type { Metadata } from "next";

import { ModelBrowserClient } from "./ModelBrowserClient";
import {
  MODEL_REVIEW_BIOMES,
  MODEL_REVIEW_CATALOG,
  MODEL_REVIEW_CATEGORIES,
} from "@/lib/model-review";

export const metadata: Metadata = {
  title: "3D Model Browser — MYTHGRID",
  description: "Review and annotate every 3D model used by MYTHGRID.",
};

export default function ModelBrowserPage() {
  return (
    <ModelBrowserClient
      catalog={MODEL_REVIEW_CATALOG}
      biomes={MODEL_REVIEW_BIOMES}
      categories={MODEL_REVIEW_CATEGORIES}
    />
  );
}
