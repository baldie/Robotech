// The boss flies higher and fires from her forearms (#1331, split from #1289).
// Today's model, the Queadluun-Rau, unchanged: only where she flies and where
// her rounds leave. Every round's `from` sits on one of the muzzle points of
// core/foes/muzzles, she climbs past the old ceilings and stays in the hold,
// and her torso faces a line before a round leaves along it (#1241).
import { describe, expect, it } from 'vitest';
import { cityProxies } from '../city/biome';
import { CITY, cityLayout, MAX_TOP } from '../city/layout';
import { createHealth } from '../combat/damage';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { FOE_MUZZLES } from '../foes/muzzles';
import { foeModel, pickPods, PODS } from '../foes/pods';
import { cityRoam } from './cityRoam';
import { STEP_MS } from '../loop';
import { length, rotateVector, sub, type Vec3 } from '../math';
import type { Lead } from './lead';
import { ALERT } from './alert';
import { HIGHGROUND } from './highground';
import {
	aloft,
	FACE_FIRE,
	muzzleOf,
	ROAM,
	roamRules,
	roamWorld,
	startRoam,
	stepRoam,
	type Quarry,
	type RoamRules,
	type RoamShot
} from './roam';

const layout = cityLayout(7);
const world = roamWorld(layout, cityProxies(layout));
const rules = roamRules(world);
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const GUNS = FOE_MUZZLES.queadluun!;
/** The old ceilings, before #1331: her join height and her climb toward a Fighter. */
const OLD_CLEAR = 190;
const OLD_CEILING = 160;

function lead(at: Vec3, role?: Lead['role']): Lead {
	return {
		travelled: 0,
		position: at,
		before: at,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: true,
		health: createHealth('leader'),
		...(role ? { role } : {})
	};
}

const moody = (l: Lead, whim: number): Lead => ({
	...l,
	roam: { ...l.roam!, whim, whimTarget: whim, whimMs: 1e9 }
});

interface Flown {
	readonly shots: { readonly shot: RoamShot; readonly by: Lead }[];
	readonly path: Vec3[];
}

function fly(start: Lead, quarry: Quarry, seconds: number, r: RoamRules = rules): Flown {
	let l = start;
	const out: Flown = { shots: [], path: [] };
	for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
		const step = stepRoam(l, r, quarry, STEP_MS);
		l = step.lead;
		for (const shot of step.shots) out.shots.push({ shot, by: l });
		out.path.push(l.position);
	}
	return out;
}

const start = { x: 200, y: 96, z: boulevard };
/** A Fighter high over the boulevard: she charges it and climbs toward it. */
const high: Quarry = {
	position: { x: start.x - 260, y: 380, z: boulevard + 10 },
	afoot: false,
	forward: { x: 1, y: 0, z: 0 }
};
/** A Fighter at her own height: she charges and fires on it. */
const level: Quarry = {
	position: { x: start.x - 260, y: 90, z: boulevard + 10 },
	afoot: false,
	forward: { x: 1, y: 0, z: 0 }
};
/** A pilot on foot far off, indoors: nothing to hunt, so she shoots up the streets. */
const den = world.buildings
	.filter((b) => b.top > 20)
	.map((b) => ({
		b,
		d: Math.hypot((b.lot.x0 + b.lot.x1) / 2 + 1100, (b.lot.z0 + b.lot.z1) / 2 + 650)
	}))
	.sort((p, q) => p.d - q.d)[0]!.b;
const far: Quarry = {
	position: { x: (den.lot.x0 + den.lot.x1) / 2, y: 4, z: (den.lot.z0 + den.lot.z1) / 2 },
	afoot: true,
	forward: null
};

