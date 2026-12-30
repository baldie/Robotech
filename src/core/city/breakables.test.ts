import { describe, expect, it } from 'vitest';
import {
	BREAKABLES,
	Breakables,
	BreakMotion,
	CAR_WRECK,
	crumple,
	breakKindOf,
	fallAngle,
	reachOf,
	treeHealth,
	trunkLine,
	wreckOf,
	writeBroken,
	type BrokenState
} from './breakables';
import { seeded } from '../breach/random';
import { dressCity } from './dressing';
import { ITEM_POSTS, itemSize, postAt } from './kits';
import { macrossCity } from './levels';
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
	for (let i = 0; i < 12; i++) out.push(at('rivercars/classic', 4 * i, 0));
	for (let i = 0; i < 12; i++) out.push(at('lights/signal', 4 * i, 6));
	out.push(at('trees/pine', 20, 12), at('rivercars/hatch', 400, 400), at('furniture/sofa', 8, 3));
	return out;
}

const FOOT = { x: 20, y: 0, z: 3 };

describe('which props break', () => {
	it('knows what each item does', () => {
		expect(breakKindOf('rivercars/classic')).toBe('car');
		expect(breakKindOf('rivercars/van')).toBe('car');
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
		const drawn = new BreakMotion(b.placements);
		drawn.see(b.state.down);
		for (let t = 0; t < 4000; t += 16) for (const i of drawn.moving(t)) items.add(i);
		expect(items.size).toBeGreaterThan(0);
		// Nothing moves any more, and nothing is mended.
		expect(drawn.moving(5000).size).toBe(0);
		expect(b.count).toBe(first);
		b.reset();
		expect(b.count).toBe(0);
		expect(b.near('stomp', FOOT).length).toBe(first);
	});

	it('has an item come up one frame after its last prop comes to rest, then never', () => {
		const b = new Breakables([at('rivercars/classic', 0, 0)], { lowPower: false });
		b.hit('stomp', { x: 0, y: 0, z: 1 }, 0);
		const drawn = new BreakMotion(b.placements);
		drawn.see(b.state.down);
		expect(drawn.moving(0).size).toBeLessThanOrEqual(1);
		expect(drawn.moving(100).has('rivercars/classic')).toBe(true);
		expect(drawn.moving(3000).has('rivercars/classic')).toBe(true);
		expect(drawn.moving(3016).size).toBe(0);
	});
});

