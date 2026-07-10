export type ExpansionFeatureCategoryId =
  | "furniture"
  | "treasure"
  | "altars"
  | "gore"
  | "crystals"
  | "decoration"
  | "traps"
  | "pillars";

type ObjectSeed = readonly [id: string, label: string, archetype: string, theme: string];

const FURNITURE = [
  ["round-feast-table", "Round feast table", "round-table", "banquet"],
  ["long-banquet-table", "Long banquet table", "long-table", "banquet"],
  ["writing-desk", "Writing desk", "desk", "scholarly"],
  ["alchemist-workbench", "Alchemist workbench", "workbench", "alchemical"],
  ["campaign-map-table", "Campaign map table", "map-table", "military"],
  ["interrogation-table", "Interrogation table", "restraint-table", "prison"],
  ["high-backed-chair", "High-backed chair", "high-chair", "noble"],
  ["simple-dining-chair", "Simple dining chair", "chair", "rustic"],
  ["three-legged-stool", "Three-legged stool", "stool", "rustic"],
  ["upholstered-armchair", "Upholstered armchair", "armchair", "noble"],
  ["temple-pew", "Temple pew", "pew", "sacred"],
  ["bunk-bed", "Bunk bed", "bunk-bed", "barracks"],
  ["canopy-bed", "Canopy bed", "canopy-bed", "royal"],
  ["rolled-bedroll", "Rolled bedroll", "bedroll", "camp"],
  ["standing-wardrobe", "Standing wardrobe", "wardrobe", "domestic"],
  ["storage-cabinet", "Storage cabinet", "cabinet", "storage"],
  ["apothecary-shelf", "Apothecary shelf", "bottle-shelf", "alchemical"],
  ["scroll-rack", "Scroll rack", "scroll-rack", "scholarly"],
  ["chest-of-drawers", "Chest of drawers", "drawers", "domestic"],
  ["washbasin-stand", "Washbasin stand", "washstand", "domestic"],
  ["weapon-cleaning-bench", "Weapon-cleaning bench", "workbench", "military"],
  ["reading-lectern", "Reading lectern", "lectern", "scholarly"],
  ["jailers-desk", "Jailer's desk", "desk", "prison"],
  ["folding-privacy-screen", "Folding privacy screen", "screen", "domestic"],
  ["torture-rack", "Torture rack", "torture-rack", "prison"],
] as const satisfies readonly ObjectSeed[];

const TREASURE = [
  ["iron-strongbox", "Iron strongbox", "chest", "iron"],
  ["pirate-coffer", "Pirate coffer", "chest", "pirate"],
  ["arcane-lockbox", "Arcane lockbox", "magic-box", "arcane"],
  ["trapped-jeweled-casket", "Trapped jeweled casket", "casket", "trapped"],
  ["mimic-chest", "Mimic chest", "mimic", "monstrous"],
  ["loose-gemstone-mound", "Loose gemstone mound", "gem-pile", "jewels"],
  ["gold-ingot-stack", "Gold ingot stack", "ingots", "gold"],
  ["silver-ingot-stack", "Silver ingot stack", "ingots", "silver"],
  ["crown-display", "Crown display", "display", "royal"],
  ["royal-regalia-stand", "Royal regalia stand", "display", "royal"],
  ["chalice-collection", "Chalice collection", "collection", "gold"],
  ["enchanted-sword-pedestal", "Enchanted sword pedestal", "weapon-display", "arcane"],
  ["armor-display-mannequin", "Armor display mannequin", "armor-display", "military"],
  ["shield-collection", "Shield collection", "shield-display", "military"],
  ["spell-scroll-bundle", "Spell-scroll bundle", "scroll-bundle", "arcane"],
  ["potion-cache", "Potion cache", "potion-cache", "alchemical"],
  ["jewelry-tray", "Jewelry tray", "jewelry-tray", "jewels"],
  ["golden-idol-collection", "Golden idol collection", "idol-display", "sacred"],
  ["dragon-egg", "Dragon egg", "egg", "dragon"],
  ["rare-book-display", "Rare-book display", "book-display", "scholarly"],
  ["sealed-treasure-map-tube", "Sealed treasure-map tube", "map-tube", "pirate"],
  ["merchants-lockbox", "Merchant's lockbox", "lockbox", "merchant"],
  ["ceremonial-offering-bowl", "Ceremonial offering bowl", "offering-bowl", "sacred"],
  ["confiscated-adventurer-packs", "Confiscated adventurer packs", "pack-pile", "adventuring"],
  ["vault-deposit-boxes", "Vault deposit boxes", "deposit-boxes", "vault"],
] as const satisfies readonly ObjectSeed[];

