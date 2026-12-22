import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import {
	BEACON,
	beaconEnabled,
	beaconOffer,
	createBeacon,
	destroidPose,
	destroidPost,
	headingTo,
	keepOff,
	mountAt,
	MUZZLES,
	roundMount,
	roundsAim,
	volleyAim,
	marks,
	plant,
	plantSpot,
	roofUnder,
	roundAt,
	shellHits,
	strikeOver,
	strikeTargets,
	volley,
	type Beacon,
	type BeaconSite,
	type RoofPart
} from './beacon';
import { HATCH } from './hatch';

const site: BeaconSite = { building: 1, at: { x: 0, y: 0, z: 0 }, yaw: 0 };
// A podium 12 m up, a tower on half of it to 80 m.
const roofs: RoofPart[] = [
	{ building: 4, x0: 100, x1: 140, z0: 0, z1: 40, y0: 0, y1: 12 },
	{ building: 4, x0: 120, x1: 140, z0: 0, z1: 40, y0: 12, y1: 80 }
];
const post = { from: { x: 400, y: 0, z: 0 }, post: { x: 358, y: 0, z: 0 } };
const carried: Beacon = { ...createBeacon(), phase: 'carried' };
const onRoof = { x: 110, y: 12, z: 20 };

describe('the targeting beacon (#927)', () => {
	it('is on with no word in the link (#1082); `?beacon=off` is the kill switch', () => {
		expect(beaconEnabled('')).toBe(true);
		expect(beaconEnabled('?beacon=on')).toBe(true);
		expect(beaconEnabled('?beacon=off')).toBe(false);
		expect(beaconEnabled('?beacon=0')).toBe(false);
	});

	it('is taken from its shelf within reach, on the same floor', () => {
		const b = createBeacon();
		expect(beaconOffer(b, site, { x: 1.5, y: 0, z: 0 }, roofs)).toBe('take');
		expect(beaconOffer(b, site, { x: 5, y: 0, z: 0 }, roofs)).toBeNull();
		expect(beaconOffer(b, site, { x: 1, y: 4, z: 0 }, roofs)).toBeNull();
		expect(beaconOffer(b, site, null, roofs)).toBeNull();
	});

	it('plants only on a rooftop: elsewhere the Use says it needs one', () => {
		expect(beaconOffer(carried, site, onRoof, roofs)).toBe('plant');
		expect(beaconOffer(carried, site, { x: 110, y: 0, z: 20 }, roofs)).toBe('roof');
		// The top floor under the roof is not on it.
		expect(beaconOffer(carried, site, { x: 110, y: 8, z: 20 }, roofs)).toBe('roof');
		// Inside the tower's first storey, standing on the podium's top: not a roof.
		expect(roofUnder(roofs, { x: 130, y: 12, z: 20 })).toBeNull();
		expect(roofUnder(roofs, { x: 130, y: 80, z: 20 })?.y1).toBe(80);
		// A roof too low to count: a canopy, a step.
		expect(roofUnder([{ ...roofs[0]!, y1: 3 }], { x: 110, y: 3, z: 20 })).toBeNull();
		// Off a roof, planting does nothing.
		expect(plant(carried, { x: 110, y: 0, z: 20 }, roofs, 0, post)).toBe(carried);
	});

	it('planted, starts the strike on its way, and is never planted twice', () => {
		const b = plant(carried, onRoof, roofs, 1000, post);
		expect(b.phase).toBe('planted');
		expect(b.planted).toEqual({ at: onRoof, building: 4, clock: 1000 });
		expect(b.strike!.outAt).toBe(1000 + BEACON.arriveMs);
		expect(b.strike!.fireAt).toBeGreaterThan(b.strike!.outAt);
		expect(beaconOffer(b, site, onRoof, roofs)).toBeNull();
		expect(plant(b, onRoof, roofs, 2000, post)).toBe(b);
	});

	it('marks the foes within a block or two of the beacon, and no further', () => {
		const b = plant(carried, onRoof, roofs, 0, post);
		const near = { x: onRoof.x + BEACON.markRadius - 1, y: 9, z: onRoof.z };
		const far = { x: onRoof.x + BEACON.markRadius + 1, y: 9, z: onRoof.z };
		expect(marks(b, [near, null, far, { x: 0, y: 9, z: 20 }])).toEqual([0, 3]);
		expect(marks(createBeacon(), [near])).toEqual([]);
		expect(BEACON.markRadius).toBeGreaterThanOrEqual(120);
		expect(BEACON.markRadius).toBeLessThanOrEqual(300);
	});

	it('keeps every round off the player’s roof, wider than a blast reaches', () => {
		const beacon = onRoof;
		// Foes right under the roof.
		const targets = [
			{ x: 112, y: 0, z: 22 },
			{ x: 90, y: 0, z: 30 },
			{ x: 200, y: 0, z: 20 }
		];
		for (let seed = 0; seed < 40; seed++)
			for (const r of volley(post.post, beacon, targets, 0, seed)) {
				expect(Math.hypot(r.to.x - beacon.x, r.to.z - beacon.z)).toBeGreaterThanOrEqual(
					BEACON.safe - 1e-6
				);
				// Nothing it lands on reaches the pilot on the roof.
				expect(shellHits(r.to, beacon)).toBe(0);
			}
		expect(keepOff(beacon, beacon).x).toBeCloseTo(beacon.x + BEACON.safe);
		expect(BEACON.safe).toBeGreaterThan(BEACON.blast);
	});

	it('fires perFoe rounds on each marked foe, more on the street, and none with no foe', () => {
		const targets = [
			{ x: 300, y: 0, z: 0 },
			{ x: 0, y: 0, z: 300 }
		];
		const v = volley(post.post, onRoof, targets, 5000, 3);
		expect(v).toHaveLength(BEACON.perFoe * 2 + BEACON.extra);
		expect(v[0]!.to).toEqual(targets[0]);
		expect(v[0]!.launchAt).toBe(5000);
		expect(v.map((r) => r.kind).slice(0, 2)).toEqual(['shell', 'missile']);
		expect(volley(post.post, onRoof, [], 0, 3)).toEqual([]);
		const many = Array.from({ length: 20 }, (_, i) => ({ x: 300 + i, y: 0, z: 0 }));
		expect(volley(post.post, onRoof, many, 0, 3)).toHaveLength(BEACON.maxRounds);
	});

	it('lands each round where it was aimed, on an arc over the roofs', () => {
		const [r] = volley(post.post, onRoof, [{ x: 300, y: 0, z: 0 }], 0, 1);
		expect(roundAt(r!, r!.launchAt)).toEqual(r!.from);
		const end = roundAt(r!, r!.landAt);
		expect(end.x).toBeCloseTo(300);
		expect(end.y).toBeCloseTo(0);
		expect(roundAt(r!, (r!.launchAt + r!.landAt) / 2).y).toBeGreaterThan(r!.from.y + 100);
	});

	it('hits hard enough to badly hurt the boss: three rounds on it take most of a leader’s 60', () => {
		const at = { x: 0, y: 0, z: 0 };
		const body = { x: 0, y: 8, z: 0 };
		// DAMAGE.dumbfire is 6 a hit.
		expect(shellHits(at, body) * 6).toBeGreaterThanOrEqual(25);
		expect(shellHits(at, { x: BEACON.blast + 1, y: 0, z: 0 })).toBe(0);
	});

	it('the Destroid steps out, stands at its post to fire, then walks back out of sight', () => {
		const b = plant(carried, onRoof, roofs, 0, post);
		const s = b.strike!;
		expect(destroidPose(s, onRoof, s.outAt - 1)).toBeNull();
		const out = destroidPose(s, onRoof, s.outAt + 10)!;
		expect(out.walking).toBe(1);
		expect(Math.hypot(out.at.x - post.from.x, out.at.z - post.from.z)).toBeLessThan(1);
		const there = destroidPose(s, onRoof, s.fireAt)!;
		expect(there.at).toEqual(post.post);
		expect(there.walking).toBe(0);
		// With no target seen yet (#1282), it keeps the heading it walked out on: never the beacon's.
		const out0 = Math.atan2(post.post.x - post.from.x, post.post.z - post.from.z);
		expect(Math.cos(there.yaw - out0)).toBeGreaterThan(0.99);
		const done = { ...s, backAt: s.fireAt + 5000 };
		expect(strikeOver(done, done.backAt + 100)).toBe(false);
		expect(destroidPose(done, onRoof, done.backAt + 100)!.walking).toBe(1);
		expect(strikeOver(done, done.backAt + 60_000)).toBe(true);
		expect(destroidPose(done, onRoof, done.backAt + 60_000)).toBeNull();
	});

	it('posts the Destroid at a junction a few blocks off, out of sight up a side street', () => {
		const grid = { xs: [-600, -300, 0, 300, 600], zs: [-600, -300, 0, 300, 600] };
		const beacon = { x: 0, y: 30, z: 0 };
		const p = destroidPost(grid, beacon, () => true)!;
		const d = Math.hypot(p.post.x - beacon.x, p.post.z - beacon.z);
		expect(d).toBeGreaterThanOrEqual(BEACON.postMin);
		expect(d).toBeLessThanOrEqual(BEACON.postMax);
		// It waits further off than its post, back along the street.
		expect(Math.hypot(p.from.x - beacon.x, p.from.z - beacon.z)).toBeGreaterThan(d);
		expect(Math.hypot(p.from.x - p.post.x, p.from.z - p.post.z)).toBeCloseTo(BEACON.walkIn);
		expect(destroidPost({ xs: [0], zs: [0] }, beacon, () => true)).toBeNull();
		// Never on the outermost streets, along the hold's walls.
		expect(Math.abs(p.post.x)).toBeLessThan(600);
		expect(Math.abs(p.post.z)).toBeLessThan(600);
	});
});

