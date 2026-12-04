// Nonogram solver for make.fun competition nonogram-solver-01-run-20261202.
// Written from scratch: DP-based line solver (forced cells via forward/backward
// placement DP) + deterministic depth-first search with backtracking.
//
// Contract: node /bot/main.ts (Node 22, stdlib only). Reads /input/<id>/puzzle.txt
// for i001..i010 and writes /output/<id>/solution.txt ('#' filled, '.' empty).
// One wall budget of 60s for the whole set, run twice, outputs must be
// byte-identical: the search is budgeted by a deterministic node counter, never
// by the wall clock, and it never reads the clock, the environment (except the
// input/output directory paths, as the kit's starter does) or files outside
// /bot, /input, /output and /tmp.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = -1;

// Deterministic work budgets live with the search code below (node counts, never
// the wall clock), so two runs on the same set are byte-identical.

// ---- line solver (DP over placements) ----
// Scratch buffers, sized for the largest line the competition allows (70 cells,
// at most 35 blocks of length 1 with separators).
const MAXN = 70;
const MAXK = 40;
const STRIDE = MAXK + 1;
const canF = new Uint8Array((MAXN + 1) * STRIDE);
const canR = new Uint8Array((MAXN + 1) * STRIDE);
const prefNoFill = new Int16Array(MAXN + 1);
const emptyOk = new Uint8Array(MAXN);
const fillOk = new Uint8Array(MAXN);

// Solve one line in place.
//   cells: Int8Array length n (UNKNOWN/FILLED/EMPTY, the current known cells)
//   blocks: number[] of block lengths
//   forced: Int8Array length n, filled with the values this line forces
//           (UNKNOWN where the line forces nothing)
// Returns false when the line has no consistent placement (contradiction).
function solveLine(cells: Int8Array, n: number, blocks: number[], forced: Int8Array): boolean {
  const k = blocks.length;
  for (let i = 0; i < n; i++) {
    emptyOk[i] = cells[i] !== FILLED ? 1 : 0;
    fillOk[i] = cells[i] !== EMPTY ? 1 : 0;
  }
  prefNoFill[0] = 0;
  for (let i = 0; i < n; i++) prefNoFill[i + 1] = prefNoFill[i] + (fillOk[i] ? 0 : 1);
  const rangeFillable = (s: number, e: number): boolean => prefNoFill[e] - prefNoFill[s] === 0;

  // canF[i][j]: first j blocks fit inside the first i cells.
  for (let j = 0; j <= k; j++) canF[0 * STRIDE + j] = j === 0 ? 1 : 0;
  for (let i = 1; i <= n; i++) {
    canF[i * STRIDE + 0] = canF[(i - 1) * STRIDE + 0] && emptyOk[i - 1] ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      let ok = 0;
      if (emptyOk[i - 1] && canF[(i - 1) * STRIDE + j]) ok = 1;
      const b = blocks[j - 1]!;
      if (i >= b && rangeFillable(i - b, i)) {
        const pre = i - b - 1;
        // Block starts at 0: only valid when it is the first block.
        const preOk = pre < 0 ? j - 1 === 0 : emptyOk[pre] && canF[pre * STRIDE + (j - 1)];
        if (preOk) ok = 1;
      }
      canF[i * STRIDE + j] = ok;
    }
  }
  if (!canF[n * STRIDE + k]) return false;

  // canR[i][j]: last j blocks fit inside cells [i..n).
  for (let j = 0; j <= k; j++) canR[n * STRIDE + j] = j === 0 ? 1 : 0;
  for (let i = n - 1; i >= 0; i--) {
    canR[i * STRIDE + 0] = canR[(i + 1) * STRIDE + 0] && emptyOk[i] ? 1 : 0;
    for (let j = 1; j <= k; j++) {
      let ok = 0;
      if (emptyOk[i] && canR[(i + 1) * STRIDE + j]) ok = 1;
      const b = blocks[k - j]!;
      if (i + b <= n && rangeFillable(i, i + b)) {
        // Block ends at n: only valid when it is the last block.
        const postOk = i + b >= n ? j - 1 === 0 : emptyOk[i + b] && canR[(i + b + 1) * STRIDE + (j - 1)];
        if (postOk) ok = 1;
      }
      canR[i * STRIDE + j] = ok;
    }
  }

  for (let p = 0; p < n; p++) {
    forced[p] = UNKNOWN;
    // Can cell p be filled? Some block j covers p.
    let canFill = false;
    for (let j = 0; j < k && !canFill; j++) {
      const b = blocks[j]!;
      const sMin = Math.max(0, p - b + 1);
      const sMax = Math.min(p, n - b);
      for (let s = sMin; s <= sMax; s++) {
        if (!canF[s * STRIDE + j]) continue;
        // Separator between the previous block and this one: the first j
        // blocks must fit in [0..s-1) (so none of them covers cell s-1) AND
        // cell s-1 itself must be emptyable. Either condition alone is not
        // enough: canF[s][j] and canF[s-1][j] can hold via different prefix
        // placements, one of which covers the separator cell.
        if (j > 0 && (!emptyOk[s - 1] || !canF[(s - 1) * STRIDE + j])) continue;
        // The block's own cells must be fillable.
        if (!rangeFillable(s, s + b)) continue;
        if (k - j - 1 === 0) {
          // Last block: everything after it must be emptyable.
          if (canR[(s + b) * STRIDE + 0]) { canFill = true; break; }
          continue;
        }
        if (s + b < n && emptyOk[s + b] && canR[(s + b + 1) * STRIDE + (k - j - 1)]) { canFill = true; break; }
      }
    }
    // Can cell p be empty? j blocks before p, k-j after p.
    let canEmpty = false;
    for (let j = 0; j <= k; j++) {
      if (canF[p * STRIDE + j] && canR[(p + 1) * STRIDE + (k - j)]) { canEmpty = true; break; }
    }
    if (!canFill && !canEmpty) return false;
    if (canFill && !canEmpty) forced[p] = FILLED;
    else if (!canFill && canEmpty) forced[p] = EMPTY;
  }
  return true;
}

