# TinyLuma browser edition

A local, standalone JavaScript port of TinyLuma's editing workflow, including curves, color mixing/grading, healing, white-balance picking, detail masking, grain controls, noise reduction, flares, and clipping warnings. The native Rust application is unchanged. Licensed AGPL-3.0-or-later; see [the original license](../LICENSE). Original processing formulas copyright (C) 2026 ThetaCursed.

## Build and open

```sh
cd html-version
npm install
npm run build
```

Serve the project through Apache and open http://localhost/TinyLumaHTML/html-version/dist/. Tailwind CSS, application JavaScript, and the Blob Web Worker are embedded in the HTML. The browser fetches original .cube files from ../luts/ only when selected and parses them locally. No generated LUT copies or JavaScript data files are needed. Images never leave the browser.

Place .cube files in html-version/luts, organized in subfolders, then run npm run build to refresh the embedded folder catalog. Rebuild after adding, removing, or renaming files. LUT contents are validated on selection; failures appear in the editor status. Keep the original luts folder alongside dist when deploying. The source collection is ignored by Git.

For a development server, npm run dev serves http://127.0.0.1:5173/dist/. Opening the HTML directly via file:// still supports editing and manual LUT imports, but the library requires HTTP.

The Content Security Policy permits same-origin reads for LUT files and blocks external connections. Images are read from selected files using object URLs and processed in a worker. Presets may be stored in localStorage; images and sessions stay in memory and disappear on reload.

## Using the editor

