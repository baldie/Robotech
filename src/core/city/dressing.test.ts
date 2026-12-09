import { describe, expect, it } from 'vitest';
import {
	carOverlaps,
	deckCars,
	dressCity,
	entryAprons,
	MODELLED_KINDS,
	parkedCars,
	shellLayout
} from './dressing';
import { furnishInterior } from './furnish';
import { createInteriors } from './interior';
import { CARS, ITEM_SIZES } from './kits';
import { groundAt, levelsOf, macrossCity } from './levels';
import { carPose, inLane, trafficLanes } from './traffic';

const flat = macrossCity(5, { levels: false });
const raised = macrossCity(5, { levels: true });

describe('dressCity (#318)', () => {
	it('places only items the kits have, and is the same city every time', () => {
		const a = dressCity(flat, { lowPower: false });
		for (const p of a) expect(ITEM_SIZES[p.item], p.item).toBeDefined();
		expect(dressCity(flat, { lowPower: false })).toEqual(a);
	});

	it('stands in for every modelled prop the shell drops, but the cars in a driving lane', () => {
		const placed = dressCity(flat, { lowPower: false });
		const covered = new Set(placed.map((p) => p.prop));
		const lanes = trafficLanes(flat);
		flat.props.forEach((p, i) => {
			if (!MODELLED_KINDS.has(p.kind)) return;
			if (['car', 'sedan', 'van'].includes(p.kind) && lanes.some((l) => inLane(l, p.x, p.z)))
				return;
			if (p.kind === 'crate' || p.kind === 'canister') return;
			expect(covered.has(i), `${p.kind} ${i}`).toBe(true);
		});
		expect(shellLayout(flat).props.some((p) => MODELLED_KINDS.has(p.kind))).toBe(false);
	});

	it('stands what it adds on the ground under it, terraces and decks included', () => {
		const placed = dressCity(raised, { lowPower: false });
		// The decks' cars (#322) stand on the highway and the bridges, over the ground.
		const decked = new Set(deckCars(raised).map((p) => `${p.x} ${p.z}`));
		const added = placed.filter(
			(p) => p.prop === -1 && !p.item.startsWith('boxes/') && !decked.has(`${p.x} ${p.z}`)
		);
		expect(added.length).toBeGreaterThan(50);
		expect(added.some((p) => p.y > 0)).toBe(true);
		for (const p of added) expect(p.y, p.item).toBe(groundAt(raised, p.x, p.z));
	});

	it('keeps everything off the ramps and the tram pylons', () => {
		// One expect over the offenders: an expect per prop and pylon costs seconds.
		const dressed = dressCity(raised, { lowPower: false });
		const { ramps, tram } = levelsOf(raised);
		const offenders: string[] = [];
		for (const p of dressed) {
			const onRamp = ramps.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1);
			const inPylon = !!tram && tram.pylons.some((x) => Math.hypot(p.x - x, p.z - tram.z) <= 1.5);
			if ((onRamp || inPylon) && p.y <= groundAt(raised, p.x, p.z) + 1.5)
				offenders.push(`${p.item} at ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`);
		}
		expect(offenders).toEqual([]);
	});

	it('draws less on low power', () => {
		expect(dressCity(flat, { lowPower: true }).length).toBeLessThan(
			0.8 * dressCity(flat, { lowPower: false }).length
		);
	});
});