const ALTARS = [
  ["sun-altar", "Sun altar", "symbol-altar", "sun"],
  ["moon-altar", "Moon altar", "symbol-altar", "moon"],
  ["elemental-fire-shrine", "Elemental fire shrine", "flame-shrine", "fire"],
  ["sacred-water-basin", "Sacred water basin", "basin-shrine", "water"],
  ["wind-chime-shrine", "Wind-chime shrine", "hanging-shrine", "wind"],
  ["earthen-monolith", "Earthen monolith", "monolith", "earth"],
  ["necromantic-altar", "Necromantic altar", "dark-altar", "necrotic"],
  ["infernal-shrine", "Infernal shrine", "dark-altar", "infernal"],
  ["celestial-altar", "Celestial altar", "symbol-altar", "celestial"],
  ["fey-flower-shrine", "Fey flower shrine", "nature-shrine", "fey"],
  ["frozen-altar", "Frozen altar", "element-altar", "ice"],
  ["volcanic-forge-shrine", "Volcanic forge shrine", "forge-shrine", "lava"],
  ["ancestor-shrine", "Ancestor shrine", "portrait-shrine", "ancestor"],
  ["saints-reliquary-shrine", "Saint's reliquary shrine", "reliquary-shrine", "celestial"],
  ["dragon-cult-altar", "Dragon-cult altar", "effigy-altar", "dragon"],
  ["serpent-shrine", "Serpent shrine", "effigy-altar", "serpent"],
  ["spider-god-altar", "Spider-god altar", "effigy-altar", "spider"],
  ["sea-god-shrine", "Sea-god shrine", "basin-shrine", "sea"],
  ["war-god-altar", "War-god altar", "weapon-altar", "war"],
  ["harvest-shrine", "Harvest shrine", "offering-shrine", "harvest"],
  ["plague-altar", "Plague altar", "dark-altar", "plague"],
  ["oath-stone", "Oath stone", "monolith", "oath"],
  ["prophecy-pool", "Prophecy pool", "pool-shrine", "prophecy"],
  ["blood-moon-altar", "Blood-moon altar", "symbol-altar", "blood-moon"],
  ["portal-dais", "Portal dais", "portal-dais", "arcane"],
] as const satisfies readonly ObjectSeed[];

const GORE = [
  ["blood-splatter-decal", "Blood-splatter decal", "decal", "splatter"],
  ["bloody-footprints", "Bloody footprints", "footprint-decal", "blood"],
  ["bloody-handprints", "Bloody handprints", "handprint-decal", "blood"],
  ["body-drag-marks", "Body-drag marks", "drag-decal", "blood"],
  ["arterial-spray-decal", "Arterial spray decal", "spray-decal", "blood"],
  ["gore-streaked-wall-decal", "Gore-streaked wall decal", "wall-decal", "blood"],
  ["severed-head", "Severed head", "body-part", "head"],
  ["severed-arm", "Severed arm", "body-part", "arm"],
  ["severed-legs", "Severed legs", "body-part", "legs"],
  ["chained-corpse", "Chained corpse", "displayed-corpse", "chains"],
  ["impaled-corpse", "Impaled corpse", "displayed-corpse", "impaled"],
  ["hanging-body", "Hanging body", "displayed-corpse", "hanging"],
  ["cocooned-victim", "Cocooned victim", "displayed-corpse", "cocoon"],
  ["burned-remains", "Burned remains", "remains", "burned"],
  ["frozen-remains", "Frozen remains", "remains", "frozen"],
  ["mummified-body", "Mummified body", "corpse", "mummy"],
  ["decomposed-body", "Decomposed body", "corpse", "decomposed"],
  ["fallen-adventurer-remains", "Fallen adventurer remains", "corpse", "adventurer"],
  ["animal-carcass", "Animal carcass", "carcass", "animal"],
  ["monster-carcass", "Monster carcass", "carcass", "monster"],
  ["scattered-ribcages", "Scattered ribcages", "bone-display", "ribs"],
  ["lined-up-skulls", "Lined-up skulls", "bone-display", "skulls"],
  ["organ-heap", "Organ heap", "gore-pile", "organs"],
  ["butcher-hook-array", "Butcher-hook array", "hook-array", "butcher"],
  ["blood-ritual-circle", "Blood ritual circle", "ritual-decal", "ritual"],
] as const satisfies readonly ObjectSeed[];

