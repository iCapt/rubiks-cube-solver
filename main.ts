// Rubik's Cube solver entry: an extended two-phase search.
//
// Reads /input/<id>/cube.txt (or $MAKEFUN_INPUT_DIR) and writes
// /output/<id>/solution.txt (or $MAKEFUN_OUTPUT_DIR) for every instance in
// one run. Each cube is solved with a fixed NODE budget of 10,000,000
// search nodes -- the budget counts work, never the clock, so two runs on
// the same set write byte-identical answers. If the budget ever runs out
// before a solution is found, the solver falls back to a first-solution
// search (still valid, just longer); validity is never sacrificed.
//
// Node 22 runs this file as it is (plain JavaScript in a .ts file, no type
// syntax, no imports beyond node:fs / node:path and the solver's own
// modules, which live beside it in this repository).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { solveCube } from './twophase.mjs';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Search nodes per cube. 10,000,000 nodes cost ~0.6 s per cube on one CPU,
// ~8 s for a whole set of ten -- far inside the 60 s wall budget, with
// room for a grader CPU several times slower.
const NODE_BUDGET = 10_000_000;

for (const id of readdirSync(INPUT_DIR).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(id + '/cube.txt names no cube');
  let result = solveCube(cube, { maxLength: 22, nodeBudget: NODE_BUDGET });
  if (result.moves === null) {
    // Budget exhausted with no solution yet: take the first solution the
    // two-phase search finds (fast, ~1M nodes worst case).
    result = solveCube(cube, { maxLength: 22, nodeBudget: Infinity, first: true });
  }
  if (result.moves === null) {
    result = solveCube(cube, { maxLength: 30, nodeBudget: Infinity, first: true });
  }
  if (result.moves === null) throw new Error(id + ': no solution found');
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), result.moves.map(moveName).join(' ') + '\n');
}
