import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export function getDb() {
  const { DB } = env as unknown as { DB?: D1Database };

  if (!DB) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Configure the binding before using the database."
    );
  }

  return drizzle(DB, { schema });
}
