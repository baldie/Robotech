import { describe, expect, it } from 'vitest';
import { furnishInterior } from './furnish';
import { interiorFor, type Interior } from './interior';
import { cityLayout } from './layout';
import { itemSize } from './kits';
import { gap } from './placement';
import {
	pickupFloors,
	pickupGuess,
	pickupsFor,
	PICKUP_KINDS,
	PROTOCULTURE_SPREAD,
	protocultureCounts,
	spotsOn
} from './protoculture';
import { pickProtoculture } from './pick';

const city = cityLayout(1);
// Every twenty-fourth building, and every eighth that holds protoculture:
// furnishing all 783 takes over a minute, and most hold none (#439).
const holders = [...protocultureCounts(city).keys()];
const sample = [
	...new Set([
		...city.buildings.map((_, i) => i).filter((i) => i % 24 === 0),
		...holders.filter((_, n) => n % 8 === 0)
	])
].sort((a, b) => a - b);
const all: Interior[] = sample.map((i) => interiorFor(city, i));
const found = all.map((inside) => ({
	inside,
	pickups: pickupsFor(city, inside),
	furniture: furnishInterior(inside)
}));

describe('pickupFloors (#415)', () => {
	it('names the floors pickupsFor places them on, from the roll alone, for nearly every building that holds any', () => {
		const holding = found.filter((f) => protocultureCounts(city).has(f.inside.id));
		const agree = holding.filter(
			(f) => pickupFloors(city, f.inside).join() === f.pickups.map((p) => p.floor).join()
		);
		expect(holding.length).toBeGreaterThan(15);
		expect(agree.length / holding.length).toBeGreaterThan(0.9);
		expect(found.some((f) => pickupFloors(city, f.inside).length === 0)).toBe(true);
	});

	it('guesses nothing for a building that holds none, without building its inside', () => {
		const none = city.buildings.findIndex((_, i) => !protocultureCounts(city).has(i));
		expect(pickupGuess(city, none)).toEqual([]);
	});
});