describe('the cars on the raised road decks (#322)', () => {
	const ALL = new Set<string>([...CARS.car, ...CARS.sedan, ...CARS.van]);
	const hw = raised.highway!;
	const onDeck = deckCars(raised);
	const local = (x: number, z: number) => {
		// Distance across the nearest highway span, and along it from its middle.
		let best = { across: Infinity, along: Infinity };
		for (const s of hw.spans) {
			const dx = x - s.x,
				dz = z - s.z;
			const along = dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw);
			const across = dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw);
			if (Math.abs(along) <= s.length / 2 + 0.01 && Math.abs(across) < Math.abs(best.across))
				best = { across, along };
		}
		return best;
	};

	it('parks cars along the highway, inside its barriers, a little thinner than a street', () => {
		const up = onDeck.filter((p) => p.y === hw.y);
		const length = hw.spans.reduce((n, s) => n + s.length, 0);
		// The streets average one car in about 78 m (layout.ts cars()).
		expect(up.length).toBeGreaterThan(length / 140);
		expect(up.length).toBeLessThan(length / 80);
		for (const p of up) {
			expect(ALL.has(p.item), p.item).toBe(true);
			expect(Math.abs(local(p.x, p.z).across)).toBeLessThan(hw.width / 2 - 2.2);
		}
	});

	it('leaves some angled, never two side by side', () => {
		const up = onDeck.filter((p) => p.y === hw.y);
		const skew = up.filter((p) => {
			const s = hw.spans.reduce((a, b) =>
				Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a
			);
			const d = Math.abs(Math.sin(p.yaw - s.yaw));
			return d > 0.15;
		});
		expect(skew.length).toBeGreaterThan(0);
		for (const a of up)
			for (const b of up) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(9);
	});

	it('parks one on every road bridge, to one side of its road', () => {
		const { overpasses } = levelsOf(raised);
		expect(overpasses.length).toBeGreaterThan(0);
		for (const o of overpasses) {
			const on = onDeck.filter(
				(p) => p.y === o.y && p.x > o.x0 && p.x < o.x1 && p.z > o.z0 && p.z < o.z1
			);
			expect(on.length).toBeGreaterThanOrEqual(1);
			for (const p of on) {
				const across = o.axis === 'x' ? p.z - (o.z0 + o.z1) / 2 : p.x - (o.x0 + o.x1) / 2;
				expect(Math.abs(across)).toBeGreaterThan(4);
				expect(Math.abs(across)).toBeLessThan(6);
			}
		}
	});

	it('draws every parked car, street and deck, the same on low power', () => {
		const parked = parkedCars(raised);
		const key = (p: { item: string; x: number; z: number }) => `${p.item} ${p.x} ${p.z}`;
		for (const lowPower of [false, true]) {
			const drawn = new Set(dressCity(raised, { lowPower }).map(key));
			for (const p of parked) expect(drawn.has(key(p)), key(p)).toBe(true);
		}
		for (const p of onDeck) expect(parked.map(key)).toContain(key(p));
	});

	it('parks nothing on a deck the city has none of', () => {
		expect(deckCars(flat).every((p) => p.y === flat.highway!.y)).toBe(true);
	});
});

describe('traffic', () => {
	it('drives each car along its lane and round again', () => {
		const lane = trafficLanes(flat)[0]!;
		const car = lane.cars[0]!;
		const length = lane.to - lane.from;
		const a = carPose(lane, car, 0);
		const b = carPose(lane, car, length / car.speed);
		expect(b.x).toBeCloseTo(a.x, 6);
		expect(b.z).toBeCloseTo(a.z, 6);
		expect(inLane(lane, a.x, a.z)).toBe(true);
	});
});

describe('furnishInterior', () => {
	it('furnishes the floors, every piece on its floor and none on another', () => {
		const inside = createInteriors(flat).interiorFor(0);
		const placed = furnishInterior(inside);
		expect(placed.length).toBeGreaterThan(20);
		const floors = new Set(inside.floors.map((f) => f.y));
		for (const p of placed) {
			const onFloor = floors.has(p.y);
			const stacked = inside.floors.some((f) => p.y > f.y && p.y < f.y + 1);
			expect(onFloor || stacked, `${p.item} at ${p.y}`).toBe(true);
		}
	});
});

describe('parkedCars keep the way up clear (#322)', () => {
	it('leaves every ramp foot and stair entry, top and bottom, free of cars', () => {
		for (const [seed, city] of [
			[5, raised],
			[9, macrossCity(9, { levels: true })]
		] as const) {
			const aprons = entryAprons(city);
			expect(aprons.length).toBeGreaterThan(0);
			for (const c of parkedCars(city))
				for (const a of aprons) expect(carOverlaps(c, a), `seed ${seed}`).toBe(false);
		}
	});
});
