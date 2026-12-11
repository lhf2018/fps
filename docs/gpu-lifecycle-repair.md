# GPU lifecycle repair

## Trigger and changes

- `src/gpu-lifecycle.js`: replaces infinite warmup fence polling with a 3000 ms deadline and 240-poll ceiling, zero-timeout clientWaitSync, task yielding and unconditional sync cleanup. Latest-only serial clip task queue bounds death bursts.
- `src/game.js`: loading diagnostics, stopped animation/simulation/input/audio/replay on context loss, recovery overlay, generation guard, pipeline/reflection/shadow rebuild, framebuffer validation and completion fence. Failed/repeated recovery exposes a PERFORMANCE retry URL without deleting local storage. Resize requests coalesce at frame boundaries and wait for prior GPU work before target mutation; timeout stops submission and exposes retry.
- `src/render-diagnostics.js`: bounded rings for frames/events/Long Tasks; context events always prevent default and record even without opt-in; fatal records and fence results.
- `src/render-quality.js`: bloom mask and mip input capped at 1,048,576 pixels; four-tap AO keeps sampling bounded; dynamic MSAA pixel cap; degraded direct-render path; context/resize submission guards; restored composer framebuffer validation.
- `src/dock-reflection.js`: context/degraded/resize guards, existing dirty/minimum interval plus update burst ceiling; rebuilt shader binding marked dirty.
- `src/effect-budget.js`: reflection before bloom/AO/grade for either CPU or GPU pressure; existing 2-second degrade and 20-second restore cooldowns retained. Resolution drops wait until expensive effects are disabled.
- `src/performance-profiler.js`: recreates timer queries after context restoration.
- `src/battle-mode.js`: coalesces obsolete pending death clip builds; existing replay frame/event caps, weapon pickup pools and per-actor corpse reuse retained.
- `src/battle-hud.js`: suspends/resumes replay scheduling; fixes assist events with no value causing a combat exception.
- `src/warm-registry.js`: restores layer masks as well as visible/frustumCulled flags.
- `scripts/gpu-lifecycle.test.mjs`, `scripts/render-regression.test.mjs`, `package.json`: finite fence waits, cleanup, capped death tasks, bounded diagnostics, effect order tests.
- `scripts/lifecycle-soak.mjs`: 10-minute 6v6 HIGH browser stress plus real context loss/restoration and forced failed framebuffer recovery.

## Resource audit

Throwables already preallocate projectile, sprite, smoke, flash, ring, scorch and light pools; no additional GPU-resource churn was introduced. Pickups already have 40 prewarmed models per firearm and a bounded live list. Replay uses 1800 frame slots, 170 pose/hit history slots and 8192 event slots. Clip snapshots still own arrays so subsequent recording cannot mutate an active killcam.

## Validation

Baseline: 38 tests passed, production build passed. Updated unit suite: 45 tests passed. Browser stress and recovery results are recorded separately in docs/performance.

Final browser result (RTX 3080, Chromium/D3D11, 1280/1366 x 720, HIGH, 6v6): 600731 ms, 27 shader samples all 208, no page errors, no WebGL errors in the retained 3600-frame ring. Retained-frame p50/p95/max: 16.7/16.8/66.7 ms; CPU p95 15.2 ms, GPU p95 10.20 ms. These percentiles describe the retained ring, not every frame of the entire run. Repeated resize fences completed. Real WEBGL_lose_context produced a visible recovery state, then resources-rebuilt with fence error 0. A second loss with deliberately incomplete framebuffers entered the PERFORMANCE failure/retry UI. The forced failure's fatal record is expected.

The recovery test initially found old-context resource deletion against the restored context; resources now retire during context loss before Three rebuilds its caches. Assist reward handling also failed during the first combat run and was repaired before the successful final soak.

Limitations: this validates one NVIDIA Windows driver/browser combination. The script uses deterministic debug simulation and bot combat; it does not prove identical behavior on other drivers or under real user pointer-lock/audio interaction. Replay clip copies remain owned snapshots rather than pooled shared buffers to preserve active killcam correctness. Build retains the existing large-chunk warning.

## Follow-up: stable clarity and distant hits

Hitscan and world occlusion now share a 450 m limit instead of silently rejecting targets beyond 40 m. Browser verification at 45 m registered 16 hits and approximately 239 damage; a 65 m unit case also verifies that nearer cover blocks the shot.

Selected-tier resolution is stable by default, including after viewport resize. Dynamic resolution requires explicit `dynamicResolution=1`; when enabled, scale changes are small and separated by a four-second cooldown. Effect budgets use windowed median CPU/GPU work and tolerate presentation delays without measured work pressure. Effect restoration accepts sustained practical gameplay headroom. Browser clarity regression retained scale 1 to 1. Final unit suite: 49 passing tests; production build passed.
