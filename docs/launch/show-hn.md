# Show HN draft

**Title:** Show HN: OpenChessLab, local Stockfish analysis that labels its own uncertainty

**Body:**

I maintain OpenChessLab, an open-source chess analysis workspace that runs Stockfish on your own machine.

What it does:

- Analyzes a PGN or FEN with real Stockfish output: evaluations from White's perspective, up to five principal variations, depth, and engine-reported nodes per second.
- Reviews a game and labels moves. Each label is a heuristic, and moves whose searches did not reach the requested depth are marked uncertain rather than given an invented loss.
- Compares two engines on the same positions and settings, and benchmarks them with exportable JSON and CSV.

Why I built it: most analysis tools hide how their labels are made. This one documents the rules and says what it cannot measure.

Limits to know about: it is an early project with little outside use, the labels are not an accuracy rating, and the browser engine is WebAssembly. Feedback on the labeling rules and the UI is most useful.

Repo: https://github.com/adibbanyasad-create/OpenChessLab
