# r/chess draft

**Title:** I built a free, local chess analysis tool that explains its move labels (feedback welcome)

**Body:**

I maintain an open-source analysis tool called OpenChessLab. It runs Stockfish on your own computer, so no account or upload is needed.

Try it with the built-in Opera Game, or paste your own PGN. The review shows:

- Stockfish's evaluation timeline and principal variations.
- Move labels such as inaccuracy, mistake, blunder, and brilliant.
- Notes on which labels are uncertain because the search did not reach full depth.

The labels are heuristics, not a rating. I'd value feedback from players on whether the labels match what you see on the board.

Repo: https://github.com/adibbanyasad-create/OpenChessLab
