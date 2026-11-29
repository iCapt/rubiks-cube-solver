// Cubie model of the 3x3x3 cube.
//
// Written from scratch for this entry. The cube's geometry is derived from
// first principles: every facelet is placed in 3D space, and each quarter
// turn is a 90-degree rotation of one layer about its face's outward axis.
// The six basic moves below are COMPUTED from that geometry (see the
// derivation at the bottom of this file), not copied from any table.
//
// Facelet layout (Kociemba order): index = face * 9 + row * 3 + col, with
// faces U, R, F, D, L, B in that order. Each face is pictured as seen from
// outside the cube, U on top; in U's picture F is at the bottom, in D's
// picture F is at the top. The solved cube is therefore
// 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'.
//
// 3D axes: x to the right, y up, z toward the front (F). A facelet is a
// sticker: a position (x, y, z) on the cube's surface plus its outward
// normal (which face it belongs to).

export const FACES = 'URFDLB';

// ---------------------------------------------------------------------------
// 3D geometry of the 54 facelets
// ---------------------------------------------------------------------------

// faceletGeom(face, row, col) -> [x, y, z, nx, ny, nz]: the sticker's centre
// in cube coordinates and its outward normal.
//
//   U: row 0 sits at the B side (z = -1), row 2 at the F side (z = +1);
//      col 0 at the L side (x = -1), col 2 at the R side.
//   R: pictured from the right, U on top, F on the picture's left:
//      col 0 at the F side (z = +1), col 2 at the B side.
//   F: pictured from the front, U on top, R on the picture's right.
//   D: pictured from below, F at the top of the picture: row 0 at the F
//      side (z = +1), row 2 at the B side; col 0 at the L side.
//   L: pictured from the left, U on top, F on the picture's right:
//      col 0 at the B side (z = -1), col 2 at the F side.
//   B: pictured from behind, U on top, R on the picture's left:
//      col 0 at the R side (x = +1), col 2 at the L side.
function faceletGeom(face, row, col) {
  switch (face) {
    case 0: return [col - 1, 1, row - 1, 0, 1, 0];    // U
    case 1: return [1, 1 - row, 1 - col, 1, 0, 0];    // R
    case 2: return [col - 1, 1 - row, 1, 0, 0, 1];    // F
    case 3: return [col - 1, -1, 1 - row, 0, -1, 0];  // D
    case 4: return [-1, 1 - row, col - 1, -1, 0, 0];  // L
    case 5: return [1 - col, 1 - row, -1, 0, 0, -1];  // B
    default: throw new Error('faceletGeom: no face ' + face);
  }
}

const GEOM = [];             // GEOM[i] = [x, y, z, nx, ny, nz] of facelet i
const GEOM_KEY = new Map();  // "x,y,z,nx,ny,nz" -> facelet index
for (let face = 0; face < 6; face++) {
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const g = faceletGeom(face, row, col);
      const i = face * 9 + row * 3 + col;
      GEOM[i] = g;
      GEOM_KEY.set(g.join(','), i);
    }
  }
}

// A clockwise quarter turn of a face, seen from outside that face, is a
// -90 degree rotation about the face's outward axis. Each entry rotates a
// 3D vector (x, y, z) by that amount.
const ROTATE = [
  (x, y, z) => [-z, y, x],  // U: about +y by -90 deg
  (x, y, z) => [x, z, -y],  // R: about +x by -90 deg
  (x, y, z) => [y, -x, z],  // F: about +z by -90 deg
  (x, y, z) => [z, y, -x],  // D: about -y by -90 deg (= +y by +90)
  (x, y, z) => [x, -z, y],  // L: about -x by -90 deg (= +x by +90)
  (x, y, z) => [-y, x, z],  // B: about -z by -90 deg (= +z by +90)
];

// The layer a face turns: [axis, value] with axis 0 = x, 1 = y, 2 = z.
const LAYER = [[1, 1], [0, 1], [2, 1], [1, -1], [0, -1], [2, -1]];