describe('setting the beacon down (#1255)', () => {
	// The podium's top as a box, and the tower's on half of it.
	const podium = box({ x: 120, y: 6, z: 20 }, { x: 20, y: 6, z: 20 });
	const tower = box({ x: 130, y: 46, z: 20 }, { x: 10, y: 34, z: 20 });
	const world = (extra: ReturnType<typeof box>[] = []) => ({
		near: () => [podium, tower, ...extra]
	});
	const facing = (position: { x: number; y: number; z: number }, f: number) => ({
		position,
		facing: f,
		grounded: true
	});

	it('goes a step ahead of the pilot on the open roof', () => {
		const at = plantSpot(facing(onRoof, 0), roofs, world());
		expect(at).toEqual({ x: onRoof.x, y: 12, z: onRoof.z + BEACON.plantAhead });
		// Facing +x: ahead along x.
		const east = plantSpot(facing(onRoof, Math.PI / 2), roofs, world());
		expect(east.x - onRoof.x).toBeCloseTo(BEACON.plantAhead, 6);
	});

	it('at the feet when a wall or a parapet is in front', () => {
		// Against the tower's wall, facing it.
		const wall = { x: 119.6, y: 12, z: 20 };
		expect(plantSpot(facing(wall, Math.PI / 2), roofs, world())).toEqual(wall);
		// A parapet knee-high just ahead.
		const parapet = box({ x: 110, y: 12.5, z: 20.6 }, { x: 5, y: 0.5, z: 0.1 });
		expect(plantSpot(facing(onRoof, 0), roofs, world([parapet]))).toEqual(onRoof);
	});

	it('at the feet when ahead is off the roof, and the plant stands there', () => {
		const edge = { x: 110, y: 12, z: 39.6 };
		expect(plantSpot(facing(edge, 0), roofs, world())).toEqual(edge);
		const ahead = plantSpot(facing(onRoof, 0), roofs, world());
		const b = plant(carried, onRoof, roofs, 0, post, BEACON, ahead);
		expect(b.planted!.at).toEqual(ahead);
		expect(b.planted!.building).toBe(4);
	});
});

