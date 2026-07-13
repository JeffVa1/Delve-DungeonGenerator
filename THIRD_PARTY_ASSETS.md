# Third-party 3D assets

This project only checks in 3D model packs whose selected files are released
under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). CC0 permits
copying, modification, redistribution, and commercial use without attribution.
Attribution is still retained here as a courtesy and as an auditable record of
where each asset came from.

The downloaded models replace placeable structures and features only. The
project's existing walls, floors, water, lava, and elevation rendering remain
unchanged.

## Included sources

| Creator | Pack / source | Local path | License | Retrieved |
| --- | --- | --- | --- | --- |
| Kay Lousberg (KayKit) | [Dungeon Remastered 1.1 FREE](https://kaylousberg.itch.io/kaykit-dungeon-remastered) | `public/assets/models/kaykit-dungeon/` | CC0 1.0; the included `LICENSE.txt` also explicitly permits commercial projects | 2026-07-11 |
| Quaternius | [Fantasy Props MegaKit](https://quaternius.com/packs/fantasypropsmegakit.html), Standard edition | `public/assets/models/quaternius-fantasy-props/` | CC0 1.0; see the included `LICENSE.txt` | 2026-07-11 |
| Quaternius | [Modular Dungeon Pack](https://quaternius.com/packs/medievaldungeon.html) | `public/assets/models/quaternius-modular-dungeon/` | CC0 1.0; see the included `LICENSE.txt` | 2026-07-11 |
| OpenGameArt contributors | [Skulls and bones](https://opengameart.org/content/skulls-and-bones) and [LowPoly Crystals](https://opengameart.org/content/lowpoly-crystals) | `public/assets/models/opengameart-cc0/` | CC0 1.0; source credit files are included where supplied | 2026-07-11 |

Some source packs contain more files than the application needs. Only the
models present in the local paths above ship with this repository. Texture
resolution in the Fantasy Props pack was reduced for web delivery; this does
not change its license.

## Asset intake policy

Future model updates should follow these rules:

1. Prefer CC0 assets from the creator's official download page.
2. Record the creator, pack name, canonical source URL, license, retrieval date,
   and local destination in this file before using an asset at runtime.
3. Keep a copy of the supplied license or credit file beside the assets.
4. Do not add assets marked editorial-only, non-commercial, no-derivatives, or
   with an unclear/conflicting license.
5. Do not assume that every asset on a hosting site shares the site's default
   license; verify the individual pack or model.
6. Assign a downloaded mesh to only one catalog object, and only when the source
   mesh is an exact semantic match for that object's name and description.
7. When no exclusive exact match exists, keep the object's bespoke procedural
   model instead of substituting a generic asset from the same category.

This manifest is a provenance record, not legal advice. If the product's asset
pipeline later accepts user uploads or marketplace models, those assets should
have their own license review and should not inherit this CC0 approval.
