
# Neurolens — Pink Theme (Prototype)

This is a small, local, browser-based prototype of a realtime stress & cognitive-load tracker.
It uses **MediaPipe FaceMesh** in-browser to compute blink rate, EAR, PERCLOS, simple brow and mouth proxies,
and composes two interpretable scores: **Stress** and **Cognitive Load**.

## Files
- `index.html` — main page (pink-themed)
- `app.js` — JS logic (MediaPipe + heuristics)
- `styles.css` — pink UI styles

## How to run
1. Unzip the folder.
2. Open `index.html` in a modern desktop browser (Chrome/Edge/Firefox).
3. Allow camera access when prompted.
4. Click **Start Baseline (30s)** to calibrate (relaxed neutral baseline).
5. Observe the live metrics on the right.

> **Important**: This is a prototype. Scores are heuristics — not medical. All processing is local to your browser.

## Notes & next steps
- Improve eyebrow/mouth indices, add rPPG HR, export CSV, and mobile optimizations are easy next steps.
- If you'd like, I can produce a version that adds CSV export or rPPG code.