const CRYSTALS = [
  ["amethyst-fan", "Amethyst fan", "cluster", "amethyst"],
  ["quartz-garden", "Quartz garden", "cluster", "quartz"],
  ["ruby-shard-cluster", "Ruby shard cluster", "cluster", "ruby"],
  ["sapphire-needles", "Sapphire needles", "needle-cluster", "sapphire"],
  ["emerald-growth", "Emerald growth", "cluster", "emerald"],
  ["topaz-columns", "Topaz columns", "column-cluster", "topaz"],
  ["opal-nodules", "Opal nodules", "nodule-cluster", "opal"],
  ["obsidian-shard-formation", "Obsidian shard formation", "shard-formation", "obsidian"],
  ["ice-crystal-bloom", "Ice-crystal bloom", "bloom", "ice"],
  ["lightning-crystal", "Lightning crystal", "energy-crystal", "lightning"],
  ["fire-crystal", "Fire crystal", "energy-crystal", "fire"],
  ["poison-crystal", "Poison crystal", "energy-crystal", "poison"],
  ["shadow-crystal", "Shadow crystal", "energy-crystal", "shadow"],
  ["sun-crystal", "Sun crystal", "energy-crystal", "sun"],
  ["moon-crystal", "Moon crystal", "energy-crystal", "moon"],
  ["floating-crystal-formation", "Floating crystal formation", "floating", "arcane"],
  ["crystal-arch", "Crystal arch", "arch", "crystal"],
  ["crystal-bridge", "Crystal bridge", "bridge", "crystal"],
  ["crystal-throne", "Crystal throne", "throne", "crystal"],
  ["crystal-cage", "Crystal cage", "cage", "crystal"],
  ["crystal-egg", "Crystal egg", "egg", "crystal"],
  ["crystalline-stalactites", "Crystalline stalactites", "stalactites", "crystal"],
  ["exposed-crystal-vein", "Exposed crystal vein", "vein", "crystal"],
  ["shattered-crystal-debris", "Shattered crystal debris", "debris", "crystal"],
  ["crystal-tree", "Crystal tree", "tree", "crystal"],
] as const satisfies readonly ObjectSeed[];

const DECORATION = [
  ["wall-tapestry", "Wall tapestry", "wall-hanging", "cloth"],
  ["heraldic-shield-display", "Heraldic shield display", "wall-display", "shield"],
  ["mounted-weapon-display", "Mounted weapon display", "wall-display", "weapons"],
  ["mounted-monster-head", "Mounted monster head", "trophy", "monster"],
  ["framed-portrait", "Framed portrait", "wall-art", "portrait"],
  ["wall-map", "Wall map", "wall-art", "map"],
  ["notice-board", "Notice board", "wall-board", "notices"],
  ["hanging-chains", "Hanging chains", "hanging", "chains"],
  ["wall-shackles", "Wall shackles", "wall-fixture", "prison"],
  ["hanging-cage", "Hanging cage", "cage", "hanging"],
  ["empty-floor-cage", "Empty floor cage", "cage", "floor"],
  ["barrel-cluster", "Barrel cluster", "container-cluster", "barrels"],
  ["supply-sacks", "Supply sacks", "container-cluster", "sacks"],
  ["broken-pottery", "Broken pottery", "debris", "pottery"],
  ["rubble-pile", "Rubble pile", "debris", "rubble"],
  ["fallen-masonry", "Fallen masonry", "debris", "masonry"],
  ["coiled-rope", "Coiled rope", "coil", "rope"],
  ["scattered-tools", "Scattered tools", "tool-cluster", "tools"],
  ["iron-cauldron", "Iron cauldron", "cauldron", "iron"],
  ["feast-spread", "Feast spread", "food-display", "feast"],
  ["scattered-books-and-papers", "Scattered books and papers", "paper-cluster", "scholarly"],
  ["melted-wax-arrangement", "Melted wax arrangement", "wax-cluster", "candles"],
  ["indoor-dungeon-tree", "Indoor dungeon tree", "tree", "dungeon"],
  ["root-arch", "Root arch", "organic-arch", "roots"],
  ["spider-web-cluster", "Spider-web cluster", "web", "spider"],
] as const satisfies readonly ObjectSeed[];

