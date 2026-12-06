# Good First Issues

Small, self-contained tasks for new contributors. Each one has a clear done-state and a test to add. Read [CONTRIBUTING.md](../CONTRIBUTING.md) first, then ask in an issue before starting something larger.

## Good for a first pull request

1. **Add a unit test for an uncovered branch in `src/shared/reviewShare.ts`.** Cover an opening-less review or a review with every label present. Done when the test fails on a deliberately broken label order.
2. **Improve a user-facing error message.** Search for `EngineError` and `AppError` messages that say only "failed". Make each one say what the user can do next. Add a test that checks the new text.
3. **Document one configuration variable in `docs/configuration.md` with a working example.** Verify the example by running the server with it.
4. **Add an aria-label check to one icon-only button** in the client that lacks one. Playwright's accessibility scan in `tests/e2e/workspace.spec.ts` should keep passing.
5. **Fix a broken relative link in `docs/`.** Run `npm run docs:check` to find them.

## Good for a second pull request

6. **Add a keyboard shortcut to copy the review summary** (the button added with `reviewShareText`). Keep the existing shortcuts unchanged and list the new one in `docs/usage.md`.
7. **Add a PGN fixture with a checkmate that is not the engine's best move**, then assert its label in `tests/unit/brilliant-honesty.test.ts`.

## Rules for these tasks

- Keep changes small. One task, one pull request.
- Add a regression test for every fix, as [AGENTS.md](../AGENTS.md) requires.
- Engine scores are shown from White's perspective. Missing measurements are `null`, never `0`.
