// The 3x3 cube in cubie form, derived from the 3D geometry of its facelets.
//
// A state is four arrays: corner permutation (cp), corner twist (co), edge
// permutation (ep), edge flip (eo). Solved means every cubie home and every
// orientation zero. Face turns are not hard-coded: each turn is a rigid
// rotation of one layer in 3D, and the cubie effects are read off where the
// facelets go. That keeps the model honest.
//
// Facelet string: 54 letters, faces U, R, F, D, L, B, nine facelets each,
// read row by row as the face is seen from outside (U up for R, F, L and B,
// F at the bottom of U's picture and at the top of D's). Solved is all U's,
// then all R's, and so on.

export const FACES = 'URFDLB';

// Where a facelet sits in 3D, from its face (0..5) and its number (1..9).
function faceletPos(face: number, n: number): [number, number, number] {
  const row = Math.floor((n - 1) / 3);
  const col = (n - 1) % 3;
  switch (face) {
    case 0: return [col - 1, 1, row - 1]; // U
    case 1: return [1, 1 - row, 1 - col]; // R
    case 2: return [col - 1, 1 - row, 1]; // F
    case 3: return [col - 1, -1, 1 - row]; // D
    case 4: return [-1, 1 - row, col - 1]; // L
    default: return [1 - col, 1 - row, -1]; // B
  }
}

const FACE_NORMAL: [number, number, number][] = [
  [0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1],
];

// One clockwise quarter turn of a face, seen looking at that face from
// outside, applied to a 3D vector: a -90 degree rotation about the face's
// outward normal.
function turnVec(v: [number, number, number], face: number): [number, number, number] {
  const [x, y, z] = v;
  switch (face) {
    case 0: return [-z, y, x]; // U
    case 1: return [x, z, -y]; // R
    case 2: return [y, -x, z]; // F
    case 3: return [z, y, -x]; // D
    case 4: return [x, -z, y]; // L
    default: return [-y, x, z]; // B
  }
}

// Every facelet's position and normal, indexed by facelet number 0..53.
const POS: [number, number, number][] = [];
const NRM: [number, number, number][] = [];
for (let f = 0; f < 6; f++) {
  for (let n = 1; n <= 9; n++) {
    POS.push(faceletPos(f, n));
    NRM.push(FACE_NORMAL[f]);
  }
}
const keyOf = (p: [number, number, number], d: [number, number, number]) =>
  `${p[0]},${p[1]},${p[2]}|${d[0]},${d[1]},${d[2]}`;
const AT: Map<string, number> = new Map();
for (let i = 0; i < 54; i++) AT.set(keyOf(POS[i], NRM[i]), i);

// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR, UF, UL, UB, DR,
// DF, DL, DB, FR, FL, BL, BR. Each entry lists its facelets, the first one the
// facelet on U or D for a corner (its "primary" facelet) and likewise for an
// edge.
const at = (face: string, n: number) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_SLOTS: number[][] = [
  [at('U', 9), at('R', 1), at('F', 3)],
  [at('U', 7), at('F', 1), at('L', 3)],
  [at('U', 1), at('L', 1), at('B', 3)],
  [at('U', 3), at('B', 1), at('R', 3)],
  [at('D', 3), at('F', 9), at('R', 7)],
  [at('D', 1), at('L', 9), at('F', 7)],
  [at('D', 7), at('B', 9), at('L', 7)],
  [at('D', 9), at('R', 9), at('B', 7)],
];
const EDGE_SLOTS: number[][] = [
  [at('U', 6), at('R', 2)],
  [at('U', 8), at('F', 2)],
  [at('U', 4), at('L', 2)],
  [at('U', 2), at('B', 2)],
  [at('D', 6), at('R', 8)],
  [at('D', 2), at('F', 8)],
  [at('D', 4), at('L', 8)],
  [at('D', 8), at('B', 8)],
  [at('F', 6), at('R', 4)],
  [at('F', 4), at('L', 6)],
  [at('B', 6), at('L', 4)],
  [at('B', 4), at('R', 6)],
];
const CORNER_LETTERS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_LETTERS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