const TRAPS = [
  ["concealed-pitfall-cover", "Concealed pitfall cover", "pit", "concealed"],
  ["open-pit", "Open pit", "pit", "open"],
  ["collapsing-floor-section", "Collapsing floor section", "pit", "collapsing"],
  ["falling-stone-block", "Falling stone block", "falling", "stone"],
  ["rolling-boulder", "Rolling boulder", "rolling", "boulder"],
  ["swinging-log", "Swinging log", "swinging", "log"],
  ["pendulum-axe", "Pendulum axe", "swinging", "axe"],
  ["wall-mounted-dart-launcher", "Wall-mounted dart launcher", "projectile", "darts"],
  ["crossbow-turret", "Crossbow turret", "projectile", "crossbow"],
  ["poison-needle-lock", "Poison-needle lock", "lock", "needle"],
  ["tripwire", "Tripwire", "wire", "trip"],
  ["rope-snare", "Rope snare", "snare", "rope"],
  ["bear-trap", "Bear trap", "jaw-trap", "iron"],
  ["falling-net", "Falling net", "net", "falling"],
  ["crushing-walls", "Crushing walls", "crusher", "walls"],
  ["crushing-ceiling", "Crushing ceiling", "crusher", "ceiling"],
  ["flame-jet", "Flame jet", "jet", "fire"],
  ["frost-jet", "Frost jet", "jet", "ice"],
  ["lightning-plate", "Lightning plate", "energy-plate", "lightning"],
  ["poison-gas-grate", "Poison-gas grate", "gas-vent", "poison"],
  ["sleep-gas-vent", "Sleep-gas vent", "gas-vent", "sleep"],
  ["teleportation-trap", "Teleportation trap", "rune", "teleport"],
  ["polymorph-rune", "Polymorph rune", "rune", "polymorph"],
  ["alarm-bell-tripwire", "Alarm-bell tripwire", "alarm", "bell"],
  ["mimic-floor-tile", "Mimic floor tile", "mimic", "floor"],
] as const satisfies readonly ObjectSeed[];

const PILLARS = [
  ["square-masonry-pier", "Square masonry pier", "pier", "stone"],
  ["fluted-marble-column", "Fluted marble column", "fluted", "marble"],
  ["twisted-marble-column", "Twisted marble column", "twisted", "marble"],
  ["wooden-support-post", "Wooden support post", "support", "wood"],
  ["timber-braced-support", "Timber-braced support", "braced", "wood"],
  ["iron-structural-column", "Iron structural column", "structural", "iron"],
  ["bronze-gearwork-column", "Bronze gearwork column", "gearwork", "bronze"],
  ["chain-wrapped-column", "Chain-wrapped column", "wrapped", "chain"],
  ["torch-bearing-column", "Torch-bearing column", "bearing", "torch"],
  ["statue-topped-column", "Statue-topped column", "topped", "statue"],
  ["gargoyle-column", "Gargoyle column", "topped", "gargoyle"],
  ["serpent-coiled-column", "Serpent-coiled column", "coiled", "serpent"],
  ["dragon-wrapped-column", "Dragon-wrapped column", "coiled", "dragon"],
  ["vine-covered-pillar", "Vine-covered pillar", "organic", "vine"],
  ["root-grown-pillar", "Root-grown pillar", "organic", "root"],
  ["mushroom-cap-pillar", "Mushroom-cap pillar", "organic", "mushroom"],
  ["frozen-ice-column", "Frozen ice column", "elemental", "ice"],
  ["lava-veined-column", "Lava-veined column", "elemental", "lava"],
  ["obsidian-blade-pillar", "Obsidian blade pillar", "blade", "obsidian"],
  ["glyph-covered-obelisk", "Glyph-covered obelisk", "obelisk", "glyph"],
  ["floating-segmented-pillar", "Floating segmented pillar", "floating", "arcane"],
  ["magical-water-column", "Magical water column", "elemental", "water"],
  ["flesh-and-eye-column", "Flesh-and-eye column", "organic", "flesh"],
  ["prison-cage-column", "Prison-cage column", "cage", "iron"],
  ["mosaic-tiled-column", "Mosaic-tiled column", "mosaic", "ceramic"],
] as const satisfies readonly ObjectSeed[];

