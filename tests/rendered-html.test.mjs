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
  assert.match(html, /rel="icon" href="\/favicon\.svg" type="image\/svg\+xml"/);
  assert.match(html, /rel="shortcut icon" href="\/favicon\.svg"/);
  assert.match(html, /rel="apple-touch-icon" href="\/favicon\.svg"/);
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
  assert.match(viewport, /pending\.userData\.modelPending = true/);
  assert.match(viewport, /requestRuntimeAsset\(part, rebuildWhenComplete\)/);
  assert.match(
    viewport,
    /useLayoutEffect\(\(\) => \{\s*propsRef\.current = props;/,
    "the event ref must update before the browser can place an object",
  );
  assert.match(
    viewport,
    /placement:\s*discretePlacement \? drag\.placement : undefined/,
    "pointer release must use the descriptor captured with the visible ghost",
  );
  assert.match(
    viewport,
    /appearance\?\.modelSource \?\? featureModelSource\(String\(feature\)\)/,
    "scene rebuilds must honor the source stored on the placed object",
  );
  assert.doesNotMatch(
    viewport,
    /runtimeModelIsReady\(previewId\)[\s\S]{0,120}["']procedural["']/,
    "placement must not choose a procedural stand-in while an exact model loads",
  );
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
  assert.match(
    viewport,
    /propsRef\.current\.onPaint\(discretePlacement \? \[drag\.lastHit\.index\] : \[\.\.\.drag\.painted\],\s*\{/,
  );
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
  assert.match(viewport, /function syncPlacementPreviewRoot/);
  assert.match(viewport, /direction \* 15/);
  assert.match(viewport, /mode: "move-placement"/);
  assert.match(viewport, /syncMovePlacementPreviewRoot/);
  assert.match(viewport, /featurePreview/);
  assert.match(viewport, /ghost\.rotation\.y/);
  assert.match(page, /schemaVersion:\s*2/);
  assert.match(page, /const placement = context\?\.placement/);
  assert.match(page, /placeFeatureFootprint/);
  assert.match(page, /moveFeatureFootprint/);
  assert.match(page, /onPreviewRotationChange=\{setFeatureRotation\}/);
  assert.match(page, /onMovePlacement=\{movePlacement\}/);
  assert.match(page, /rotatedFootprint/);
  assert.match(dungeonModel, /patchFeatureId !== featureId/);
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
  assert.match(page, /max=\{MAX_CANVAS_SIZE\}/);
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

    const maximumCanvasOptions = {
      projectName: "Maximum Canvas",
      seed: "MAX-128",
      width: 128,
      height: 128,
      roomCount: 1,
      levels: 1,
      primaryBiome: "stone",
      styles: [],
      waterCoverage: 0,
      naturalness: 0,
      heightVariance: 0,
    };
    const maximumBlank = dungeon.createBlankDungeon(maximumCanvasOptions);
    assert.equal(maximumBlank[0].width, 128);
    assert.equal(maximumBlank[0].height, 128);
    assert.equal(maximumBlank[0].tiles.length, 128 * 128);

    const clampedGenerated = dungeon.generateDungeon({
      ...maximumCanvasOptions,
      width: 256,
      height: 256,
    });
    assert.equal(clampedGenerated[0].width, 128);
    assert.equal(clampedGenerated[0].height, 128);
    assert.equal(clampedGenerated[0].tiles.length, 128 * 128);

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

test("multi-tile features rotate, reject invalid footprints, and clear as one object", async () => {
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
    const models = await server.ssrLoadModule("/lib/model-catalog.ts");
    const floor = {
      id: "footprint-test",
      name: "Footprint test",
      index: 0,
      width: 4,
      height: 3,
      rooms: [],
      connectors: [],
      tiles: Array.from({ length: 12 }, () => ({
        kind: "floor",
        biome: "stone",
        elevation: 0,
        connected: true,
      })),
    };
    const patch = {
      feature: "long-banquet-table",
      featureConfig: {
        biome: "stone",
        hue: 0,
        saturation: 100,
        rotation: 0,
        variation: 20,
        variant: 1,
      },
    };

    assert.deepEqual(models.featureFootprint("long-banquet-table"), {
      width: 2,
      height: 1,
    });
    assert.deepEqual(models.rotatedFootprint("long-banquet-table", 90), {
      width: 1,
      height: 2,
    });
    assert.equal(
      dungeon.featurePlacementIsValid(
        floor,
        3,
        "long-banquet-table",
        0,
        "feature",
      ),
      false,
    );
    assert.equal(
      dungeon.placeFeatureFootprint(
        floor,
        0,
        "long-banquet-table",
        0,
        "feature",
        { ...patch, feature: "storage-cabinet" },
      ),
      null,
      "the footprint ID and saved object ID must never diverge",
    );

    const placed = dungeon.placeFeatureFootprint(
      floor,
      0,
      "long-banquet-table",
      0,
      "feature",
      patch,
    );
    assert.ok(placed);
    assert.equal(placed.tiles[0].feature, "long-banquet-table");
    assert.equal(placed.tiles[0].featureAnchor, 0);
    assert.equal(placed.tiles[1].feature, undefined);
    assert.equal(placed.tiles[1].featureAnchor, 0);
    assert.equal(
      dungeon.featurePlacementIsValid(
        placed,
        1,
        "long-banquet-table",
        90,
        "feature",
      ),
      false,
    );

    const cleared = dungeon.clearFeatureFootprints(placed, [1], "feature");
    assert.equal(cleared.tiles[0].feature, undefined);
    assert.equal(cleared.tiles[0].featureAnchor, undefined);
    assert.equal(cleared.tiles[1].featureAnchor, undefined);

    const rotated = dungeon.placeFeatureFootprint(
      floor,
      0,
      "long-banquet-table",
      90,
      "feature",
      {
        ...patch,
        featureConfig: { ...patch.featureConfig, rotation: 90 },
      },
    );
    assert.ok(rotated);
    assert.equal(rotated.tiles[0].featureAnchor, 0);
    assert.equal(rotated.tiles[4].featureAnchor, 0);

    const moved = dungeon.moveFeatureFootprint(
      placed,
      0,
      5,
      "feature",
      90,
    );
    assert.ok(moved);
    assert.equal(moved.tiles[0].feature, undefined);
    assert.equal(moved.tiles[1].featureAnchor, undefined);
    assert.equal(moved.tiles[5].feature, "long-banquet-table");
    assert.equal(moved.tiles[5].featureAnchor, 5);
    assert.equal(moved.tiles[9].featureAnchor, 5);
    assert.equal(moved.tiles[5].featureConfig.rotation, 90);
    assert.equal(moved.tiles[5].featureConfig.variant, 1);
    assert.equal(
      dungeon.moveFeatureFootprint(placed, 0, 3, "feature", 0),
      null,
      "a move must be rejected when the destination footprint leaves the grid",
    );
  } finally {
    await server.close();
  }
});

test("connectors carve paired footprints across floor and void tiles", async () => {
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
    const makeFloor = (id) => ({
      id,
      name: id,
      index: 0,
      width: 4,
      height: 3,
      rooms: [],
      connectors: [],
      tiles: Array.from({ length: 12 }, () => ({
        kind: "void",
        biome: "stone",
        elevation: 0,
        connected: true,
      })),
    });
    const source = makeFloor("source");
    source.tiles[5] = { ...source.tiles[5], kind: "floor", elevation: 2 };
    const target = makeFloor("target");

    assert.equal(
      dungeon.connectorPlacementIsValid(source, 5, "stairs-down", true),
      true,
    );
    assert.equal(
      dungeon.connectorPlacementIsValid(source, 5, "stairs-down", true, 90),
      true,
      "linked connector footprints should rotate with their preview",
    );
    assert.equal(
      dungeon.connectorPlacementIsValid(target, 5, "stairs-up", false),
      true,
    );
    const preparedSource = dungeon.prepareConnectorFootprint(
      source,
      5,
      "stairs-down",
      true,
    );
    const preparedTarget = dungeon.prepareConnectorFootprint(
      target,
      5,
      "stairs-up",
      false,
    );
    assert.ok(preparedSource);
    assert.ok(preparedTarget);
    for (const index of [5, 6]) {
      assert.equal(preparedSource.tiles[index].kind, "floor");
      assert.equal(preparedSource.tiles[index].elevation, 2);
      assert.equal(preparedTarget.tiles[index].kind, "floor");
      assert.equal(preparedTarget.tiles[index].elevation, 0);
    }

    const placed = dungeon.placeFeatureFootprint(
      preparedSource,
      5,
      "stairs-down",
      0,
      "feature",
      {
        feature: "stairs-down",
        featureConfig: {
          biome: "stone",
          hue: 0,
          saturation: 100,
          rotation: 0,
          variation: 20,
          variant: 1,
          modelSource: "procedural",
        },
      },
    );
    assert.ok(placed);
    assert.equal(placed.tiles[5].feature, "stairs-down");
    assert.equal(placed.tiles[5].featureConfig.modelSource, "procedural");
    assert.equal(placed.tiles[6].featureAnchor, 5);
  } finally {
    await server.close();
  }
});

test("external models are exact, exclusive, and resolve to checked-in CC0 assets", async () => {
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
    const catalog = await server.ssrLoadModule("/lib/editor-catalog.ts");
    const models = await server.ssrLoadModule("/lib/model-catalog.ts");
    const viewport = await server.ssrLoadModule(
      "/components/DungeonViewport3D.tsx",
    );
    const previewAppearance = {
      biome: "stone",
      hue: 15,
      saturation: 90,
      rotation: 90,
      variation: 30,
      variant: 0,
    };
    const placementSnapshot = viewport.snapshotFeaturePlacement({
      id: "wall-mounted-dart-launcher",
      kind: "feature",
      rotation: 90,
      appearance: previewAppearance,
    });
    previewAppearance.hue = -120;
    assert.deepEqual(
      {
        id: placementSnapshot.id,
        kind: placementSnapshot.kind,
        rotation: placementSnapshot.rotation,
        hue: placementSnapshot.appearance.hue,
        modelSource: placementSnapshot.modelSource,
      },
      {
        id: "wall-mounted-dart-launcher",
        kind: "feature",
        rotation: 90,
        hue: 15,
        modelSource: "procedural",
      },
      "the drag must retain the exact preview identity even when palette state changes",
    );
    assert.equal(
      viewport.snapshotFeaturePlacement({
        id: "treasure",
        kind: "feature",
        rotation: 0,
      }).modelSource,
      "external",
      "an exact downloaded model source should also be pinned in the descriptor",
    );
    assert.equal(viewport.normalizePlacementRotation(22), 15);
    assert.equal(viewport.normalizePlacementRotation(359), 0);
    assert.equal(viewport.normalizePlacementRotation(-15), 345);
    const validIds = new Set([
      ...catalog.FEATURE_DEFINITIONS.map((feature) => String(feature.id)),
      "door",
      "stairs-up",
      "stairs-down",
      "ladder",
      "hole",
      "portal",
      "arch",
      "dungeon-entrance",
      "dungeon-exit",
    ]);
    const ids = models.exactRuntimeModelIds();
    const assignedParts = new Map();
    assert.ok(ids.length >= 35, "the conservative exact-match library should remain substantial");
    assert.equal(new Set(ids).size, ids.length);
    for (const id of ids) {
      assert.ok(validIds.has(id), `${id} should be a real catalog object`);
      assert.equal(
        viewport.featureModelSource(id),
        "external",
        `${id} must use its exact model before both preview and placement`,
      );
      const spec = models.runtimeModelSpec(id);
      assert.ok(spec.parts.length > 0, `${id} should resolve to at least one model part`);
      assert.ok(["KayKit", "Quaternius", "OpenGameArt"].includes(spec.source));
      assert.equal(spec.match, "exact");
      assert.ok(spec.sourceAssetLabel.length > 3);
      for (const part of spec.parts) {
        assert.equal(
          assignedParts.has(part.url),
          false,
          `${part.url} must not be reused by ${id} and ${assignedParts.get(part.url)}`,
        );
        assignedParts.set(part.url, id);
        await access(new URL(`../public${part.url}`, import.meta.url));
      }
    }
    for (const deliberatelyProcedural of [
      "interrogation-table",
      "severed-head",
      "crystal-throne",
      "falling-net",
      "flesh-and-eye-column",
      "brazier",
    ]) {
      assert.equal(
        models.runtimeModelSpec(deliberatelyProcedural),
        undefined,
        `${deliberatelyProcedural} must not receive a generic external stand-in`,
      );
      assert.equal(
        viewport.featureModelSource(deliberatelyProcedural),
        "procedural",
        `${deliberatelyProcedural} should keep its bespoke procedural renderer`,
      );
    }
    const checkedInModelUrls = [];
    for (const directory of [
      "kaykit-dungeon",
      "quaternius-fantasy-props",
      "quaternius-modular-dungeon",
      "opengameart-cc0",
    ]) {
      const files = await readdir(
        new URL(`../public/assets/models/${directory}/`, import.meta.url),
      );
      for (const file of files) {
        if (!/\.(gltf|obj)$/i.test(file)) continue;
        checkedInModelUrls.push(`/assets/models/${directory}/${file}`);
      }
    }
    assert.deepEqual(
      [...assignedParts.keys()].sort(),
      checkedInModelUrls.sort(),
      "every checked-in model must have one exact catalog assignment",
    );
    await Promise.all([
      access(new URL("../THIRD_PARTY_ASSETS.md", import.meta.url)),
      access(new URL("../public/assets/models/kaykit-dungeon/LICENSE.txt", import.meta.url)),
      access(new URL("../public/assets/models/quaternius-fantasy-props/LICENSE.txt", import.meta.url)),
      access(new URL("../public/assets/models/quaternius-modular-dungeon/LICENSE.txt", import.meta.url)),
      access(new URL("../public/assets/models/opengameart-cc0/LICENSE.txt", import.meta.url)),
    ]);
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
    assert.equal(models.length, 282, "all core, structure, connector, and expansion models should be audited");
    assert.equal(new Set(models.map((model) => model.id)).size, models.length);
    const geometryGroups = Object.values(
      Object.groupBy(models, (model) => model.geometrySignature),
    );
    const sharedGeometry = geometryGroups
      .filter((group) => group.length > 1)
      .map((group) => group.map((model) => model.id).sort())
      .sort((left, right) => left.join().localeCompare(right.join()));
    assert.deepEqual(
      sharedGeometry,
      [["gold-ingot-stack", "silver-ingot-stack"]],
      "only an explicit color/material variation may share authored geometry",
    );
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
    const proceduralById = new Map(models.map((model) => [model.id, model]));

    const catalog = await server.ssrLoadModule("/lib/editor-catalog.ts");
    const assignments = viewport.auditFeatureModelAssignments();
    const expectedIds = new Set([
      ...catalog.FEATURE_DEFINITIONS.map((feature) => String(feature.id)),
      "door",
      "stairs-up",
      "stairs-down",
      "ladder",
      "hole",
      "portal",
      "arch",
      "dungeon-entrance",
      "dungeon-exit",
    ]);
    assert.equal(
      new Set(catalog.FEATURE_DEFINITIONS.map((feature) => String(feature.id))).size,
      catalog.FEATURE_DEFINITIONS.length,
      "palette feature IDs must be unique",
    );
    assert.deepEqual(
      new Set(assignments.map((assignment) => assignment.id)),
      expectedIds,
      "every palette name must resolve to exactly one audited model assignment",
    );
    const assignmentById = new Map(
      assignments.map((assignment) => [assignment.id, assignment]),
    );
    const ignoredWords = new Set(["and", "the", "with", "from", "raised", "new"]);
    for (const feature of catalog.FEATURE_DEFINITIONS) {
      const assignment = assignmentById.get(String(feature.id));
      assert.ok(assignment, `${feature.label} should have a renderer assignment`);
      const labelWords = feature.label
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 2 && !ignoredWords.has(word));
      const identity = `${assignment.modelName} ${assignment.readableAs} ${assignment.archetype}`.toLowerCase();
      assert.ok(
        labelWords.some((word) => identity.includes(word)),
        `${feature.label} should name the model assigned to it (${assignment.modelName})`,
      );
      if (feature.collection === "expansion") {
        assert.equal(assignment.category, feature.category);
      }
      if (feature.category === "traps" && feature.collection === "expansion") {
        const procedural = proceduralById.get(String(feature.id));
        assert.ok(procedural, `${feature.label} should have a procedural trap model`);
        assert.ok(
          procedural.requiredParts.length >= 2 &&
            procedural.requiredParts.every((part) => !part.startsWith("expansion-")),
          `${feature.label} must declare object-specific modeled parts instead of generic expansion geometry`,
        );
      }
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
