# Make a Fair Comparison

An engine experiment should produce evidence you can inspect. OpenChessLab records actual UCI output and measured time; it does not ship synthetic benchmark scores or imply that one run establishes engine strength.

## Run an Experiment

1. Choose Engine arena for the current board, or Benchmarks for the standard suite.
2. Select one to four configured engines.
3. Set the same requested depth, threads, and hash for all engines. MultiPV is fixed at one.
4. Choose the current board, the standard suite, or one custom FEN entered in the interface.
5. Start the run. Other application jobs must finish first; the engine manager admits the benchmark exclusively.
6. Inspect completed depth and warnings before comparing rows.
7. Download CSV or JSON for permanent records. The UI keeps up to 20 validated runs in this browser when storage is available; the server store remains temporary.

The default suite is the frozen [Suite v1](reproducibility.md): the initial position, the Opera Game after 8...c6, and a rook endgame. These are transparent illustrative positions, **not a statistically validated strength suite**. Exact-suite runs record the suite id, version, and content hash; anything else is labeled a custom run. The API accepts your own named positions, up to eight per request. The interface currently supports one custom FEN at a time.

## Engine Agreement

Each completed run includes a per-position summary:

- `meanCp`: mean of centipawn evaluations only, or null when no centipawn score exists.
- `disagreementCp`: maximum minus minimum centipawn evaluation, or null with fewer than two centipawn scores.
- `mateCount`: number of reported mate evaluations.
- `missingScoreCount`: number of engine results for the position without a finite score. Zero for a complete run.

Mate evaluations are never averaged into centipawn means. They are counted separately because a signed mate surrogate would distort numerical statistics. A smaller spread means closer reported evaluations, not proof that one engine is correct. Older reports may omit `comparisons`; do not infer agreement values for them.

## Candidate-Move Divergence

The results view lists each position where engines chose different moves, or where their centipawn scores differ by at least 50 cp (or report conflicting mates). Select a position to see the board: each engine's chosen move is drawn as an arrow, and the legend names the engine behind each colour. Only the first three engines get arrows.

Divergence shows where engines disagree, not which one is right. Verify a surprising position with a deeper search, a game review, or another engine before drawing conclusions from it.

## What Is Measured

`nodes` is the engine's cumulative reported searched nodes. `nps` is its reported nodes per second, not a server-derived estimate. If an engine omits a measurement or reports an invalid value, it is null in JSON, blank in CSV, and unavailable in the UI. Explicitly reported zero is different from missing. If an engine reports nonzero nodes in zero reported milliseconds, NPS is unavailable rather than a derived division-by-zero rate. Engines can count nodes differently, so NPS does not imply equal work or playing strength across implementations.

`engineTimeMs` is the engine's UCI time field. `wallTimeMs` is measured by the server from search preparation through bestmove. It includes `ucinewgame`, synchronization, transport, and PV handling; it excludes initial process startup, UCI handshake, neural-network loading, and initial option configuration.

The dashboard's peak throughput is the maximum reported NPS among completed rows. Total search time is the sum of measured search wall times. These are descriptive statistics of that run, not universal performance claims.

Each row includes requested depth, minimum confirmed depth (or null), whether the requested depth was not confirmed, actual runtime engine name, effective UCI options, and warnings. An early stop is not automatically attributed to a time cap. New exports record the OpenChessLab application version. Environment metadata includes OS, architecture, Node version, and logical CPU availability. It does not identify the CPU model, clock speed, thermal state, container limits, or every runtime flag; record those separately for publication.

Saved rows display the engine name/version recorded during the run, not a potentially upgraded registry label. While a new experiment is running, previously completed results are explicitly labeled. The Clear history control removes browser records only, not downloaded exports or temporary server jobs. Close other OpenChessLab tabs first; the history store does not coordinate simultaneous edits across tabs.

## What Is Controlled

Engines and positions run sequentially. A separate process is created per engine per job. `ucinewgame` plus `isready` is sent before every position to request a state reset. Stockfish clears its game/hash state for this command; other engines control their own reset behavior, so verify it before publishing cold-hash comparisons. No warmup search is hidden in the measurements. Initial model/JIT warmup can influence the first search, even though startup is excluded from timing.

The application prevents its own concurrent jobs during a benchmark, but cannot stop unrelated machine activity. A separate OpenChessLab process could also contend for CPU. Run on an otherwise idle host and repeat your experiment.

## Interpret Carefully

- A search that reaches the 10-second time cap is not an equal-depth comparison. Do not label it as completing the requested depth.
- Multithreading is nondeterministic and can change the search tree and chosen move. Repeat runs and use distributions, not a single favorable value.
- Lite Stockfish has a smaller, weaker network than the full build. WASM execution is not an interchangeable substitute for a native architecture-optimized executable.
- A score disagreement is interesting evidence about that position and search, not proof of which engine is correct.
- Chess strength requires appropriate game matches, controls, and statistical methods. No Elo, tournament, or accuracy claim is generated here.

## Publish a Reproducible Result

Retain the JSON export, exact engine binary/version and network, input FENs, requested/effective settings, source revision, operating system, CPU model, available cores, memory, Node runtime, warmup policy, and background-load conditions. Repeat runs with a predefined sampling policy and report time-limited searches rather than dropping inconvenient results.

For a shareable record, export an [experiment bundle](reproducibility.md) (`.oclb.json`): it pins the suite, settings, environment, and measured rows under one SHA-256 checksum, and anyone can audit it with `node scripts/verify-bundle.mjs`. Engine authors can gate pull requests with `node scripts/regress.mjs`; see the [example workflow](../examples/engine-regression.yml).

Do not compare the screenshots or verification suite's incidental timings as a hardware benchmark. Their purpose is to check the application, not rank engines.
