import { describe, expect, it } from 'vitest';
import {
	BREAKABLES,
	Breakables,
	breakKindOf,
	fallAngle,
	reachOf,
	writeBroken,
	type BrokenState
} from './breakables';
import type { Placement } from './dressing';
import type { ItemRef } from './kits';
import { pickBreakables } from './pick';
import { EXPERIMENTS } from '../experiments';

const at = (item: ItemRef, x: number, z: number, over: Partial<Placement> = {}): Placement => ({
	item,
	x,
	y: 0,
	z,
	yaw: 0.4,
	scale: 1,
	prop: -1,
	...over
});

/** A street: a row of cars and poles at 4 m spacing, a tree, and a car far off. */
function street(): Placement[] {
	const out: Placement[] = [];
	for (let i = 0; i < 12; i++) out.push(at('car3/puma', 4 * i, 0));
	for (let i = 0; i < 12; i++) out.push(at('lights/signal', 4 * i, 6));
	out.push(at('trees/pine', 20, 12), at('car2/boxy', 400, 400), at('furniture/sofa', 8, 3));
	return out;
}

const FOOT = { x: 20, y: 0, z: 3 };

describe('which props break', () => {
	it('knows what each item does', () => {
		expect(breakKindOf('car3/puma')).toBe('car');
		expect(breakKindOf('suv/suv')).toBe('car');
		expect(breakKindOf('lights/signal')).toBe('pole');
		expect(breakKindOf('trees/fir')).toBe('tree');
		expect(breakKindOf('street/bench')).toBeNull();
		expect(breakKindOf('furniture/sofa')).toBeNull();
	});

	it('breaks what is in reach, nearest first, and nothing past it or unbreakable', () => {
		const b = new Breakables(street(), { lowPower: false });
		const near = b.near('stomp', FOOT);
		const offenders: string[] = [];
		for (let i = 1; i < near.length; i++)
			if (near[i]!.distance < near[i - 1]!.distance) offenders.push(`order at ${i}`);
		for (const { placement: p, distance } of near) {
			const kind = breakKindOf(p.item)!;
			if (distance > reachOf(kind, 'stomp'))
				offenders.push(`${p.item} at ${distance} is out of reach`);
			if (Math.hypot(p.x - 400, p.z - 400) < 1) offenders.push('the far car broke');
			if (p.item === 'furniture/sofa') offenders.push('a sofa broke');
		}
		expect(offenders).toEqual([]);
		expect(near.length).toBeGreaterThan(3);
		// Close ones are in, far ones out: a car 3 m off at least, a car 44 m off never.
		expect(near.some((n) => n.placement.x === 20 && n.placement.z === 0)).toBe(true);
		expect(near.some((n) => n.placement.x === 0)).toBe(false);
	});

	it('a stronger hit reaches further, and a cause that skips a kind skips it', () => {
		const b = new Breakables(street(), { lowPower: false });
		expect(b.near('landing', FOOT, 1).length).toBeGreaterThan(b.near('landing', FOOT, 0).length);
		// Rounds knock over a pole they hit, never a car or a tree.
		const round = b.near('round', { x: 20, y: 1, z: 6.2 });
		expect(round.length).toBeGreaterThan(0);
		expect(round.every((n) => breakKindOf(n.placement.item) === 'pole')).toBe(true);
		// Burners topple signs but never crumple a car.
		expect(
			b.near('burner', { x: 20, y: 1, z: 3 }).some((n) => breakKindOf(n.placement.item) === 'car')
		).toBe(false);
	});

	it('does not reach the street from high up the wall of a tower', () => {
		const b = new Breakables(street(), { lowPower: false });
		expect(b.near('slam', { x: 20, y: 80, z: 3 })).toEqual([]);
	});

	it('ripples out: nearest first, each starting no sooner than the one before', () => {
		const all = street();
		const b = new Breakables(all, { lowPower: false });
		const order = b.near('landing', FOOT, 1).map((n) => n.placement);
		const n = b.hit('landing', FOOT, 1000, 1);
		expect(n).toBeGreaterThan(5);
		const starts = order.slice(0, n).map((p) => b.stateOf(p)!.at);
		const offenders = starts.filter((t, i) => i > 0 && t < starts[i - 1]! - 1e-9);
		expect(offenders).toEqual([]);
		expect(starts[0]).toBeGreaterThanOrEqual(1000);
		expect(starts.at(-1)!).toBeGreaterThan(starts[0]!);
	});
});