const cornerOf: number[] = new Array(54).fill(-1);
const edgeOf: number[] = new Array(54).fill(-1);
for (let c = 0; c < 8; c++) for (const s of CORNER_SLOTS[c]) cornerOf[s] = c;
for (let e = 0; e < 12; e++) for (const s of EDGE_SLOTS[e]) edgeOf[s] = e;

// ---------------------------------------------------------------- the 18 moves

// A move is a face (0..5) and a power: 0 = clockwise quarter, 1 = half turn,
// 2 = counter-clockwise quarter. Move number m = face * 3 + power.
function faceletPerm(face: number, power: number): number[] {
  const turns = power + 1;
  const n = FACE_NORMAL[face];
  const perm = new Array<number>(54);
  for (let i = 0; i < 54; i++) {
    const p = POS[i];
    if (p[0] * n[0] + p[1] * n[1] + p[2] * n[2] !== 1) {
      perm[i] = i; // not in this face's layer
      continue;
    }
    let np: [number, number, number] = p;
    let nd: [number, number, number] = NRM[i];
    for (let t = 0; t < turns; t++) {
      np = turnVec(np, face);
      nd = turnVec(nd, face);
    }
    perm[i] = AT.get(keyOf(np, nd))!;
  }
  return perm;
}

// Read the cubie effect of a facelet permutation off the geometry.
function cubieEffect(perm: number[]) {
  const inv = new Array<number>(54);
  for (let i = 0; i < 54; i++) inv[perm[i]] = i;
  const cperm = new Int8Array(8);
  const ctwist = new Int8Array(8);
  const eperm = new Int8Array(12);
  const eflip = new Int8Array(12);
  for (let to = 0; to < 8; to++) {
    const slots = CORNER_SLOTS[to];
    const cubie = cornerOf[inv[slots[0]]];
    cperm[to] = cubie;
    const primary = CORNER_SLOTS[cubie][0];
    const landed = perm[primary];
    ctwist[to] = slots.indexOf(landed);
  }
  for (let to = 0; to < 12; to++) {
    const slots = EDGE_SLOTS[to];
    const cubie = edgeOf[inv[slots[0]]];
    eperm[to] = cubie;
    const primary = EDGE_SLOTS[cubie][0];
    const landed = perm[primary];
    eflip[to] = slots.indexOf(landed);
  }
  return { cperm, ctwist, eperm, eflip };
}

// All 18 moves, derived from the geometry.
export const MOVES = (() => {
  const out = [];
  for (let face = 0; face < 6; face++) {
    for (let power = 0; power < 3; power++) {
      out.push(cubieEffect(faceletPerm(face, power)));
    }
  }
  return out;
})();

