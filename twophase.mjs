// Kociemba's two-phase solver, written from scratch for this entry.
//
// Phase 1 brings the cube into the subgroup H = <U, D, R2, F2, L2, B2>:
// every corner and edge correctly oriented, and the four middle-slice edges
// inside the slice. Phase 2 then solves from inside H using only the ten
// moves of H.
//
// The search is an iterative-deepening depth-first search over both phases,
// guided by pruning tables (lower bounds on the remaining distance). It
// does NOT stop at the first solution: it keeps looking for shorter ones
// until a fixed NODE budget is spent. The budget counts search nodes, never
// the clock, so the solver is deterministic: the same cube always yields
// the same solution. If the budget runs out before any solution is found,
// the caller falls back to a first-solution search (still valid, just
// longer); validity is never sacrificed for length.
//
// Coordinates (all read off the cubie state, all with their own move
// tables built once at startup):
//   twist    corner orientation, base 3 over co[0..6]              (2,187)
//   flip     edge orientation, base 2 over eo[0..10]               (2,048)
//   slice    placement of the four middle-slice edges FR,FL,BL,BR  (11,880)
//            = combination rank of their slots (0..494) * 24
//            + permutation rank of their order (0..23)
//   corner6  placement of corners URF..DLF among the 8 slots      (20,160)
//   edge6    placement of edges UR..DF among the 8 U/D slots      (20,160)
//   edge3a   placement of edges UR,UF,UL among the 12 slots       (1,320)
//   edge3b   placement of edges UB,DR,DF among the 12 slots       (1,320)
//
// Pruning tables (breadth-first distances from solved):
//   sliceFlip / sliceTwist   phase 1: (flip|twist, slice position) -> moves
//   phase2Edge / phase2Corner phase 2: (edge6|corner6, slice order, parity)

import { Cube, moveName } from './cube.mjs';

// ---------------------------------------------------------------------------
// Small combinatorics
// ---------------------------------------------------------------------------

function binom(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
}

function factorial(n) {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

// Lehmer rank of `order`, a permutation of 0..k-1 (factorial number system).
function permRank(order) {
  const k = order.length;
  let rank = 0;
  for (let i = 0; i < k; i++) {
    let smaller = 0;
    for (let j = i + 1; j < k; j++) if (order[j] < order[i]) smaller++;
    rank = rank * (k - i) + smaller;
  }
  return rank;
}

// Inverse of permRank: the permutation of 0..k-1 with the given rank.
function permUnrank(rank, k) {
  const items = [];
  for (let i = 0; i < k; i++) items.push(i);
  const order = new Array(k);
  for (let i = 0; i < k; i++) {
    const f = factorial(k - 1 - i);
    const q = (rank / f) | 0;
    rank -= q * f;
    order[i] = items.splice(q, 1)[0];
  }
  return order;
}

// Combinadic rank of sorted 0-based slot positions p[0..k-1]:
// rank = sum of C(p[i], i+1).
function combRank(pos) {
  let rank = 0;
  for (let i = 0; i < pos.length; i++) rank += binom(pos[i], i + 1);
  return rank;
}

// Inverse of combRank: the sorted slot positions of the given rank.
function combUnrank(rank, n, k) {
  const pos = new Array(k);
  let rest = rank;
  let hi = n - 1;
  for (let i = k - 1; i >= 0; i--) {
    let p = i;
    while (p + 1 <= hi && binom(p + 1, i + 1) <= rest) p++;
    pos[i] = p;
    rest -= binom(p, i + 1);
    hi = p - 1;
  }
  return pos;
}

// ---------------------------------------------------------------------------
// Coordinates
// ---------------------------------------------------------------------------

// Orientation coordinates.
const twistGet = (cube) => {
  let v = 0;
  for (let i = 0; i < 7; i++) v = 3 * v + cube.co[i];
  return v;
};
const twistSet = (cube, v) => {
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    const o = v % 3;
    v = (v / 3) | 0;
    cube.co[i] = o;
    parity += o;
  }
  cube.co[7] = (3 - (parity % 3)) % 3;
};
const flipGet = (cube) => {
  let v = 0;
  for (let i = 0; i < 11; i++) v = 2 * v + cube.eo[i];
  return v;
};
const flipSet = (cube, v) => {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const o = v % 2;
    v = (v / 2) | 0;
    cube.eo[i] = o;
    parity += o;
  }
  cube.eo[11] = (2 - (parity % 2)) % 2;
};

