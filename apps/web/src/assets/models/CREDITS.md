# Credits for the backdrop figure assets

## `ethereum.glb` - model (CC BY 4.0, attribution required)

- **Title:** Ethereum 3D logo
- **Author:** Akimovcg (https://sketchfab.com/akimovcg)
- **Source:** Sketchfab, https://sketchfab.com/3d-models/ethereum-3d-logo-de0c154b6f1c46639864a01360dd6aa0
- **Licence:** Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
- **Modified:** yes. `apps/web/scripts/prepare-backdrop-model.ts` removes the original material
  (`KHR_materials_pbrSpecularGlossiness`) and its texture, drops every extension, replaces the texture
  coordinates with box-projected ones, bakes the node transform, centres and rescales the mesh, and
  re-exports it. The original file is `source_materials/ethereum_3d_logo.glb`. The credit is also stored
  in the file's `asset.copyright` field. At runtime `src/shared/ui/backdrop/backdrop-relief.ts` further
  collapses its edge bevels to sharp corners, subdivides the faces and displaces them with the rock
  height map below.

Suggested credit line for the About page and README:
"Ethereum 3D logo" by Akimovcg, https://sketchfab.com/3d-models/ethereum-3d-logo-de0c154b6f1c46639864a01360dd6aa0,
licensed under CC BY 4.0. Modified: material and texture removed, re-exported.

## `rock-normal.webp` - rock normal map (CC0 1.0)

- **Asset:** Rock 051 (`Rock051`), the OpenGL-convention normal map `Rock051_1K-JPG_NormalGL.jpg` from
  the 1K JPG download
- **Source:** ambientCG, https://ambientcg.com/view?id=Rock051 (download `Rock051_1K-JPG.zip`)
- **Licence:** Creative Commons CC0 1.0 Universal, https://docs.ambientcg.com/license/ (no attribution
  required; credited here for provenance)
- **Modified:** scaled from 1024 to 512 px (Lanczos) and re-encoded as WebP (quality 80), with no colour
  conversion, to keep the download small.

## `rock-height.webp` - rock height map (CC0 1.0)

- **Asset:** Rock 051 (`Rock051`), the displacement map `Rock051_1K-JPG_Displacement.jpg` from the same
  1K JPG download as the normal map above, so the two line up
- **Source:** ambientCG, https://ambientcg.com/view?id=Rock051 (download `Rock051_1K-JPG.zip`)
- **Licence:** Creative Commons CC0 1.0 Universal, https://docs.ambientcg.com/license/
- **Modified:** scaled from 1024 to 512 px, converted to greyscale and re-encoded as WebP (quality 80).

## `rock-roughness.webp` - rock roughness map (CC0 1.0)

- **Asset:** Rock 051 (`Rock051`), the roughness map `Rock051_1K-JPG_Roughness.jpg` from the same 1K JPG
  download as the maps above
- **Source:** ambientCG, https://ambientcg.com/view?id=Rock051 (download `Rock051_1K-JPG.zip`)
- **Licence:** Creative Commons CC0 1.0 Universal, https://docs.ambientcg.com/license/
- **Modified:** scaled from 1024 to 512 px, converted to greyscale and re-encoded as WebP (quality 80).

## `rock-occlusion.webp` - rock ambient occlusion map (CC0 1.0)

- **Asset:** Rock 051 (`Rock051`), the ambient occlusion map `Rock051_1K-JPG_AmbientOcclusion.jpg` from
  the same 1K JPG download as the maps above
- **Source:** ambientCG, https://ambientcg.com/view?id=Rock051 (download `Rock051_1K-JPG.zip`)
- **Licence:** Creative Commons CC0 1.0 Universal, https://docs.ambientcg.com/license/
- **Modified:** scaled from 1024 to 512 px, converted to greyscale and re-encoded as WebP (quality 80).

## `backdrop-still.webp`, `backdrop-still-forward.webp` - still images

Rendered by this project from the assets above with the live scene module
(`src/shared/ui/backdrop/backdrop-scene.ts`, option `still`) at 1920 x 1080 px, fog included, so the
model credit above applies to it as well. `apps/web/scripts/render-backdrop-still.ts` renders it; run
it again after a change to the scene, its assets or the colours in `tokens.css`.
