// Kociemba's two-phase solver, v2: stronger phase-2 pruning.
//
// v1 used subset coordinates in phase 2 (URFtoDLF: 6 of 8 corners,
// URtoDF: 6 of 8 edges). v2 tracks the FULL corner permutation (8! = 40320)
// in phase 2, which gives a strictly tighter lower bound: solving all 8
// corners needs at least as many moves as solving any 6 of them. The edge
// side keeps the URtoDF subset (the full 8-edge permutation is not a
// coordinate that stays well-defined outside G1, so it cannot be advanced
// through phase 1 the way the search needs).
//
// Phase 1 drives the cube into G1 (corners and edges oriented, the four
// middle-layer edges back in the middle layer). Phase 2 solves inside G1.
// The search is iterative deepening (IDA*) and counts nodes, never the
// clock, so two runs write the same bytes.

import { Cube, moveName } from './cube.ts';

// ---------------------------------------------------------------- combinatorics

// Precomputed factorials (permRank/permUnrank called them in a loop before).
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function binom(n: number, k: number): number {
  if (n < k || k < 0) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
}
function fact(n: number): number {
  return FACT[n];
}
function rotLeft(a: number[], l: number, r: number) {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
}
function rotRight(a: number[], l: number, r: number) {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
}

// Lehmer code: the rank of a permutation of 0..n-1, and its inverse.
function permRank(a: ArrayLike<number>): number {
  const n = a.length;
  let rank = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (a[j] < a[i]) c++;
    rank += c * fact(n - 1 - i);
  }
  return rank;
}
function permUnrank(rank: number, n: number): number[] {
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  const out = new Array<number>(n);
  let r = rank;
  for (let i = 0; i < n; i++) {
    const f = fact(n - 1 - i);
    const d = Math.floor(r / f);
    r = r % f;
    out[i] = avail.splice(d, 1)[0];
  }
  return out;
}

// ---------------------------------------------------------------- coordinates

// Corner twist: the seven free corners as a base-3 number (the eighth is
// forced by the twist sum). Edge flip: the eleven free edges as bits.
const twist = {
  size: 2187,
  get(c: Cube): number {
    let v = 0;
    for (let i = 0; i <= 6; i++) v = 3 * v + c.co[i];
    return v;
  },
  set(c: Cube, v: number): Cube {
    let parity = 0;
    for (let i = 6; i >= 0; i--) {
      const o = v % 3;
      v = Math.floor(v / 3);
      c.co[i] = o;
      parity += o;
    }
    c.co[7] = (3 - (parity % 3)) % 3;
    return c;
  },
};
const flip = {
  size: 2048,
  get(c: Cube): number {
    let v = 0;
    for (let i = 0; i <= 10; i++) v = 2 * v + c.eo[i];
    return v;
  },
  set(c: Cube, v: number): Cube {
    let parity = 0;
    for (let i = 10; i >= 0; i--) {
      const o = v % 2;
      v = Math.floor(v / 2);
      c.eo[i] = o;
      parity += o;
    }
    c.eo[11] = (2 - (parity % 2)) % 2;
    return c;
  },
};

// Full corner permutation: the rank of cp[0..7] (8! = 40320). Well-defined
// for every cube, so it can be advanced through phase 1 by its move table.
const cornerPerm = {
  size: 40320,
  get(c: Cube): number {
    return permRank(c.cp);
  },
  set(c: Cube, v: number): Cube {
    const p = permUnrank(v, 8);
    for (let i = 0; i < 8; i++) c.cp[i] = p[i];
    return c;
  },
};

