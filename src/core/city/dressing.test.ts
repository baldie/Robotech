import { describe, expect, it } from 'vitest';
import { unplantedTree } from './treeSpots';
import {
	BOX_DENSITY,
	carOverlaps,
	crateHeaps,
	deckCars,
	dressCity,
	entryAprons,
	MODELLED_KINDS,
	parkedCars,
	shellLayout,
	WALL_BANDS,
	type Placement
} from './dressing';
import { dressingClearChecks, pavementChecks } from './dressing.checks';
import { groundTop, offRoad } from './ground';
import { furnishFloor, furnishInterior, MAX_BOX_SPOTS } from './furnish';
import { seeded } from '../breach/random';
import { createInteriors } from './interior';
import { itemSize, RIVER_CARS, shut, type ItemRef } from './kits';
import { cityLayout, type CityLayout } from './layout';
import { groundAt, levelsOf, macrossCity } from './levels';
import { cityLayout as gameCity } from './simCity';

const flat = cityLayout(5);

/**
 * A layout car parkedCars may leave out (#971 S6): one standing in a car kept
 * before it, in a wall's band of pilasters, or on the median.
 */
function carDropped(layout: CityLayout, i: number): boolean {
	const p = layout.props[i]!;
	const kept = parkedCars(layout);
	const as: Placement = {
		item: 'rivercars/classic',
		x: p.x,
		y: p.y,
		z: p.z,
		yaw: p.yaw,
		scale: 1,
		prop: i
	};
	return (
		WALL_BANDS.some((b) => carOverlaps(as, b)) ||
		offRoad(layout, p.x, p.z) ||
		kept.some((c) => c.prop !== i && Math.hypot(c.x - p.x, c.z - p.z) < 7)
	);
}
const raised = macrossCity(5);

describe('dressCity (#318)', () => {
	it('places only items the kits have (or the game builds), and is the same city every time', () => {
		const a = dressCity(flat, { lowPower: false });
		for (const p of a) expect(itemSize(p.item), p.item).toBeDefined();
		expect(dressCity(flat, { lowPower: false })).toEqual(a);
	});

	it('stands in for every modelled prop the shell drops, every abandoned car included', () => {
		const placed = dressCity(flat, { lowPower: false });
		const covered = new Set(placed.map((p) => p.prop));
		// A tree off its planter (#1715) or in a gantry's post (#3316) stands in for nothing: it is planted nowhere.
		const unplanted = unplantedTree(flat);
		flat.props.forEach((p, i) => {
			if (!MODELLED_KINDS.has(p.kind)) return;
			if (p.kind === 'crate' || p.kind === 'canister') return;
			if (unplanted(p)) return;
			expect(covered.has(i) || carDropped(flat, i), `${p.kind} ${i}`).toBe(true);
		});
		expect(shellLayout(flat).props.some((p) => MODELLED_KINDS.has(p.kind))).toBe(false);
	});

	it('stands what it adds on the ground under it, terraces and decks included', () => {
		const placed = dressCity(raised, { lowPower: false });
		// The decks' cars (#322) stand on the highway and the bridges, over the ground.
		const decked = new Set(deckCars(raised).map((p) => `${p.x} ${p.z}`));
		const added = placed.filter(
			(p) =>
				p.prop === -1 &&
				// A box stacked on a heap's (#1210: or the crate or carton that stands for it).
				!p.item.startsWith('boxes/') &&
				!p.item.startsWith('breakprops/') &&
				!decked.has(`${p.x} ${p.z}`)
		);
		expect(added.length).toBeGreaterThan(50);
		expect(added.some((p) => p.y > 0)).toBe(true);
		// On the paving over that ground (#971 S6), not a kerb deep in it.
		for (const p of added) expect(p.y, p.item).toBe(groundTop(raised, p.x, p.z));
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
	const ALL = new Set<string>([...RIVER_CARS.car, ...RIVER_CARS.sedan, ...RIVER_CARS.van]);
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
		// A deck car may have been left with its door open (#1044): the same car, shut.
		const shutKey = (p: { item: string; x: number; z: number }) =>
			`${shut(p.item as ItemRef)} ${p.x} ${p.z}`;
		for (const p of onDeck) expect(parked.map(shutKey)).toContain(key(p));
	});

	it('parks nothing on a deck the city has none of', () => {
		expect(deckCars(flat).every((p) => p.y === flat.highway!.y)).toBe(true);
	});
});