// ---- whole-grid propagation ----
interface Puzzle {
  width: number;
  height: number;
  rows: number[][];
  cols: number[][];
}

const lineCells = new Int8Array(MAXN);
const lineForced = new Int8Array(MAXN);

// Propagate forced cells to a fixpoint. Returns 'solved' | 'stalled' | 'contradiction'.
// Mutates grid in place. `seeds` lists the line ids to start from (null = all
// lines); callers pass only the lines touched by their last change, so a search
// node re-solves only what the branch could affect instead of the whole grid.
function propagate(grid: Int8Array, pz: Puzzle, seeds: number[] | null): string {
  const W = pz.width;
  const H = pz.height;
  const totalLines = H + W;
  const dirty = new Uint8Array(totalLines);
  const queue: number[] = [];
  const push = (id: number): void => {
    if (!dirty[id]) { dirty[id] = 1; queue.push(id); }
  };
  if (seeds === null) {
    for (let i = 0; i < totalLines; i++) push(i);
  } else {
    for (const id of seeds) push(id);
  }
  let unknown = 0;
  for (let i = 0; i < W * H; i++) if (grid[i] === UNKNOWN) unknown++;

  let qh = 0;
  while (qh < queue.length) {
    const id = queue[qh++]!;
    dirty[id] = 0;
    let n: number;
    let blocks: number[];
    let isRow: boolean;
    if (id < H) { n = W; blocks = pz.rows[id]!; isRow = true; }
    else { n = H; blocks = pz.cols[id - H]!; isRow = false; }
    for (let i = 0; i < n; i++) {
      lineCells[i] = isRow ? grid[id * W + i]! : grid[i * W + (id - H)]!;
    }
    workUsed++;
    if (!solveLine(lineCells, n, blocks, lineForced)) return 'contradiction';
    for (let i = 0; i < n; i++) {
      const f = lineForced[i]!;
      if (f === UNKNOWN) continue;
      const gi = isRow ? id * W + i : i * W + (id - H);
      if (grid[gi] === UNKNOWN) {
        grid[gi] = f;
        unknown--;
        push(isRow ? H + i : i);
      } else if (grid[gi] !== f) {
        return 'contradiction';
      }
    }
  }
  return unknown === 0 ? 'solved' : 'stalled';
}