describe('protocultureCounts (#439, rule 1)', () => {
	const seeds = [1, 2, 3, 5, 8, 13];
	const cities = seeds.map((seed) => cityLayout(seed));

	it('keeps every two buildings with protoculture the spacing apart, lot to lot, on every seed', () => {
		const offenders: string[] = [];
		for (const layout of cities) {
			const ids = [...protocultureCounts(layout).keys()];
			for (let a = 0; a < ids.length; a++)
				for (let b = a + 1; b < ids.length; b++) {
					const d = gap(layout.buildings[ids[a]!]!.lot, layout.buildings[ids[b]!]!.lot);
					if (d < PROTOCULTURE_SPREAD.spacing)
						offenders.push(`seed ${layout.seed}: ${ids[a]} and ${ids[b]} ${d.toFixed(1)} m`);
				}
		}
		expect(offenders).toEqual([]);
	});

	it('is the same for the same seed, and differs from one seed to the next', () => {
		const again = cityLayout(1);
		expect([...protocultureCounts(again)]).toEqual([...protocultureCounts(city)]);
		const keys = cities.map((l) => [...protocultureCounts(l).keys()].join());
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('leaves a city worth searching: a few hundred pickups, none far from anywhere', () => {
		for (const layout of cities) {
			const counts = protocultureCounts(layout);
			const total = [...counts.values()].reduce((a, b) => a + b, 0);
			expect(total, `seed ${layout.seed}`).toBeGreaterThan(180);
			expect(total, `seed ${layout.seed}`).toBeLessThan(400);
			expect([...counts.values()].every((n) => n >= 1 && n <= 3)).toBe(true);
			// From every building, one with protoculture is within the radar's rim (#415: 120 m).
			const centre = (i: number) => {
				const l = layout.buildings[i]!.lot;
				return [(l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2] as const;
			};
			const ids = [...counts.keys()];
			const stranded = layout.buildings
				.map((_, i) => i)
				.filter((i) => {
					const [x, z] = centre(i);
					return ids.every((h) => Math.hypot(centre(h)[0] - x, centre(h)[1] - z) > 140);
				});
			expect(stranded, `seed ${layout.seed}`).toEqual([]);
		}
	});

	it('puts each pickup inside its own lot, so the lots’ spacing is the pickups’ spacing', () => {
		const offenders = found.flatMap(({ inside, pickups }) => {
			const l = city.buildings[inside.id]!.lot;
			return pickups
				.filter((p) => p.x < l.x0 || p.x > l.x1 || p.z < l.z0 || p.z > l.z1)
				.map((p) => p.id);
		});
		expect(offenders).toEqual([]);
		const placed = found.flatMap((f) => f.pickups);
		const tooNear: string[] = [];
		for (let a = 0; a < placed.length; a++)
			for (let b = a + 1; b < placed.length; b++) {
				const p = placed[a]!,
					q = placed[b]!;
				if (p.building === q.building) continue;
				if (Math.hypot(p.x - q.x, p.z - q.z) < PROTOCULTURE_SPREAD.spacing)
					tooNear.push(`${p.id} ${q.id}`);
			}
		expect(tooNear).toEqual([]);
	});
});

describe('pickupsFor', () => {
	it('is the same for the same building, every visit', () => {
		const again = all.slice(0, 20).map((inside) => pickupsFor(city, inside));
		expect(again).toEqual(found.slice(0, 20).map((f) => f.pickups));
	});

	it('gives each building none to three, on different floors, and not every building one', () => {
		const offenders: string[] = [];
		for (const { inside, pickups } of found) {
			const floors = new Set(pickups.map((p) => p.floor));
			if (pickups.length > 3) offenders.push(`${inside.id}: ${pickups.length}`);
			if (floors.size !== pickups.length) offenders.push(`${inside.id}: floors repeat`);
			if (pickups.length > inside.floors.length) offenders.push(`${inside.id}: too many`);
			for (const p of pickups) {
				if (p.building !== inside.id || p.y !== inside.floors[p.floor]!.y)
					offenders.push(`${inside.id}: ${p.id} off its floor`);
				if (!(p.kind in PICKUP_KINDS)) offenders.push(`${inside.id}: kind ${p.kind}`);
			}
		}
		expect(offenders).toEqual([]);
		const counts = [0, 1, 2, 3].map((n) => found.filter((f) => f.pickups.length === n).length);
		expect(counts[0]!, 'some buildings have none').toBeGreaterThan(0);
		expect(counts[1]!, 'some have one').toBeGreaterThan(0);
		expect(counts[2]! + counts[3]!, 'some have two or three').toBeGreaterThan(0);
	});

	it('differs from one city to the next', () => {
		const other = cityLayout(2);
		const where = (list: { x: number; z: number }[]) => list.map((p) => `${p.x},${p.z}`).join();
		const a = found.flatMap((f) => f.pickups).slice(0, 8);
		const b = [...protocultureCounts(other).keys()]
			.slice(0, 4)
			.flatMap((i) => pickupsFor(other, interiorFor(other, i)));
		expect(a.length).toBeGreaterThan(0);
		expect(where(b)).not.toEqual(where(a));
	});

	it('stands each on clear floor: inside the outline, off the walls, furniture, stair core and hole, away from doors', () => {
		const offenders: string[] = [];
		for (const { inside, pickups, furniture } of found) {
			for (const p of pickups) {
				const floor = inside.floors[p.floor]!;
				const spots = spotsOn(inside, p.floor, furniture);
				if (!spots.some((s) => s[0] === p.x && s[1] === p.z)) offenders.push(`${p.id}: not a spot`);
				for (const b of floor.boxes) {
					const q = b.orientation;
					if (b.center.y + b.half.y < floor.y + 0.3 || b.center.y - b.half.y > floor.y + 1.5)
						continue;
					const yaw = 2 * Math.atan2(q.y, q.w);
					const dx = p.x - b.center.x,
						dz = p.z - b.center.z;
					const lx = Math.cos(-yaw) * dx + Math.sin(-yaw) * dz,
						lz = -Math.sin(-yaw) * dx + Math.cos(-yaw) * dz;
					if (
						Math.hypot(Math.max(Math.abs(lx) - b.half.x, 0), Math.max(Math.abs(lz) - b.half.z, 0)) <
						0.7
					)
						offenders.push(`${p.id}: on a wall`);
				}
				for (const f of furniture) {
					if (f.y < floor.y - 0.01 || f.y >= floor.ceiling) continue;
					const [w, , d] = itemSize(f.item);
					if (Math.hypot(p.x - f.x, p.z - f.z) < Math.min(w, d) / 2 + 0.5)
						offenders.push(`${p.id}: in ${f.item}`);
				}
				const c = inside.stair.core;
				if (p.x > c.x0 - 1.5 && p.x < c.x1 + 1.5 && p.z > c.z0 - 1.5 && p.z < c.z1 + 1.5)
					offenders.push(`${p.id}: by the stair core`);
				if (Math.hypot(p.x - inside.stair.door[0], p.z - inside.stair.door[1]) < 2)
					offenders.push(`${p.id}: by the stair door`);
				const h = floor.floorHole;
				if (h && p.x > h.x0 - 1.5 && p.x < h.x1 + 1.5 && p.z > h.z0 - 1.5 && p.z < h.z1 + 1.5)
					offenders.push(`${p.id}: by the stair hole`);
			}
		}
		expect(offenders).toEqual([]);
	});

	it('is reachable: every pickup is one of its floor’s spots, found by a walk from the stair door', () => {
		// spotsOn keeps only the cells a flood fill from the stair core's door (and the
		// street doors) reaches; a pickup chosen from that list is reachable.
		const unreached = found.flatMap(({ inside, pickups, furniture }) =>
			pickups
				.filter(
					(p) => !spotsOn(inside, p.floor, furniture).some((s) => s[0] === p.x && s[1] === p.z)
				)
				.map((p) => p.id)
		);
		expect(unreached).toEqual([]);
	});

	it('holds the pickup far from every door, however its building is furnished', () => {
		const offenders: string[] = [];
		for (const { inside, pickups } of found)
			for (const p of pickups) {
				for (const d of inside.doors)
					if (
						d.street &&
						Math.abs(d.y0 - p.y) < 3 &&
						Math.hypot(p.x - (d.a[0] + d.b[0]) / 2, p.z - (d.a[1] + d.b[1]) / 2) < 2
					)
						offenders.push(`${p.id}: by a street door`);
			}
		expect(offenders).toEqual([]);
	});

	it('with Office interiors on, is as deterministic and as sparse, on its own clear spots', () => {
		const some = found.filter((f) => f.pickups.length > 0).slice(0, 3);
		const offenders: string[] = [];
		for (const { inside } of some) {
			const a = pickupsFor(city, inside, { offices: true });
			const b = pickupsFor(city, inside, { offices: true });
			if (JSON.stringify(a) !== JSON.stringify(b)) offenders.push(`${inside.id}: not repeatable`);
			if (a.length > 3 || new Set(a.map((p) => p.floor)).size !== a.length)
				offenders.push(`${inside.id}: count or floors`);
		}
		expect(offenders).toEqual([]);
	});
});

describe('pickProtoculture (#361): standard since David kept it', () => {
	it('is on by default, and `?protoculture=off` is a kill switch', () => {
		expect(pickProtoculture('')).toBe(true);
		expect(pickProtoculture('?biome=city')).toBe(true);
		expect(pickProtoculture('?protoculture=on')).toBe(true);
		expect(pickProtoculture('?protoculture=off')).toBe(false);
		expect(pickProtoculture('?protoculture=0')).toBe(false);
		expect(pickProtoculture('?protoculture=false')).toBe(false);
	});
});
