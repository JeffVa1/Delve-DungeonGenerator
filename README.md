# MYTHGRID — Personal Dungeon Studio

MYTHGRID is a seed-based, multi-level D&D dungeon generator and full 3D editor. It uses one Three.js scene for top-down, isometric, and orbit editing, atlas-backed dungeon materials, generated smart-cutaway walls, real elevation, configurable connected liquids, procedural props, and placeable dynamic lighting.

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
- `components/DungeonViewport3D.tsx` — Three.js renderer, camera, generated walls, selection, painting, panning, and procedural models.
- `lib/dungeon.ts` — deterministic generation and grid-domain operations.
- `public/assets/` — generated PBR floor and wall atlases.
- `.vercel/project.json` — local Vercel project link metadata.