// A coordinate tracking one run of cubies (start..end) among all the corners
// or all the edges: which positions they occupy (a combination rank) and in
// what order (a permutation rank). index = combination * count! + permutation.
// fromEnd counts the combination from the far end, which puts the solved
// middle-layer set at rank zero.
function subsetCoord(isCorner: boolean, start: number, end: number, fromEnd = false) {
  const count = end - start + 1;
  const maxB = fact(count);
  const total = isCorner ? 8 : 12;
  const field = isCorner ? 'cp' : 'ep';
  return {
    size: binom(total, count) * maxB,
    get(c: Cube): number {
      const perm = c[field as 'cp' | 'ep'];
      const order = new Array<number>(count).fill(-1);
      let a = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = total - 1; j >= 0; j--) {
          if (perm[j] >= start && perm[j] <= end) {
            a += binom(total - 1 - j, x + 1);
            order[count - 1 - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j < total; j++) {
          if (perm[j] >= start && perm[j] <= end) {
            a += binom(j, x + 1);
            order[x] = perm[j];
            x++;
          }
        }
      }
      let b = 0;
      for (let j = count - 1; j >= 0; j--) {
        let k = 0;
        while (order[j] !== start + j) { rotLeft(order, 0, j); k++; }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
    set(c: Cube, index: number): Cube {
      const order = Array.from({ length: count }, (_, i) => start + i);
      let b = index % maxB;
      let a = Math.floor(index / maxB);
      const perm = c[field as 'cp' | 'ep'];
      for (let i = 0; i < total; i++) perm[i] = -1;
      for (let j = 1; j < count; j++) {
        let k = b % (j + 1);
        b = Math.floor(b / (j + 1));
        while (k > 0) { rotRight(order, 0, j); k--; }
      }
      let x = count - 1;
      if (fromEnd) {
        for (let j = 0; j < total; j++) {
          const cc = binom(total - 1 - j, x + 1);
          if (a - cc >= 0) { perm[j] = order[count - 1 - x]; a -= cc; x--; }
        }
      } else {
        for (let j = total - 1; j >= 0; j--) {
          const cc = binom(j, x + 1);
          if (a - cc >= 0) { perm[j] = order[x]; a -= cc; x--; }
        }
      }
      return c;
    },
  };
}

const COORD = {
  twist,
  flip,
  cornerPerm,
  URFtoDLF: subsetCoord(true, 0, 5),
  URtoUL: subsetCoord(false, 0, 2),
  UBtoDF: subsetCoord(false, 3, 5),
  URtoDF: subsetCoord(false, 0, 5),
  FRtoBR: subsetCoord(false, 8, 11, true),
};

// The parity of the corner permutation (even or odd), which phase 2 tracks
// because the two-phase split hides it.
function cornerParity(c: Cube): number {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++;
  return s % 2;
}

// ---------------------------------------------------------------- tables

const N_SLICE1 = 495; // middle-layer sets: choose 4 of 12
const N_SLICE2 = 24; // middle-layer orders: 4!
// Only the first 20160 URtoDF values occur inside G1 (the six tracked edges
// confined to the eight non-middle positions).
const N_URTO_DF = 20160;

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// The moves allowed after a move of face f: no face twice running, opposite
// faces only in the order U D, R L, F B.
function nextAfter(last: number, phase2: boolean): Int8Array {
  const pool = phase2 ? MOVES2 : Array.from({ length: 18 }, (_, m) => m);
  const out: number[] = [];
  for (const m of pool) {
    const f = Math.floor(m / 3);
    if (last === 6 || (f !== last && f !== last - 3)) out.push(m);
  }
  return Int8Array.from(out);
}
const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, last) => nextAfter(last, false));
const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) => nextAfter(last, true));

// Face of a move (m / 3), as a table: avoids a division per search node.
const FACE_OF = new Int8Array(18);
for (let m = 0; m < 18; m++) FACE_OF[m] = (m / 3) | 0;

// How a move changes the corner parity: a quarter turn flips it, a half turn
// does not. Rows are the current parity.
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

const T: Record<string, Int32Array | Uint8Array> = {};

// A move table for one coordinate: for each value, set a cube to that value,
// turn it by each face's quarter turn repeatedly (90, 180, 270 degrees) and
// read the new value. A fourth turn restores the cube for the next face.
// Only the half of the cube the coordinate reads is turned.
function buildMoveTable(corners: boolean, coord: keyof typeof COORD, size: number): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let face = 0; face < 6; face++) {
      for (let p = 0; p < 4; p++) {
        if (corners) cube.turnCorners(face * 3); else cube.turnEdges(face * 3);
        if (p < 3) table[i * 18 + face * 3 + p] = COORD[coord].get(cube);
      }
    }
  }
  return table;
}

// Pruning tables: breadth-first distances from the solved state over a
// coordinate. Entry 255 means unreachable. Queue BFS: each state is expanded
// once, so the cost is size * moves, not depth * size. Each loop below is
// written out (not a generic `next` closure): the generic version paid a
// closure call per (state, move) — 80M calls for twistFlip alone — and
// recomputed each state's table bases per move. Here each state's bases are
// computed once and the inner loop is plain indexing.

