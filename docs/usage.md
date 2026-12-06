# Your Analysis Workspace

## Start with a Game

The default workspace opens the Opera Game after 8...c6. It is a historical example, not a fake user game. Live analysis starts after the engine service connects.

Choose **Import game** to paste a PGN or upload a `.pgn` file. The importer accepts one standard-chess game, up to 256 KB and 400 half-moves. Comments and variations may be parsed by chess.js, but only the main line is shown and edited. Use **Load FEN** for a standalone position.

**New analysis** offers the initial position or the Opera Game. It replaces the active workspace; export your PGN first if you want to retain it. Browser storage restores the latest workspace on reload, when storage is available.

## Explore the Board

- Click or tap a piece, then a legal destination. Dots show legal moves; rings indicate captures.
- On desktop, drag a piece to its destination.
- Choose queen, rook, bishop, or knight when a pawn promotes.
- Click game notation or use the controls below the board to navigate. Making a new move replaces the continuation after the selected position; there is no persistent variation tree.
- Flip the board or toggle the best-move arrow. Select a principal variation to play its **first move**.
- Copy the current FEN or export the game's PGN. Game details shows metadata and the exact current FEN.

## Read the Engine

Evaluations always use **White's perspective**. `+0.50` favors White by half a pawn; `-0.50` favors Black. `M3` means a reported forced mate for White in three engine-reported moves; `-M3` favors Black. A terminal checkmate is displayed as `M0` or `-M0` with a separately represented winner.

Principal variations are legal SAN continuations of the current FEN. During a search, scores can change and different variations can temporarily be at different depths. The finished result reports the minimum completed depth across displayed lines. Bound-only engine scores are not used as exact evaluations.

Missing measurements appear as unavailable, not as measured zeros. An engine can report counters on separate UCI lines; the latest reported search-wide values are used. If depth is unknown, it remains unknown. A search ending before its requested depth is not automatically described as a timeout.

**Nodes / sec** and **Search time** in the analysis panel come from UCI `info`. The benchmark export also includes separately measured wall-clock search time. Neither number includes initial engine startup.

Depth is a target, not a guarantee. The server caps each interactive search at eight seconds plus a hard-response grace period. Unconfirmed requested depths are marked explicitly. Turn Live analysis off to navigate without starting another search, then use Analyze manually. Manual searches are cancelled when you navigate or change their settings; the Stop action has a visible stopped state.

Hash and threads are set only if the engine advertises the corresponding UCI spin option. Actual applied options are recorded. Unsupported options produce a warning; the engine's own default is retained.

Open **Engine options** to inspect every other advertised UCI option and change supported values. The interface only offers choices the engine actually advertised. Invalid entries are rejected before a search or ignored with a warning. **Recommended for this machine** shows transparent Threads/Hash starting points based on detected CPUs and RAM, with written reasons and a one-click apply button.

## Review a Game

Select **Review this game** to analyze the main line. Live analysis pauses so it does not compete with review searches. The interface uses the selected engine and settings, with MultiPV 1 and depth capped at 10. The API permits review depth up to 14 and a maximum of 200 half-moves.

The evaluation timeline appears after a completed review. Select a point to navigate to that half-move. Unreviewed games show only the currently measured score, not invented historical evaluations. The chart clips display values at six pawns; actual values remain in the review data.

Labels estimate centipawn loss for the player who moved, comparing the evaluation before and after the move. These are documented OpenChessLab heuristics, not chess.com's proprietary Game Review scores. Classifications are:

- Book: played within the recognized opening-name table.
- Brilliant (!!): either (a) the engine's best move is a checkmate on the board (not a mate threat), or (b) a sacrifice: the move gives up at least two points of net material (a bishop for a pawn, for example), the position was not already decisive for the mover, and it is decisive for the mover afterward (more than 1.5 pawns, or a forced mate for the mover). A sacrifice within 15 cp of the best move also counts. A winning capture that gives nothing up is labeled best, not brilliant. A checkmate the engine did not choose is judged by its loss, not labeled brilliant.
- Best: exactly the engine's recommended move.
- Great (!): under 10 cp estimated loss, including strong non-best continuations.
- Excellent (✓): roughly 10–24 cp estimated loss.
- Good: roughly 25–69 cp estimated loss, or any move whose adjacent evaluations did not confirm the requested depth (shown with `~` and no invented loss).
- Inaccuracy (?!): roughly 70–149 cp estimated loss.
- Mistake (?): roughly 150–299 cp estimated loss.
- Miss (?): a lost mating opportunity at mistake-level loss or worse.
- Blunder (??): roughly 300 cp or more estimated loss.

Mate scores use a signed 10,000 cp surrogate for this heuristic. Changing a mate distance for the same winner does not incur a loss. Per-move losses in the notation are not capped, but the average and accuracy use each loss capped at 1,000 cp, so one mate-distance swing cannot dominate a player's summary. These labels are depth-dependent; they are not centipawn accuracy, win probability, or a strength rating. Positions whose requested depth was not confirmed are marked in the result. If either adjacent evaluation is unconfirmed, the move is labeled uncertain (`~`) with no invented loss value. FEN-only searches do not include repetition history.

The review footer reports the recognized opening, when one matches the built-in table, plus per-side accuracy, confident/uncertain move counts, average confident loss, and label totals. Accuracy is `100 * e^(-0.004 * average confident loss)`, excluding uncertain moves, with each loss capped at 1,000 cp for this average. This formula is shown so anyone can reproduce the result; it is not a FIDE, Lichess, or chess.com rating.

Use the notation panel's review-export button to download a CSV of plies, evaluations, classifications, losses, uncertainty flags, phases, book flags, and best moves. Uncertainty is exported explicitly, so downstream analysis can exclude uncertain rows instead of treating them as confident judgments.

## Keyboard Controls

- Left / Right: previous / next half-move.
- Home / End: initial / final position.
- F: flip board.
- A: return to the analysis workspace.
- ?: shortcut guide.
- Escape: close a dialog.
- On the focused board: arrow keys move between squares; Enter or Space selects a piece or destination.

Shortcuts do not intercept typing inside inputs or any open dialog, including promotion and history confirmation. Board focus is retained across keyboard moves and flips. The board, controls, imports, and promotion choices are keyboard reachable.

## Study Variations

Open **Variation study**, paste PGN that contains branches, and read it. The tree lists every line with its NAG symbols and comments. Select any move to see the position on the board. Add a move from the selected position to create a new branch; an illegal move is refused with an explanation. Export the study as PGN with the **Export PGN** button. The tree is kept only for the current page session, so export it to keep it.

When the server has an opening book configured, the **Opening book** panel lists its moves for the selected position. Without a book, the panel says so.

## Run an Engine Gauntlet

Open **Engine gauntlet** to play two engines against each other. Games alternate colours, so neither side gets a built-in advantage. Set the number of games, the time per move, and the maximum plies. Optional opening positions can be entered one FEN per line. The result shows the score, an Elo estimate for engine A over engine B with its 95% interval, and each game's ending.

To stop as soon as the result is clear, enable **Stop with SPRT** and set the Elo gain you want to detect (H1) and the gain you want to rule out (H0). A decision of `continue` means more games are needed.

## Keep Experiment Records

Completed comparisons and benchmarks are saved in this browser when storage is available, up to 20 runs and 1 MB. The run selector restores them across navigation and reload. Recorded engine names, dates, settings, and available application versions remain attached to the original run; changing the currently installed engine does not relabel old results.

Use Export CSV or JSON for durable research records. The Clear history control asks for confirmation and removes only locally saved benchmarks, not your PGN, downloaded files, or server job records. Close other OpenChessLab tabs first because their in-memory views are not synchronized. If storage is blocked, full, or corrupt, the interface explains the problem instead of claiming a save or deletion succeeded.
