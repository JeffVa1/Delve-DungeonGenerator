# MYTHGRID — Personal Dungeon Studio

MYTHGRID is a seed-based, multi-level D&D dungeon generator and full 3D editor. It uses one Three.js scene for top-down, isometric, and orbit editing, atlas-backed dungeon materials, generated smart-cutaway walls, real elevation, configurable connected liquids, CC0 model-library props, and placeable dynamic lighting.

## Run locally

Requires Node.js `>=22.13.0`.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Core workflows

- Generate a deterministic dungeon through Environment, Structure, Style, and Review steps.
- Preview floor, biome, water, lava, elevation, and erase strokes, then render the complete edit once on release.
- Configure organic or tile-aligned liquid edges, color, opacity, roughness, and brush size from the contextual inspector.
- Blend connected liquid corners and generate elevation faces from the higher neighboring surface material.
- Select rectangles, rooms, or connected regions and apply properties at selection, room, level, or dungeon scope.
- Drag room templates into the 3D scene, rotate them, and merge or replace existing terrain.
- Hover a selected structure or feature over the dungeon to see a translucent, grid-snapped placement preview before releasing it.
- Rotate placement previews in 15-degree increments with Ctrl+wheel; the placed object keeps the previewed rotation.
- Drag placed props, lights, doors, entrances, exits, and linked level connectors with the Select tool in their category to move them safely.
- Place appropriately sized objects across multiple grid cells; rotation also rotates the occupied footprint.
- Add configurable wood, iron, or stone doors and paired stairs, ladders, holes, portals, or arches between levels.
- Place torches, sconces, campfires, braziers, lanterns, candles, arcane orbs, and crystal lamps with color, intensity, range, flicker, orientation, and shadow controls.
- Tune ambient, sky, key, exposure, and atmosphere haze in a dedicated global-lighting panel.
- Switch between top-down, isometric, and orbit cameras; rotate with the Pan tool or Alt-drag, wheel to zoom, and middle-drag to pan from any tool.
- Use Smart walls to hide camera-side occluders while preserving the dungeon silhouette.
- Export project JSON, a 3D-view PNG, top-down SVG, or current-level OBJ.

## Commands

- `npm run dev` — start the Next.js development server.
- `npm run build` — create the production build.
- `npm run lint` — run ESLint and React hook checks.
- `npm test` — build and verify the rendered editor shell, renderer contract, exports, and generated art assets.
- `npm run db:generate` — generate optional Cloudflare D1 migrations.

## Project shape

- `app/page.tsx` — editor state, tools, inspectors, history, generation, import, and export.
- `components/DungeonViewport3D.tsx` — Three.js renderer, camera, generated walls, selection, painting, panning, runtime model loading, and procedural fallbacks.
- `lib/dungeon.ts` — deterministic generation, grid-domain operations, and multi-cell placement rules.
- `lib/model-catalog.ts` — runtime model mappings, footprints, and stable visual variants.
- `public/assets/` — generated PBR floor/wall atlases and web-ready CC0 models.
- `THIRD_PARTY_ASSETS.md` — source, license, and commercial-use provenance for every included model library.
- `.vercel/project.json` — local Vercel project link metadata.