type ExpansionObjectSeed =
  | (typeof FURNITURE)[number]
  | (typeof TREASURE)[number]
  | (typeof ALTARS)[number]
  | (typeof GORE)[number]
  | (typeof CRYSTALS)[number]
  | (typeof DECORATION)[number]
  | (typeof TRAPS)[number]
  | (typeof PILLARS)[number];

export type AdditionalFeatureId = ExpansionObjectSeed[0];

export interface ExpansionObjectAsset {
  id: AdditionalFeatureId;
  label: string;
  category: ExpansionFeatureCategoryId;
  archetype: string;
  theme: string;
  description: string;
}

const inflate = (
  category: ExpansionFeatureCategoryId,
  entries: readonly ObjectSeed[],
): ExpansionObjectAsset[] =>
  entries.map(([id, label, archetype, theme]) => ({
    id: id as AdditionalFeatureId,
    label,
    category,
    archetype,
    theme,
    description: `${label} with a distinct ${theme} treatment and seeded structural variants.`,
  }));

export const EXPANSION_OBJECT_ASSETS: readonly ExpansionObjectAsset[] = [
  ...inflate("furniture", FURNITURE),
  ...inflate("treasure", TREASURE),
  ...inflate("altars", ALTARS),
  ...inflate("gore", GORE),
  ...inflate("crystals", CRYSTALS),
  ...inflate("decoration", DECORATION),
  ...inflate("traps", TRAPS),
  ...inflate("pillars", PILLARS),
];

