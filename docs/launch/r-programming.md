# r/programming draft

**Title:** OpenChessLab: a local chess analysis workspace that marks estimates it cannot confirm

**Body:**

OpenChessLab is an open-source web app (React, TypeScript, Fastify) for running UCI engines such as Stockfish and comparing them.

Technical points that might interest you:

- Engine output is parsed with explicit handling of missing values. An unreported measurement is `null`, never `0`.
- Game reviews are assembled on the server and in the browser from the same code, with a regression test for each labeling rule.
- Benchmarks record the engine name and version reported during the run, and export tamper-evident JSON bundles with a standalone verifier.

It is early and has little outside use. Code review and issues are welcome; a list of starter tasks is in docs/good-first-issues.md.

Repo: https://github.com/adibbanyasad-create/OpenChessLab