describe('the low-power caps', () => {
	it('caps a hit but always breaks the nearest', () => {
		const crowd: Placement[] = [];
		for (let i = 0; i < 80; i++)
			crowd.push(at('rivercars/classic', (i % 10) * 2, Math.floor(i / 10) * 2));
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

	/** Fells `p` from `sides` spots 3 m off its shaft; names each fall whose shaft's foot leaves its place. */
	const strayFeet = (p: Placement, sides: number): string[] => {
		const bad: string[] = [];
		const post = ITEM_POSTS[p.item]!;
		const stood = postAt(p);
		for (let i = 0; i < sides; i++) {
			const a = (i / sides) * Math.PI * 2;
			const b = new Breakables([p], { lowPower: false });
			b.hit('stomp', { x: stood.x + Math.sin(a) * 3, y: p.y, z: stood.z + Math.cos(a) * 3 }, 0);
			const s = b.stateOf(p)!;
			// Through the fall as well as at rest: the foot never travels.
			for (const u of [0, 0.4, 0.8, 1, 2]) {
				const m = mat(p, s, s.at + s.durMs * u);
				const foot = [12, 13, 14].map((k, j) => post.x * m[j]! + post.z * m[8 + j]! + m[k]!);
				const up = foot[1]! - p.y;
				const off = Math.hypot(foot[0]! - stood.x, foot[2]! - stood.z);
				if (Math.abs(up) > 0.2 || off > 0.5)
					bad.push(`${p.item} side ${i} at ${u}: ${up.toFixed(2)} up, ${off.toFixed(2)} off`);
			}
			// Still leaning at about 45 degrees (#387).
			const rest = mat(p, s, s.at + s.durMs * 2)[5]! / p.scale;
			if (rest > 0.8 || rest < 0.6) bad.push(`${p.item} side ${i}: leans ${rest}`);
		}
		return bad;
	};

	it('turns every post about the foot of its drawn shaft, from any side, at any facing (#4000)', () => {
		const bad: string[] = [];
		for (const item of Object.keys(ITEM_POSTS) as ItemRef[])
			for (const yaw of [0, 1.1, Math.PI, -Math.PI / 2])
				bad.push(...strayFeet(at(item, 5, -8, { yaw, y: 4 }), 8));
		expect(bad).toEqual([]);
	});

	it("keeps a downtown lamp's foot on the pavement in the default Macross City run (#4000)", () => {
		const lamp = dressCity(macrossCity(5), { lowPower: false }).find(
			(p) => p.item === 'rcprops/lamp' && Math.hypot(p.x + 1164, p.z + 303.8) < 0.1
		)!;
		expect(lamp).toBeDefined();
		expect(strayFeet(lamp, 8)).toEqual([]);
	});

	it('wrecks a car without flattening it (#1335): its shape kept, sunk onto its belly, no two stomps the same', () => {
		const cars = Array.from({ length: 6 }, (_, i) => at('rivercars/classic', i * 10, 0));
		const b = new Breakables(cars, { lowPower: false });
		for (const c of cars) b.hit('stomp', { x: c.x, y: 0, z: 0 }, 0);
		const offenders: string[] = [];
		const seen = new Set<string>();
		const [lo, hi] = BREAKABLES.car.sink;
		for (const c of cars) {
			const s = b.stateOf(c)!;
			for (const u of [0.3, 1, 4]) {
				const m = mat(c, s, s.at + s.durMs * u);
				// Each local axis keeps its length: no squash, no spread.
				for (const k of [0, 4, 8]) {
					const len = Math.hypot(m[k]!, m[k + 1]!, m[k + 2]!);
					if (Math.abs(len - c.scale) > 1e-5) offenders.push(`axis ${k} at ${u}: ${len}`);
				}
			}
			const m = mat(c, s, s.at + s.durMs * 4);
			// Its wheels gone, it sits down by the settle, never into the street.
			if (!(-m[13]! >= lo - 1e-6 && -m[13]! <= hi + 1e-6)) offenders.push(`sank ${-m[13]!}`);
			if (Math.abs(m[12]! - c.x) > 1e-9 || Math.abs(m[14]! - c.z) > 1e-9) offenders.push('moved');
			seen.add([s.sink, s.roll, s.pitch].map((v) => v.toFixed(4)).join());
		}
		expect(offenders).toEqual([]);
		expect(seen.size).toBe(cars.length);
	});

	it('keeps a wreck level enough to rest on its belly: a few degrees at most', () => {
		const r = seeded(1335);
		for (let i = 0; i < 50; i++) {
			const c = crumple(r);
			expect(Math.abs(c.roll)).toBeLessThanOrEqual(BREAKABLES.car.tilt[1]);
			expect(Math.abs(c.pitch)).toBeLessThanOrEqual(BREAKABLES.car.tilt[1]);
			expect(c.sink).toBeGreaterThanOrEqual(BREAKABLES.car.sink[0]);
			expect(c.sink).toBeLessThanOrEqual(BREAKABLES.car.sink[1]);
		}
	});

	it('stands until its time, and a hit twice from the same spot still varies', () => {
		const p = at('rivercars/classic', 0, 0);
		const b = new Breakables([p], { lowPower: false });
		b.hit('stomp', { x: 0, y: 0, z: 0 }, 1000, 1, 500);
		const s = b.stateOf(p)!;
		expect(s.at).toBeGreaterThanOrEqual(1500);
		expect(writeBroken(new Float32Array(16), 0, p, s, 1400)).toBe(false);
	});
});

describe('a crushed car is a wreck (#1335)', () => {
	it('is 0 standing, rises over its settle, and stays 1 for the run', () => {
		const p = at('rivercars/sedan', 0, 0);
		const b = new Breakables([p], { lowPower: false });
		expect(wreckOf(b.stateOf(p), 0)).toBe(0);
		b.hit('stomp', { x: 0, y: 0, z: 0 }, 1000);
		const s = b.stateOf(p)!;
		expect(s.kind).toBe('car');
		expect(wreckOf(s, s.at - 1)).toBe(0);
		const mid = wreckOf(s, s.at + s.durMs * 0.5);
		expect(mid).toBeGreaterThan(0);
		expect(mid).toBeLessThan(1);
		expect(wreckOf(s, s.at + s.durMs)).toBe(1);
		expect(wreckOf(s, s.at + 3_600_000)).toBe(1);
		// Glass and wheels go partway through, never before it starts nor after it rests.
		expect(CAR_WRECK.brokenAt).toBeGreaterThan(0);
		expect(CAR_WRECK.brokenAt).toBeLessThan(1);
		expect(CAR_WRECK.glassLeft).toBeGreaterThan(0);
		expect(CAR_WRECK.glassLeft).toBeLessThan(1);
	});

	it('is only ever a car: a felled pole or tree is no wreck', () => {
		const pole = at('lights/signal', 0, 0);
		const tree = at('trees/pine', 6, 0);
		const b = new Breakables([pole, tree], { lowPower: false });
		b.hit('landing', { x: 3, y: 0, z: 0 }, 0);
		for (const p of [pole, tree]) {
			const s = b.stateOf(p);
			expect(s).toBeDefined();
			expect(wreckOf(s, s!.at + s!.durMs * 2)).toBe(0);
		}
	});

	it('is the same wreck for the same seed: decided in core, on the sim clock', () => {
		const run = () => {
			const cars = Array.from({ length: 4 }, (_, i) => at('rivercars/van', i * 5, 0));
			const b = new Breakables(cars, { lowPower: false });
			b.hit('landing', { x: 7, y: 0, z: 0 }, 250);
			return cars.map((c) => {
				const s = b.stateOf(c);
				return s ? [s.at, s.sink, s.roll, s.pitch, wreckOf(s, 400)].join() : 'standing';
			});
		};
		expect(run()).toEqual(run());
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
		const car = at('rivercars/hatch', 0, 0, { yaw: Math.PI / 2 });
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

describe('a felled tree lies flat (#485)', () => {
	it('comes all the way down, whatever felled it, away from the hit, with its boughs on the street', () => {
		const offenders: string[] = [];
		for (const item of ['trees/pine', 'trees/fir', 'trees/spruce', 'trees/sapling'] as const)
			for (const cause of ['slam', 'stomp', 'landing', 'missile'] as const) {
				const tree = at(item, 0, 0, { yaw: 0.7, scale: 1.1 });
				const b = new Breakables([tree], { lowPower: false });
				b.hit(cause, { x: -2, y: 1, z: 1 }, 0);
				const s = b.stateOf(tree);
				if (!s) {
					offenders.push(`${item} ${cause}: did not fall`);
					continue;
				}
				const m = mat(tree, s, s.at + s.durMs);
				const up = Math.hypot(m[4]!, m[5]!, m[6]!);
				// Its trunk within 5 degrees of the street.
				if (m[5]! / up > Math.sin((5 * Math.PI) / 180))
					offenders.push(`${item} ${cause}: trunk at ${Math.asin(m[5]! / up)} rad`);
				// Away from the hit: the hit is to the -x, +z side.
				if (m[4]! * 2 - m[6]! < 0) offenders.push(`${item} ${cause}: fell toward the hit`);
				// Low: the trunk's foot rides no higher than the crushed crown's half-width.
				const [w, , d] = itemSize(item);
				const lift = m[13]!;
				if (lift <= 0 || lift > Math.min(w, d) * 0.5 * 1.1 * BREAKABLES.tree.crush)
					offenders.push(`${item} ${cause}: lifted ${lift}`);
				// The crown crushed against the street: the axis that ends up vertical is shorter.
				const vertical = [m[0]!, m[1]!, m[2]!, m[8]!, m[9]!, m[10]!];
				const tallest = Math.max(Math.abs(vertical[1]!), Math.abs(vertical[4]!));
				if (tallest > 1.1 * BREAKABLES.tree.crush + 0.05)
					offenders.push(`${item} ${cause}: crown not crushed ${tallest}`);
			}
		expect(offenders).toEqual([]);
	});

	it('crushes only as it lands: upright and mid-fall it keeps its shape', () => {
		const tree = at('trees/fir', 0, 0, { yaw: 0 });
		const b = new Breakables([tree], { lowPower: false });
		b.hit('stomp', { x: 0, y: 0, z: -2 }, 0);
		const s = b.stateOf(tree)!;
		const m0 = mat(tree, s, s.at);
		expect(m0[5]).toBeCloseTo(1, 6);
		expect(Math.hypot(m0[0]!, m0[1]!, m0[2]!)).toBeCloseTo(1, 6);
		expect(Math.hypot(m0[8]!, m0[9]!, m0[10]!)).toBeCloseTo(1, 6);
		const mid = mat(tree, s, s.at + s.durMs * 0.4);
		expect(Math.hypot(mid[8]!, mid[9]!, mid[10]!)).toBeCloseTo(1, 6);
	});

	it('gives its trunk line on the ground once it lies, upright before', () => {
		const tree = at('trees/pine', 5, 5, { yaw: 0 });
		const b = new Breakables([tree], { lowPower: false });
		b.hit('stomp', { x: 5, y: 0, z: 3 }, 100);
		const s = b.stateOf(tree)!;
		const before = trunkLine(tree, s, 0);
		expect(before.top.y).toBeCloseTo(itemSize('trees/pine')[1], 3);
		const { foot, top } = trunkLine(tree, s, s.at + s.durMs);
		expect(Math.abs(top.y - foot.y)).toBeLessThan(1);
		expect(Math.hypot(top.x - foot.x, top.z - foot.z)).toBeGreaterThan(7);
		// Away from the hit at z = 3: toward +z.
		expect(top.z).toBeGreaterThan(foot.z + 6);
	});
});

describe('shot trees (#480)', () => {
	const grove = () => [
		at('trees/fir', 0, 20),
		at('trees/sapling', 0, 40),
		at('lights/signal', 3, 20),
		at('rivercars/classic', 0, 60)
	];
	const gun = { x: 0, y: 4, z: 0 };

	it('needs more rounds for a taller tree, within bounds', () => {
		expect(treeHealth(4.5)).toBeLessThan(treeHealth(9.4));
		expect(treeHealth(1)).toBe(5);
		expect(treeHealth(40)).toBe(12);
	});

	it('takes rounds on the first tree in the line, then fells it, burning, away from the gun', () => {
		const trees = grove();
		const fir = trees[0]!;
		const b = new Breakables(trees, { lowPower: false });
		const hp = treeHealth(itemSize('trees/fir')[1]);
		const to = { x: 0, y: 4, z: 100 };
		for (let i = 1; i < hp; i++) {
			const strike = b.shoot(gun, to, i * 50, 20);
			expect(strike?.placement).toBe(fir);
			expect(strike?.felled).toBe(false);
			// It stops at the near side of the tree.
			expect(strike!.at.z).toBeGreaterThan(17);
			expect(strike!.at.z).toBeLessThan(20);
		}
		expect(b.isBroken(fir)).toBe(false);
		expect(b.woundsOf(fir)).toBe(hp - 1);
		const last = b.shoot(gun, to, 1000, 20)!;
		expect(last.felled).toBe(true);
		const s = b.stateOf(fir)!;
		expect(s.burning).toBe(true);
		expect(s.kind).toBe('tree');
		// It falls as the round lands, away from the gun (toward +z).
		expect(s.at).toBe(1020);
		expect(s.dirZ).toBeGreaterThan(Math.cos(BREAKABLES.tree.wander) - 1e-6);
		// Down, the next round goes on through to the sapling behind.
		expect(b.shoot(gun, to, 1100)?.placement).toBe(trees[1]);
	});

	it('is told of each fire once, when the tree begins to fall', () => {
		const trees = grove();
		const b = new Breakables(trees, { lowPower: false });
		for (let i = 0; i < 20; i++) b.shoot(gun, { x: 0, y: 4, z: 30 }, 0, 40);
		const drawn = new BreakMotion(trees);
		drawn.see(b.state.down);
		expect(drawn.ignited(10)).toEqual([]);
		const lit = drawn.ignited(40);
		expect(lit.map((l) => l.placement)).toEqual([trees[0]]);
		expect(drawn.ignited(5000)).toEqual([]);
		expect([...b.burning()].map(([p]) => p)).toEqual([trees[0]]);
	});

	it('misses a round that passes over, beside or short of a tree', () => {
		const b = new Breakables(grove(), { lowPower: false });
		expect(b.shoot(gun, { x: 0, y: 60, z: 60 }, 0)?.placement.item).not.toBe('trees/fir');
		expect(b.shoot({ x: 10, y: 2, z: 0 }, { x: 10, y: 2, z: 100 }, 0)).toBeNull();
		expect(b.shoot(gun, { x: 0, y: 4, z: 10 }, 0)).toBeNull();
	});

	it('sets the trees a missile fells alight, never those a foot or a slam fells', () => {
		const trees = grove();
		const b = new Breakables(trees, { lowPower: false });
		b.hit('stomp', { x: 0, y: 0, z: 18 }, 0);
		expect(b.stateOf(trees[0]!)?.burning).toBe(false);
		b.hit('missile', { x: 0, y: 2, z: 38 }, 0);
		expect(b.stateOf(trees[1]!)?.burning).toBe(true);
		// Only trees burn: the car and the pole a missile breaks do not.
		const more = grove();
		const c = new Breakables(more, { lowPower: false });
		c.hit('missile', { x: 1, y: 1, z: 20 }, 0);
		expect(c.stateOf(more[0]!)?.burning).toBe(true);
		expect(c.stateOf(more[2]!)?.kind).toBe('pole');
		expect(c.stateOf(more[2]!)?.burning).toBe(false);
	});

	it('with ?treefire=off, rounds pass and missiles fell trees unburnt, as before', () => {
		const trees = grove();
		const b = new Breakables(trees, { lowPower: false, treeFire: false });
		expect(b.shoot(gun, { x: 0, y: 4, z: 100 }, 0)).toBeNull();
		b.hit('missile', { x: 0, y: 2, z: 38 }, 0);
		expect(b.stateOf(trees[1]!)?.burning).toBe(false);
		expect([...b.burning()]).toEqual([]);
	});

	it('forgets wounds and fires on a new run', () => {
		const trees = grove();
		const b = new Breakables(trees, { lowPower: false });
		b.shoot(gun, { x: 0, y: 4, z: 100 }, 0);
		expect(b.woundsOf(trees[0]!)).toBe(1);
		b.reset();
		expect(b.woundsOf(trees[0]!)).toBe(0);
		expect([...b.burning()]).toEqual([]);
	});
});

describe('a round on a car (#479)', () => {
	// rivercars/classic: 1.99 wide, 1.47 tall, 4.494 long. Yaw 0: its length along z.
	const classic = (x: number, z: number) => at('rivercars/classic', x, z, { yaw: 0 });

	it('carOnLine finds the first car a round passes through, and how far along', () => {
		const near = classic(0, 0);
		const far = classic(0, 20);
		const b = new Breakables([far, near, at('lights/signal', 0, 10)], { lowPower: false });
		// From up high and behind, down the street through both, to the ground past them.
		const hit = b.carOnLine({ x: 0, y: 1, z: -30 }, { x: 0, y: 0.5, z: 40 });
		expect(hit?.placement).toBe(near);
		expect(hit!.t).toBeCloseTo((30 - 2.247) / 70, 2);
	});

	it('misses a car the line goes over, beside or short of', () => {
		const b = new Breakables([classic(0, 0)], { lowPower: false });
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
		const turned = at('rivercars/classic', 0, 0, { yaw: Math.PI / 2 });
		const b = new Breakables([turned], { lowPower: false });
		// Side on, it is 4.494 long along x: a line at x = 1.8 still passes through it.
		expect(b.carOnLine({ x: 1.8, y: 0.5, z: -30 }, { x: 1.8, y: 0.5, z: 30 })).not.toBeNull();
		expect(b.carOnLine({ x: 2.4, y: 0.5, z: -30 }, { x: 2.4, y: 0.5, z: 30 })).toBeNull();
	});

	it('a wreck sits lower (#1335): a round just over its sunk roof misses it', () => {
		const car = classic(0, 0);
		const b = new Breakables([car], { lowPower: false });
		const line = [
			{ x: 0, y: 1.4, z: -30 },
			{ x: 0, y: 1.4, z: 30 }
		] as const;
		expect(b.carOnLine(...line)).not.toBeNull();
		b.knock(car, { x: 0, y: 0, z: -5 }, 0);
		// 1.47 m standing; sunk 0.18-0.22 m onto its belly, 1.4 m clears it.
		expect(b.carOnLine(...line)).toBeNull();
	});

	it('finds a car down a long line through many cells, and none when there are no cars', () => {
		const car = classic(500, 300);
		const b = new Breakables([car, classic(-400, -400)], { lowPower: false });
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