// Subset coordinates: the placement of a chosen set of cubies.
// index = combRank(slots) * k! + permRank(order-in-slot-order).
//
// `fromEnd` ranks the combination from the END of the slot list instead of
// the start: the rank is combRank of the reversed, complemented slots
// (t[i] = n-1 - s[k-1-i]). The slice coordinate uses this so that the
// solved cube -- whose four slice edges sit in the LAST four slots -- has
// index 0, which is what the pruning tables' breadth-first search roots
// at. The other subset coordinates already have index 0 at solved with
// the plain ranking, so they use fromEnd = false.
function subsetIndex(perm, subset, fromEnd = false) {
  const k = subset.length;
  const isMember = new Uint8Array(perm.length);
  for (const c of subset) isMember[c] = 1;
  const rankOf = new Map();
  subset.forEach((c, i) => rankOf.set(c, i));
  const slots = [];
  const order = [];
  for (let s = 0; s < perm.length; s++) {
    if (isMember[perm[s]]) {
      slots.push(s);
      order.push(rankOf.get(perm[s]));
    }
  }
  const n = perm.length;
  const combo = fromEnd
    ? combRank(slots.map((_, i) => n - 1 - slots[k - 1 - i]))
    : combRank(slots);
  return combo * factorial(k) + permRank(order);
}

// Inverse of subsetIndex: place `subset` per the index, fill the remaining
// slots with the remaining cubies in increasing order, orientations zero.
function subsetPlace(perm, ori, subset, index, fromEnd = false) {
  const k = subset.length;
  const f = factorial(k);
  const a = (index / f) | 0;
  const b = index % f;
  const n = perm.length;
  const t = combUnrank(a, n, k);
  const slots = fromEnd ? t.map((_, i) => n - 1 - t[k - 1 - i]) : t;
  const order = permUnrank(b, k);
  const isSlot = new Uint8Array(perm.length);
  const used = new Uint8Array(perm.length);
  for (let i = 0; i < k; i++) {
    perm[slots[i]] = subset[order[i]];
    ori[slots[i]] = 0;
    isSlot[slots[i]] = 1;
    used[subset[order[i]]] = 1;
  }
  let r = 0;
  for (let s = 0; s < perm.length; s++) {
    if (isSlot[s]) continue;
    while (used[r]) r++;
    perm[s] = r;
    ori[s] = 0;
    used[r] = 1;
  }
}

// Parity of the corner permutation (0 even, 1 odd). A quarter turn flips it,
// a half turn leaves it.
function cornerParity(cube) {
  let s = 0;
  for (let i = 7; i >= 1; i--) {
    for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  }
  return s % 2;
}
const parityAfter = (parity, m) => (m % 3 === 1 ? parity : parity ^ 1);

