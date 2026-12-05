# Roadmap

These are **unimplemented ideas**, not advertised capabilities or promises of a delivery date.

- Persisting variation trees across page sessions, and multi-game PGN collections. Branching PGN reading, editing, NAG and comment annotations, and PGN export are implemented in the Variation study view, but the tree is held in memory only.
- Repetition-aware UCI position histories and more explicit draw-claim semantics.
- Durable server-side experiment storage and multi-tab synchronization. Bounded browser-local history and one custom FEN per interface run are already implemented; multi-position custom suites remain API-only.
- Repeated-run sampling with confidence intervals for benchmark comparisons. Single-run centipawn spreads, frozen Suite v1, verifiable bundles, and a headless regression CLI are already implemented.
- Online tablebase lookup with clear licensing and network/privacy controls. Local Syzygy files are already used by engines that advertise `SyzygyPath`, when `SYZYGY_PATH` is set.
- Richer comparative statistics, repeated-run sampling, and confidence intervals.
- Tournament scheduling across more than two engines and rating-list workflows. Head-to-head matches with Elo estimates and SPRT stopping are already implemented.
- Stronger OS sandboxing of engine processes and externally enforced CPU/RAM budgets.
- Broader browser/platform and assistive-technology verification.

Public multi-user hosting would require a separate authentication, authorization, isolation, persistence, and abuse-prevention design. It is not a matter of binding the current server to `0.0.0.0`.

Propose work through a focused issue explaining the user problem, expected behavior, security boundary, and a way to verify success. No roadmap item is represented as already shipped.