// ---- deterministic search ----
// Strategy (the standard one for this task: line solving + probing +
// backtracking). At every node, settle the grid: propagate forced cells to a
// fixpoint, then probe EVERY unknown cell (both values, each trial a seeded
// propagation): a value that contradicts is ruled out, cells both trials
// agree on are forced, and passes repeat until nothing moves. Only then,
// branch on a single cell (first unknown cell of the most-constrained line),
// filled first, and recurse. Full probing is what makes the large dense
// puzzles tractable: it prunes dead branches at the node instead of letting
// the search discover them dozens of rows down.
//
// Budgets are deterministic work counts (line solves), never the wall clock,
// so two runs on the same set are byte-identical. The global budget caps the
// whole set; the per-puzzle cap stops one hard puzzle from starving the
// rest (a capped puzzle still writes a format-valid fallback grid).
const WORK_BUDGET = 500000;
const PUZZLE_WORK_CAP = 200000;
let workUsed = 0;
let budgetExhausted = false;
let puzzleStartWork = 0;
let puzzleExhausted = false;

// First unknown cell of the most-constrained line (fewest unknowns).
function pickBranchCell(grid: Int8Array, pz: Puzzle): number {
  const W = pz.width;
  const H = pz.height;
  let bestCount = Infinity;
  let bestCell = -1;
  for (let y = 0; y < H; y++) {
    let c = 0;
    let first = -1;
    for (let x = 0; x < W; x++) {
      if (grid[y * W + x] === UNKNOWN) { c++; if (first < 0) first = y * W + x; }
    }
    if (c > 0 && c < bestCount) { bestCount = c; bestCell = first; }
  }
  for (let x = 0; x < W; x++) {
    let c = 0;
    let first = -1;
    for (let y = 0; y < H; y++) {
      if (grid[y * W + x] === UNKNOWN) { c++; if (first < 0) first = y * W + x; }
    }
    if (c > 0 && c < bestCount) { bestCount = c; bestCell = first; }
  }
  return bestCell;
}

// Lines touched by probing, for the caller to re-propagate from.
const probeSeeds: number[] = [];

// Settle a grid: propagate, then probe every unknown cell until a full pass
// moves nothing. Returns 'solved' | 'stalled' | 'contradiction'. Mutates
// grid in place. `seeds` lists the lines to propagate from first (null =
// all lines).
function probe(grid: Int8Array, pz: Puzzle, seeds: number[] | null): string {
  const W = pz.width;
  const H = pz.height;
  const st = propagate(grid, pz, seeds);
  if (st !== 'stalled') return st;
  for (let moved = true; moved;) {
    moved = false;
    probeSeeds.length = 0;
    for (let cell = 0; cell < W * H; cell++) {
      if (budgetExhausted || puzzleExhausted) return 'stalled';
      if (grid[cell] !== UNKNOWN) continue;
      const y = Math.floor(cell / W);
      const x = cell % W;
      const tseeds = [y, H + x];
      const trials: (Int8Array | null)[] = [];
      let contradiction = 0;
      let solvedGrid: Int8Array | null = null;
      for (const v of [FILLED, EMPTY]) {
        const g = grid.slice();
        g[cell] = v;
        const tst = propagate(g, pz, tseeds);
        if (tst === 'contradiction') { contradiction++; trials.push(null); }
        else if (tst === 'solved') { solvedGrid = g; trials.push(g); }
        else trials.push(g);
      }
      if (contradiction === 2) return 'contradiction';
      if (solvedGrid !== null) {
        // One trial solved the puzzle: adopt it (the other trial either
        // contradicts, in which case this is forced, or is consistent, in
        // which case any solution counts).
        grid.set(solvedGrid);
        return 'solved';
      }
      if (contradiction === 1) {
        grid[cell] = trials[0] === null ? EMPTY : FILLED;
        probeSeeds.push(y, H + x);
        moved = true;
        continue;
      }
      const gF = trials[0]!;
      const gE = trials[1]!;
      for (let i = 0; i < W * H; i++) {
        if (grid[i] === UNKNOWN && gF[i] !== UNKNOWN && gF[i] === gE[i]) {
          grid[i] = gF[i]!;
          probeSeeds.push(Math.floor(i / W), H + (i % W));
          moved = true;
        }
      }
    }
    if (moved) {
      const st2 = propagate(grid, pz, probeSeeds.slice());
      if (st2 !== 'stalled') return st2;
    }
  }
  return 'stalled';
}