// ---------------------------------------------------------------------------
// Sizes
// ---------------------------------------------------------------------------

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 11880;      // slice-edge placement (495 positions * 24 orders)
const N_SLICE_POS = 495;    // positions of the four slice edges
const N_SLICE_ORD = 24;     // orders of the four slice edges
const N_CORNER6 = 20160;    // corners 0..5 among the 8 slots
const N_EDGE6 = 20160;      // edges 0..5 among the 8 U/D slots
const N_EDGE3 = 1320;       // edges 0..2 (or 3..5) among the 12 slots
const N_MERGE = 336;        // edge3 values reachable inside H (56 * 6)
const N_PARITY = 2;

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Moves allowed after a move of face `last` (6 = none yet): every face
// except `last` itself, and except the face opposite `last` when `last` is
// one of D, L, B -- opposite faces commute, so only one order (U then D,
// R then L, F then B) is ever tried, never the reverse.
function movesAfter(last, pool) {
  const out = [];
  for (let face = 0; face < 6; face++) {
    if (last !== 6 && (face === last || (last >= 3 && face === last - 3))) continue;
    for (let p = 0; p < 3; p++) {
      const m = face * 3 + p;
      if (pool === null || pool.includes(m)) out.push(m);
    }
  }
  return out;
}
const NEXT1 = Array.from({ length: 7 }, (_, last) => Int8Array.from(movesAfter(last, null)));
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(movesAfter(last, MOVES2)));

// ---------------------------------------------------------------------------
// Tables (built once, at first use)
// ---------------------------------------------------------------------------

const T = { ready: false };

// Move table for one coordinate: table[value * 18 + move] = new value.
// Built by setting a scratch cube to each value, then walking the 18 moves
// cumulatively (four quarter turns of a face return to the start, so no
// reset is needed between the three powers of one face).
function buildMoveTable(size, set, get) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let v = 0; v < size; v++) {
    set(cube, v);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) {
        cube.multiplyBasic(f);
        table[v * 18 + f * 3 + p] = get(cube);
      }
      cube.multiplyBasic(f);
    }
  }
  return table;
}

// Pruning table by breadth-first search from solved (index 0).
// `moves` is the list of move numbers to expand with; `next(i, m)` gives
// the neighbour of coordinate i under move m.
function buildPruning(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = [0];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d = table[cur];
    for (const m of moves) {
      const nxt = next(cur, m);
      if (table[nxt] === 255) {
        table[nxt] = d + 1;
        queue.push(nxt);
      }
    }
  }
  return table;
}

// Merge table: from the placements of edges 0..2 and 3..5 (each < 336, i.e.
// inside the first eight slots, as they are in H) to the placement of
// edges 0..5, or -1 when the two placements overlap (never in H).
function buildMerge() {
  const merge = new Int32Array(N_MERGE * N_MERGE);
  for (let x = 0; x < N_MERGE; x++) {
    for (let y = 0; y < N_MERGE; y++) {
      const slotsA = combUnrank((x / 6) | 0, 12, 3);
      const orderA = permUnrank(x % 6, 3);
      const slotsB = combUnrank((y / 6) | 0, 12, 3);
      const orderB = permUnrank(y % 6, 3);
      // The six slots, in order, and which cubie sits in each.
      const at = new Map();
      let clash = false;
      for (let i = 0; i < 3; i++) {
        if (at.has(slotsA[i])) clash = true;
        at.set(slotsA[i], orderA[i]);
      }
      for (let i = 0; i < 3; i++) {
        if (at.has(slotsB[i])) clash = true;
        at.set(slotsB[i], 3 + orderB[i]);
      }
      if (clash) {
        merge[x * N_MERGE + y] = -1;
        continue;
      }
      const slots = [...at.keys()].sort((a, b) => a - b);
      const order = slots.map((s) => at.get(s));
      merge[x * N_MERGE + y] = combRank(slots) * factorial(6) + permRank(order);
    }
  }
  return merge;
}