describe('the Destroid faces what it fires at, and fires from its barrels (#1282)', () => {
	const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
	// Foes marked on one side of the beacon, well off the line from the post to it.
	const side = [
		{ x: 60, y: 0, z: 150 },
		{ x: 90, y: 0, z: 170 }
	];

	it('turns at its post to face the marked foes, not the beacon', () => {
		const b = plant(carried, onRoof, roofs, 0, post);
		const aim = volleyAim(onRoof, side, 5)!;
		const s = { ...b.strike!, aim };
		const yaw = destroidPose(s, onRoof, s.fireAt)!.yaw;
		const toFoes = headingTo(post.post, { x: 75, y: 0, z: 160 });
		expect(turn(yaw, toFoes)).toBeLessThan(0.1);
		expect(turn(yaw, headingTo(post.post, onRoof))).toBeGreaterThan(0.25);
	});

	it('faces the middle of where its rounds land; with no target it has no aim at all', () => {
		const rounds = volley(post.post, onRoof, side, 0, 9);
		const aim = volleyAim(onRoof, side, 9)!;
		expect(aim).toEqual(roundsAim(rounds));
		const s = { ...plant(carried, onRoof, roofs, 0, post).strike!, aim };
		expect(turn(destroidPose(s, onRoof, s.fireAt)!.yaw, headingTo(post.post, aim))).toBeLessThan(
			1e-9
		);
		expect(volleyAim(onRoof, [], 9)).toBeNull();
		expect(roundsAim([])).toBeNull();
	});

	it('every round leaves a muzzle of the pose it fires in, none from the centre line', () => {
		const cases = [
			side,
			[{ x: 300, y: 0, z: 0 }],
			Array.from({ length: 9 }, (_, i) => ({ x: 200 + i * 9, y: 0, z: -120 }))
		];
		for (const targets of cases)
			for (const seed of [1, 2, 3]) {
				const v = volley(post.post, onRoof, targets, 0, seed);
				const yaw = headingTo(post.post, roundsAim(v)!);
				const used = new Set<string>();
				v.forEach((r, i) => {
					const mounts = r.kind === 'shell' ? MUZZLES.cannons : MUZZLES.arms;
					const m = roundMount(i);
					expect(mounts).toContain(m);
					expect(r.from).toEqual(mountAt(post.post, yaw, m));
					// Off the centre line through its soles along its heading, by a barrel's offset.
					const dx = r.from.x - post.post.x,
						dz = r.from.z - post.post.z;
					const lateral = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
					expect(lateral).toBeGreaterThan(2);
					used.add(`${r.kind}:${m.side}`);
				});
				if (v.length >= 8) expect(used.size).toBe(MUZZLES.cannons.length + MUZZLES.arms.length);
			}
	});

	it('the cannons are high on its back and forward; the arms lower, either side', () => {
		for (const c of MUZZLES.cannons) {
			expect(c.up).toBeGreaterThan(18);
			expect(c.up).toBeLessThanOrEqual(22.5);
			expect(c.forward).toBeGreaterThan(10);
		}
		const [a, b] = MUZZLES.arms;
		expect(Math.sign(a!.side)).toBe(-Math.sign(b!.side));
		for (const m of MUZZLES.arms) expect(m.up).toBeLessThan(15);
	});
});