describe('her forearm muzzles (#1331)', () => {
	it('are one table, read off the model: a gun each side, ahead of her centre', () => {
		expect(GUNS).toHaveLength(2);
		const [right, left] = GUNS;
		// One each side, some 7 m out along her arms, and ahead of her.
		expect(right!.x).toBeGreaterThan(6);
		expect(left!.x).toBeLessThan(-6);
		for (const g of GUNS) expect(g.z).toBeGreaterThan(3);
		// muzzleOf reads the table: the kth gun, and the middle without k.
		const at = { x: 10, y: 50, z: -20 };
		const q = { x: 0, y: Math.sin(0.4), z: 0, w: Math.cos(0.4) };
		for (const [k, g] of GUNS.entries()) {
			const want = rotateVector(q, g);
			const got = sub(muzzleOf(at, q, GUNS, k), at);
			expect(length(sub(got, want))).toBeLessThan(1e-9);
		}
		// The middle of her guns: where she judges her line of sight from.
		const mid = sub(muzzleOf(at, q, GUNS), at);
		const half = rotateVector(q, {
			x: (GUNS[0]!.x + GUNS[1]!.x) / 2,
			y: (GUNS[0]!.y + GUNS[1]!.y) / 2,
			z: (GUNS[0]!.z + GUNS[1]!.z) / 2
		});
		expect(length(sub(mid, half))).toBeLessThan(1e-9);
		// A pod (no guns in the table) keeps its old point.
		const pod = muzzleOf(at, q, null);
		expect(length(sub(pod, at))).toBeCloseTo(Math.hypot(5, 1), 6);
	});

	/** Whether `from` is one of her guns as she stood when it left. */
	const onGun = (from: Vec3, by: Lead) =>
		GUNS.some((_, k) => length(sub(from, muzzleOf(by.position, by.orientation, GUNS, k))) < 1e-9);

	it('every boss round and cannon shell leaves from a forearm muzzle, both guns in turn', () => {
		const boss = (whim: number) => moody(startRoam(lead(start, 'boss'), rules), whim);
		const shots = [...fly(boss(0.9), level, 20).shots, ...fly(boss(0.1), far, 40).shots];
		expect(shots.length).toBeGreaterThan(30);
		expect(shots.some(({ shot }) => shot.kind === 'cannon')).toBe(true);
		for (const { shot, by } of shots) expect(onGun(shot.from, by)).toBe(true);
		// Never from her centre, and from both forearms.
		const sides = new Set<number>();
		for (const { shot, by } of shots) {
			const right = rotateVector(by.orientation, { x: 1, y: 0, z: 0 });
			const side = Math.sign(
				(shot.from.x - by.position.x) * right.x +
					(shot.from.y - by.position.y) * right.y +
					(shot.from.z - by.position.z) * right.z
			);
			expect(length(sub(shot.from, by.position))).toBeGreaterThan(6);
			sides.add(side);
		}
		expect([...sides].sort()).toEqual([-1, 1]);
	});

	it('her torso faces each round’s line before it leaves (#1241)', () => {
		const shots = fly(moody(startRoam(lead(start, 'boss'), rules), 0.9), level, 20).shots;
		expect(shots.length).toBeGreaterThan(30);
		for (const { shot, by } of shots) {
			if (shot.kind !== 'pulse') continue;
			const f = rotateVector(by.orientation, { x: 0, y: 0, z: 1 });
			// A round leaves a forearm some 7 m to her side, so it crosses her
			// line on its way: where it comes closest to it, it is on it.
			let off = Infinity;
			for (let i = 0; i <= 400; i++) {
				const k = i / 400;
				const d = {
					x: shot.from.x + (shot.to.x - shot.from.x) * k - by.position.x,
					z: shot.from.z + (shot.to.z - shot.from.z) * k - by.position.z
				};
				if (Math.hypot(d.x, d.z) < 20) continue;
				off = Math.min(off, Math.abs(Math.atan2(f.x * d.z - f.z * d.x, f.x * d.x + f.z * d.z)));
			}
			expect(off).toBeLessThanOrEqual(FACE_FIRE + 0.005);
		}
	});
});

