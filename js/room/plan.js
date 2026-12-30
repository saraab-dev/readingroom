// The library's plan, in metres: where things stand, and where you sit, stand and look from. x to the right, y up, z towards
// the door you come in by. The building (house.js, furniture.js…), the cameras (views.js) and the light (tools/bake.mjs) all
// go by it.
import { Matrix4, Vector3 } from 'three';
import { place } from './kit.js';

export const ROOM = { x: 2.5, back: -2.6, front: 2.4, h: 3.35, wall: 0.18 };
export const DOOR = { x0: -0.56, x1: 0.46, h: 2.2, t: 0.05, open: 1.74 }; // hinged at x0, on the room's side
export const HALL = { x: 1.75, end: 6.2, h: 2.95 };
export const WINDOW = { w: 0.74, sill: 0.95, spring: 1.95 }; // half its width; the arch is a half circle on top
export const SUN = new Vector3(0.2, 0.62, -0.86).normalize(); // towards it

export const SHELF = { from: 0.12, pitch: 0.355, count: 7, board: 0.026, depth: 0.3, h: 2.72 };
// the bookcases' fronts, corner to corner, from the window round either side
const LEFT = [[-1.02, -2.27], [-1.84, -1.98], [-2.16, -1.18], [-2.18, -0.3], [-2.18, 0.58]];
const RIGHT = [[1.76, -1.93], [1.04, -2.27]].reverse();
export const CASES = [];
for (const [side, line] of [[-1, LEFT], [1, [...RIGHT, [2.14, -1.42]]]])
  for (let i = 0; i < line.length - 1; i++) {
    // (seen from the room, its left end first)
    const [a, b] = side < 0 ? [line[i + 1], line[i]] : [line[i], line[i + 1]];
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
    CASES.push({ side, w, m: place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(-(b[1] - a[1]), b[0] - a[0])) });
  }

export const shelfY = (row) => SHELF.from + SHELF.pitch * row;
/** The shelves your own books stand on: in the case beside the window, at the height of your eyes first. */
export const MINE = { bay: 0, rows: [3, 4, 2, 1] };

export const CHAIR = place(-1.18, 0, -0.7, 0.86);
export const TABLE = [-0.3, 0, -1.72];
export const SPEAKER = place(-0.17, 0.66, -1.64, 0.12);
// the desk stands with its back to the right-hand wall; in its own frame you sit at +z, and x runs from your left to your right
export const DESK = place(2.13, 0, -0.52, -Math.PI / 2);
export const DESK_TOP = 0.76;

// Where the open book lies: its middle, x across, y up the page, z off it.
const tilt = (deg) => (-Math.PI / 2) + (deg * Math.PI) / 180;
export const LAP_TILT = 34;
export const STAND_TILT = 24;
/** on the blanket over your knees */
export const LAP = CHAIR.clone().multiply(place(0, 0.735, 0.5, Math.PI, tilt(LAP_TILT)));
/** on the stand */
export const STAND = DESK.clone().multiply(place(-0.1, DESK_TOP + 0.115, -0.03, 0, tilt(STAND_TILT)));
export const CM = 0.0105; // one centimetre of a book, as large as it is here

/** How Folio's own shelf (js/shelf.js: the plank's top at y −9.35, the spines at z −36) stands in this room: on your shelf. */
export const SHELF_CM = 0.0112;
export const MY_SHELF = CASES[MINE.bay].m
  .clone()
  .multiply(place(0, shelfY(MINE.rows[0]) + SHELF.board / 2, -0.035))
  .multiply(new Matrix4().makeScale(SHELF_CM, SHELF_CM, SHELF_CM))
  .multiply(new Matrix4().makeTranslation(0, 9.35, 36));
