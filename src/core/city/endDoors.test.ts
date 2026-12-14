import { describe, expect, it } from 'vitest';
import { END_DOOR, endDoors, endDoorSolids, frameOf, pickEndDoors } from './endDoors';
import { holdWalls } from './holdDress';
import { CITY, cityLayout } from './layout';

const walls = holdWalls();
const SEEDS = [1, 3, 7];

describe('end doors (#863)', () => {
	it('ships as standard, `?enddoors=off` the kill switch', () => {
		expect(pickEndDoors('')).toBe(true);
		expect(pickEndDoors('?enddoors=on')).toBe(true);
		expect(pickEndDoors('?enddoors=off')).toBe(false);
		expect(pickEndDoors('?enddoors=0')).toBe(false);
	});

	it('seals both ends of the highway: no deck stops at bare wall', () => {
		for (const seed of SEEDS) {
			const layout = cityLayout(seed);
			const hw = layout.highway!;
			const doors = endDoors(layout, walls).filter((d) => d.road === 'highway');
			expect(doors).toHaveLength(2);
			for (const d of doors) {
				expect(d.half).toBe(hw.width / 2);
				expect(d.y0).toBe(hw.y);
				expect(d.y1 - d.y0).toBe(END_DOOR.deckClear);
			}
			// One on the end wall (the way it comes in), one on a long wall.
			expect(doors.map((d) => walls[d.wall]!.name).sort()).toContain('end');
		}
	});

	it('seals every street that runs into the end wall, its width', () => {
		for (const seed of SEEDS) {
			const layout = cityLayout(seed);
			const doors = endDoors(layout, walls).filter((d) => d.road !== 'highway');
			const end = walls.findIndex((w) => w.name === 'end');
			for (const st of layout.streets.filter((s) => s.axis === 'x' && s.from <= CITY.x0 + 1)) {
				const s = CITY.z1 - st.at;
				const door = doors.find((d) => Math.abs(d.s - s) <= d.half);
				expect(door, `street at z ${st.at}`).toBeDefined();
				expect(door!.wall).toBe(end);
				expect(door!.half).toBeGreaterThanOrEqual(st.width / 2 - 0.01);
			}
		}
	});

	it('never stands one door in another, nor past a wall’s end', () => {
		for (const seed of SEEDS) {
			const doors = endDoors(cityLayout(seed), walls);
			for (const d of doors) {
				const { a0, a1 } = frameOf(walls[d.wall]!, d);
				expect(a0).toBeGreaterThanOrEqual(0);
				expect(a1).toBeLessThanOrEqual(walls[d.wall]!.length);
			}
			for (let i = 0; i < doors.length; i++)
				for (let j = i + 1; j < doors.length; j++) {
					const p = doors[i]!,
						q = doors[j]!;
					if (p.wall !== q.wall) continue;
					const fp = frameOf(walls[p.wall]!, p),
						fq = frameOf(walls[q.wall]!, q);
					const apart = fp.a1 <= fq.a0 || fq.a1 <= fp.a0;
					const stacked =
						p.y1 + END_DOOR.lintel <= q.y0 - q.foot || q.y1 + END_DOOR.lintel <= p.y0 - p.foot;
					expect(apart || stacked, `doors ${i} and ${j}`).toBe(true);
				}
		}
	});

	it('is solid inside the hold, against the wall, as deep as drawn', () => {
		const layout = cityLayout(1);
		const doors = endDoors(layout, walls);
		const solids = endDoorSolids(walls, doors);
		expect(solids.length).toBeGreaterThanOrEqual(doors.length * 2);
		for (const e of solids) {
			expect(e.x0).toBeGreaterThanOrEqual(CITY.x0 - 1e-6);
			expect(e.z0).toBeGreaterThanOrEqual(CITY.z0 - 1e-6);
			expect(e.z1).toBeLessThanOrEqual(CITY.z1 + 1e-6);
			const deep = Math.min(e.x1 - e.x0, e.z1 - e.z0);
			expect(deep).toBeLessThanOrEqual(END_DOOR.frameDepth + 1e-6);
		}
	});
});
