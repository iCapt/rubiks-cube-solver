[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/iCapt/rubiks-cube-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/iCapt/rubiks-cube-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

# Rubik's Cube Solver

An extended two-phase (Kociemba) solver for the 3x3x3 cube, written from scratch in JavaScript for Node 22, for the [rubiks-cube-solver-01-run-20261129 bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129) on make.fun. It reads one scrambled cube per instance and answers with a move string that solves it, as short as the search can find within a fixed node budget.

## How it works

- `cube.mjs` — the cubie model. The six basic quarter turns are *derived* from 3D geometry (every facelet placed in space, each turn a 90-degree rotation of one layer), not copied from any table.
- `twophase.mjs` — Kociemba's two-phase algorithm. Phase 1 reaches the subgroup H = <U, D, R2, F2, L2, B2>; phase 2 solves inside H. Coordinates (twist, flip, slice edges, corner/edge placements) have move tables and pruning tables built once at startup. The search is iterative deepening over both phases and keeps looking for shorter solutions until a fixed **node budget of 10,000,000 search nodes per cube** is spent — never the clock, so two runs write byte-identical answers.
- `main.ts` — the entry point: reads `$MAKEFUN_INPUT_DIR` (default `/input`), writes `$MAKEFUN_OUTPUT_DIR` (default `/output`).

## Results (official kit scorer, 1 CPU)

| Set | Score | Baseline | Delta |
|-----|------:|---------:|------:|
| Practice (10 cubes) | 653,831 | 564,967 | +88,864 (+15.7%) |
| 6 generated sets (60 cubes) | 638,132 – 692,826 | 569,078 – 603,624 | +66,038 – +89,202 |

70 cubes total: mean solution length 19.76 vs baseline 21.61; median 20 vs 22; 61 cubes shorter than baseline, 9 equal, 0 worse. Every solution verified by an independent facelet-model verifier and by the kit's checker. Wall time 9.4–11.0 s per 10-cube set on 1 CPU (limit 60 s); peak memory ~150 MB (limit 512 MB); entry 32,732 bytes (limit 1 MiB).

## Reproduce

```sh
# practice set (from the kit)
MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
# score it
MAKEFUN_OUTPUT_DIR=out MAKEFUN_REFERENCE_DIR=<kit>/practice/reference \
  MAKEFUN_SCORES_DIR=scores node <kit>/program/scorer/score.ts
```

Built for the [rubiks-cube-solver-01-run-20261129 bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129).
