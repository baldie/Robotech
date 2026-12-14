// The glass-in-its-frames checks (#933), shared by three test files (#472):
//
//   glassFrames.test.ts               a sample of the city's buildings, in
//                                     `npm run ci:fast`;
//   glassFrames.city1.sweep.test.ts   every building of city 1, and
//   glassFrames.city7.sweep.test.ts   of city 7 (one per file, #1116), in
//                                     `npm test`, `npm run ci` and CI's
//                                     `ci sweep` jobs.
//
// Up close, David saw daylight between the panes and their frames: the
// city's shader clears a window to the pixel, and the inside's pane stood
// exactly in that opening, 6 cm back behind its reveals, and stopped at the
// ceiling though the facade's glass ran on to the next floor band. Every
// edge of what the shader leaves clear must have glass behind it, reaching
// on into the frame.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { windowRects } from './facade';
import {
	interiorFor,
	PANE_DEPTH,
	PANE_OVERLAP,
	paneQuad,
	REVEAL_FRONT,
	SLAB,
	type Span
} from './interior';
import type { CityLayout } from './layout';
import { hasTallLobby } from './tallLobby';

/** Glass must reach at least this far past every edge of the clear opening, m. */
export const FRAME_GRIP = PANE_OVERLAP / 2;
const STEP = 0.25;

export interface GlassFrameChecks {
	readonly city: CityLayout;
	readonly ids: readonly number[];
	/** Per test, ms: a sweep builds every inside of a city. */
	readonly timeout?: number;
}

const inside = (q: Span, u: number, y: number) => u >= q.u0 && u <= q.u1 && y >= q.y0 && y <= q.y1;

/** Points round `r`, grown by `by` on each side (left, right, bottom, top), every STEP, and its middle. */
function ring(r: Span, by: readonly [number, number, number, number]): [number, number][] {
	const u0 = r.u0 - by[0],
		u1 = r.u1 + by[1],
		y0 = r.y0 - by[2],
		y1 = r.y1 + by[3];
	const out: [number, number][] = [[(u0 + u1) / 2, (y0 + y1) / 2]];
	const nu = Math.max(1, Math.ceil((u1 - u0) / STEP)),
		ny = Math.max(1, Math.ceil((y1 - y0) / STEP));
	for (let i = 0; i <= nu; i++) {
		const u = u0 + ((u1 - u0) * i) / nu;
		out.push([u, y0], [u, y1]);
	}
	for (let j = 0; j <= ny; j++) {
		const y = y0 + ((y1 - y0) * j) / ny;
		out.push([u0, y], [u1, y]);
	}
	return out;
}

/**
 * How far past each side of `r` the glass must reach: FRAME_GRIP, or half the
 * frame where it is narrower (a lobby's tall pane a centimetre off a door), so
 * the two sides of one frame are never both asked for the same strip.
 */
function grips(r: Span, near: readonly Span[]): [number, number, number, number] {
	const u = (d: Span) => d.y0 < r.y1 - 1e-6 && r.y0 < d.y1 - 1e-6;
	const v = (d: Span) => d.u0 < r.u1 - 1e-6 && r.u0 < d.u1 - 1e-6;
	const grip = (gaps: number[]) =>
		Math.min(FRAME_GRIP, ...gaps.filter((x) => x > -1e-6).map((x) => x / 2));
	return [
		grip(near.filter(u).map((d) => r.u0 - d.u1)),
		grip(near.filter(u).map((d) => d.u0 - r.u1)),
		grip(near.filter(v).map((d) => r.y0 - d.y1)),
		grip(near.filter(v).map((d) => d.y0 - r.y1))
	];
}

