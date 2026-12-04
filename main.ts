// Nonogram solver: exact line DP (forward/backward placement tables) to fixpoint,
// then deterministic backtracking search with a node budget (never the clock).
// Input:  /input/<id>/puzzle.txt  (or $MAKEFUN_INPUT_DIR) — width height, row clues, column clues.
// Output: /output/<id>/solution.txt (or $MAKEFUN_OUTPUT_DIR) — '#' filled, '.' empty, one line per row.
// Node 22, standard library only, no network, no randomness, no clock reads.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const DEBUG = process.env.MF_DEBUG === '1';

const UNKNOWN = -1;
const EMPTY = 0;
const FILLED = 1;

// Reusable DP scratch for solveLine (max line 100, max clues 50; stride 51).
// solveLine is never re-entrant, so sharing these across calls is safe.
const scratchA = new Uint8Array(101 * 51);
const scratchC = new Uint8Array(101 * 51);

function parsePuzzle(text: string): {
  W: number;
  H: number;
  rowClues: number[][];
  colClues: number[][];
} {
  const lines = text
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const [W, H] = lines[0].split(/\s+/).map(Number);
  const rowClues: number[][] = [];
  const colClues: number[][] = [];
  for (let r = 0; r < H; r++) {
    const parts = lines[1 + r].split(/\s+/).map(Number);
    rowClues.push(parts.length === 1 && parts[0] === 0 ? [] : parts);
  }
  for (let c = 0; c < W; c++) {
    const parts = lines[1 + H + c].split(/\s+/).map(Number);
    colClues.push(parts.length === 1 && parts[0] === 0 ? [] : parts);
  }
  return { W, H, rowClues, colClues };
}

// Solve one line exactly. cells: Int8Array (-1 unknown, 0 empty, 1 filled), clues: block lengths.
// Returns ok=false on contradiction, else the cells forced by this line alone.
function solveLine(
  cells: Int8Array,
  clues: number[],
): { ok: boolean; forced: Array<[number, number]> } {
  const n = cells.length;
  const k = clues.length;
  const emptyPref = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) emptyPref[i + 1] = emptyPref[i] + (cells[i] === EMPTY ? 1 : 0);
  const blockOK = (s: number, len: number): boolean =>
    emptyPref[s + len] - emptyPref[s] === 0;

  // A[i][j]: first j clues fit in cells [0..i). Flat scratch, stride S=k+1.
  const S = k + 1;
  const A = scratchA;
  const C = scratchC;
  const a = (i: number, j: number) => i * S + j;
  A.fill(0, 0, (n + 1) * S);
  C.fill(0, 0, (n + 1) * S);
  A[a(0, 0)] = 1;
  for (let i = 1; i <= n; i++) A[a(i, 0)] = cells[i - 1] !== FILLED && A[a(i - 1, 0)] ? 1 : 0;
  for (let j = 1; j <= k; j++) {
    const c = clues[j - 1];
    for (let i = 1; i <= n; i++) {
      let v = cells[i - 1] !== FILLED && A[a(i - 1, j)] ? 1 : 0;
      if (i >= c && blockOK(i - c, c)) {
        if (i - c === 0) {
          if (j - 1 === 0) v = 1;
        } else if (cells[i - c - 1] !== FILLED && A[a(i - c - 1, j - 1)]) {
          v = 1;
        }
      }
      A[a(i, j)] = v;
    }
  }
  if (!A[a(n, k)]) return { ok: false, forced: [] };

  // C[i][j]: clues[j..k) fit in cells [i..n).
  C[a(n, k)] = 1;
  for (let i = n - 1; i >= 0; i--) C[a(i, k)] = cells[i] !== FILLED && C[a(i + 1, k)] ? 1 : 0;
  for (let j = k - 1; j >= 0; j--) {
    const c = clues[j];
    for (let i = n - 1; i >= 0; i--) {
      let v = cells[i] !== FILLED && C[a(i + 1, j)] ? 1 : 0;
      if (i + c <= n && blockOK(i, c)) {
        if (i + c === n) {
          if (j + 1 === k) v = 1;
        } else if (cells[i + c] !== FILLED && C[a(i + c + 1, j + 1)]) {
          v = 1;
        }
      }
      C[a(i, j)] = v;
    }
  }

  // B[s][j]: first j clues in [0..s), ending with a gap at cell s-1 (s==0 needs j==0).
  const B = (s: number, j: number): boolean =>
    s === 0 ? j === 0 : !!A[a(s - 1, j)] && cells[s - 1] !== FILLED;
  // D[i][j]: clues[j..k) in [i..n), starting with a gap at cell i (i==n needs j==k).
  const D = (i: number, j: number): boolean =>
    i === n ? j === k : !!C[a(i + 1, j)] && cells[i] !== FILLED;

  // Feasible blocks via difference array: canFill[p] = some feasible block covers p.
  const diff = new Int32Array(n + 1);
  for (let j = 0; j < k; j++) {
    const c = clues[j];
    for (let s = 0; s + c <= n; s++) {
      if (B(s, j) && blockOK(s, c) && D(s + c, j + 1)) {
        diff[s]++;
        diff[s + c]--;
      }
    }
  }
  const canFill = new Array<boolean>(n).fill(false);
  {
    let run = 0;
    for (let p = 0; p < n; p++) {
      run += diff[p];
      canFill[p] = run > 0;
    }
  }

  const forced: Array<[number, number]> = [];
  for (let p = 0; p < n; p++) {
    let canEmpty = false;
    for (let j = 0; j <= k; j++) {
      if (A[a(p, j)] && C[a(p + 1, j)]) {
        canEmpty = true;
        break;
      }
    }
    const cur = cells[p];
    if (!canFill[p] && !canEmpty) return { ok: false, forced: [] };
    if (cur === FILLED && !canFill[p]) return { ok: false, forced: [] };
    if (cur === EMPTY && !canEmpty) return { ok: false, forced: [] };
    if (cur === UNKNOWN) {
      if (canFill[p] && !canEmpty) forced.push([p, FILLED]);
      else if (!canFill[p] && canEmpty) forced.push([p, EMPTY]);
    }
  }
  return { ok: true, forced };
}