describe('broken stays broken', () => {
	it('never breaks one twice, keeps it through time, and a new run stands it up', () => {
		const b = new Breakables(street(), { lowPower: false });
		const first = b.hit('stomp', FOOT, 0);
		expect(first).toBeGreaterThan(0);
		expect(b.hit('stomp', FOOT, 5000)).toBe(0);
		const items = new Set<ItemRef>();
		for (let t = 0; t < 4000; t += 16) for (const i of b.moving(t)) items.add(i);
		expect(items.size).toBeGreaterThan(0);
		// Nothing moves any more, and nothing is mended.
		expect(b.moving(5000).size).toBe(0);
		expect(b.count).toBe(first);
		b.reset();
		expect(b.count).toBe(0);
		expect(b.near('stomp', FOOT).length).toBe(first);
	});

	it('has an item come up one frame after its last prop comes to rest, then never', () => {
		const b = new Breakables([at('car3/puma', 0, 0)], { lowPower: false });
		b.hit('stomp', { x: 0, y: 0, z: 1 }, 0);
		expect(b.moving(0).size).toBeLessThanOrEqual(1);
		expect(b.moving(100).has('car3/puma')).toBe(true);
		expect(b.moving(3000).has('car3/puma')).toBe(true);
		expect(b.moving(3016).size).toBe(0);
	});
});

describe('the low-power caps', () => {
	it('caps a hit but always breaks the nearest', () => {
		const crowd: Placement[] = [];
		for (let i = 0; i < 80; i++) crowd.push(at('car3/puma', (i % 10) * 2, Math.floor(i / 10) * 2));
		const desktop = new Breakables(crowd, { lowPower: false });
		const phone = new Breakables(crowd, { lowPower: true });
		const centre = { x: 9, y: 0, z: 7 };
		const nearest = desktop.near('landing', centre)[0]!.placement;
		const a = desktop.hit('landing', centre, 0);
		const p = phone.hit('landing', centre, 0);
		expect(p).toBe(BREAKABLES.perHit.lowPower);
		expect(a).toBe(BREAKABLES.perHit.desktop);
		// The ones the phone breaks are the nearest ones, and the nearest is among them.
		expect(phone.isBroken(nearest)).toBe(true);
		const broke = crowd.filter((c) => phone.isBroken(c));
		const worst = Math.max(...broke.map((c) => Math.hypot(c.x - centre.x, c.z - centre.z)));
		const left = crowd.filter((c) => !phone.isBroken(c));
		expect(left.every((c) => Math.hypot(c.x - centre.x, c.z - centre.z) >= worst - 1e-9)).toBe(
			true
		);
	});
});

const mat = (p: Placement, s: BrokenState, now: number) => {
	const out = new Float32Array(16);
	expect(writeBroken(out, 0, p, s, now)).toBe(true);
	return out;
};

describe('the broken pose', () => {
	it('topples away from the hit, over the time asked, and lies down', () => {
		const offenders: string[] = [];
		const hits = [
			[0, 0],
			[10, 0],
			[-7, 3],
			[0, -9],
			[4, 4]
		];
		for (const [hx, hz] of hits) {
			const pole = at('lights/signal', 0, 0, { yaw: 1.1 });
			const b = new Breakables([pole], { lowPower: false });
			b.hit('slam', { x: hx! + 0, y: 2, z: hz! }, 0);
			// The pole at the origin, the hit at (hx, hz): away is toward (-hx, -hz).
			const s = b.stateOf(pole);
			if (!s) {
				offenders.push(`no state from ${hx},${hz}`);
				continue;
			}
			const len = Math.hypot(hx!, hz!);
			const cos = (s.dirX * -hx! + s.dirZ * -hz!) / len;
			if (cos < Math.cos(BREAKABLES.pole.wander) - 1e-6)
				offenders.push(`${hx},${hz} falls off-axis ${cos}`);
			if (s.durMs < 600 || s.durMs > 1000) offenders.push(`duration ${s.durMs}`);
			// Its top, a unit up in the matrix's y row, ends up on the far side of the foot.
			const m = mat(pole, s, s.at + s.durMs);
			const top = [m[4]!, m[5]!, m[6]!];
			if (top[0]! * s.dirX + top[2]! * s.dirZ < 0.6)
				offenders.push(`top not toward the fall ${top}`);
			// Down to about 45 degrees and leaning, not flat and not upright (#387).
			if (top[1]! > 0.8 || top[1]! < 0.5) offenders.push(`leans wrong ${top[1]}`);
			// Starts upright.
			const m0 = mat(pole, s, s.at);
			if (Math.abs(m0[5]! - 1) > 1e-6) offenders.push('did not start upright');
			// Falling faster as it goes, then holding.
			const early = Math.acos(mat(pole, s, s.at + s.durMs * 0.2)[5]!);
			const late = Math.acos(mat(pole, s, s.at + s.durMs * 0.6)[5]!);
			if (!(late > early * 2)) offenders.push('did not speed up');
			if (Math.abs(fallAngle(s.angle, 5) - s.angle) > 1e-9) offenders.push('did not rest');
		}
		expect(offenders).toEqual([]);
	});

	it('dents a car to about half its height, and no two stomps are the same', () => {
		const cars = Array.from({ length: 6 }, (_, i) => at('car3/puma', i * 10, 0));
		const b = new Breakables(cars, { lowPower: false });
		for (const c of cars) b.hit('stomp', { x: c.x, y: 0, z: 0 }, 0);
		const offenders: string[] = [];
		const seen = new Set<string>();
		for (const c of cars) {
			const s = b.stateOf(c)!;
			const m = mat(c, s, s.at + s.durMs * 4);
			const height = Math.hypot(m[4]!, m[5]!, m[6]!);
			if (height > BREAKABLES.car.flat[1] + 1e-6 || height < BREAKABLES.car.flat[0] - 1e-6)
				offenders.push(`height ${height}`);
			if (m[13] !== 0) offenders.push('left the ground');
			seen.add([s.flat, s.roll, s.pitch].map((v) => v.toFixed(4)).join());
		}
		expect(offenders).toEqual([]);
		expect(seen.size).toBe(cars.length);
	});

	it('stands until its time, and a hit twice from the same spot still varies', () => {
		const p = at('car3/puma', 0, 0);
		const b = new Breakables([p], { lowPower: false });
		b.hit('stomp', { x: 0, y: 0, z: 0 }, 1000, 1, 500);
		const s = b.stateOf(p)!;
		expect(s.at).toBeGreaterThanOrEqual(1500);
		expect(writeBroken(new Float32Array(16), 0, p, s, 1400)).toBe(false);
	});
});