export function initTables() {
  if (T.ready) return T;
  T.twistMove = buildMoveTable(N_TWIST, (c, v) => twistSet(c, v), twistGet);
  T.flipMove = buildMoveTable(N_FLIP, (c, v) => flipSet(c, v), flipGet);
  T.sliceMove = buildMoveTable(N_SLICE, (c, v) => subsetPlace(c.ep, c.eo, [8, 9, 10, 11], v, true), (c) => subsetIndex(c.ep, [8, 9, 10, 11], true));
  T.corner6Move = buildMoveTable(N_CORNER6, (c, v) => subsetPlace(c.cp, c.co, [0, 1, 2, 3, 4, 5], v), (c) => subsetIndex(c.cp, [0, 1, 2, 3, 4, 5]));
  T.edge6Move = buildMoveTable(N_EDGE6, (c, v) => subsetPlace(c.ep, c.eo, [0, 1, 2, 3, 4, 5], v), (c) => subsetIndex(c.ep, [0, 1, 2, 3, 4, 5]));
  T.edge3aMove = buildMoveTable(N_EDGE3, (c, v) => subsetPlace(c.ep, c.eo, [0, 1, 2], v), (c) => subsetIndex(c.ep, [0, 1, 2]));
  T.edge3bMove = buildMoveTable(N_EDGE3, (c, v) => subsetPlace(c.ep, c.eo, [3, 4, 5], v), (c) => subsetIndex(c.ep, [3, 4, 5]));
  T.merge = buildMerge();
  const allMoves = Array.from({ length: 18 }, (_, m) => m);
  // Phase 1: (orientation, slice position). The slice coordinate's order
  // part is irrelevant here, so the transition fixes it at 0 and reads the
  // new position back out of the slice move table.
  T.sliceTwist = buildPruning(N_SLICE_POS * N_TWIST, allMoves, (i, m) => {
    const slicePos = i % N_SLICE_POS;
    const twist = (i / N_SLICE_POS) | 0;
    return T.twistMove[twist * 18 + m] * N_SLICE_POS + ((T.sliceMove[slicePos * N_SLICE_ORD * 18 + m] / N_SLICE_ORD) | 0);
  });
  T.sliceFlip = buildPruning(N_SLICE_POS * N_FLIP, allMoves, (i, m) => {
    const slicePos = i % N_SLICE_POS;
    const flip = (i / N_SLICE_POS) | 0;
    return T.flipMove[flip * 18 + m] * N_SLICE_POS + ((T.sliceMove[slicePos * N_SLICE_ORD * 18 + m] / N_SLICE_ORD) | 0);
  });
  // Phase 2: (placement, slice order, parity). Inside H the slice edges
  // stay in the slice, so the slice coordinate equals its order part (< 24).
  T.phase2Corner = buildPruning(N_SLICE_ORD * N_CORNER6 * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const sliceOrd = ((i / 2) | 0) % N_SLICE_ORD;
    const c = (i / 2 / N_SLICE_ORD) | 0;
    return (T.corner6Move[c * 18 + m] * N_SLICE_ORD + T.sliceMove[sliceOrd * 18 + m]) * 2 + parityAfter(parity, m);
  });
  T.phase2Edge = buildPruning(N_SLICE_ORD * N_EDGE6 * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const sliceOrd = ((i / 2) | 0) % N_SLICE_ORD;
    const c = (i / 2 / N_SLICE_ORD) | 0;
    return (T.edge6Move[c * 18 + m] * N_SLICE_ORD + T.sliceMove[sliceOrd * 18 + m]) * 2 + parityAfter(parity, m);
  });
  T.ready = true;
  return T;
}

// ---------------------------------------------------------------------------
// The search
// ---------------------------------------------------------------------------

/**
 * The shortest solution of `cube` the search finds within `maxLength`
 * moves and `nodeBudget` search nodes. It keeps searching after its first
 * solution for shorter ones until the node budget is spent (or `first`
 * stops it at the first solution). Returns {moves, nodes}; moves is null
 * when no solution within maxLength was found.
 *
 * Deterministic: the budget counts nodes, never the clock, and every
 * iteration order is fixed, so the same cube always gives the same moves.
 */