export function moveName(m: number): string {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

export function parseMoves(text: string): number[] {
  const out: number[] = [];
  for (const tok of text.trim().split(/\s+/)) {
    if (!tok) continue;
    const face = FACES.indexOf(tok[0]);
    if (face < 0) throw new Error(`bad move ${tok}`);
    const power = tok.length === 1 ? 0 : tok[1] === '2' ? 1 : 2;
    out.push(face * 3 + power);
  }
  return out;
}

// ---------------------------------------------------------------- the cube

export class Cube {
  cp: Int8Array;
  co: Int8Array;
  ep: Int8Array;
  eo: Int8Array;
  constructor(o?: { cp: ArrayLike<number>; co: ArrayLike<number>; ep: ArrayLike<number>; eo: ArrayLike<number> }) {
    this.cp = o ? Int8Array.from(o.cp) : Int8Array.from([0, 1, 2, 3, 4, 5, 6, 7]);
    this.co = o ? Int8Array.from(o.co) : new Int8Array(8);
    this.ep = o ? Int8Array.from(o.ep) : Int8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    this.eo = o ? Int8Array.from(o.eo) : new Int8Array(12);
  }
  clone(): Cube {
    return new Cube(this);
  }
  turn(m: number): Cube {
    const mv = MOVES[m];
    const cp = new Int8Array(8);
    const co = new Int8Array(8);
    const ep = new Int8Array(12);
    const eo = new Int8Array(12);
    for (let to = 0; to < 8; to++) {
      const from = mv.cperm[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + mv.ctwist[to]) % 3;
    }
    for (let to = 0; to < 12; to++) {
      const from = mv.eperm[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + mv.eflip[to]) % 2;
    }
    this.cp = cp;
    this.co = co;
    this.ep = ep;
    this.eo = eo;
    return this;
  }
  apply(moves: number[]): Cube {
    for (const m of moves) this.turn(m);
    return this;
  }
  // Turn just the corners (for coordinate tables that only read cp/co).
  turnCorners(m: number): Cube {
    const mv = MOVES[m];
    const cp = new Int8Array(8);
    const co = new Int8Array(8);
    for (let to = 0; to < 8; to++) {
      const from = mv.cperm[to];
      cp[to] = this.cp[from];
      co[to] = (this.co[from] + mv.ctwist[to]) % 3;
    }
    this.cp = cp;
    this.co = co;
    return this;
  }
  // Turn just the edges (for coordinate tables that only read ep/eo).
  turnEdges(m: number): Cube {
    const mv = MOVES[m];
    const ep = new Int8Array(12);
    const eo = new Int8Array(12);
    for (let to = 0; to < 12; to++) {
      const from = mv.eperm[to];
      ep[to] = this.ep[from];
      eo[to] = (this.eo[from] + mv.eflip[to]) % 2;
    }
    this.ep = ep;
    this.eo = eo;
    return this;
  }
  isSolved(): boolean {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets(): string {
    const out = new Array<string>(54);
    for (let i = 0; i < 8; i++) {
      for (let n = 0; n < 3; n++) {
        out[CORNER_SLOTS[i][(n + this.co[i]) % 3]] = CORNER_LETTERS[this.cp[i]][n];
      }
    }
    for (let i = 0; i < 12; i++) {
      for (let n = 0; n < 2; n++) {
        out[EDGE_SLOTS[i][(n + this.eo[i]) % 2]] = EDGE_LETTERS[this.ep[i]][n];
      }
    }
    for (let f = 0; f < 6; f++) out[f * 9 + 4] = FACES[f];
    return out.join('');
  }
  static fromFacelets(s: string): Cube | null {
    if (s.length !== 54) return null;
    for (let f = 0; f < 6; f++) if (s[f * 9 + 4] !== FACES[f]) return null;
    const cube = new Cube();
    for (let i = 0; i < 8; i++) {
      const letters = CORNER_SLOTS[i].map((slot) => s[slot]).join('');
      let found = -1;
      for (let c = 0; c < 8; c++) {
        if ([0, 1, 2].some((r) => CORNER_LETTERS[c].slice(r) + CORNER_LETTERS[c].slice(0, r) === letters)) {
          found = c;
          break;
        }
      }
      if (found < 0) return null;
      cube.cp[i] = found;
      const primary = CORNER_LETTERS[found][0];
      cube.co[i] = CORNER_SLOTS[i].findIndex((slot) => s[slot] === primary);
    }
    for (let i = 0; i < 12; i++) {
      const letters = EDGE_SLOTS[i].map((slot) => s[slot]).join('');
      let found = -1;
      for (let e = 0; e < 12; e++) {
        if (EDGE_LETTERS[e] === letters || EDGE_LETTERS[e][1] + EDGE_LETTERS[e][0] === letters) {
          found = e;
          break;
        }
      }
      if (found < 0) return null;
      cube.ep[i] = found;
      const primary = EDGE_LETTERS[found][0];
      cube.eo[i] = EDGE_SLOTS[i].findIndex((slot) => s[slot] === primary);
    }
    if (cube.toFacelets() !== s) return null;
    return cube;
  }
}
