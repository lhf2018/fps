# Dock architecture detail - performance verification

Date: 2026-12-12. Branch: `codex/dock-architecture-detail`.
Baseline: `513edde` (the clean main checkout before this change).

## Visible changes

- Two existing offices receive full door/window treatments, plinth brickwork, rain hoods, safety notices, downpipes and roof extraction units.
- Added a raised customs control cabin with glazing and access steps beyond the west fence, and a transformer house beyond the east fence. New buildings do not occupy player routes.
- Warehouse roof monitors, glass panels, detailed loading shutters, ventilation grilles, terminal boards and labelled cargo enrich the rear and east yards.

## Rendering budget

Shutter slats, window bars, rooftop louvres, cable-drum coils and terminal signs previously used many repeated meshes. Their fine surface detail now comes from one 2048 x 2048 opaque atlas with twelve tile types. All detail panels are merged into a single world-space mesh with one material, and the temporary panel geometries are disposed after merging. The atlas replaces the separate terminal sign texture. This adds approximately 20 MiB of mipmapped RGBA texture storage while reducing geometry and retaining the draw-call budget.

The rest of the added building silhouettes reuse the existing primitive/material batches. No additional lights, render passes, transparent glass, per-frame scripts, timers or animations are introduced. Existing render resolution and quality settings are preserved. Scene-owned matrices continue to be frozen after loading.

## Matched browser comparison

Chromium / ANGLE D3D11 / RTX 3080, 1600 x 900 viewport, HIGH, fixed seed 42, 6v6, same static simulation state and four walkable viewpoints, tested in daylight and at night. Each view settles for 1.2 seconds and then samples 90 animation frames. The baseline server uses an isolated source snapshot. These short, vsync-limited samples show no sustained frame-time regression; they are not proof of zero cost on all devices, resolutions or long matches. CPU/GPU telemetry is a rolling estimate, so small differences are not treated as improvements.

| Light | View | Calls before | Calls after | Triangles before | Triangles after | p95 before (ms) | p95 after (ms) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| day | spawn | 578 | 578 | 604033 | 597001 | 33.3 | 16.7 |
| day | warehouse | 117 | 117 | 251122 | 244090 | 16.7 | 16.7 |
| day | office | 527 | 527 | 540893 | 533861 | 16.7 | 16.7 |
| day | east | 101 | 101 | 248706 | 241674 | 16.7 | 16.7 |
| night | spawn | 578 | 578 | 604033 | 597001 | 16.7 | 16.8 |
| night | warehouse | 117 | 117 | 251122 | 244090 | 16.8 | 16.8 |
| night | office | 527 | 527 | 540893 | 533861 | 16.7 | 16.7 |
| night | east | 101 | 101 | 248706 | 241674 | 16.7 | 16.7 |

Every matched view retains its draw-call count and removes 7,032 triangles. The daylight baseline spawn sample includes transient 33.3 ms frames; the remaining measurements stay around 16.7-16.8 ms. No causal speedup is claimed from this outlier.

Real shooting path: 30 player shots, 23 confirmed hits, zero combat shader growth. Day/night pages report no JavaScript or console errors. Office, warehouse, power-house and west-control-cabin screenshots were inspected; sign aspect ratios and canopy placement were corrected during visual review.

Validation: `npm run build`, `npm test` (62 passing tests), and `git diff --check`. Existing build output still reports the large-chunk advisory. Raw metrics and before/after screenshots are under ignored `artifacts/dock-detail-v2/`.