export function initTables() {
  if (T.ready) return;
  T.twist = buildMoveTable(true, 'twist', COORD.twist.size);
  T.flip = buildMoveTable(false, 'flip', COORD.flip.size);
  T.FRtoBR = buildMoveTable(false, 'FRtoBR', COORD.FRtoBR.size);
  T.cornerPerm = buildMoveTable(true, 'cornerPerm', COORD.cornerPerm.size);
  T.URtoDF = buildMoveTable(false, 'URtoDF', N_URTO_DF);
  T.URtoUL = buildMoveTable(false, 'URtoUL', COORD.URtoUL.size);
  T.UBtoDF = buildMoveTable(false, 'UBtoDF', COORD.UBtoDF.size);
  // Merge: the URtoDF value of a G1 cube from its URtoUL and UBtoDF halves.
  // Inside G1 both halves stay under 336 (three of the eight non-middle
  // positions, in some order).
  const merge = new Int32Array(336 * 336);
  const a = new Cube();
  const b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let clash = false;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) { clash = true; break; }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = clash ? -1 : COORD.URtoDF.get(b);
    }
  }
  T.merge = merge;
  const frtobr = T.FRtoBR as Int32Array;
  // Slice-only move table: the middle-layer combination after a move depends
  // only on the combination and the move, not on the order, so the slice
  // transition is a 495x18 table. Using it avoids a division per phase-1
  // node (Math.floor(frtobr[...] / 24)).
  const sliceNext = new Int32Array(N_SLICE1 * 18);
  for (let s = 0; s < N_SLICE1; s++) {
    for (let m = 0; m < 18; m++) sliceNext[s * 18 + m] = Math.floor(frtobr[s * 24 * 18 + m] / 24);
  }
  T.sliceNext = sliceNext;
  const twistT = T.twist as Int32Array;
  const flipT = T.flip as Int32Array;
  const cornerPermT = T.cornerPerm as Int32Array;
  const urtodf = T.URtoDF as Int32Array;
  // --- pruning tables (inline BFS loops; bases hoisted per state) ---
  {
    const size = N_SLICE1 * COORD.twist.size;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const queue = new Int32Array(size);
    let head = 0, tail = 1;
    while (head < tail) {
      const i = queue[head++];
      const d = table[i];
      const slice = i % N_SLICE1;
      const twBase = Math.floor(i / N_SLICE1) * 18;
      const slBase = slice * 18;
      for (let m = 0; m < 18; m++) {
        const j = twistT[twBase + m] * N_SLICE1 + sliceNext[slBase + m];
        if (table[j] === 255) { table[j] = d + 1; queue[tail++] = j; }
      }
    }
    T.sliceTwist = table;
  }
  {
    const size = N_SLICE1 * COORD.flip.size;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const queue = new Int32Array(size);
    let head = 0, tail = 1;
    while (head < tail) {
      const i = queue[head++];
      const d = table[i];
      const slice = i % N_SLICE1;
      const flBase = Math.floor(i / N_SLICE1) * 18;
      const slBase = slice * 18;
      for (let m = 0; m < 18; m++) {
        const j = flipT[flBase + m] * N_SLICE1 + sliceNext[slBase + m];
        if (table[j] === 255) { table[j] = d + 1; queue[tail++] = j; }
      }
    }
    T.sliceFlip = table;
  }
  {
    const size = N_SLICE2 * N_URTO_DF * 2;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const queue = new Int32Array(size);
    let head = 0, tail = 1;
    while (head < tail) {
      const i = queue[head++];
      const d = table[i];
      const parity = i % 2;
      const slice = Math.floor(i / 2) % N_SLICE2;
      const cBase = Math.floor(i / 2 / N_SLICE2) * 18;
      const slBase = slice * 18;
      const pm = PARITY_MOVE[parity];
      for (let k = 0; k < MOVES2.length; k++) {
        const m = MOVES2[k];
        const j = (urtodf[cBase + m] * N_SLICE2 + frtobr[slBase + m]) * 2 + pm[m];
        if (table[j] === 255) { table[j] = d + 1; queue[tail++] = j; }
      }
    }
    T.sliceURtoDFParity = table;
  }
  // Phase 1 corner/edge orientation bound on the COMBINED twist+flip
  // coordinate (2187 x 2048). This dominates max(twist, flip) alone: orienting
  // both at once often costs more than orienting either by itself, and the
  // slice tables do not capture that interaction. 2048 is a power of two, so
  // the index packs as (twist << 11) | flip and the BFS decodes with shifts.
  {
    const size = COORD.twist.size * COORD.flip.size;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const queue = new Int32Array(size);
    let head = 0, tail = 1;
    while (head < tail) {
      const i = queue[head++];
      const d = table[i];
      const twBase = (i >> 11) * 18;
      const flBase = (i & 2047) * 18;
      for (let m = 0; m < 18; m++) {
        const j = (twistT[twBase + m] << 11) | flipT[flBase + m];
        if (table[j] === 255) { table[j] = d + 1; queue[tail++] = j; }
      }
    }
    T.twistFlip = table;
  }
  // Phase 2 corner bound on the FULL corner permutation (40320), slice order
  // (24) and parity (2). This dominates the 6-corner subset table v1 used.
  {
    const size = N_SLICE2 * COORD.cornerPerm.size * 2;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const queue = new Int32Array(size);
    let head = 0, tail = 1;
    while (head < tail) {
      const i = queue[head++];
      const d = table[i];
      const parity = i % 2;
      const slice = Math.floor(i / 2) % N_SLICE2;
      const cBase = Math.floor(i / 2 / N_SLICE2) * 18;
      const slBase = slice * 18;
      const pm = PARITY_MOVE[parity];
      for (let k = 0; k < MOVES2.length; k++) {
        const m = MOVES2[k];
        const j = (cornerPermT[cBase + m] * N_SLICE2 + frtobr[slBase + m]) * 2 + pm[m];
        if (table[j] === 255) { table[j] = d + 1; queue[tail++] = j; }
      }
    }
    T.sliceCornerPermParity = table;
  }
  (T as Record<string, unknown>).ready = 1;
}