export function solveCube(cube, { maxLength = 22, nodeBudget = 10_000_000, first = false } = {}) {
  initTables();
  const flip0 = flipGet(cube);
  const twist0 = twistGet(cube);
  const slice0 = subsetIndex(cube.ep, [8, 9, 10, 11], true);
  const slicePos0 = (slice0 / N_SLICE_ORD) | 0;
  const parity0 = cornerParity(cube);
  const corner6_0 = subsetIndex(cube.cp, [0, 1, 2, 3, 4, 5]);
  const edge3a0 = subsetIndex(cube.ep, [0, 1, 2]);
  const edge3b0 = subsetIndex(cube.ep, [3, 4, 5]);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip, twist, slicePos) =>
    Math.max(T.sliceFlip[N_SLICE_POS * flip + slicePos], T.sliceTwist[N_SLICE_POS * twist + slicePos]);
  const dist2 = (edge6, corner6, sliceOrd, parity) =>
    Math.max(
      T.phase2Edge[(N_SLICE_ORD * edge6 + sliceOrd) * 2 + parity],
      T.phase2Corner[(N_SLICE_ORD * corner6 + sliceOrd) * 2 + parity],
    );

  function phase2(depth, togo, edge6, corner6, sliceOrd, parity, lastFace) {
    if (++spent > nodeBudget) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(edge6, corner6, sliceOrd, parity) === 0;
    if (dist2(edge6, corner6, sliceOrd, parity) > togo) return false;
    const next = NEXT2[lastFace];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (
        phase2(
          depth + 1,
          togo - 1,
          T.edge6Move[edge6 * 18 + m],
          T.corner6Move[corner6 * 18 + m],
          T.sliceMove[sliceOrd * 18 + m],
          parityAfter(parity, m),
          (m / 3) | 0,
        )
      ) {
        return true;
      }
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let corner6 = corner6_0;
    let sliceCoord = slice0;
    let parity = parity0;
    let edge3a = edge3a0;
    let edge3b = edge3b0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      corner6 = T.corner6Move[corner6 * 18 + m];
      sliceCoord = T.sliceMove[sliceCoord * 18 + m];
      parity = parityAfter(parity, m);
      edge3a = T.edge3aMove[edge3a * 18 + m];
      edge3b = T.edge3bMove[edge3b * 18 + m];
    }
    const edge6 = T.merge[edge3a * N_MERGE + edge3b];
    const lastFace = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(edge6, corner6, sliceCoord, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, edge6, corner6, sliceCoord, parity, lastFace)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slicePos, lastFace) {
    if (++spent > nodeBudget) {
      stop = true;
      return;
    }
    if (togo === 0) {
      // In H: run phase 2, unless the last phase-1 move already belongs to
      // H -- then the same solution is found from the shorter phase-1
      // prefix (a phase-2 move maps H to H, so the prefix is in H too),
      // and trying it again would only duplicate work.
      if (dist1(flip, twist, slicePos) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) {
        startPhase2(depth);
      }
      return;
    }
    if (dist1(flip, twist, slicePos) > togo) return;
    const next = NEXT1[lastFace];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1,
        togo - 1,
        T.flipMove[flip * 18 + m],
        T.twistMove[twist * 18 + m],
        (T.sliceMove[slicePos * N_SLICE_ORD * 18 + m] / N_SLICE_ORD) | 0,
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) {
    phase1(0, d1, flip0, twist0, slicePos0, 6);
  }
  return { moves: best, nodes: nodeBudget === Infinity ? spent : Math.min(spent, nodeBudget) };
}

// Re-exported for the harness / tests.
export { moveName };
export const TABLES = T;
export const COORDS = {
  twistGet,
  twistSet,
  flipGet,
  flipSet,
  subsetIndex,
  subsetPlace,
  cornerParity,
  parityAfter,
};
export const SIZES = {
  N_TWIST,
  N_FLIP,
  N_SLICE,
  N_SLICE_POS,
  N_SLICE_ORD,
  N_CORNER6,
  N_EDGE6,
  N_EDGE3,
  N_MERGE,
  N_PARITY,
};
