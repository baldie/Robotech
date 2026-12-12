// The closed-corner checks on the city's glazed walls (#933), shared by two
// test files (#472):
//
//   glassCorners.test.ts         a sample (every sixth building of the city),
//                                in `npm run ci:fast`;
//   glassCorners.sweep.test.ts   every building of two cities, in `npm test`,
//                                `npm run ci` and CI's `ci` job.
//
// Not a test file itself: it only registers tests when one of those calls it.
import { expect, it } from 'vitest';
import { facadeGlass, windowRects } from './facade';
import { interiorFor } from './interior';
import type { CityLayout } from './layout';
import { facetsOf } from './stairFrame';
import { hasTallLobby } from './tallLobby';

/**
 * The least solid wall a glazed face keeps at each of its corners: the
 * narrowest solid lead any pattern starts with (a curtain wall's mullion).
 */
export const CORNER_SOLID = 0.2;
const EPS = 1e-6;
const STEP = 4;

export interface GlassCornerChecks {
	readonly city: CityLayout;
	readonly ids: readonly number[];
	/** Of `ids`, the buildings whose insides are built and checked too (slower). */
	readonly insides: (id: number) => boolean;
}

/** Registers the corner tests over `ids`. */
export function glassCornerChecks({ city, ids, insides }: GlassCornerChecks) {
	it('stops every glazed face its corner mullion short of both its corners', () => {
		let faces = 0,
			panes = 0;
		for (const id of ids) {
			const b = city.buildings[id]!;
			const ground = b.parts[0]?.y0 ?? 0;
			b.parts.forEach((p, part) => {
				const lobby = part === 0 && hasTallLobby(b);
				if (p.facade === 'plain' && !p.shops && !lobby) return;
				for (const f of facetsOf(p, () => false)) {
					// A round wall's u runs on round it: no corner to close.
					if (f.uEnd === null) continue;
					faces++;
					const top = f.faceTop - ground;
					for (let y = p.y0 - ground; y < top; y += STEP) {
						const rects = windowRects(
							p.facade,
							p.shops,
							0,
							f.uEnd,
							y,
							Math.min(y + STEP, top),
							top,
							lobby,
							f.uEnd
						);
						for (const r of rects) {
							panes++;
							const where = `building ${id} part ${part} at y ${r.y0.toFixed(1)}: pane ${r.u0.toFixed(2)}-${r.u1.toFixed(2)} of ${f.uEnd.toFixed(2)}`;
							expect(r.u0, where).toBeGreaterThanOrEqual(CORNER_SOLID - EPS);
							expect(r.u1, where).toBeLessThanOrEqual(f.uEnd - CORNER_SOLID + EPS);
							// What the shader paints agrees, right up to the far corner.
							const mid = (r.y0 + r.y1) / 2;
							expect(
								facadeGlass(p.facade, p.shops, (r.u0 + r.u1) / 2, mid, top, lobby, f.uEnd),
								where
							).toBe(true);
							expect(
								facadeGlass(p.facade, p.shops, f.uEnd - 0.01, mid, top, lobby, f.uEnd),
								where
							).toBe(false);
							expect(facadeGlass(p.facade, p.shops, 0.01, mid, top, lobby, f.uEnd), where).toBe(
								false
							);
						}
					}
				}
			});
		}
		// Not a vacuous pass: the sample holds glazed faces and their panes.
		expect(faces).toBeGreaterThan(10);
		expect(panes).toBeGreaterThan(100);
	});

	it('closes the insides at the corners too: no window or reveal runs into a corner', () => {
		let walls = 0;
		for (const id of ids.filter(insides)) {
			for (const floor of interiorFor(city, id).floors)
				for (const w of floor.perimeter) {
					if (w.uEnd === null) continue;
					walls++;
					const l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
					for (const g of w.glass) {
						const where = `building ${id} level ${floor.level}: glass ${g.u0.toFixed(2)}-${g.u1.toFixed(2)} of ${l.toFixed(2)}`;
						expect(g.u0, where).toBeGreaterThanOrEqual(CORNER_SOLID - EPS);
						expect(g.u1, where).toBeLessThanOrEqual(l - CORNER_SOLID + EPS);
					}
				}
		}
		expect(walls).toBeGreaterThan(10);
	});
}
