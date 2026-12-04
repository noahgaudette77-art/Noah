# Credits

<!-- polyhaven:start -->
## Poly Haven textures and HDRI (CC0)

Public domain (CC0 1.0), from [polyhaven.com](https://polyhaven.com). Credit is not required; given with thanks.

| Asset | Author(s) | Licence | Files |
|---|---|---|---|
| [Rusty Metal 02](https://polyhaven.com/a/rusty_metal_02) | Rob Tuytel | CC0 1.0 | `assets/ph/rusty_metal_02_diffuse_1k.webp`, `assets/ph/rusty_metal_02_nor_gl_1k.webp`, `assets/ph/rusty_metal_02_rough_1k.webp` |
| [Rust Coarse 01](https://polyhaven.com/a/rust_coarse_01) | Dimitrios Savva, Rico Cilliers | CC0 1.0 | `assets/ph/rust_coarse_01_diffuse_1k.webp` |
| [Red Brick 03](https://polyhaven.com/a/red_brick_03) | Rob Tuytel | CC0 1.0 | `assets/ph/red_brick_03_diffuse_1k.webp`, `assets/ph/red_brick_03_nor_gl_1k.webp` |
| [Concrete Wall 003](https://polyhaven.com/a/concrete_wall_003) | Dimitrios Savva, Rico Cilliers | CC0 1.0 | `assets/ph/concrete_wall_003_diffuse_1k.webp` |
| [Rubber Tiles](https://polyhaven.com/a/rubber_tiles) | Amal Kumar | CC0 1.0 | `assets/ph/rubber_tiles_diffuse_1k.webp`, `assets/ph/rubber_tiles_nor_gl_1k.webp` |
| [Concrete Floor Worn 001](https://polyhaven.com/a/concrete_floor_worn_001) | Dimitrios Savva, Rico Cilliers | CC0 1.0 | `assets/ph/concrete_floor_worn_001_diffuse_1k.webp` |
| [Rusty Metal Grid](https://polyhaven.com/a/rusty_metal_grid) | Amal Kumar | CC0 1.0 | `assets/ph/rusty_metal_grid_diffuse_1k.webp`, `assets/ph/rusty_metal_grid_nor_gl_1k.webp`, `assets/ph/rusty_metal_grid_rough_1k.webp` |
| [Weathered Brown Planks](https://polyhaven.com/a/weathered_brown_planks) | Dimitrios Savva, Rico Cilliers | CC0 1.0 | `assets/ph/weathered_brown_planks_diffuse_1k.webp` |
| [Industrial Pipe & Valve 01](https://polyhaven.com/a/industrial_pipe_and_valve_01) | Philip Modin | CC0 1.0 | `assets/ph/industrial_pipe_and_valve_01_env.webp` (from the 1k HDR) |
<!-- polyhaven:end -->

## Owner photos

- `public/assets/art/own-dark.*` and `own-loft.*`: the app owner's own gym photos, supplied for this app (used as room backdrops, the Today photo and the finish-screen photo).
- `tools/assets/logo-b.webp` (app icon): original artwork generated with fal.ai (nano-banana-pro) for Tempo, no text, no real likeness; icons rendered by `scripts/icons.mjs`.
- `tools/assets/logo-d.webp` (current app icon): original artwork generated with fal.ai (nano-banana-pro), Florida Keys palm sunset, no text, no real likeness.
- `public/assets/art/sun-*` (room backdrops): original vintage-gym-at-sunset photos generated with fal.ai (nano-banana-pro), no people, no text.

<!-- iron:start -->
## Iron Room surface kit (`public/assets/iron/`)

Made by `tools/gen-iron-assets.mjs`. Nothing here carries text, a logo or a likeness.

- `concrete-fine.webp`: from [Hangar Concrete Floor](https://polyhaven.com/a/hangar_concrete_floor) by Dimitrios Savva, Poly Haven, CC0 1.0 (public domain); flattened and graded to the plate colour.
- `steel-brushed.webp`, `paper-bone.webp`, `dust.webp`, `leak-red.webp`, `loop-embers.*`, `loop-leak.*`: original, procedural (seeded noise drawn with sharp and ffmpeg). No third-party source.
- `ink-1.webp`, `ink-2.webp`, `ink-3.webp`: original plates generated with fal.ai (`blackforestlabs/flux-3/text-to-image`), white ink in water on black, converted to alpha and graded to the blood palette.
- `loop-lamp.*`: original still generated with fal.ai (`blackforestlabs/flux-3/text-to-image`), animated with fal.ai (`kling/v4/image-to-video`), looped and graded with ffmpeg. An empty room: no people.
<!-- iron:end -->

<!-- objects:start -->
## Rendered objects (`public/assets/objects/`)

Made by `tools/gen-objects.mjs` and photographed by `tools/render-objects.mjs` (three.js in headless Chromium).
Nothing here carries text, a logo or a likeness.

- `medal-iron.glb`, `medal-brass.glb`, `trophy.glb`, `blade.glb`: original. The meshes (turned, milled and ground parts) and their metal (grain, tool marks, wear) are built procedurally by the script. No third-party source.
- `seal.glb`: original model generated with Tripo3D (`text_to_model`, v3.0), then optimised with glTF-Transform (draco, 1k WebP textures) and graded to the blood palette.
- `env-room.webp` (the light every object is rendered under): from [Concrete Tunnel](https://polyhaven.com/a/concrete_tunnel) by Greg Zaal, Poly Haven, CC0 1.0 (public domain); graded to the room, a framed plate cloned out.
- `renders/*.webp` (stills, `@512` copies and `-spin` turntable sheets): renders of the models above. No third-party source.
<!-- objects:end -->
