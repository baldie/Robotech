import { describe, expect, it } from 'vitest';
import { dressCity } from './dressing';
import {
	hookOf,
	hungLanterns,
	isLantern,
	lanternAwnings,
	lanternHeight,
	lanternOwners,
	LANTERNS,
	LanternSwing,
	pickLanterns
} from './lanterns';
import { groundAt, macrossCity } from './levels';
import { characterAt } from './streets';

const city = macrossCity(5);
const lanterns = hungLanterns(city);

/** The biggest swing (radians) of any lantern now. */
const most = (s: LanternSwing) => {
	let m = 0;
	for (let i = 0; i < s.count; i++) m = Math.max(m, Math.hypot(...s.tilt(i)));
	return m;
};

/** Steps `seconds` in fixed 1/60 s steps, returning the biggest swing seen. */
const run = (s: LanternSwing, seconds: number) => {
	let m = 0;
	for (let t = 0; t < seconds; t += 1 / 60) {
		s.step(1 / 60);
		m = Math.max(m, most(s));
	}
	return m;
};

describe('the paper lanterns hung under the shotengai awnings (#1056)', () => {
	it('hangs one or two under every shotengai awning, and none elsewhere', () => {
		const awnings = lanternAwnings(city);
		expect(awnings.length).toBeGreaterThan(10);
		expect(lanterns.length).toBeGreaterThanOrEqual(awnings.length);
		expect(lanterns.length).toBeLessThanOrEqual(awnings.length * 2);
		for (const p of lanterns) expect(characterAt(city, p.x, p.z)).toBe('shotengai');
	});

	it('hangs each from an awning, its foot over a pilot’s head', () => {
		for (const p of lanterns) {
			const hook = hookOf(p);
			const under = city.awnings.some(
				(a) =>
					Math.hypot(a.x - p.x, a.z - p.z) < a.width / 2 + a.depth &&
					hook.y <= a.y + 1e-6 &&
					hook.y >= a.y - a.drop - 1e-6
			);
			expect(under).toBe(true);
			expect(p.y - groundAt(city, p.x, p.z)).toBeGreaterThan(2);
			expect(hook.y - p.y).toBeCloseTo(lanternHeight(), 6);
		}
	});

	it('stands none on the pavement any more: the dressing places no lantern', () => {
		expect(dressCity(city, { lowPower: false }).filter(isLantern)).toEqual([]);
		expect(dressCity(city, { lowPower: true }).filter(isLantern)).toEqual([]);
	});

	it('hangs the same lanterns every time', () => {
		expect(hungLanterns(city)).toEqual(lanterns);
	});

	it('gives nearly every lantern the building its awning hangs from', () => {
		const owners = lanternOwners(city, lanterns);
		const owned = owners.filter((b) => b >= 0).length;
		expect(owned / owners.length).toBeGreaterThan(0.9);
	});
});

describe('the lanterns’ swing (#1056)', () => {
	it('swings every lantern on a hit on the hull, never past the most, then settles', () => {
		const s = new LanternSwing(lanterns, city.seed);
		s.shipHit(0, 0);
		expect(s.swinging().size).toBe(lanterns.length);
		const peak = run(s, 1);
		expect(peak).toBeGreaterThan(LANTERNS.maxSwing * 0.5);
		expect(peak).toBeLessThanOrEqual(LANTERNS.maxSwing + 1e-9);
		// Still swaying after the boom (about 3 s), at rest well inside 20 s.
		run(s, 2);
		expect(most(s)).toBeGreaterThan(0);
		run(s, 30);
		expect(s.swinging().size).toBe(0);
		expect(most(s)).toBe(0);
	});

	it('halves a swing in about its half-life', () => {
		const one = [lanterns[0]!];
		const s = new LanternSwing(one, city.seed);
		s.kick('dumbfire', { ...hookOf(one[0]!), x: hookOf(one[0]!).x + 1 });
		const first = run(s, 2.2);
		// Half-lives run 2 to 3 s: after 3 s more the peak is down by between a third and three quarters.
		run(s, 0.8);
		const later = run(s, 2.2);
		expect(later / first).toBeGreaterThan(0.25);
		expect(later / first).toBeLessThan(0.7);
	});

	it('pushes a lantern away from the shake', () => {
		const p = lanterns[0]!;
		const hook = hookOf(p);
		const s = new LanternSwing([p], city.seed);
		s.kick('missile', { x: hook.x - 5, y: hook.y, z: hook.z });
		s.step(0.1);
		const [tx, tz] = s.tilt(0);
		expect(tx).toBeGreaterThan(0);
		expect(Math.abs(tz)).toBeLessThan(1e-9);
	});

	it('leaves lanterns out of a shake’s reach still, and a foot far off moves none', () => {
		const s = new LanternSwing(lanterns, city.seed);
		const h = hookOf(lanterns[0]!);
		s.kick('round', { x: h.x + 200, y: h.y, z: h.z + 200 });
		expect(s.swinging().size).toBe(
			lanterns.filter((p) => Math.hypot(hookOf(p).x - h.x - 200, hookOf(p).z - h.z - 200) < 25)
				.length
		);
		const far = new LanternSwing(lanterns, city.seed);
		far.kick('step', { x: 1e5, y: 0, z: 1e5 });
		expect(far.swinging().size).toBe(0);
	});

	it('waits for a round still in the air', () => {
		const p = lanterns[0]!;
		const s = new LanternSwing([p], city.seed);
		s.kick('round', hookOf(p), 1, 500);
		s.step(0.4);
		expect(s.swinging().size).toBe(0);
		s.step(0.2);
		expect(s.swinging().size).toBe(1);
	});

	it('drifts a row out of step: their periods differ, seeded', () => {
		const a = new LanternSwing(lanterns, city.seed);
		const b = new LanternSwing(lanterns, city.seed);
		a.shipHit(0, 0);
		b.shipHit(0, 0);
		run(a, 4);
		run(b, 4);
		expect(Array.from(a.state)).toEqual(Array.from(b.state));
		const signs = new Set(lanterns.map((_, i) => Math.sign(a.tilt(i)[0])));
		expect(signs.size).toBeGreaterThan(1);
	});

	it('does nothing when off, and a new run stills them', () => {
		const off = new LanternSwing(lanterns, city.seed, false);
		off.shipHit(0, 0);
		off.kick('dumbfire', hookOf(lanterns[0]!));
		expect(off.swinging().size).toBe(0);
		const s = new LanternSwing(lanterns, city.seed);
		s.shipHit(0, 0);
		s.step(0.5);
		s.reset();
		expect(s.swinging().size).toBe(0);
		expect(most(s)).toBe(0);
	});
});

describe('the lanterns’ kill switch (#1056)', () => {
	it('swings by default; ?lanterns=off and reduced motion hold them still', () => {
		expect(pickLanterns('')).toBe(true);
		expect(pickLanterns('?lanterns=off')).toBe(false);
		expect(pickLanterns('?lanterns=0')).toBe(false);
		expect(pickLanterns('', true)).toBe(false);
	});
});