describe('an evacuated city: nothing moves (#331)', () => {
	const boulevard = raised.streets.find((s) => s.median > 0)!;
	const inBoulevard = (p: { x: number; z: number }) =>
		Math.abs(p.z - boulevard.at) < boulevard.width / 2 &&
		p.x > boulevard.from &&
		p.x < boulevard.to;

	it('leaves cars stopped in the boulevard’s lanes, where the last traffic was', () => {
		const stopped = parkedCars(raised).filter((p) => p.prop === -1 && p.y === 0);
		expect(stopped.length).toBeGreaterThan(10);
		expect(stopped.filter(inBoulevard).length).toBeGreaterThan(2);
		for (const p of stopped) expect(groundAt(raised, p.x, p.z), p.item).toBe(0);
	});

	it('never stands two street cars on top of each other', () => {
		const street = parkedCars(raised).filter((p) => p.y === 0);
		const offenders: string[] = [];
		for (let i = 0; i < street.length; i++)
			for (let k = i + 1; k < street.length; k++) {
				const a = street[i]!,
					b = street[k]!;
				if (Math.hypot(a.x - b.x, a.z - b.z) < 4 && (a.prop === -1 || b.prop === -1))
					offenders.push(`${a.x.toFixed(0)}, ${a.z.toFixed(0)}`);
			}
		expect(offenders).toEqual([]);
	});

	it('keeps every abandoned car the layout left, lanes and all', () => {
		const parked = new Set(parkedCars(raised).map((p) => p.prop));
		raised.props.forEach((p, i) => {
			if (p.kind === 'car' || p.kind === 'sedan' || p.kind === 'van')
				expect(parked.has(i) || carDropped(raised, i), `${p.kind} ${i}`).toBe(true);
		});
	});
});

describe('boxes as set dressing, not clutter (#331)', () => {
	const boxes = (list: readonly { item: string }[]) =>
		list.filter((p) => p.item.startsWith('boxes/')).length;

	it('keeps about BOX_DENSITY of the evacuation’s crate heaps, a few things each', () => {
		const heaps = crateHeaps(raised);
		const placed = dressCity(raised, { lowPower: false });
		const kept = new Set(placed.map((p) => p.prop));
		const left = heaps.filter((h) => h.some((i) => kept.has(i)));
		expect(left.length).toBeGreaterThan(heaps.length * BOX_DENSITY * 0.5);
		expect(left.length).toBeLessThan(heaps.length * BOX_DENSITY * 1.6);
		for (const h of left) expect(h.filter((i) => kept.has(i)).length).toBeLessThanOrEqual(3);
		// A carton and maybe one on top: never more than two for each crate left.
		expect(boxes(placed)).toBeLessThanOrEqual(2 * left.reduce((n, h) => n + h.length, 0));
	});

	it('furnishes a box indoors only now and then', () => {
		const inside = createInteriors(flat).interiorFor(0);
		const placed = furnishInterior(inside);
		expect(boxes(placed)).toBeLessThan(placed.length * 0.1);
	});

	it('leaves no floor a stockroom: at most MAX_BOX_SPOTS boxes, each maybe with one on top', () => {
		// David, 2026-12-09: ground-floor halls held 7 to 17 boxes each.
		// Every ground floor of the first 40 buildings, where the halls are, and
		// every floor of every eighth. Every floor of all 40 is in
		// dressing.sweep.test.ts, which `npm run ci` and CI run (#472).
		const interiors = createInteriors(flat);
		const crowded: string[] = [];
		for (let id = 0; id < 40; id++) {
			const inside = interiors.interiorFor(id);
			for (const floor of id % 8 === 0 ? inside.floors : inside.floors.slice(0, 1)) {
				const n = boxes(furnishFloor(inside, floor, seeded(id * 7 + 1)));
				if (n > MAX_BOX_SPOTS * 2) crowded.push(`${id}/${floor.plan}: ${n}`);
			}
		}
		expect(crowded).toEqual([]);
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
			[9, macrossCity(9)]
		] as const) {
			const aprons = entryAprons(city);
			expect(aprons.length).toBeGreaterThan(0);
			for (const c of parkedCars(city))
				for (const a of aprons) expect(carOverlaps(c, a), `seed ${seed}`).toBe(false);
		}
	});
});

describe('the ways in stay open, one city (#1045)', () => {
	dressingClearChecks({ cities: [raised], minProps: 3_000 });
});

describe('shelters and machines on the pavement, the default game’s city 8 (#4412)', () => {
	pavementChecks([gameCity('', 8)], 200);
});