// Enumerate every placement of a line's clues consistent with its known cells.
// Returns null when there are more than `cap` placements (too many to branch on).
// A placement is an Int8Array of 0/1 (empty/filled) for the whole line.
function enumeratePlacements(
  cells: Int8Array,
  clues: number[],
  cap: number,
): Array<Int8Array> | null {
  const n = cells.length;
  const k = clues.length;
  const out: Array<Int8Array> = [];
  const cur = new Int8Array(n).fill(EMPTY);
  const minLen = new Int32Array(k + 1);
  for (let j = k - 1; j >= 0; j--) {
    minLen[j] = clues[j] + (j + 1 < k ? 1 + minLen[j + 1] : 0);
  }
  const rec = (j: number, pos: number): boolean => {
    if (out.length > cap) return false;
    if (j === k) {
      for (let p = pos; p < n; p++) if (cells[p] === FILLED) return true;
      out.push(cur.slice());
      return true;
    }
    const c = clues[j];
    for (let s = pos; s + minLen[j] <= n; s++) {
      let ok = true;
      for (let p = pos; p < s; p++) {
        if (cells[p] === FILLED) {
          ok = false;
          break;
        }
      }
      if (!ok) break; // a wider gap only grows over the same filled cell
      for (let p = s; p < s + c; p++) {
        if (cells[p] === EMPTY) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      if (s + c < n && cells[s + c] === FILLED) continue; // mandatory gap after the block
      for (let p = s; p < s + c; p++) cur[p] = FILLED;
      if (!rec(j + 1, s + c + 1)) return false;
      for (let p = s; p < s + c; p++) cur[p] = EMPTY;
    }
    return true;
  };
  rec(0, 0);
  return out.length > cap ? null : out;
}

class Solver {
  W: number;
  H: number;
  rowClues: number[][];
  colClues: number[][];
  grid: Int8Array;
  nodes = 0;
  nodeLimit: number;
  dirtyR: boolean[];
  dirtyC: boolean[];
  queue: Array<[boolean, number]>;

  constructor(
    W: number,
    H: number,
    rowClues: number[][],
    colClues: number[][],
    nodeLimit: number,
  ) {
    this.W = W;
    this.H = H;
    this.rowClues = rowClues;
    this.colClues = colClues;
    this.grid = new Int8Array(W * H).fill(UNKNOWN);
    this.nodeLimit = nodeLimit;
    this.dirtyR = new Array<boolean>(H).fill(true);
    this.dirtyC = new Array<boolean>(W).fill(true);
    this.queue = [];
    for (let r = 0; r < H; r++) this.queue.push([true, r]);
    for (let c = 0; c < W; c++) this.queue.push([false, c]);
  }

  rowCells(r: number): Int8Array {
    const out = new Int8Array(this.W);
    for (let c = 0; c < this.W; c++) out[c] = this.grid[r * this.W + c];
    return out;
  }

  colCells(c: number): Int8Array {
    const out = new Int8Array(this.H);
    for (let r = 0; r < this.H; r++) out[r] = this.grid[r * this.W + c];
    return out;
  }

  setCell(r: number, c: number, v: number): boolean {
    const g = r * this.W + c;
    if (this.grid[g] === UNKNOWN) {
      this.grid[g] = v;
      if (!this.dirtyR[r]) {
        this.dirtyR[r] = true;
        this.queue.push([true, r]);
      }
      if (!this.dirtyC[c]) {
        this.dirtyC[c] = true;
        this.queue.push([false, c]);
      }
      return true;
    }
    return this.grid[g] === v;
  }

  // Propagate line solving to a fixpoint over the dirty lines only. False on contradiction.
  propagate(): boolean {
    while (this.queue.length > 0) {
      const [isRow, idx] = this.queue.pop()!;
      if (isRow) {
        if (!this.dirtyR[idx]) continue;
        this.dirtyR[idx] = false;
        const cells = this.rowCells(idx);
        const res = solveLine(cells, this.rowClues[idx]);
        if (!res.ok) return false;
        for (const [p, v] of res.forced) {
          if (!this.setCell(idx, p, v)) return false;
        }
      } else {
        if (!this.dirtyC[idx]) continue;
        this.dirtyC[idx] = false;
        const cells = this.colCells(idx);
        const res = solveLine(cells, this.colClues[idx]);
        if (!res.ok) return false;
        for (const [p, v] of res.forced) {
          if (!this.setCell(p, idx, v)) return false;
        }
      }
    }
    return true;
  }

  isSolved(): boolean {
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i] === UNKNOWN) return false;
    return true;
  }

  // Pick the unknown cell in the most-known line (row or column). Deterministic.
  pickCell(): number {
    let best = -1;
    let bestScore = -1;
    const rowKnown = new Int32Array(this.H);
    const colKnown = new Int32Array(this.W);
    for (let r = 0; r < this.H; r++) {
      for (let c = 0; c < this.W; c++) {
        if (this.grid[r * this.W + c] !== UNKNOWN) {
          rowKnown[r]++;
          colKnown[c]++;
        }
      }
    }
    for (let i = 0; i < this.grid.length; i++) {
      if (this.grid[i] !== UNKNOWN) continue;
      const r = Math.floor(i / this.W);
      const c = i % this.W;
      const score = rowKnown[r] + colKnown[c];
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  snapshot(): { grid: Int8Array; dirtyR: boolean[]; dirtyC: boolean[]; queue: Array<[boolean, number]> } {
    return {
      grid: this.grid.slice(),
      dirtyR: this.dirtyR.slice(),
      dirtyC: this.dirtyC.slice(),
      queue: this.queue.slice(),
    };
  }

  restore(s: { grid: Int8Array; dirtyR: boolean[]; dirtyC: boolean[]; queue: Array<[boolean, number]> }): void {
    this.grid = s.grid.slice();
    this.dirtyR = s.dirtyR.slice();
    this.dirtyC = s.dirtyC.slice();
    this.queue = s.queue.slice();
  }

  rowHasUnknown(r: number): boolean {
    for (let c = 0; c < this.W; c++) if (this.grid[r * this.W + c] === UNKNOWN) return true;
    return false;
  }

  colHasUnknown(c: number): boolean {
    for (let r = 0; r < this.H; r++) if (this.grid[r * this.W + c] === UNKNOWN) return true;
    return false;
  }

  // Apply a full line placement; mark only the perpendicular lines whose cells changed.
  applyPlacement(isRow: boolean, idx: number, pl: Int8Array): void {
    if (isRow) {
      for (let p = 0; p < this.W; p++) {
        const g = idx * this.W + p;
        if (this.grid[g] === UNKNOWN) {
          this.grid[g] = pl[p];
          if (!this.dirtyC[p]) {
            this.dirtyC[p] = true;
            this.queue.push([false, p]);
          }
        }
      }
    } else {
      for (let p = 0; p < this.H; p++) {
        const g = p * this.W + idx;
        if (this.grid[g] === UNKNOWN) {
          this.grid[g] = pl[p];
          if (!this.dirtyR[p]) {
            this.dirtyR[p] = true;
            this.queue.push([true, p]);
          }
        }
      }
    }
  }

  search(depth: number): boolean {
    this.nodes++;
    if (DEBUG && this.nodes % 5000 === 0) {
      process.stderr.write(`  nodes=${this.nodes} depth=${depth}\n`);
    }
    if (this.nodes > this.nodeLimit || depth > 2000) return false;
    if (!this.propagate()) return false;
    if (this.isSolved()) return true;

    // Line branching: enumerate placements only for lines with few unknowns
    // (<=8), and branch on the one with the fewest placements — a strongly
    // constraining line — while keeping the per-node enumeration cost bounded.
    // (Enumerating every line at every node was the old bottleneck.)
    let best: { isRow: boolean; idx: number; placements: Array<Int8Array> } | null = null;
    let fbIsRow = true;
    let fbIdx = -1;
    let fbUnknown = Infinity;
    for (let r = 0; r < this.H; r++) {
      let u = 0;
      for (let c = 0; c < this.W; c++) if (this.grid[r * this.W + c] === UNKNOWN) u++;
      if (u === 0) continue;
      if (u < fbUnknown) { fbUnknown = u; fbIsRow = true; fbIdx = r; }
      if (u <= 8) {
        const pl = enumeratePlacements(this.rowCells(r), this.rowClues[r], 64);
        if (pl === null) continue;
        if (pl.length === 0) return false;
        if (!best || pl.length < best.placements.length) best = { isRow: true, idx: r, placements: pl };
      }
    }
    for (let c = 0; c < this.W; c++) {
      let u = 0;
      for (let r = 0; r < this.H; r++) if (this.grid[r * this.W + c] === UNKNOWN) u++;
      if (u === 0) continue;
      if (u < fbUnknown) { fbUnknown = u; fbIsRow = false; fbIdx = c; }
      if (u <= 8) {
        const pl = enumeratePlacements(this.colCells(c), this.colClues[c], 64);
        if (pl === null) continue;
        if (pl.length === 0) return false;
        if (!best || pl.length < best.placements.length) best = { isRow: false, idx: c, placements: pl };
      }
    }
    if (best !== null) {
      const snap = this.snapshot();
      for (const pl of best.placements) {
        this.restore(snap);
        this.applyPlacement(best.isRow, best.idx, pl);
        if (this.search(depth + 1)) return true;
      }
      this.restore(snap);
      return false;
    }
    if (fbIdx >= 0 && fbUnknown > 8) {
      // No line had few unknowns: try the least-unknown line's placements.
      const cells = fbIsRow ? this.rowCells(fbIdx) : this.colCells(fbIdx);
      const clues = fbIsRow ? this.rowClues[fbIdx] : this.colClues[fbIdx];
      const pl = enumeratePlacements(cells, clues, 64);
      if (pl !== null && pl.length > 0) {
        const snap = this.snapshot();
        for (const p of pl) {
          this.restore(snap);
          this.applyPlacement(fbIsRow, fbIdx, p);
          if (this.search(depth + 1)) return true;
        }
        this.restore(snap);
        return false;
      }
      if (pl !== null && pl.length === 0) return false;
      // pl === null (>64 feasible): fall through to the cell branch below.
    }

    // Fallback: every line has >64 placements — branch on one cell.
    const cell = this.pickCell();
    if (cell < 0) return false;
    const r = Math.floor(cell / this.W);
    const c = cell % this.W;
    const snap = this.snapshot();
    for (const v of [FILLED, EMPTY]) {
      this.restore(snap);
      this.grid[cell] = v;
      this.dirtyR[r] = true;
      this.dirtyC[c] = true;
      this.queue.push([true, r], [false, c]);
      if (this.search(depth + 1)) return true;
    }
    this.restore(snap);
    return false;
  }

  solve(): boolean {
    return this.search(0);
  }

  toText(): string {
    const lines: string[] = [];
    for (let r = 0; r < this.H; r++) {
      let s = '';
      for (let c = 0; c < this.W; c++) {
        s += this.grid[r * this.W + c] === FILLED ? '#' : '.';
      }
      lines.push(s);
    }
    return lines.join('\n') + '\n';
  }
}

function main(): void {
  const ids = readdirSync(I).sort();
  for (const id of ids) {
    const puzzlePath = join(I, id, 'puzzle.txt');
    let outText: string;
    try {
      const { W, H, rowClues, colClues } = parsePuzzle(readFileSync(puzzlePath, 'utf8'));
      // Node budget by work, never by clock (deterministic): bigger puzzles
      // cost more per node (more/longer lines per propagation), so they get
      // fewer nodes. Solvable puzzles here need only a few hundred nodes;
      // the cap bounds the hopeless ones so the 10-puzzle run fits the 60 s
      // wall. Floor 800, ceiling 10000.
      const nodeLimit = Math.max(800, Math.min(10000, Math.round(4000000 / (W * H))));
      const solver = new Solver(W, H, rowClues, colClues, nodeLimit);
      const ok = solver.solve();
      if (DEBUG) {
        process.stderr.write(`${id}: ${W}x${H} solved=${ok} nodes=${solver.nodes}\n`);
      }
      outText = ok
        ? solver.toText()
        : Array.from({ length: H }, () => '.'.repeat(W)).join('\n') + '\n';
    } catch {
      outText = '';
      try {
        const first = readFileSync(puzzlePath, 'utf8').split('\n')[0].trim().split(/\s+/).map(Number);
        outText = Array.from({ length: first[1] }, () => '.'.repeat(first[0])).join('\n') + '\n';
      } catch {
        outText = '.\n';
      }
    }
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), outText, 'utf8');
  }
}

main();