// FACE_PERM[f][i] = the facelet index a sticker at i moves to under a
// clockwise quarter turn of face f (identity outside the layer).
const FACE_PERM = [];
for (let f = 0; f < 6; f++) {
  const perm = new Array(54);
  const [axis, value] = LAYER[f];
  const rot = ROTATE[f];
  for (let i = 0; i < 54; i++) {
    const [x, y, z, nx, ny, nz] = GEOM[i];
    if ([x, y, z][axis] !== value) {
      perm[i] = i;
      continue;
    }
    const [px, py, pz] = rot(x, y, z);
    const [qx, qy, qz] = rot(nx, ny, nz);
    const j = GEOM_KEY.get([px, py, pz, qx, qy, qz].join(','));
    if (j === undefined) throw new Error('rotation moved a sticker off the cube');
    perm[i] = j;
  }
  FACE_PERM.push(perm);
}

// ---------------------------------------------------------------------------
// Cubies: corners and edges
// ---------------------------------------------------------------------------

// Corners in the order URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB. Each entry
// lists the corner's three facelets: the U/D facelet first, then the other
// two in the order of the corner's colour name (e.g. URF: U, R, F).
const CORNER_FACELETS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CORNER_COLOURS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];

// Edges in the order UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR. Each
// entry lists the edge's two facelets: the U/D facelet first for the eight
// U/D edges, the F/B facelet first for the four middle-slice edges.
const EDGE_FACELETS = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const EDGE_COLOURS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The cubie state a 54-letter facelet array describes, or null when no cube
// can have those facelets. cp[i] / ep[i] is the cubie at position i,
// co[i] / eo[i] its orientation (0 when its U/D -- or F/B for slice edges --
// colour sits on the U/D -- or F/B -- facelet of its position).
function parseFacelets(facelets) {
  const cp = new Array(8);
  const co = new Array(8);
  for (let i = 0; i < 8; i++) {
    const slots = CORNER_FACELETS[i];
    const cols = [facelets[slots[0]], facelets[slots[1]], facelets[slots[2]]];
    // Orientation: the slot holding the U/D colour.
    let ori = 0;
    while (ori < 3 && cols[ori] !== 'U' && cols[ori] !== 'D') ori++;
    if (ori === 3) return null;
    const name = cols[ori] + cols[(ori + 1) % 3] + cols[(ori + 2) % 3];
    const j = CORNER_COLOURS.indexOf(name);
    if (j < 0) return null;
    cp[i] = j;
    co[i] = ori;
  }
  const ep = new Array(12);
  const eo = new Array(12);
  for (let i = 0; i < 12; i++) {
    const slots = EDGE_FACELETS[i];
    const a = facelets[slots[0]];
    const b = facelets[slots[1]];
    let j = EDGE_COLOURS.indexOf(a + b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOURS.indexOf(b + a);
      o = 1;
    }
    if (j < 0) return null;
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

// The facelet string of a cubie state.
function cubiesToFacelets(cp, co, ep, eo) {
  const out = new Array(54);
  for (let f = 0; f < 6; f++) out[f * 9 + 4] = FACES[f];
  for (let i = 0; i < 8; i++) {
    const name = CORNER_COLOURS[cp[i]];
    for (let n = 0; n < 3; n++) out[CORNER_FACELETS[i][(n + co[i]) % 3]] = name[n];
  }
  for (let i = 0; i < 12; i++) {
    const name = EDGE_COLOURS[ep[i]];
    for (let n = 0; n < 2; n++) out[EDGE_FACELETS[i][(n + eo[i]) % 2]] = name[n];
  }
  return out.join('');
}

function solvedFacelets() {
  const s = [];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 9; k++) s.push(FACES[f]);
  return s;
}

// The six basic quarter turns as cubie states: apply a face's facelet
// permutation to the solved cube and read off the cubies. This is where the
// geometry above becomes the move tables the solver uses.
export const BASIC = [];
for (let f = 0; f < 6; f++) {
  const after = new Array(54);
  const perm = FACE_PERM[f];
  const solved = solvedFacelets();
  for (let i = 0; i < 54; i++) after[perm[i]] = solved[i];
  const parsed = parseFacelets(after);
  if (parsed === null) throw new Error('deriving the basic move of face ' + FACES[f] + ' failed');
  BASIC.push(parsed);
}

// Scratch arrays for the in-place multiply (no allocation in the hot loop).
const TMP_CP = new Array(8);
const TMP_CO = new Array(8);
const TMP_EP = new Array(12);
const TMP_EO = new Array(12);

/** A cube in cubie form: cp/co (8 corners), ep/eo (12 edges). */
export class Cube {
  constructor() {
    this.cp = [0, 1, 2, 3, 4, 5, 6, 7];
    this.co = [0, 0, 0, 0, 0, 0, 0, 0];
    this.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    this.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }

  reset() {
    for (let i = 0; i < 8; i++) {
      this.cp[i] = i;
      this.co[i] = 0;
    }
    for (let i = 0; i < 12; i++) {
      this.ep[i] = i;
      this.eo[i] = 0;
    }
    return this;
  }

  copyFrom(o) {
    for (let i = 0; i < 8; i++) {
      this.cp[i] = o.cp[i];
      this.co[i] = o.co[i];
    }
    for (let i = 0; i < 12; i++) {
      this.ep[i] = o.ep[i];
      this.eo[i] = o.eo[i];
    }
    return this;
  }

  clone() {
    return new Cube().copyFrom(this);
  }

  /**
   * Compose this cube with a basic quarter turn: this <- this * move.
   * The cubie landing at position `to` comes from position move.cp[to] in
   * this cube, carrying this cube's orientation there plus the twist the
   * move itself applies at `to`.
   */
  multiplyBasic(f) {
    const m = BASIC[f];
    for (let i = 0; i < 8; i++) {
      TMP_CP[i] = this.cp[m.cp[i]];
      TMP_CO[i] = (this.co[m.cp[i]] + m.co[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      TMP_EP[i] = this.ep[m.ep[i]];
      TMP_EO[i] = (this.eo[m.ep[i]] + m.eo[i]) % 2;
    }
    for (let i = 0; i < 8; i++) {
      this.cp[i] = TMP_CP[i];
      this.co[i] = TMP_CO[i];
    }
    for (let i = 0; i < 12; i++) {
      this.ep[i] = TMP_EP[i];
      this.eo[i] = TMP_EO[i];
    }
    return this;
  }

  /** Apply move number m (face * 3 + power: 0 quarter, 1 half, 2 counter-quarter). */
  turn(m) {
    const f = (m / 3) | 0;
    const times = (m % 3) + 1;
    for (let k = 0; k < times; k++) this.multiplyBasic(f);
    return this;
  }

  /** Apply a list of move numbers. */
  apply(moves) {
    for (const m of moves) this.turn(m);
    return this;
  }

  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }

  /** The facelet string (Kociemba order). */
  toFacelets() {
    return cubiesToFacelets(this.cp, this.co, this.ep, this.eo);
  }

  /** The cube a facelet string names, or null when it names no cube. */
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const parsed = parseFacelets(s.split(''));
    if (parsed === null) return null;
    const c = new Cube();
    c.cp = parsed.cp;
    c.co = parsed.co;
    c.ep = parsed.ep;
    c.eo = parsed.eo;
    // Round trip: the parsed cube must reproduce the facelets exactly
    // (this also rejects duplicate cubies).
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

/** The name of move number m: U, U2, U', R, ... */
export const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

/** A move string (moves separated by white space) as move numbers, or null when a token is no move. */
export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}
