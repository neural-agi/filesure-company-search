# Phase 4 measured performance

Measured 2026-12-28 with the local static preview server and the browser smoke suite.

- Browser: headless Chromium 148.0.7778.96, Playwright 1.60.0
- Runtime: Node.js v24.16.0, Python 3.13.5, Windows
- Viewport: Playwright default 1280 x 720 CSS px, device scale factor 1
- Navigation timing: 77.4 ms to `DOMContentLoaded`, 78.2 ms to `load`
- Company JSON transfer size: 126,565 bytes
- Search timing: 500 warmed in-browser calls against the 600-row loaded snapshot; p50 0.1 ms, p95 0.3 ms, maximum 2.9 ms

These are local loopback and in-process measurements, not production network or low-end-device benchmarks. The initial page load timing includes local server and browser startup conditions from this run. Search values use the browser Performance API and are rounded to one decimal millisecond.
