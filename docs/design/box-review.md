# Final artwork scene review

Implemented from `docs/design/brief.md`, v3 and v3.1. The owner sources are preserved. No git initialization, commit, server, browser, desktop automation or deployment was used.

## What changed

- `scripts/build-mascot.mjs` now reads only `mascot-parts-source.jpg`. Edge-connected near-white removal tolerates JPEG paper noise and preserves enclosed white fur. Source-coordinate masks separate ears-to-chin and each paw, discard the chest joins, keep a 24px source margin, and feather the silhouette about one output pixel.
- Head exports are PNG/WebP at 320/640px wide. Each paw exports at 48/96px wide. The live scene uses responsive pictures with explicit dimensions; only the head is preloaded.
- `apps/web/src/brand/scene-art.ts` supplies the same flat SVG surfaces to the live scene and the About/social/app-icon composition. The box has a light rim band, darker interior, outward flaps, and one darker strip along the front's right and bottom. Rounded outlines use sampled `--ink-art`. The padlock has a green body, shade, highlight and dark keyhole; its tag remains on the live front face.
- All art colours are reproducible 9×9 source means. Sample coordinates are recorded in the pipeline, including the required kraft/front, light band, interior, flap, ink, green and grey shadow tokens. Extra shade/highlight tokens and coral `--blush-art` keep the UI's existing text and state palette intact.
- The grain file and generation step are retired. There is no noise or wobble filter. The only softening on the scene is its contact shadow.
- Two identically transformed `kitten-motion` layers put the head behind the front face and the paws above the rim. They rise, duck, return and tilt together. The working end state leaves 12 scene pixels of ear tip above the rim. Existing timings, flaps, bolts, result sheet, keyboard controls and live regions remain in use.
- The natural head ratio comes from generated metadata. It fits the existing scene and label bounds without stretching. Paw geometry uses its generated ratio too.
- About PNG/WebP exports (256/512/768px) and the 1200×630 social image now show the kitten assembled in the flat box. The sharing title still comes from `site.config.ts` and the self-hosted Bricolage font.
- The header mark and 16/32px favicons use the simplified large-eared head, sampled coral inner ears, two eyes and forehead bolt. The 180/512px app icons use the full kitten-in-box composition, per the task. This keeps the tiny mark readable while giving the app icons the requested scene.

## First-screen transfer for `/`

Measured by `npm run report:size` from the final production build. Estimated transfer is gzip HTML/CSS/JS plus original compressed font and selected image bytes, each URL counted once. It is a static inventory, not a network trace.

| Selection | Font bytes | Image bytes | Estimated transfer bytes |
| --- | ---: | ---: | ---: |
| WebP 1× | 41,344 | 25,770 | 169,442 |
| WebP 2× | 41,344 | 52,220 | 195,892 |
| PNG fallback 1× | 41,344 | 99,271 | 242,943 |
| PNG fallback 2× | 41,344 | 330,446 | 474,118 |

The media inventory is one font, one head and two paws. The SVG box has no image request. About images, social image, unused image formats, favicons and app icons are excluded. The full inventory and assumptions are in [the size report](../size-report.md).

## Validation

- `npm install --offline --no-audit --no-fund`: passed using the repository's pinned Node executable and cached dependencies; no dependency added.
- `npm run typecheck`: passed; Astro reported 0 errors, warnings and hints.
- `npm test`: passed, 44 files / 944 tests.
- `npm run build`: passed, including entry-route scenes, tool isolation, all generated icons and no dashed drop target.
- `npm run check:licenses`: passed, 224 production package contexts.
- `npm run build:mascot`: passed. A complete regeneration of artwork and icons produced identical SHA-256 hashes for all 31 generated files (parts, compositions, social image, palette, mark, metadata, favicons, app icons and web manifest).
- Asset tests cover all PNG/WebP exports, transparent corners, opaque forehead/fur/paw centres, feathered edges, removed chest joins, source palette and deterministic encoding at both densities.
- Geometry tests retain 360, 375, 768 and 1280px coverage: rotated label/control containment, bubble bounds, kitten/label separation, natural part ratios, shared duck distance, layer order and the 44px control minimum.
- Static raster inspection covered the source cut-outs, flat scene geometry, About/social composition and both tiny and app icons. Browser rendering and animation were not measured; no browser fidelity or network-trace result is claimed.

## Reviewer's eyes

- Compare the final source and live scene for outline weight, flat colours, head/chin masking, white fur edges, paw contact, right/bottom front shade, light band, lock highlight/keyhole, shadow, label and speech bubble.
- At 360, 375, 768 and 1280px, inspect the complete first screen, bubble text wrapping, label rotation, bank sample button, tag and compact workspace strip. Include a preset route.
- Exercise drag over, actual processing, success and an unsupported file: head and paws duck together; only ear tips remain; paws disappear cleanly; flaps and bolts follow the real operation; the result rises without an artificial delay.
- Check keyboard focus, native file selection, live announcements and reduced motion. Inspect status wrapping and Start over on phones.
- Inspect About at 240px tall, the sharing preview, the 16px favicon and 180/512px app icons.

No known implementation failures, contract changes or new dependencies.
