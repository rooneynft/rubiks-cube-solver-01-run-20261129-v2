// Solving from several viewpoints.
//
// The two-phase search treats U and D as special, so a cube that is awkward
// on the U/D axis can be easy on another axis. Conjugation by a rotation of
// the whole cube turns a hard axis into an easy one: rotate the cube, solve
// the rotated cube, and turn the solution back.
//
// A rotation moves the centres, which the facelet string's fixed centres do
// not allow, so the rotated cube is relabelled: each colour is renamed by the
// rotation's face map, which puts the centres back where they belong. The
// relabelled cube is a genuine cube state, solved by the same engine, and its
// solution maps back face by face (the inverse face map, same powers).

import { Cube } from './cube.ts';

const FACES = 'URFDLB';

// Where a facelet sits, from its face and number (same geometry as cube.ts).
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
const keyOf = (p: [number, number, number], d: [number, number, number]) =>
  `${p[0]},${p[1]},${p[2]}|${d[0]},${d[1]},${d[2]}`;
const AT: Map<string, number> = new Map();
for (let f = 0; f < 6; f++) {
  for (let n = 1; n <= 9; n++) {
    AT.set(keyOf(faceletPos(f, n), FACE_NORMAL[f]), f * 9 + (n - 1));
  }
}
const normalToFace = new Map(FACE_NORMAL.map((v, i) => [v.join(','), i]));

function applyMat(M: number[][], v: [number, number, number]): [number, number, number] {
  return [
    M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
    M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
    M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2],
  ];
}
function transpose(M: number[][]): number[][] {
  return [
    [M[0][0], M[1][0], M[2][0]],
    [M[0][1], M[1][1], M[2][1]],
    [M[0][2], M[1][2], M[2][2]],
  ];
}

// All 24 rotations of the cube, as 3x3 signed permutation matrices.
function* rotations(): Generator<number[][]> {
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  for (const p of perms) {
    let inv = 0;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (p[i] > p[j]) inv++;
    const pSign = inv % 2 === 0 ? 1 : -1;
    for (const s0 of [1, -1]) for (const s1 of [1, -1]) for (const s2 of [1, -1]) {
      if (pSign * s0 * s1 * s2 !== 1) continue;
      const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const s = [s0, s1, s2];
      for (let r = 0; r < 3; r++) M[r][p[r]] = s[r];
      yield M;
    }
  }
}

export interface View {
  // Where each facelet goes under the rotation.
  perm: number[];
  // Which face each face moves to (old face -> new face).
  faceMap: number[];
  // The inverse face map (new face -> old face), for mapping solutions back.
  invFaceMap: number[];
}

function viewOf(M: number[][]): View {
  const perm = new Array<number>(54);
  for (let f = 0; f < 6; f++) {
    for (let n = 1; n <= 9; n++) {
      const oldPos = f * 9 + (n - 1);
      const nc = applyMat(M, faceletPos(f, n));
      const nd = applyMat(M, FACE_NORMAL[f]);
      perm[oldPos] = AT.get(keyOf(nc, nd))!;
    }
  }
  const faceMap = new Array<number>(6);
  for (let f = 0; f < 6; f++) faceMap[f] = normalToFace.get(applyMat(M, FACE_NORMAL[f]).join(','))!;
  const inv = transpose(M);
  const invFaceMap = new Array<number>(6);
  for (let f = 0; f < 6; f++) invFaceMap[f] = normalToFace.get(applyMat(inv, FACE_NORMAL[f]).join(','))!;
  return { perm, faceMap, invFaceMap };
}

// The 24 views, the first one the identity.
export const VIEWS: View[] = [...rotations()].map(viewOf);

// Rotate a facelet string by a view's permutation.
export function rotateFacelets(s: string, perm: number[]): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[perm[i]] = s[i];
  return out.join('');
}

// Rename every colour by the view's face map.
export function relabel(s: string, faceMap: number[]): string {
  return [...s].map((ch) => FACES[faceMap[FACES.indexOf(ch)]]).join('');
}

// The cube as seen from a view: rotated, then relabelled so the centres read
// U, R, F, D, L, B again.
export function cubeFromView(facelets: string, view: View): Cube | null {
  return Cube.fromFacelets(relabel(rotateFacelets(facelets, view.perm), view.faceMap));
}

// Map a solution of the viewed cube back to the original cube: each move's
// face goes through the inverse face map, its power unchanged.
export function mapBack(moves: number[], view: View): number[] {
  return moves.map((m) => view.invFaceMap[Math.floor(m / 3)] * 3 + (m % 3));
}