- **Checkpoints** in the right panel capture the current adjustments as an ordered stage. Click **Save checkpoint**, then continue editing: the sliders reset and new edits process the latest checkpoint output. Each stage includes its LUT, healing, crop, and transforms. **Delete** removes that stage and rebuilds later stages in order; undo/redo covers saving and deleting checkpoints. Compare shows the latest checkpoint before the current round of edits (or the original when there are no checkpoints). Reset adjustments clears only the current round. Checkpoints belong to each image and last for the current session; exports include the full chain at original resolution. Apply to all copies only the current round, leaving each image's checkpoints intact.
- Drop one or more images, or choose Open images. Select images in the bottom filmstrip.
- Adjust Light, Color, Details, and Effects. Double-click a slider to reset it. Preview is capped at 1,400 pixels on the long side; export uses full cropped resolution.
- Expand **Tone curves** for Master/R/G/B curves. Click to add a point, drag to move it, right-click or Delete to remove an interior point. Numeric input/output controls support precise editing. Curves use the native monotone Hermite interpolation with up to 16 points.
- Expand **Color mixer** to select any of eight hue bands and adjust its Hue/Saturation/Luminance. **Color grading** has interactive Shadows/Midtones/Highlights/Global wheels, numeric sliders, Blending, and Balance.
- **WB picker (`W`)** samples a 5×5 region in linear light and solves the native Bradford temperature/tint model. Select a neutral gray or white region; black/invalid samples are rejected.
- **Healing (`J`)** offers Content-aware (multiscale PatchMatch + Poisson), Proximity match (ring search + Poisson), and Create texture (native membrane fill). Paint with size/hardness/opacity controls. Enter/Apply commits; Escape/Discard restores the previous strokes. `[`/`]` change size, Shift changes hardness. Another committed adjustment or export also commits the draft. Strokes are kept in source coordinates and rendered before crop/rotation/color; batch settings and presets do not copy healing between images.
- **Detail masking** protects flat regions from positive Texture/Clarity/Structure/Sharpen boosts. **Noise reduction** exposes Luminance noise, Color noise, and Preserve detail. Grain Size/Roughness work with Film grain; Light flares adds the native starburst, anamorphic streak, and mirrored ghosts.
- Histogram **Shadow clipping / Highlight clipping** buttons show blue/red warnings and clipped pixel percentages. Warnings affect only the preview, never the exported file.
- Use Compare and drag the divider; `\` toggles comparison. Ctrl/Cmd+Z and Ctrl/Cmd+Y undo/redo. Left/right arrow keys switch images; Delete removes the selected image.
- Crop (`C`): drag a rectangle, then Apply crop or Enter. Escape cancels. Clear crop restores the source bounds. Select crops before rotation/flip; reset those transforms to crop again.
- Click **Browse LUT library** to open the folder panel. Expand nested folders or search names/paths, then click a LUT to preview it. Intensity and Compare stay available at the bottom; drag the image divider to compare with the original. **No LUT** removes the look. Selection participates in per-image undo/redo. You can also import 3D `.cube` files into an Imported folder for the current session. Sizes 2–65, RGB domains, comments, and titles are supported; trailing numeric rows are ignored like the Rust loader. 1D/shaper LUTs are rejected.
- Save a named preset locally, or Apply to all to copy adjustments and the selected LUT while retaining each image's crop/orientation. Saved presets omit LUT selection when reapplied because LUT files are session-only.
- Export PNG, JPEG, or WebP. JPEG flattens transparency onto white; PNG/WebP retain alpha. Export all creates one ZIP with unique numbered filenames. Browser codec support is checked when exporting.
- PNG metadata is off by default. Opt in to copy source PNG `tEXt`, `zTXt`, and `iTXt` chunks verbatim, including ComfyUI/A1111 workflows. This can expose prompts embedded in the original file. EXIF is intentionally omitted because crop/orientation may make it stale. Non-PNG metadata is not preserved.

## Port coverage and differences

| Native feature | Browser implementation |
| --- | --- |
| Dark editor, adjustment panels, filmstrip, split comparison | Implemented in HTML/Tailwind/Canvas; responsive stacked layout on narrow screens |
| Oklab/sRGB transforms, exposure mapping, brightness, contrast, shadows/highlights, whites/blacks, saturation/vibrance, hue | JavaScript ports of the Rust formulas; floating point and browser image decoding can differ |
| Bradford white balance, WB picker, adaptive gamut mapping | Ported native matrices, Planckian/Duv inversion, adaptive projection and 12-step gamut refinement |
| Texture, clarity, structure, sharpening, detail masking | Ported bilateral references, reduced-resolution grids, fractional Gaussian kernels, native strengths/limits and high-pass energy gating |
| Advanced noise reduction | Ported Oklab chroma low-pass and self-guided log-luma filtering with native soft thresholds and Preserve detail |
| Film grain and size/roughness | Ported three-octave simplex, native permutation, independent coarse field, and 128×128 paper-response LUT; deterministic seed 42 |
| Glow, halation, light flares | Ported native linear-light references, thresholds/protection, warm bloom/halation, starburst, streak, and ghost calculations |
| Dehaze and vignette | Existing simplified browser implementations remain; full native dehaze and vignette geometry controls were outside this missing-feature follow-up |
| Crop, 90° rotation, horizontal flip | Implemented non-destructively; no free-angle straighten/aspect-ratio presets |
| LUT library | Build-time recursive folder catalog, expandable browser, search, lazy local loading, import, intensity, comparison, and trilinear interpolation; no favorites |
| Presets, per-image undo/redo, batch settings, export | Implemented; browser preset schema is separate from native Rust presets |
| Curves, eight-band HSL mixer, tonal color-grading wheels | Ported monotone Hermite tables, raised-cosine OkLCh band weights, and native weighted Oklab grading offsets; interactive controls |
| Spot healing / inpainting / Poisson blending | Ported region geometry, mask feathering, ring search, multiscale PatchMatch, patch voting, radius-3 microtexture restoration, membrane and red/black Poisson solvers; opacity added to UI |
| Clipping warnings | Native output thresholds (any RGB ≥254 highlights; all RGB ≤1 shadows), preview-only overlay; fully transparent pixels excluded |
| Native filesystem dialogs, automatic folder scanning, session sidecars, resume session | Browser sandbox prevents unrestricted disk access; uses explicit file selection and downloads instead; no session persistence |
| Rayon multithreading, native codec behavior, bounded native LRU caches | Replaced by one processing worker and browser codecs; no 60 FPS or native memory/performance parity claim |
| Metadata | PNG workflow text supported; EXIF, JPEG/WebP metadata omitted |

The requested missing features are implemented; this is still not a byte-identical native renderer. JavaScript generally uses double precision versus Rust f32; patch-search ties and interpolation can produce small differences. The color pass is evaluated directly rather than through the native baked 64³ LUT. RGBA alpha is preserved; native processing uses RGB. Preview healing runs on a reduced source while export reruns at original resolution, so inpainting can select different patches at different scales. Heavy brush strokes/full-resolution exports may take time; they run in the worker. Rapid preview changes coalesce to the latest settings.

Browser restrictions affect unrestricted filesystem access, native encoding equivalence, and resource/performance guarantees. Imports are limited to 40 megapixels per image to reduce allocation failures; many large images/batches can still exceed browser memory. Export ZIPs remain in memory. Animated formats use a browser-decoded frame. Working/export pixels are 8-bit sRGB, not a RAW/HDR or color-profile-preserving workflow. Free-angle crop, persistent sessions, automatic folder scanning, and LUT favorites are not implemented.

## Development and verification

```sh
npm test                 # Unit tests plus committed Rust reference fixtures
npm run build            # Tailwind + bundled app/worker; validates embedded script syntax
npm run test:browser     # Built app in headless Microsoft Edge (installed browser required)
npm run test:luts        # Original CUBE library over HTTP, folders/search/intensity/compare/mobile
npm run test:checkpoints # Sequential pixels, deletion/replay, history, per-image state, compare, export, transforms
npm run test:reference   # Optional: regenerate fixtures; requires rustc, not needed to build/run app
```

Reference fixtures execute the original Rust source after removing serde adapters and replacing Rayon iterators with sequential equivalents. They compare curves, HSL, grading, Bradford/picker, gamut mapping, grain, flares, PatchMatch, membrane, and Poisson outputs. Tests also cover alpha, mask behavior, noise controls, coordinate mapping, clipping, LUTs, PNG metadata, and ZIP structure.

The browser suite exercises the actual built HTML over HTTP and `file://`, image import, controls, all three healing modes, draft cancellation/history, preview-only clipping, rotation/comparison, and narrow layout. It also disables browser networking, heals a 1600×1000 source, checks full-resolution PNG dimensions against the 1400-pixel preview, crops/rotates/flips and heals again, and exports JPEG/WebP and batch ZIP. It asserts no page errors or external requests. Screenshots are saved under ignored `test-results/`.

Sources: `src/engine.js` orchestrates color/spatial passes; `color-tools.js`, `gamut.js`, `grain.js`, `spatial.js`, and `healing.js` contain the algorithm ports. `worker.js` runs processing off the UI thread. `advanced-ui.js` and `canvas-tools.js` implement the new controls; `app.js` owns sessions/history/exports. `files.js` handles PNG metadata and ZIPs. `index.html` and `style.css` define the Tailwind layout. No Rust toolchain is required for the app itself.