const LIGHTS = [
  ["iron-chandelier", "Iron chandelier", "chandelier", "iron", "#ffb266", 3.8, 7, true],
  ["bone-chandelier", "Bone chandelier", "chandelier", "bone", "#ffc982", 3.4, 7, true],
  ["crystal-chandelier", "Crystal chandelier", "chandelier", "crystal", "#78eaff", 4.4, 8, false],
  ["hanging-candle-wheel", "Hanging candle wheel", "chandelier", "candle", "#ffd08a", 3.8, 7, true],
  ["floating-candle-cluster", "Floating candle cluster", "floating", "candle", "#ffd69a", 2.8, 6, true],
  ["floor-candle-row", "Floor candle row", "candle-row", "candle", "#ffc978", 2.2, 5, true],
  ["dwarven-forge-lamp", "Dwarven forge lamp", "lamp", "forge", "#ff7b42", 4.2, 7, true],
  ["hooded-miner-lamp", "Hooded miner lamp", "lamp", "miner", "#ffd27b", 2.5, 5, false],
  ["rune-floor-light", "Rune floor light", "rune", "arcane", "#8c7dff", 3.2, 6, false],
  ["ceiling-rune-light", "Ceiling rune light", "rune", "arcane", "#a995ff", 3.5, 7, false],
  ["glowing-wall-glyph", "Glowing wall glyph", "glyph", "arcane", "#62e4ff", 2.8, 5, false],
  ["foxfire-jar", "Foxfire jar", "jar", "foxfire", "#61e9b8", 2.4, 5, true],
  ["will-o-wisp", "Will-o'-wisp", "wisp", "spirit", "#7fdcff", 3.1, 6, true],
  ["glowing-fungus-lantern", "Glowing fungus lantern", "fungus", "fey", "#ca79ff", 2.7, 5, true],
  ["bioluminescent-flower", "Bioluminescent flower", "flower", "fey", "#ff8de8", 2.4, 5, true],
  ["lava-glass-lamp", "Lava-glass lamp", "lamp", "lava", "#ff5f2f", 4.0, 7, true],
  ["soul-flame-pedestal", "Soul-flame pedestal", "pedestal", "soul", "#59c7ff", 3.8, 7, true],
  ["glowing-skull-lamp", "Glowing skull lamp", "skull", "necrotic", "#9cff68", 2.8, 5, true],
  ["arcane-beacon-obelisk", "Arcane beacon obelisk", "obelisk", "arcane", "#8b78ff", 4.6, 9, false],
  ["focused-magical-light-beam", "Focused magical light beam", "beam", "arcane", "#d8f5ff", 5.0, 9, false],
  ["stained-glass-lightbox", "Stained-glass lightbox", "lightbox", "stained-glass", "#ff82d8", 3.4, 6, false],
  ["stone-fireplace", "Stone fireplace", "fireplace", "hearth", "#ff7a3d", 4.5, 8, true],
  ["forge-hearth", "Forge hearth", "hearth", "forge", "#ff5b2b", 5.2, 9, true],
  ["coal-ember-mound", "Coal ember mound", "embers", "coal", "#ff642e", 2.6, 5, true],
  ["lightning-coil-lamp", "Lightning-coil lamp", "coil", "lightning", "#79aaff", 4.3, 8, true],
] as const;

export type AdditionalLightFeatureId = (typeof LIGHTS)[number][0];

export interface ExpansionLightAsset {
  id: AdditionalLightFeatureId;
  label: string;
  archetype: string;
  theme: string;
  description: string;
  color: string;
  intensity: number;
  radius: number;
  flicker: boolean;
}

export const EXPANSION_LIGHT_ASSETS: readonly ExpansionLightAsset[] = LIGHTS.map(
  ([id, label, archetype, theme, color, intensity, radius, flicker]) => ({
    id,
    label,
    archetype,
    theme,
    description: `${label} with a distinct ${theme} fixture and emitted-light profile.`,
    color,
    intensity,
    radius,
    flicker,
  }),
);

export type ExpansionProceduralModelId =
  | AdditionalFeatureId
  | AdditionalLightFeatureId;

export const EXPANSION_MODEL_ASSETS = [
  ...EXPANSION_OBJECT_ASSETS,
  ...EXPANSION_LIGHT_ASSETS.map((asset) => ({
    ...asset,
    category: "lighting" as const,
  })),
] as const;

const FLOOR_SURFACES = [
  ["floor-dark-oak-parquet", "Dark oak parquet", "dark-oak-parquet.webp"],
  ["floor-light-maple-herringbone", "Light maple herringbone", "light-maple-herringbone.webp"],
  ["floor-scorched-timber-decking", "Scorched timber decking", "scorched-timber-decking.webp"],
  ["floor-painted-ship-decking", "Painted ship decking", "painted-ship-decking.webp"],
  ["floor-red-clay-brick", "Red clay brick floor", "red-clay-brick-floor.webp"],
  ["floor-blue-glazed-ceramic", "Blue glazed ceramic tiles", "blue-glazed-ceramic-tiles.webp"],
  ["floor-checkerboard", "Black-and-white checkerboard", "black-white-checkerboard.webp"],
  ["floor-polished-granite", "Polished granite slabs", "polished-granite-slabs.webp"],
  ["floor-speckled-terrazzo", "Speckled terrazzo", "speckled-terrazzo.webp"],
  ["floor-basalt-hexagons", "Basalt hexagonal tiles", "basalt-hexagonal-tiles.webp"],
  ["floor-obsidian-glass", "Obsidian glass panels", "obsidian-glass-panels.webp"],
  ["floor-uneven-cobblestone", "Uneven cobblestone", "uneven-cobblestone.webp"],
  ["floor-river-pebble-mosaic", "River-pebble mosaic", "river-pebble-mosaic.webp"],
  ["floor-dense-moss", "Dense moss carpet", "dense-moss-carpet.webp"],
  ["floor-woven-reed", "Woven reed mats", "woven-reed-mats.webp"],
  ["floor-root-laced-soil", "Root-laced soil", "root-laced-soil.webp"],
  ["floor-frozen-lake", "Frozen lake surface", "frozen-lake-surface.webp"],
  ["floor-cracked-glacier", "Cracked glacier ice", "cracked-glacier-ice.webp"],
  ["floor-cooled-lava", "Cooled lava crust", "cooled-lava-crust.webp"],
  ["floor-volcanic-ash", "Volcanic ash bed", "volcanic-ash-bed.webp"],
  ["floor-crypt-slabs", "Crypt grave slabs", "crypt-grave-slabs.webp"],
  ["floor-sewer-drainage", "Sewer drainage tiles", "sewer-drainage-tiles.webp"],
  ["floor-brass-inlaid-stone", "Brass-inlaid stone", "brass-inlaid-stone.webp"],
  ["floor-alchemical-tiles", "Alchemical laboratory tiles", "alchemical-laboratory-tiles.webp"],
  ["floor-royal-carpet", "Royal carpet runner", "royal-carpet-runner.webp"],
] as const;

