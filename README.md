# DELVE — Personal Dungeon Studio

DELVE is a seed-based, multi-level D&D dungeon generator and full 3D editor. It uses one Three.js scene for top-down and isometric editing, atlas-backed dungeon materials, generated smart-cutaway walls, real elevation, configurable animated liquids, procedural props, and placeable dynamic lighting.

## Run locally

Requires Node.js `>=22.13.0`.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Core workflows

- Generate a deterministic dungeon through Environment, Structure, Style, and Review steps.
- Paint floor, biome, water, lava, and elevation with connected grid brushes.
- Configure organic or tile-aligned liquid edges, color, opacity, roughness, and brush size from the contextual inspector.
- Select rectangles, rooms, or connected regions and apply properties at selection, room, level, or dungeon scope.
- Drag room templates into the 3D scene, rotate them, and merge or replace existing terrain.
- Add doors, features, and paired stairs, ladders, holes, portals, or arches between levels.
- Place torches, sconces, campfires, braziers, lanterns, candles, arcane orbs, and crystal lamps with color, intensity, range, flicker, orientation, and shadow controls.
- Tune ambient, sky, key, and exposure lighting while retaining a readable global-light baseline.
- Switch between top-down and isometric cameras, wheel to zoom, and middle-drag to pan from any tool.
- Use Smart walls to hide camera-side occluders while preserving the dungeon silhouette.
- Export project JSON, a 3D-view PNG, top-down SVG, or current-level OBJ.

## Commands

- `npm run dev` — start the vinext development server.
- `npm run build` — create the production build.
- `npm run lint` — run ESLint and React hook checks.
- `npm test` — build and verify the rendered editor shell, renderer contract, exports, and generated art assets.
- `npm run db:generate` — generate optional Cloudflare D1 migrations.

## Project shape

- `app/page.tsx` — editor state, tools, inspectors, history, generation, import, and export.
- `components/DungeonViewport3D.tsx` — Three.js renderer, camera, generated walls, selection, painting, panning, and procedural models.
- `lib/dungeon.ts` — deterministic generation and grid-domain operations.
- `public/assets/` — generated PBR floor and wall atlases.
- `.openai/hosting.json` — OpenAI Sites hosting bindings.