describe("Miriya's tri-barrel guns (#1289)", () => {
	const miriya: RoamRules = { ...rules, pods: PODS };
	const MIRIYA = FOE_MUZZLES.miriya!;

	it('are her own: one under each forearm, ahead of her and under her shoulders', () => {
		expect(MIRIYA).toHaveLength(2);
		const [right, left] = MIRIYA;
		expect(right!.x).toBeGreaterThan(2.5);
		expect(left!.x).toBeLessThan(-4);
		for (const g of MIRIYA) {
			expect(g.z).toBeGreaterThan(2.5);
			expect(g.y).toBeLessThan(0);
		}
	});

	it('every boss round and cannon shell leaves from one of them, both in turn', () => {
		const onGun = (from: Vec3, by: Lead) =>
			MIRIYA.some(
				(_, k) => length(sub(from, muzzleOf(by.position, by.orientation, MIRIYA, k))) < 1e-9
			);
		const boss = (whim: number) => moody(startRoam(lead(start, 'boss'), miriya), whim);
		const shots = [
			...fly(boss(0.9), level, 20, miriya).shots,
			...fly(boss(0.1), far, 40, miriya).shots
		];
		expect(shots.length).toBeGreaterThan(30);
		expect(shots.some(({ shot }) => shot.kind === 'cannon')).toBe(true);
		const guns = new Set<number>();
		for (const { shot, by } of shots) {
			expect(onGun(shot.from, by)).toBe(true);
			guns.add(
				MIRIYA.findIndex(
					(_, k) => length(sub(shot.from, muzzleOf(by.position, by.orientation, MIRIYA, k))) < 1e-9
				)
			);
		}
		expect([...guns].sort()).toEqual([0, 1]);
		// A foe that is not the boss still fires from the power armour's forearms.
		const grunt = fly(moody(startRoam(lead(start), miriya), 0.9), level, 20, miriya).shots;
		for (const { shot, by } of grunt)
			expect(
				GUNS.some(
					(_, k) => length(sub(shot.from, muzzleOf(by.position, by.orientation, GUNS, k))) < 1e-9
				)
			).toBe(true);
	});
});

