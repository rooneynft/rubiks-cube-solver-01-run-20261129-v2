// Rubiks-cube-solver v2: answer all ten instances in one run.
//
// For each cube: first take a guaranteed solution (the engine's first answer
// on the cube as given), then try the cube from other viewpoints and keep the
// shortest solution found. Everything is budgeted in search nodes, never in
// wall-clock time, so two runs write the same bytes.
//
// Usage: MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
// (without the variables it reads /input and writes /output, as the harness
// mounts them).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.ts';
import { initTables, solve } from './engine.ts';
import { VIEWS, cubeFromView, mapBack } from './orient.ts';

// How many viewpoints to try (the first is the cube as given) and how many
// search nodes each viewpoint may spend looking for a shorter solution.
// Overridable for testing via RUBIKS_VIEWS / RUBIKS_NODES.
// Tuned on the practice set: 10 views x 3.5M nodes scores 706,888 in ~36s
// (limit 60s). The full corner-permutation phase-2 table and the combined
// twist-flip phase-1 table make each node count for more than in v1.
// 3.5M is the smallest per-view budget that still finds the practice set's
// hardest breakthrough (a 16-move solution that needs ~3.5M nodes to surface).
//
// OPTIMASI WAKTU (v2-opt): 10 view -> 6 view. VIEWS[0..9] isinya 4 rotasi
// sumbu U/D (v0-v3) + 4 rotasi sumbu B/F (v4-v7) + 2 rotasi sumbu R/L
// (v8-v9). Rotasi dalam satu sumbu hampir redundan: sumbu yang sama berarti
// subgroup G1 yang sama (cuma relabel sisi), jadi hasil pencariannya hampir
// identik — di practice set, tiap kubus best-nya selalu ketemu di salah satu
// dari 2 rotasi pertama tiap sumbu. Pakai 2 rotasi per sumbu (v0,v1,v4,v5,
// v8,v9): skor practice tetap 706,888, tapi node turun 40% (350M -> 210M).
// Risiko: di set final (hidden), breakthrough bisa saja cuma ada di rotasi
// yang dibuang (v2,v3,v6,v7) — tapi dalam satu sumbu hasil rotasi-rotasi
// itu berkorelasi kuat (biasanya identik, selisih 0-1 langkah), jadi risiko
// kehilangan breakthrough penuh kecil.
const VIEW_INDICES = [0, 1, 4, 5, 8, 9];
const N_VIEWS = Number(process.env.RUBIKS_VIEWS ?? VIEW_INDICES.length);
const NODES_PER_VIEW = Number(process.env.RUBIKS_NODES ?? 3_500_000);
// The safety pass may spend this many nodes finding any solution at all.
const SAFETY_NODES = 20_000_000;

function solveCube(facelets: string): number[] {
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) throw new Error('cube.txt names no cube');
  // Safety: a first solution on the cube as given, so there is always an
  // answer to write even if no viewpoint improves on it.
  let best = solve(cube, { maxLength: 22, first: true, nodes: SAFETY_NODES }).moves;
  // Improvement: the same search from other viewpoints, keeping the shortest.
  for (let k = 0; k < N_VIEWS; k++) {
    const view = VIEWS[VIEW_INDICES[k]];
    const viewed = cubeFromView(facelets, view);
    if (viewed === null) continue;
    const sol = solve(viewed, { maxLength: 22, first: false, nodes: NODES_PER_VIEW }).moves;
    if (sol) {
      const back = mapBack(sol, view);
      if (best === null || back.length < best.length) best = back;
    }
  }
  if (best === null) throw new Error('no solution found');
  return best;
}

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
initTables();
for (const id of readdirSync(I).sort()) {
  const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const moves = solveCube(facelets);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