// ---------------------------------------------------------------- the search

// The shortest solution the search finds: phase 1 by iterative deepening into
// G1, then for each phase-1 prefix phase 2 inside G1. With `first` it stops
// at its first solution; otherwise it keeps going for shorter ones until the
// node budget is spent. {moves, nodes}; moves null when none fits maxLength.
export function solve(cube: Cube, { maxLength = 22, nodes = Infinity, first = false } = {}): { moves: number[] | null; nodes: number } {
  initTables();
  const twistT = T.twist as Int32Array;
  const flipT = T.flip as Int32Array;
  const frtobr = T.FRtoBR as Int32Array;
  const cornerPermT = T.cornerPerm as Int32Array;
  const urtoul = T.URtoUL as Int32Array;
  const ubtodf = T.UBtoDF as Int32Array;
  const urtodf = T.URtoDF as Int32Array;
  const merge = T.merge as Int32Array;
  const sliceNext = T.sliceNext as Int32Array;
  const sliceTwist = T.sliceTwist as Uint8Array;
  const sliceFlip = T.sliceFlip as Uint8Array;
  const twistFlip = T.twistFlip as Uint8Array;
  const sliceCornerPermParity = T.sliceCornerPermParity as Uint8Array;
  const sliceURtoDFParity = T.sliceURtoDFParity as Uint8Array;

  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = Math.floor(frtobr0 / 24);
  const parity0 = cornerParity(cube);
  const cornerPerm0 = COORD.cornerPerm.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  // Admissible distance to G1 (phase 1) and to solved inside G1 (phase 2).
  const dist1 = (fl: number, tw: number, sl: number) =>
    Math.max(sliceFlip[N_SLICE1 * fl + sl], sliceTwist[N_SLICE1 * tw + sl], twistFlip[(tw << 11) | fl]);
  const dist2 = (cp: number, ud: number, sl: number, parity: number) =>
    Math.max(
      sliceURtoDFParity[(N_SLICE2 * ud + sl) * 2 + parity],
      sliceCornerPermParity[(N_SLICE2 * cp + sl) * 2 + parity],
    );

  // Phase 2: inside G1, `slice` is the middle-layer order (0..23) because the
  // combination part is the solved set. Advance every coordinate by the move.
  function phase2(depth: number, togo: number, cp: number, ud: number, sl: number, parity: number, last: number): boolean {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(cp, ud, sl, parity) === 0;
    if (dist2(cp, ud, sl, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(
        depth + 1, togo - 1,
        cornerPermT[cp * 18 + m],
        urtodf[ud * 18 + m],
        frtobr[sl * 18 + m],
        PARITY_MOVE[parity][m],
        FACE_OF[m],
      )) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number) {
    let curCP = cornerPerm0;
    let curFR = frtobr0;
    let parity = parity0;
    let curUL = urtoul0;
    let curUB = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      curCP = cornerPermT[curCP * 18 + m];
      curFR = frtobr[curFR * 18 + m];
      parity = PARITY_MOVE[parity][m];
      curUL = urtoul[curUL * 18 + m];
      curUB = ubtodf[curUB * 18 + m];
    }
    const ud = merge[curUL * 336 + curUB];
    const last = d1 === 0 ? 6 : FACE_OF[path[d1 - 1]];
    const d2min = dist2(curCP, ud, curFR % N_SLICE2, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, curCP, ud, curFR % N_SLICE2, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, fl: number, tw: number, slice: number, last: number) {
    if (++spent > nodes) { stop = true; return; }
    if (togo === 0) {
      if (dist1(fl, tw, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(fl, tw, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1, togo - 1,
        flipT[fl * 18 + m],
        twistT[tw * 18 + m],
        sliceNext[slice * 18 + m],
        FACE_OF[m],
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

export { moveName };
