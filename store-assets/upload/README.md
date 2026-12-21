# Chrome Web Store graphics

Use these five JPEGs in order. Each is 1280 × 800 with no alpha channel.

| Order | File | Story |
| --- | --- | --- |
| 1 | [explanation](explanation-1280x800.jpg) | Optional on-device AI for English phrases |
| 2 | [library](library-1280x800.jpg) | The same phrase in the original passage |
| 3 | [capture](capture-1280x800.jpg) | Saving as you read |
| 4 | [bulk actions](bulk-actions-1280x800.jpg) | Organizing several phrases together |
| 5 | [portability](portability-1280x800.jpg) | Backup and export formats |

Use the [128 × 128 store icon](store-icon-128x128.png) and [440 × 280 small promo tile](small-promo-440x280.jpg) in the corresponding graphic fields. The icon has 16 pixels of transparent padding.

## Reproduce

With the optional `playwright` and `sharp` modules and Playwright Chromium installed, run `node scripts/render-store-screenshots.cjs` from the repository root. This rasterizes both SVG icon sources, builds the Nano package and renders the popup with a simulated Chrome API, fictional cards and a hand-written example explanation. The capture page uses the extension’s confirmation message on a staged webpage. No model runs and no personal library is accessed.

The script regenerates the standalone HTML previews in `../source/`, PNG masters in `../screenshots/`, the promo tile, upload files and the README capture image. It does not submit a release.