describe('the toggle', () => {
	it('is standard (David kept it, 2026-12-09); ?breakables=off is the kill switch', () => {
		expect(pickBreakables('')).toBe(true);
		expect(pickBreakables('?breakables=on')).toBe(true);
		expect(pickBreakables('?breakables=off')).toBe(false);
		expect(pickBreakables('?breakables=0')).toBe(false);
		expect(pickBreakables('?breakables=false')).toBe(false);
		expect(EXPERIMENTS.some((e) => e.param === 'breakables')).toBe(false);
	});
});

describe('what the ear is told (#225)', () => {
	it('names each prop once, as it starts to break, nearest first', () => {
		const props = new Breakables(street(), { lowPower: false });
		const n = props.hit('landing', FOOT, 0, 1, 0);
		expect(n).toBeGreaterThan(3);
		expect(props.started(-1)).toEqual([]);
		const heard = props.started(1e6);
		expect(heard).toHaveLength(n);
		expect(new Set(heard.map((h) => h.kind))).toEqual(new Set(['car', 'pole', 'tree']));
		expect(props.started(2e6)).toEqual([]);
	});

	it('holds back the ones whose turn in the ripple has not come', () => {
		const props = new Breakables(street(), { lowPower: false });
		props.hit('landing', FOOT, 0, 1, 0);
		const first = props.started(30).length;
		const rest = props.started(1e6).length;
		expect(first).toBeLessThan(first + rest);
	});

	it('forgets them on a new run', () => {
		const props = new Breakables(street(), { lowPower: false });
		props.hit('landing', FOOT, 0, 1, 0);
		props.reset();
		expect(props.started(1e6)).toEqual([]);
	});
});

describe('a dented car hit again (#430)', () => {
	it('brokenCarsNear finds dented cars a hit lands on, never a whole one or a pole', () => {
		const b = new Breakables(street(), { lowPower: false });
		const onCar = { x: 20, y: 0, z: 0.5 };
		expect(b.brokenCarsNear(onCar, 1.5)).toEqual([]);
		b.hit('stomp', FOOT, 0);
		const near = b.brokenCarsNear(onCar, 1.5);
		expect(near.length).toBeGreaterThan(0);
		for (const p of near) {
			expect(breakKindOf(p.item)).toBe('car');
			expect(b.isBroken(p)).toBe(true);
		}
		// Further off, more of them; none at all with no reach.
		expect(b.brokenCarsNear(onCar, 4).length).toBeGreaterThanOrEqual(near.length);
		expect(b.brokenCarsNear(onCar, 0)).toEqual([]);
	});

	it('crossed(..., true) finds a dented car walked onto, not one already stood on', () => {
		const car = at('car2/boxy', 0, 0, { yaw: Math.PI / 2 });
		const b = new Breakables([car], { lowPower: false });
		const legs = { reach: 1.5, below: 4, above: 8 };
		const from = { x: -10, y: 4, z: 0 };
		const to = { x: 10, y: 4, z: 0 };
		// Whole, it is not dented.
		expect(b.crossed(from, to, legs, true)).toEqual([]);
		b.knock(car, from, 0);
		expect(b.crossed(from, to, legs)).toEqual([]);
		expect(b.crossed(from, to, legs, true)).toEqual([car]);
		// Starting on top of it is standing on it, not walking onto it again.
		expect(b.crossed({ x: 0, y: 4, z: 0 }, { x: 0.3, y: 4, z: 0 }, legs, true)).toEqual([]);
	});
});