/** Registers the frame tests over `ids`. */
export function glassFrameChecks({ city, ids, timeout }: GlassFrameChecks) {
	// Each inside built once, for both tests that walk them.
	const built = new Map<number, ReturnType<typeof interiorFor>>();
	const insideOf = (id: number) => {
		let v = built.get(id);
		if (!v) built.set(id, (v = interiorFor(city, id)));
		return v;
	};
	it('stands every pane in front of its reveals and the slab edge', () => {
		expect(PANE_DEPTH).toBeGreaterThan(0);
		expect(PANE_DEPTH).toBeLessThan(REVEAL_FRONT);
	});

	it(
		'overlaps every pane into its frame on all four sides',
		() => {
			let panes = 0;
			const seen = { left: 0, right: 0, bottom: 0, top: 0 };
			for (const id of ids)
				for (const floor of insideOf(id).floors)
					for (const w of floor.perimeter)
						for (const g of w.glass) {
							const q = paneQuad(w, g, floor.level > 0);
							const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
							const where = () =>
								`building ${id} level ${floor.level}: glass ${g.u0.toFixed(2)}-${g.u1.toFixed(2)} x ${g.y0.toFixed(2)}-${g.y1.toFixed(2)}`;
							// Into the frame on every side: PANE_OVERLAP, or half the frame where it
							// is narrower (between a lobby's tall panes and a door); none where the
							// side meets a doorway or the next piece of the same opening.
							const near = [...w.doors, ...w.glass].filter((d) => d !== g);
							const u = (d: Span) => d.y0 < g.y1 - 1e-6 && g.y0 < d.y1 - 1e-6;
							const v = (d: Span) => d.u0 < g.u1 - 1e-6 && g.u0 < d.u1 - 1e-6;
							const frame = (gaps: number[]) =>
								Math.min(PANE_OVERLAP, ...gaps.filter((x) => x > -1e-6).map((x) => x / 2));
							const sides: [string, number, number][] = [
								[
									'left',
									g.u0 - q.u0,
									Math.min(g.u0, frame(near.filter(u).map((d) => g.u0 - d.u1)))
								],
								[
									'right',
									q.u1 - g.u1,
									Math.min(l - g.u1, frame(near.filter(u).map((d) => d.u0 - g.u1)))
								],
								[
									'bottom',
									g.y0 - q.y0,
									// Down to its floor's line over another storey, it stops there (#1250).
									floor.level > 0 && g.y0 <= w.y0 + 1e-6
										? 0
										: frame(near.filter(v).map((d) => g.y0 - d.y1))
								],
								['top', q.y1 - g.y1, frame(near.filter(v).map((d) => d.y0 - g.y1))]
							];
							for (const [side, got, want] of sides) {
								if (want > 1e-3) seen[side as keyof typeof seen]++;
								// expect() only on a miss: a sweep asks this of every pane (#1095).
								if (!(got >= want - 1e-9))
									expect(got, `${where()}: ${side}`).toBeGreaterThanOrEqual(want - 1e-9);
							}
							// Never into the next pane over: a frame keeps its two panes apart.
							for (const o of w.glass) {
								if (o === g) continue;
								const p = paneQuad(w, o, floor.level > 0);
								const overlap =
									Math.min(p.u1, q.u1) - Math.max(p.u0, q.u0) > 1e-6 &&
									Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) > 1e-6;
								if (overlap) expect(overlap, `${where()}: meets the pane beside it`).toBe(false);
							}
							panes++;
						}
			expect(panes).toBeGreaterThan(100);
			// Not a vacuous pass: panes framed on each of their four sides.
			for (const n of Object.values(seen)) expect(n).toBeGreaterThan(50);
		},
		timeout
	);

	it(
		'leaves no gap between the glass and the frame: all the facade clears has a pane behind it',
		() => {
			let openings = 0;
			for (const id of ids) {
				const b = city.buildings[id]!;
				const tall = hasTallLobby(b);
				// On a terrace (#297) the facade is measured from the building's own ground.
				const base = b.parts[0]?.y0 ?? 0;
				for (const floor of insideOf(id).floors) {
					const part = b.parts[floor.part]!;
					for (const w of floor.perimeter) {
						// Under a slanted roof (#714) the roof's underside closes the top.
						if (w.top) continue;
						const quads = w.glass.map((g) => paneQuad(w, g, floor.level > 0));
						// What the city's shader leaves clear on this wall, floor to the next floor.
						const toM = (u: number) => (u - w.u0) / w.uScale;
						const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
						const clear = windowRects(
							part.facade,
							part.shops,
							w.u0,
							w.u0 + l * w.uScale,
							w.y0 - base,
							w.y1 + SLAB - base,
							w.faceTop - base,
							tall && floor.part === 0,
							w.uEnd
						).map((r) => ({ u0: toM(r.u0), u1: toM(r.u1), y0: r.y0 + base, y1: r.y1 + base }));
						for (const r of clear) {
							if (r.u1 - r.u0 < 0.05 || r.y1 - r.y0 < 0.05) continue;
							// A doorway is open to walk through: no glass in it.
							if (w.doors.some((d) => d.u0 < r.u1 && r.u0 < d.u1 && d.y0 < r.y1 && r.y0 < d.y1))
								continue;
							openings++;
							const top = r.y1 >= w.y1 + SLAB - 1e-6;
							const near = [...w.doors, ...clear].filter((d) => d !== r);
							for (const [u, y] of ring(r, grips(r, near))) {
								// The next floor's own pane takes over at its floor, and a wall's
								// neighbour along the same face (a face split, a slab's step) at its end.
								const yy = top ? Math.min(y, w.y1 + SLAB) : y;
								const uu = Math.min(Math.max(u, 0), l);
								// expect() only on a miss: a sweep samples thousands of points a building (#1095).
								if (quads.some((q) => inside(q, uu, yy))) continue;
								expect(
									false,
									`building ${id} level ${floor.level}: no glass at u ${uu.toFixed(2)} y ${yy.toFixed(2)} round opening ${r.u0.toFixed(2)}-${r.u1.toFixed(2)} x ${r.y0.toFixed(2)}-${r.y1.toFixed(2)}`
								).toBe(true);
							}
						}
					}
				}
			}
			expect(openings).toBeGreaterThan(100);
		},
		timeout
	);
}