function search(grid: Int8Array, pz: Puzzle, seeds: number[] | null): boolean {
  if (workUsed > WORK_BUDGET) { budgetExhausted = true; return false; }
  if (workUsed - puzzleStartWork > PUZZLE_WORK_CAP) { puzzleExhausted = true; return false; }
  const st = probe(grid, pz, seeds);
  if (st === 'contradiction') return false;
  if (st === 'solved') return true;
  if (budgetExhausted || puzzleExhausted) return false;
  const cell = pickBranchCell(grid, pz);
  if (cell < 0) return true;
  const y = Math.floor(cell / pz.width);
  const x = cell % pz.width;
  // Fixed value order: filled first (planted density is ~0.5, marginally filled).
  for (const v of [FILLED, EMPTY]) {
    const next = grid.slice();
    next[cell] = v;
    if (search(next, pz, [y, pz.height + x])) { grid.set(next); return true; }
    if (budgetExhausted || puzzleExhausted) return false;
  }
  return false;
}

// ---- parsing / IO ----
function parsePuzzle(text: string): Puzzle {
  const lines = text.trim().split('\n');
  const [width, height] = lines[0]!.trim().split(/\s+/).map(Number);
  const clue = (l: string): number[] => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  return {
    width: width!,
    height: height!,
    rows: lines.slice(1, 1 + height!).map(clue),
    cols: lines.slice(1 + height!, 1 + height! + width!).map(clue),
  };
}

function gridText(grid: Int8Array, pz: Puzzle): string {
  const out: string[] = [];
  for (let y = 0; y < pz.height; y++) {
    let row = '';
    for (let x = 0; x < pz.width; x++) {
      const v = grid[y * pz.width + x]!;
      row += v === FILLED ? '#' : '.';
    }
    out.push(row);
  }
  return out.join('\n') + '\n';
}

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const ids = readdirSync(INPUT).sort();
const puzzles: { id: string; pz: Puzzle }[] = [];
for (const id of ids) {
  const text = readFileSync(join(INPUT, id, 'puzzle.txt'), 'utf8');
  puzzles.push({ id, pz: parsePuzzle(text) });
}
// Solve smallest first so the shared node budget is spent where it matters last;
// output order is unaffected.
puzzles.sort((a, b) => (a.pz.width * a.pz.height - b.pz.width * b.pz.height) || (a.id < b.id ? -1 : 1));

for (const { id, pz } of puzzles) {
  const grid = new Int8Array(pz.width * pz.height);
  if (!budgetExhausted) {
    puzzleStartWork = workUsed;
    puzzleExhausted = false;
    search(grid, pz, null);
  }
  // Whether solved or not, always emit a format-valid grid: unknown cells
  // become '.', so the instance counts as answered even when the search
  // ran out of budget (0 points for it, but the entry still passes).
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), gridText(grid, pz));
}