const WALL_SURFACES = [
  ["wall-red-clay-brickwork", "Red clay brickwork"],
  ["wall-soot-blackened-brickwork", "Soot-blackened brickwork"],
  ["wall-whitewashed-brick", "Whitewashed brick"],
  ["wall-granite-ashlar-blocks", "Granite ashlar blocks"],
  ["wall-basalt-column", "Basalt column wall"],
  ["wall-cobbled-fieldstone", "Cobbled fieldstone"],
  ["wall-river-rock-masonry", "River-rock masonry"],
  ["wall-rammed-earth", "Rammed-earth wall"],
  ["wall-smooth-adobe-plaster", "Smooth adobe plaster"],
  ["wall-cracked-lime-plaster", "Cracked lime plaster"],
  ["wall-timber-framed-plaster", "Timber-framed plaster"],
  ["wall-rough-log", "Rough log wall"],
  ["wall-dark-oak-paneling", "Dark oak paneling"],
  ["wall-gilded-palace-paneling", "Gilded palace paneling"],
  ["wall-armored-iron-plating", "Armored iron plating"],
  ["wall-riveted-copper-panels", "Riveted copper panels"],
  ["wall-bronze-gearwork", "Bronze gearwork wall"],
  ["wall-stained-glass", "Stained-glass wall"],
  ["wall-mirrored-obsidian", "Mirrored obsidian panels"],
  ["wall-frozen-waterfall", "Frozen waterfall"],
  ["wall-ice-block-masonry", "Ice-block masonry"],
  ["wall-root-choked-stonework", "Root-choked stonework"],
  ["wall-thorn-vine-lattice", "Thorn-vine lattice"],
  ["wall-skull-niche-masonry", "Skull-niche masonry"],
  ["wall-occult-parchment", "Occult parchment wall"],
] as const;

export type ExpansionSurfaceStyleId =
  | (typeof FLOOR_SURFACES)[number][0]
  | (typeof WALL_SURFACES)[number][0];

export interface ExpansionSurfaceAsset {
  id: ExpansionSurfaceStyleId;
  label: string;
  layer: "floor" | "wall";
  cell: number;
  atlas: "expansion";
  preview: string;
}

export const EXPANSION_SURFACE_ASSETS: readonly ExpansionSurfaceAsset[] = [
  ...FLOOR_SURFACES.map(([id, label, file], cell) => ({
    id,
    label,
    layer: "floor" as const,
    cell,
    atlas: "expansion" as const,
    preview: `/assets/surfaces/floors/${file}`,
  })),
  ...WALL_SURFACES.map(([id, label], cell) => ({
    id,
    label,
    layer: "wall" as const,
    cell,
    atlas: "expansion" as const,
    preview: `/assets/surfaces/walls/${id}.webp`,
  })),
];
