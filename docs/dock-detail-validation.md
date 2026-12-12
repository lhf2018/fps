# Dock detail and blood effect validation

Branch: `codex/dock-detail-blood-fx`. Date: 2026-12-12.

## Scene

- Two perimeter warehouses with loading docks, shutters, rain hoods, upper windows and service details.
- Twelve existing building fronts gain drainage pipes, door frames, shutter slats, window mullions and rooftop ventilation.
- Three quay cable drums, rear utility pipes and terminal signs.
- Static details reuse the dock primitive/material batches. New cable drums have collision; warehouses remain outside the playable perimeter.

## Blood budget

Flesh hits replace the existing five dust sprites with short red droplets. The same twenty impact slots, lifetimes and renderables are retained. One shared 32x32 texture is created during initialization and warmed with the existing flesh hit. No new point lights, physics bodies, persistent decals or per-hit nodes.

WebGL comparison at twenty simultaneous hits:

| Case | Before calls | After calls | Before triangles | After triangles |
| --- | ---: | ---: | ---: | ---: |
| Flesh hit | 100 | 100 | 200 | 200 |
| Lethal flesh hit | 120 | 120 | 5240 | 5240 |

Both versions retain 392 nodes. Seven batches of 2,000 emit/update cycles produced zero geometry or shader growth. Median CPU time per 2,000 ordinary hits was 3.1 ms before and 3.5 ms after; lethal hits 44.6 ms and 46.1 ms. These are very small absolute differences, not a promise of literally zero CPU cost.

## Game check

Chromium, ANGLE D3D11, RTX 3080; 1600x900 viewport, PERFORMANCE tier at 0.68 internal scale; seeded 6v6, daylight. Separate frozen source snapshots excluded unrelated edits happening in the shared checkout. Each sample spans 100 animation frames. The comparison view uses the initial player position (the requested yard position was blocked by an existing hut).

| Measurement | Before | After |
| --- | ---: | ---: |
| Frame median | 16.7 ms | 16.7 ms |
| Frame p95 | 16.8 ms | 16.8 ms |
| Frame rate | 60.00 | 60.01 |
| Total draw calls | 534 | 537 |
| Total triangles | 559924 | 573772 |

New scene detail adds three calls and 13,848 triangles in this view. No frame pacing regression was observed on this machine; other hardware and quality tiers were not benchmarked. The blood replacement itself keeps the same draw budget.

Thirty real player shots confirmed 23 hits and seven kills, with zero shader growth and no page errors. Rear-yard and quay viewpoints were traversed and screenshots inspected. The terminal sign was subsequently moved below the upper windows to avoid overlap.

`npm run build`, `npm test` (56 tests), and `git diff --check` pass in the isolated branch checkout. Evidence JSON and images are in `artifacts/dock-upgrade/` (ignored by Git).