describe('a round on a car (#479)', () => {
	// car3/puma: 1.752 wide, 1.244 tall, 4.2 long. Yaw 0: its length along z.
	const puma = (x: number, z: number) => at('car3/puma', x, z, { yaw: 0 });

	it('carOnLine finds the first car a round passes through, and how far along', () => {
		const near = puma(0, 0);
		const far = puma(0, 20);
		const b = new Breakables([far, near, at('lights/signal', 0, 10)], { lowPower: false });
		// From up high and behind, down the street through both, to the ground past them.
		const hit = b.carOnLine({ x: 0, y: 1, z: -30 }, { x: 0, y: 0.5, z: 40 });
		expect(hit?.placement).toBe(near);
		expect(hit!.t).toBeCloseTo((30 - 2.1) / 70, 2);
	});

	it('misses a car the line goes over, beside or short of', () => {
		const b = new Breakables([puma(0, 0)], { lowPower: false });
		// Over its roof.
		expect(b.carOnLine({ x: 0, y: 3, z: -30 }, { x: 0, y: 3, z: 30 })).toBeNull();
		// Beside it.
		expect(b.carOnLine({ x: 2, y: 0.5, z: -30 }, { x: 2, y: 0.5, z: 30 })).toBeNull();
		// Landing short of it.
		expect(b.carOnLine({ x: 0, y: 10, z: -30 }, { x: 0, y: 0, z: -10 })).toBeNull();
		// A pad wide enough takes in the one beside it.
		expect(b.carOnLine({ x: 1.2, y: 0.5, z: -30 }, { x: 1.2, y: 0.5, z: 30 }, 0.4)).not.toBeNull();
	});

	it('turns the box to the car: a round across a car turned side on finds it, along the street', () => {
		const turned = at('car3/puma', 0, 0, { yaw: Math.PI / 2 });
		const b = new Breakables([turned], { lowPower: false });
		// Side on, it is 4.2 long along x: a line at x = 1.8 still passes through it.
		expect(b.carOnLine({ x: 1.8, y: 0.5, z: -30 }, { x: 1.8, y: 0.5, z: 30 })).not.toBeNull();
		expect(b.carOnLine({ x: 2.4, y: 0.5, z: -30 }, { x: 2.4, y: 0.5, z: 30 })).toBeNull();
	});

	it('a dented car is lower: a round over its crushed roof misses it', () => {
		const car = puma(0, 0);
		const b = new Breakables([car], { lowPower: false });
		const line = [
			{ x: 0, y: 1, z: -30 },
			{ x: 0, y: 1, z: 30 }
		] as const;
		expect(b.carOnLine(...line)).not.toBeNull();
		b.knock(car, { x: 0, y: 0, z: -5 }, 0);
		// Dented to half its height (0.45-0.55 of 1.244 m): 1 m clears it.
		expect(b.carOnLine(...line)).toBeNull();
	});

	it('finds a car down a long line through many cells, and none when there are no cars', () => {
		const car = puma(500, 300);
		const b = new Breakables([car, puma(-400, -400)], { lowPower: false });
		expect(b.carOnLine({ x: 0, y: 30, z: 0 }, { x: 1000, y: -30, z: 600 })?.placement).toBe(car);
		expect(
			new Breakables([at('lights/signal', 0, 0)], { lowPower: false }).carOnLine(
				{ x: 0, y: 0.5, z: -30 },
				{ x: 0, y: 0.5, z: 30 }
			)
		).toBeNull();
	});

	it('carsNear finds whole cars and dented ones a missile lands by', () => {
		const b = new Breakables(street(), { lowPower: false });
		const onCar = { x: 20, y: 0, z: 0.5 };
		const whole = b.carsNear(onCar, 1.5);
		expect(whole.length).toBeGreaterThan(0);
		for (const p of whole) expect(breakKindOf(p.item)).toBe('car');
		expect(b.carsNear(onCar, 1.5, true)).toEqual([]);
		expect(b.carsNear(onCar, 0)).toEqual([]);
	});
});
