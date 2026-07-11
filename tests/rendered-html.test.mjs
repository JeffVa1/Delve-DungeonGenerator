import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import react from "@vitejs/plugin-react";
import { createServer } from "vite";

async function render() {
  const html = await readFile(
    new URL("../.next/server/app/index.html", import.meta.url),
    "utf8",
  );
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

test("server-renders the MYTHGRID 3D editor shell", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>MYTHGRID — Personal Dungeon Studio<\/title>/i);
  assert.match(html, /class="dungeon-canvas dungeon-viewport-3d/);
  assert.match(html, /aria-label="Top-down camera"/);
  assert.match(html, /aria-label="Isometric camera"/);
  assert.match(html, /aria-label="Orbit camera"/);
  assert.match(html, /Smart walls/);
  assert.doesNotMatch(html, /WebGL 3D/);
  assert.doesNotMatch(html, /PBR lighting/i);
  assert.match(html, />Lighting</);
  assert.match(html, /Middle drag pans/);
  assert.match(
    html,
    /property="og:image" content="https?:\/\/[^\"]+\/og\.png"/,
  );
});

test("ships the renderer, editing workflows, and generated art", async () => {
  const biomeArtFiles = [
    "moonlit-stone.jpg",
    "deep-cavern.jpg",
    "verdant-ruin.jpg",
    "crystal-grotto.jpg",
    "ember-rift.jpg",
    "sunken-mire.jpg",
    "glacial-vault.jpg",
    "old-keep.jpg",
    "feylight-warren.jpg",
    "crimson-blight.jpg",
  ];
  const [viewport, page, dungeonModel, editorCatalog, floorAtlas, wallAtlas, socialCard, biomeArt] = await Promise.all([
    readFile(new URL("../components/DungeonViewport3D.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../lib/dungeon.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/editor-catalog.ts", import.meta.url), "utf8"),
    access(new URL("../public/assets/mythgrid-floor-material-variants.png", import.meta.url)),
    access(new URL("../public/assets/mythgrid-wall-material-variants.png", import.meta.url)),
    access(new URL("../public/og.png", import.meta.url)),
    Promise.all(
      biomeArtFiles.map((file) =>
        access(new URL(`../public/assets/biomes/${file}`, import.meta.url)),
      ),
    ),
  ]);

  assert.equal(floorAtlas, undefined);
  assert.equal(wallAtlas, undefined);
  assert.equal(socialCard, undefined);
  assert.deepEqual(biomeArt, biomeArtFiles.map(() => undefined));
  assert.match(viewport, /new THREE\.WebGLRenderer/);
  assert.match(viewport, /preserveDrawingBuffer:\s*true/);
  assert.match(viewport, /event\.button === 1/);
  assert.match(viewport, /function updateWalls/);
  assert.match(viewport, /function applyGlobalLighting/);
  assert.match(viewport, /function createOrganicLiquidJunctionMesh/);
  assert.match(viewport, /function createElevationWallMaterial/);
  assert.match(viewport, /function createLiquidSideTexture/);
  assert.match(viewport, /const TILE_SIZE = 1/);
  assert.match(viewport, /const WALL_SEGMENT_LENGTH = TILE_SIZE \+ WALL_THICKNESS/);
  assert.match(
    viewport,
    /new THREE\.BoxGeometry\(TILE_SIZE, TILE_DEPTH, TILE_SIZE\)/,
  );
  assert.match(viewport, /new THREE\.InstancedBufferAttribute\(uvOffsets, 2\)/);
  assert.match(viewport, /uvOffsets\[instanceIndex \* 2\] = x/);
  assert.match(viewport, /uvOffsets\[instanceIndex \* 2 \+ 1\] = -y/);
  assert.match(viewport, /function enableWorldAlignedSurfaceUv/);
  assert.match(viewport, /attribute vec2 surfaceUvOffset/);
  assert.match(viewport, /vMapUv \+= surfaceUvOffset/);
  assert.match(viewport, /vBumpMapUv \+= surfaceUvOffset/);
  assert.match(viewport, /new THREE\.CanvasTexture\(canvas\)/);
  assert.match(viewport, /THREE\.MirroredRepeatWrapping/);
  assert.doesNotMatch(
    viewport,
    /tile\.kind === "floor" \? \(tile\.floorVariant \?\? index\) % 4 : 0/,
  );
  assert.match(
    viewport,
    /new THREE\.BoxGeometry\(\s*WALL_THICKNESS,\s*1,\s*WALL_SEGMENT_LENGTH/,
  );
  assert.match(
    viewport,
    /new THREE\.BoxGeometry\(\s*WALL_SEGMENT_LENGTH,\s*1,\s*WALL_THICKNESS/,
  );
  assert.doesNotMatch(viewport, /const geometryVariation =/);
  assert.match(viewport, /state\.floorAtlas/);
  assert.match(viewport, /tile\.floorStyle/);
  assert.match(viewport, /FEATURE_MODEL_STANDARD/);
  assert.match(viewport, /version:\s*3/);
  assert.match(viewport, /type FeatureColorRole = "biome" \| "accent" \| "fixed"/);
  assert.match(viewport, /function createFeatureBoxGeometry/);
  assert.match(viewport, /featureColorRole/);
  assert.match(viewport, /colorRole === "biome"/);
  assert.match(viewport, /colorRole === "accent"/);
  for (const typeName of ["FeatureId", "ConnectorKind", "LightFeature"]) {
    const typeBlock = dungeonModel.match(
      new RegExp(`export type ${typeName} =([\\s\\S]*?);`),
    );
    assert.ok(typeBlock, `${typeName} should remain declared as a string union`);
    const modelIds = [...typeBlock[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);
    for (const modelId of modelIds) {
      assert.match(
        viewport,
        new RegExp(`feature === "${modelId}"`),
        `${modelId} should have an explicit procedural model branch`,
      );
    }
  }
  assert.match(viewport, /feature === "door"/);
  assert.match(viewport, /function supportsPaintStroke/);
  assert.match(viewport, /drag\.painted\.clear\(\)/);
  assert.match(viewport, /drag\.startHit = hit/);
  assert.match(viewport, /propsRef\.current\.onPaint\(\[\.\.\.drag\.painted\],\s*\{/);
  assert.match(viewport, /createRenderableFeatureModel/);
  assert.match(viewport, /placement preview/);
  assert.match(viewport, /kind:\s*"boundary"\s*\|\s*"elevation"/);
  assert.match(viewport, /wall\.kind === "elevation"/);
  assert.match(viewport, /lightFixture/);
  assert.match(viewport, /edgeStyle === "organic"/);
  assert.match(
    viewport,
    /const disconnectedLiquid = isLiquid && !tile\.connected/,
  );
  assert.match(
    viewport,
    /disconnectedLiquid \? \(\(index % 3\) - 1\) \* 0\.018 : 0/,
  );
  assert.match(viewport, /const scaleX = !isLiquid\s*\? 1/);
  assert.match(viewport, /const scaleZ = !isLiquid\s*\? 1/);
  assert.match(
    viewport,
    /const offsetX = isLiquid && !organic && !disconnectedLiquid \? clusterOffsetX : 0/,
  );
  assert.match(
    viewport,
    /const offsetZ = isLiquid && !organic && !disconnectedLiquid \? clusterOffsetZ : 0/,
  );
  assert.doesNotMatch(
    viewport,
    /broken \? \(\(index % 3\) - 1\) \* 0\.018 : 0/,
  );
  assert.match(viewport, /mythgrid-floor-material-variants\.png/);
  assert.match(viewport, /mythgrid-wall-material-variants\.png/);
  assert.match(viewport, /function applyFeatureVariation/);
  assert.match(page, /schemaVersion:\s*2/);
  assert.match(page, /3D view PNG/);
  assert.match(page, /Top-down SVG/);
  assert.match(page, /3D level OBJ/);
  assert.match(page, /"selection", "room", "level", "dungeon"/);
  assert.match(page, /function normalizeWalkableFloorConnections/);
  assert.match(
    page,
    /tile\.kind === "floor" && !tile\.connected[\s\S]*?connected: true/,
  );
  assert.match(
    page,
    /connected:\s*tileKind === "water" \|\| tileKind === "lava"\s*\? connectedTextures\s*:\s*true/,
  );
  assert.match(page, /Connected surface/);
  assert.doesNotMatch(page, /Connected materials|Connected textures/);
  assert.doesNotMatch(
    dungeonModel,
    /styles\.includes\("Dilapidated"\) && !styles\.includes\("New"\)/,
  );
  assert.match(
    page,
    /tileKind === "void" \|\| tileKind === "water" \|\| tileKind === "lava"[\s\S]*?paintTiles\(floor, floorIndices, patch\)/,
  );
  assert.match(page, /Create linked level/);
  assert.match(page, /Dynamic organic edges/);
  assert.match(page, /Reset balanced lighting/);
  assert.match(page, /Atmosphere haze/);
  assert.match(page, /Reset orbit angle/);
  assert.match(page, /Door material/);
  assert.match(page, /Wall sconce/);
  assert.match(page, /Override snapped elevation/);
  assert.match(page, /Height variance/);
  assert.match(page, /Erase structures/);
  assert.match(page, /Tile information/);
  assert.match(page, /generator-dialog/);
  assert.match(page, /Floor biome/);
  assert.match(page, /Wall biome/);
  assert.match(page, /Style randomization/);
  assert.match(page, /Selected feature appearance/);
  assert.match(page, /Biome variation/);
  assert.match(page, /brush-biome-grid/);
  assert.match(page, /surface-style-swatch is-floor/);
  assert.match(page, /surface-style-swatch is-wall/);
  assert.doesNotMatch(page, /featureLibraryScope/);
  assert.doesNotMatch(page, /surfaceLibraryScope/);
  assert.doesNotMatch(page, /asset-scope-tabs/);
  assert.match(page, /asset-new-badge/);
  assert.match(page, /id: "select-layout"/);
  assert.match(page, /id: "select-terrain"/);
  assert.match(page, /id: "select-structure"/);
  assert.match(page, /id: "select-feature"/);
  assert.match(page, /Delete \$\{floor\.name\}/);
  assert.match(page, /Dungeon entrance/);
  assert.match(page, /Dungeon exit/);
  assert.match(page, /Grid-snapped ghost/);
  assert.match(page, /placementFootprintLabel/);
  assert.match(page, /Rotation <output>\{featureRotation\}/);
  assert.match(page, /useState\("object:amethyst-fan"\)/);
  assert.match(page, /useState<SurfaceStyleId>\("floor-dark-oak-parquet"\)/);
  assert.match(page, /useState<SurfaceStyleId>\("wall-red-clay-brickwork"\)/);
  assert.match(page, /BIOME_ART_BY_ID\[biome\.id\]/);
  assert.match(page, /Select \$\{biome\.label\} biome/);
  assert.match(page, />New Dungeon</);
  assert.match(page, /role="alertdialog"/);
  assert.match(page, /Continue to New Dungeon/);
  assert.match(page, /"blank" \| "template" \| "random"/);
  assert.match(page, /Create blank dungeon/);
  assert.match(page, /Use this template/);
  assert.match(dungeonModel, /export const DUNGEON_TEMPLATES/);
  assert.match(dungeonModel, /export function createBlankDungeon/);
  assert.match(dungeonModel, /export function createTemplateDungeon/);
  assert.match(editorCatalog, /BIOME_ART_BY_ID/);
  assert.match(editorCatalog, /satisfies Record<BiomeId/);
});

test("ships commercially safe model packs and footprint-aware placement metadata", async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const server = await createServer({
    configFile: false,
    root,
    plugins: [react()],
    resolve: { alias: { "@": root } },
    server: { middlewareMode: true },
    appType: "custom",
  });

  try {
    const models = await server.ssrLoadModule("/lib/model-assets.ts");
    const expansion = await server.ssrLoadModule("/lib/asset-expansion.ts");

    assert.deepEqual(models.getModelFootprint("long-banquet-table", 0), {
      width: 2,
      height: 1,
    });
    assert.deepEqual(models.getModelFootprint("long-banquet-table", 90), {
      width: 1,
      height: 2,
    });
    assert.deepEqual(models.getModelFootprint("dungeon-entrance", 0), {
      width: 2,
      height: 2,
    });
    assert.deepEqual(models.getModelFootprint("torch", 0), {
      width: 1,
      height: 1,
    });

    const definitions = [
      ...expansion.EXPANSION_MODEL_ASSETS.map((asset) =>
        models.getExternalModelDefinition(asset.id),
      ),
      ...[
        "door",
        "dungeon-entrance",
        "dungeon-exit",
        "stairs-up",
        "stairs-down",
        "ladder",
        "hole",
        "portal",
        "arch",
        "stone-table",
        "altar",
        "blood-pool",
        "crystal",
        "trap",
        "pillar",
        "torch",
      ].map((id) => models.getExternalModelDefinition(id)),
    ];
    assert.ok(definitions.every((definition) => definition.asset.startsWith("/assets/models/")));
    assert.deepEqual(new Set(definitions.map((definition) => definition.pack)), new Set([
      "kaykit-dungeon",
      "quaternius-fantasy-props",
      "opengameart-dungeon",
    ]));
    await Promise.all(
      definitions.map((definition) =>
        access(new URL(`../public${definition.asset}`, import.meta.url)),
      ),
    );
    await Promise.all([
      access(new URL("../THIRD_PARTY_ASSETS.md", import.meta.url)),
      access(new URL("../public/assets/models/kaykit-dungeon/LICENSE.txt", import.meta.url)),
      access(new URL("../public/assets/models/quaternius-fantasy-props/LICENSE.txt", import.meta.url)),
      access(new URL("../public/assets/models/opengameart-dungeon/LICENSE.txt", import.meta.url)),
    ]);
  } finally {
    await server.close();
  }
});

test("blank and template starters satisfy the dungeon project contract", async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const server = await createServer({
    configFile: false,
    root,
    plugins: [react()],
    resolve: { alias: { "@": root } },
    server: { middlewareMode: true },
    appType: "custom",
  });

  try {
    const dungeon = await server.ssrLoadModule("/lib/dungeon.ts");
    const blank = dungeon.createBlankDungeon({
      projectName: "Empty Keep",
      seed: "BLANK",
      width: 24,
      height: 18,
      roomCount: 1,
      levels: 3,
      primaryBiome: "stone",
      styles: [],
      waterCoverage: 0,
      naturalness: 0,
      heightVariance: 0,
    });
    assert.equal(blank.length, 3);
    assert.ok(blank.every((floor) => floor.width === 24 && floor.height === 18));
    assert.ok(blank.every((floor) => floor.rooms.length === 0));
    assert.ok(blank.every((floor) => floor.tiles.every((tile) => tile.kind === "void")));

    assert.deepEqual(
      dungeon.DUNGEON_TEMPLATES.map((template) => template.levels.length),
      [1, 1, 2, 3],
    );
    for (const template of dungeon.DUNGEON_TEMPLATES) {
      for (const biome of dungeon.BIOMES) {
        const floors = dungeon.createTemplateDungeon(template.id, biome.id);
        assert.equal(floors.length, template.levels.length);
        assert.ok(floors.every((floor) => floor.width === template.width));
        assert.ok(floors.every((floor) => floor.height === template.height));
        assert.ok(floors.every((floor) => floor.rooms.length > 0));
        assert.ok(
          floors.every((floor) =>
            floor.tiles
              .filter((tile) => tile.kind !== "void")
              .every((tile) => tile.biome === biome.id),
          ),
          `${template.id} should accept the ${biome.id} biome`,
        );
        if (floors.length > 1) {
          assert.ok(floors.every((floor) => floor.connectors.length > 0));
        }
      }
    }

    const linkedFloors = dungeon.createTemplateDungeon("descending-crown", "stone");
    const removedId = linkedFloors[1].id;
    const orphanedLinks = linkedFloors.flatMap((floor) =>
      floor.connectors
        .filter((connector) => connector.targetFloorId === removedId)
        .map((connector) => ({ floorId: floor.id, connector })),
    );
    assert.ok(orphanedLinks.length > 0);
    const remainingFloors = dungeon.deleteDungeonLevel(linkedFloors, 1);
    assert.equal(remainingFloors.length, 2);
    assert.deepEqual(remainingFloors.map((floor) => floor.index), [0, 1]);
    assert.ok(
      remainingFloors.every((floor) =>
        floor.connectors.every((connector) => connector.targetFloorId !== removedId),
      ),
    );
    for (const { floorId, connector } of orphanedLinks) {
      const floor = remainingFloors.find((entry) => entry.id === floorId);
      if (!floor) continue;
      const index = dungeon.tileIndex(connector.x, connector.y, floor.width);
      assert.equal(floor.tiles[index].feature, undefined);
    }
  } finally {
    await server.close();
  }
});

test("every procedural model satisfies the semantic quality contract", async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const server = await createServer({
    configFile: false,
    root,
    plugins: [react()],
    resolve: { alias: { "@": root } },
    server: { middlewareMode: true },
    appType: "custom",
  });

  try {
    const viewport = await server.ssrLoadModule(
      "/components/DungeonViewport3D.tsx",
    );
    const models = viewport.auditProceduralModelLibrary();
    assert.equal(models.length, 281, "all 56 core and 225 expansion models should be audited");
    assert.equal(new Set(models.map((model) => model.id)).size, models.length);
    for (const model of models) {
      assert.ok(
        model.meshCount >= 3,
        `${model.id} should contain at least three recognizable modeled parts`,
      );
      assert.ok(
        model.distinctMaterialColors >= 2,
        `${model.id} should use at least two readable material colors`,
      );
      assert.ok(model.readableAs.length > 4, `${model.id} should declare its silhouette`);
    }

    const tiles = Array.from({ length: 9 }, () => ({
      kind: "floor",
      biome: "stone",
      elevation: 0,
      connected: true,
    }));
    tiles[1] = { ...tiles[1], kind: "void" };
    const floor = {
      id: "sconce-test",
      name: "Sconce test",
      index: 0,
      width: 3,
      height: 3,
      rooms: [],
      connectors: [],
      tiles,
    };
    assert.equal(viewport.wallSconceMountAngle(floor, 4), Math.PI);
    floor.tiles[1] = { ...floor.tiles[1], kind: "floor" };
    floor.tiles[5] = { ...floor.tiles[5], kind: "void" };
    assert.equal(viewport.wallSconceMountAngle(floor, 4), Math.PI / 2);
  } finally {
    await server.close();
  }
});

test("ships the complete 275-asset expansion with generated surface artwork", async () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const server = await createServer({
    configFile: false,
    root,
    plugins: [react()],
    resolve: { alias: { "@": root } },
    server: { middlewareMode: true },
    appType: "custom",
  });

  try {
    const expansion = await server.ssrLoadModule("/lib/asset-expansion.ts");
    const catalog = await server.ssrLoadModule("/lib/editor-catalog.ts");
    const categoryCounts = Object.groupBy(
      expansion.EXPANSION_OBJECT_ASSETS,
      (asset) => asset.category,
    );
    assert.equal(expansion.EXPANSION_OBJECT_ASSETS.length, 200);
    assert.equal(expansion.EXPANSION_LIGHT_ASSETS.length, 25);
    assert.equal(expansion.EXPANSION_MODEL_ASSETS.length, 225);
    assert.equal(expansion.EXPANSION_SURFACE_ASSETS.length, 50);
    assert.equal(
      catalog.FEATURE_DEFINITIONS.filter((asset) => asset.collection === "expansion").length,
      225,
    );
    assert.equal(
      catalog.SURFACE_STYLES.filter((style) => style.atlas === "expansion").length,
      50,
    );
    for (const category of [
      "furniture",
      "treasure",
      "altars",
      "gore",
      "crystals",
      "decoration",
      "traps",
      "pillars",
    ]) {
      assert.equal(categoryCounts[category]?.length, 25, `${category} should contain 25 additions`);
    }
    assert.equal(
      expansion.EXPANSION_SURFACE_ASSETS.filter((asset) => asset.layer === "floor").length,
      25,
    );
    assert.equal(
      expansion.EXPANSION_SURFACE_ASSETS.filter((asset) => asset.layer === "wall").length,
      25,
    );

    const floorFiles = await readdir(new URL("../public/assets/surfaces/floors/", import.meta.url));
    const wallFiles = await readdir(new URL("../public/assets/surfaces/walls/", import.meta.url));
    assert.equal(floorFiles.filter((file) => file.endsWith(".webp")).length, 25);
    assert.equal(wallFiles.filter((file) => file.endsWith(".webp")).length, 25);
    await Promise.all([
      access(new URL("../public/assets/surfaces/mythgrid-floor-expansion-atlas.webp", import.meta.url)),
      access(new URL("../public/assets/surfaces/mythgrid-wall-expansion-atlas.webp", import.meta.url)),
      ...expansion.EXPANSION_SURFACE_ASSETS.map((asset) =>
        access(new URL(`../public${asset.preview}`, import.meta.url)),
      ),
    ]);
  } finally {
    await server.close();
  }
});