describe('its targets are always Zentraedi, never the player’s zone (#1282)', () => {
	const b = plant(carried, onRoof, roofs, 0, post);
	const flat = (a: { x: number; z: number }, c: { x: number; z: number }) =>
		Math.hypot(a.x - c.x, a.z - c.z);

	it('takes the marked foes first', () => {
		const near = { x: onRoof.x + 100, y: 0, z: onRoof.z };
		const far = { x: onRoof.x + 500, y: 0, z: onRoof.z };
		expect(strikeTargets(b, [far, near, null], post.post)).toEqual([1]);
	});

	it('with foes beyond markRadius, aims on the nearest of them, never within safe of the beacon', () => {
		// Every foe past the marks: two to the south, one far east, one out of its range.
		const foes = [
			{ x: onRoof.x, y: 0, z: onRoof.z - 260 },
			{ x: onRoof.x + 40, y: 0, z: onRoof.z - 300 },
			{ x: onRoof.x + 900, y: 0, z: onRoof.z },
			{ x: post.post.x + BEACON.range + 10, y: 0, z: post.post.z },
			null
		];
		expect(marks(b, foes)).toEqual([]);
		const picked = strikeTargets(b, foes, post.post);
		expect(picked.length).toBeGreaterThan(0);
		expect(picked.length).toBeLessThanOrEqual(BEACON.fallback);
		expect(picked).not.toContain(3);
		expect(picked).not.toContain(4);
		// The nearest to the beacon first.
		expect(picked).toEqual([0, 1, 2]);
		const targets = picked.map((i) => foes[i]!);
		for (const seed of [1, 2, 3, 4, 5]) {
			const aim = volleyAim(onRoof, targets, seed)!;
			expect(flat(aim, onRoof)).toBeGreaterThan(BEACON.safe);
			const v = volley(post.post, onRoof, targets, 0, seed);
			expect(v.length).toBeGreaterThan(0);
			for (const r of v) {
				expect(flat(r.to, onRoof)).toBeGreaterThanOrEqual(BEACON.safe - 1e-6);
				// Every round falls round one of its targets: on the street round them at most.
				expect(Math.min(...targets.map((t) => flat(r.to, t)))).toBeLessThanOrEqual(
					BEACON.spread + 1e-6
				);
			}
			// It turns to them, away from the player's roof.
			const yaw = headingTo(post.post, aim);
			const toRoof = headingTo(post.post, onRoof);
			expect(Math.abs(Math.atan2(Math.sin(yaw - toRoof), Math.cos(yaw - toRoof)))).toBeGreaterThan(
				0.3
			);
		}
	});

	it('with no foe, or none in range, no targets, no aim and no rounds', () => {
		expect(strikeTargets(b, [], post.post)).toEqual([]);
		expect(strikeTargets(b, [null, null], post.post)).toEqual([]);
		const gone = { x: post.post.x + BEACON.range + 1, y: 0, z: post.post.z };
		expect(strikeTargets(b, [gone], post.post)).toEqual([]);
		expect(volleyAim(onRoof, [], 1)).toBeNull();
		expect(volley(post.post, onRoof, [], 0, 1)).toEqual([]);
	});

	it('its range reaches past the farthest hatch: any foe in a city of the hold’s size', () => {
		// The farthest hatch from the beacon, and the marks a block or two round it.
		expect(BEACON.range).toBeGreaterThan(HATCH.max + BEACON.markRadius);
		expect(BEACON.fallback).toBeGreaterThanOrEqual(1);
	});
});
