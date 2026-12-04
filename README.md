[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/maningkun805-source/nonogram-solver-01-run-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/maningkun805-source/nonogram-solver-01-run-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

# Nonogram solver

Entry for the make.fun **nonogram-solver-01-run-20261202** bounty: build the best
nonogram solver. One program answers all 10 instances of a set (up to 70×70),
within a single 60-second wall budget, deterministically.

Competition: https://make.fun/bounty/nonogram-solver-01-run-20261202

## Approach

- **Line solver (exact, DP-based).** For each row/column, a forward/backward
  dynamic program over the clue blocks computes, for every cell, whether it
  can be filled and whether it can be empty in some placement consistent with
  the cells already known. Cells forced one way are fixed; this runs to a
  fixpoint over all rows and columns (worklist propagation).
- **Probing.** When propagation stalls, every unknown cell is tried both
  ways (each trial a seeded propagation): a value that contradicts is ruled
  out, and cells both trials agree on are forced. Passes repeat until a full
  pass moves nothing. Probing is what cracks the mid-size dense puzzles,
  where plain line solving stalls but single-cell trials force most of the
  grid.
- **Search.** Only when probing stalls, branch on a single cell — the first
  unknown cell of the most-constrained line (fewest unknowns) — trying
  filled first, then empty; settle (propagate + probe) after every branch
  and backtrack on contradiction.
- **Deterministic budget.** The search is capped by a fixed counter of line
  solves (500,000 for the whole set, 200,000 per puzzle), never by the wall
  clock, so two runs on the same set produce byte-identical output. No
  clock, no randomness, no environment-dependent behaviour. Puzzles are
  solved smallest-first so the shared budget is spent where it matters last.
- **Correctness.** Any grid satisfying every row and column clue scores full
  points for that puzzle; the search only accepts grids that propagation
  proves consistent with every clue. A puzzle that exhausts its budget
  still writes a format-valid grid (unknown cells become `.`), so the entry
  always answers all 10 instances.

## Run

```sh
node main.ts
```

Reads `/input/<id>/puzzle.txt` for every instance directory under `/input`
(or `$MAKEFUN_INPUT_DIR` when set, as the kit's local runner does) and writes
`/output/<id>/solution.txt` (`#` filled, `.` empty, one line per row).
Node 22+, standard library only, no network.

## Practice-set results (kit scorer, local)

| instance | size | result |
|----------|------|--------|
| i001 | 22×17 | 1,000,000 |
| i002 | 23×20 | 1,000,000 |
| i003 | 30×24 | 1,000,000 |
| i004 | 26×21 | 1,000,000 |
| i005 | 44×43 | 1,000,000 |
| i006 | 49×40 | 1,000,000 |
| i007 | 61×66 | 0 |
| i008 | 60×67 | 0 |
| i009 | 65×69 | 0 |
| i010 | 65×68 | 0 |

Total **600,000** on the practice set, `passed`, all 10 answered, in ~14 s
locally (two runs byte-identical). The four largest practice puzzles are
very loose (root probing forces almost no cells), so backtracking cannot
prune them inside the budget; see BUILD-NOTES.md in the work directory for
the full analysis.

## Layout

- `main.ts` — the solver (Node 22, stdlib only, no dependencies)
- `LICENSE` — MIT