describe('she flies higher (#1331)', () => {
	it('her heights are over the old ones, above the roofs and under the girders', () => {
		const b = ROAM.boss;
		expect(b.clear).toBeGreaterThan(OLD_CLEAR);
		expect(b.ceiling).toBeGreaterThan(OLD_CEILING);
		const girders = CITY.ceiling - CITY.girderDepth;
		for (const h of [b.clear + 10, b.ceiling, ...Object.values(b.height)])
			expect(h).toBeLessThan(girders - 20);
		expect(b.clear).toBeGreaterThan(MAX_TOP);
		for (const [action, h] of Object.entries(b.height))
			expect(h).toBeGreaterThan(ROAM.height[action as keyof typeof ROAM.height]);
		// Only the boss: the rules for any other foe are as they were.
		const up = aloft(rules);
		expect(up.tuning.clear).toBe(b.clear);
		expect(up.tuning.charge.ceiling).toBe(b.ceiling);
		expect(rules.tuning.clear).toBe(OLD_CLEAR);
		expect(rules.tuning.charge.ceiling).toBe(OLD_CEILING);
	});

	it('charging a Fighter high above, she climbs past the old ceiling; a flyer that is not the boss does not', () => {
		const eyes = roamRules(world, undefined, null, ALERT);
		const climb = (role?: Lead['role']) =>
			Math.max(
				...fly(moody(startRoam(lead(start, role), rules), 0.9), high, 30).path.map((p) => p.y)
			);
		const boss = climb('boss');
		expect(boss).toBeGreaterThan(OLD_CLEAR);
		expect(boss).toBeLessThan(CITY.ceiling - CITY.girderDepth);
		expect(climb()).toBeLessThanOrEqual(OLD_CLEAR + 10);
		expect(eyes.tuning.charge.ceiling).toBe(OLD_CEILING);
	});

	it('up there she still fires on the Fighter: in its reach, as it is in hers', () => {
		const out = fly(moody(startRoam(lead(start, 'boss'), rules), 0.9), high, 30);
		const late = out.shots.filter(({ by }) => by.position.y > OLD_CLEAR);
		expect(late.length).toBeGreaterThan(0);
		for (const { shot, by } of late) expect(onGunLoose(shot.from, by)).toBe(true);
	});

	it('taking high ground while hunting a Veritech above 260 m climbs over the blocker instead of dropping to 260 m (#2149)', () => {
		const bossAt = { x: 200, y: 300, z: boulevard };
		const quarryAt = { x: 80, y: 300, z: boulevard };
		const blocker = {
			center: { x: 140, y: 152, z: boulevard },
			half: { x: 10, y: 152, z: 40 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			layer: 0
		};
		const blockedWorld = roamWorld(layout, [...cityProxies(layout), blocker]);
		const blockedRules: RoamRules = { ...roamRules(blockedWorld), highground: HIGHGROUND };
		const started = moody(startRoam(lead(bossAt, 'boss'), blockedRules), 0.9);
		let l: Lead = { ...started, roam: { ...started.roam!, joined: true } };
		const prey: Quarry = { position: quarryAt, afoot: false, forward: { x: 1, y: 0, z: 0 } };

		let sawLift = false;
		let minYAfterLift = Infinity;
		let maxYAfterLift = -Infinity;
		for (let k = 0; k < (4 * 1000) / STEP_MS; k++) {
			l = stepRoam(l, blockedRules, prey, STEP_MS).lead;
			if ((l.roam?.perch?.lift ?? 0) > 0) {
				sawLift = true;
				minYAfterLift = Math.min(minYAfterLift, l.position.y);
				maxYAfterLift = Math.max(maxYAfterLift, l.position.y);
			}
		}

		expect(sawLift).toBe(true);
		expect(maxYAfterLift).toBeGreaterThan(305);
		expect(minYAfterLift).toBeGreaterThanOrEqual(299.5);
	});
});

const onGunLoose = (from: Vec3, by: Lead) =>
	GUNS.some((_, k) => length(sub(from, muzzleOf(by.position, by.orientation, GUNS, k))) < 1e-6);

describe('her guns are on the model she wears (#1466)', () => {
	const onGuns = (guns: readonly Vec3[]) => (from: Vec3, by: Lead) =>
		guns.some((_, k) => length(sub(from, muzzleOf(by.position, by.orientation, guns, k))) < 1e-9);
	const bossShots = (r: RoamRules) => {
		const boss = (whim: number) => moody(startRoam(lead(start, 'boss'), r), whim);
		return [...fly(boss(0.9), level, 20, r).shots, ...fly(boss(0.1), far, 40, r).shots];
	};

	it('`?pods=off`: drawn as the power armour, every boss round leaves an armour muzzle', () => {
		const search = '?pods=off&cityseed=7';
		expect(foeModel('boss', pickPods(search))).toBe('queadluun');
		const off = cityRoam(world, CITY_BEHAVIOUR, search)!;
		const shots = bossShots(off);
		expect(shots.length).toBeGreaterThan(30);
		for (const { shot, by } of shots) expect(onGuns(GUNS)(shot.from, by)).toBe(true);
	});

	it("by default she is Miriya's Queadluun-Rau, and fires from its tri-barrels", () => {
		const search = '?cityseed=7';
		expect(foeModel('boss', pickPods(search))).toBe('miriya');
		const on = cityRoam(world, CITY_BEHAVIOUR, search)!;
		const shots = bossShots(on);
		expect(shots.length).toBeGreaterThan(30);
		for (const { shot, by } of shots) expect(onGuns(FOE_MUZZLES.miriya!)(shot.from, by)).toBe(true);
	});
});
