// Jumping off the Cyclone at speed (#3816), played through `stepRun`: the rider
// on their feet, the bike rolling on, and the Invid that feel its engine.
import { describe, expect, it } from 'vitest';
import { CYCLONE_FLAT_OUT, pushedInto, rollingShown, runsLoose } from '../drive/bail.checks';
import { driveOffer, stepRun, type Run, type RunRules } from '../run';
import { use } from '../players/hands.checks';
import { bailRules, bikeOf, EAST, handRules, jumped, street } from './bail.checks';
import { SCOUT, scoutAt, scoutUp, type Scout } from './scout';
import { apart, at } from './scout.checks';
import { STILL } from './armourSkid.checks';
import { shakesOf } from './trooperStep';

const rules = handRules();
const plain = bailRules('');

/** A Scout that has the rider in its eyes, `x` along the main street, facing them. */
const hunter = (r: RunRules, x: number, z: number, run: Run): Scout => {
	const s = scoutAt(r.scouts!.world, { x, z }, -EAST, 1);
	const seen = { ...run.foot!.position };
	return { ...s, alert: { ...s.alert, state: 'spotted', sees: true, at: seen } };
};

describe('jumping off the Cyclone at speed (#3816)', () => {
	it('lands the rider on their feet where they jumped, standing still, looking where they looked', () => {
		for (const speed of [8, 34, CYCLONE_FLAT_OUT]) {
			const from = street(rules, speed);
			const looking: Run = { ...from, foot: { ...from.foot!, yaw: EAST + 0.7, pitch: -0.2 } };
			expect(driveOffer(looking, rules), 'the prompt says so').toBe('out');
			expect(driveOffer(looking, plain), 'off, it does not').toBe('slow');
			expect(stepRun(looking, use, plain).run.drive, 'nor does the press').toBeTruthy();
			const [first, ...rest] = jumped(looking, rules, 20);
			expect(first!.run.drive ?? null).toBeNull();
			expect(first!.drive).toMatchObject({ out: true, bike: true });
			const foot = first!.run.foot!;
			expect([foot.vx, foot.vz, foot.grounded]).toEqual([0, 0, true]);
			expect([foot.yaw, foot.pitch]).toEqual([EAST + 0.7, -0.2]);
			expect(apart(foot.position, looking.drive!)).toBeLessThan(2);
			const end = rest.at(-1)!.run;
			expect(end.death.mia).toBeNull();
			expect(apart(end.foot!.position, foot.position)).toBeLessThan(0.1);
		}
	});

	it('sends the bike on down the street in a straight line, slowing gently, to a stop', () => {
		const from = street(rules, 34);
		const seen = jumped(from, rules, 600);
		let was = { x: from.drive!.x, v: 34 };
		for (const [t, { run }] of seen.entries()) {
			const b = bikeOf(run, rules)!;
			const v = Math.hypot(b.vx ?? 0, b.vz ?? 0);
			expect(v, `tick ${t}: never faster`).toBeLessThanOrEqual(was.v + 1e-6);
			// Nearly stopped, it stands.
			if (v || was.v > 0.4) expect(was.v - v, `tick ${t}: gently`).toBeLessThan(0.2);
			expect(Math.abs(b.z), `tick ${t}: straight`).toBeLessThan(0.5);
			// Drawn between steps, it is between where it was and where it is.
			const [drawn] = rollingShown([b], 0.5, 1000 / 60)!;
			if (b.loose && t) expect(drawn!.x, `tick ${t}: drawn`).toBeCloseTo((was.x + b.x) / 2, 1);
			was = { x: b.x, v };
		}
		const end = bikeOf(seen.at(-1)!.run, rules)!;
		expect(end.x - from.drive!.x).toBeGreaterThan(80);
		expect(end.x - from.drive!.x).toBeLessThan(150);
		for (const gone of ['loose', 'vx', 'vz', 'vy']) expect(end).not.toHaveProperty(gone);
		expect(end.health).toBe(from.drive!.health);
		expect(end.dead).toBe(false);
	});

	it('stops at the first wall, in nothing, wherever it is sent', () => {
		let walls = 0;
		for (const [k, heading] of [0, 0.4, 1.2, 2.2, Math.PI, 4].entries()) {
			const from = street(rules, CYCLONE_FLAT_OUT, -100 + 25 * k);
			const turned: Run = {
				...from,
				drive: {
					...from.drive!,
					heading,
					vx: Math.sin(heading) * CYCLONE_FLAT_OUT,
					vz: Math.cos(heading) * CYCLONE_FLAT_OUT
				}
			};
			const seen = jumped(turned, rules, 900);
			let hit = false;
			for (const { run, bolted } of seen) {
				const b = bikeOf(run, rules)!;
				expect(pushedInto(b, run, rules), `heading ${heading}`).toBeLessThan(0.1);
				if ((bolted?.bump ?? 0) >= 3) {
					hit = true;
					expect(b, 'done there and then').not.toHaveProperty('loose');
				}
			}
			expect(bikeOf(seen.at(-1)!.run, rules)).not.toHaveProperty('vx');
			if (hit) walls++;
		}
		expect(walls).toBeGreaterThan(2);
	});

	it('breaks the light things in its way, as it does ridden', () => {
		const props = [...rules.drive!.props!.entries()].filter(([, p]) => p.y < 0.5);
		let broke = 0;
		for (const [, p] of props.slice(0, 12)) {
			const from = street(rules, 30, p.x - 5);
			const run: Run = { ...from, drive: { ...from.drive!, z: p.z, y: p.y } };
			const seen = jumped(run, rules, 60);
			const told = seen.flatMap((s) => s.bolted?.smashed ?? []);
			if (!told.length) continue;
			broke++;
			for (const { id } of told) expect(seen.at(-1)!.run.smashed).toContain(id);
		}
		expect(broke).toBeGreaterThan(0);
	});

	it('draws an Invid that had the rider in its eyes after the bike while it rolls, and is silent once it stops', () => {
		const from = street(rules, 40);
		// Beyond the bike's way, so it passes it: past where it stands sure of somebody.
		const x = from.drive!.x + 45;
		const start: Run = { ...from, scouts: [hunter(rules, x, 6, from)] };
		const seen = jumped(start, rules, 900);
		const stop = seen.findIndex(({ run }) => !runsLoose(bikeOf(run, rules)!));
		expect(stop).toBeGreaterThan(180);
		const mid = seen[Math.min(stop - 1, 240)]!.run;
		const scout = mid.scouts!.find(scoutUp)!;
		const [rider, bike] = [mid.foot!.position, bikeOf(mid, rules)!];
		expect(mid.death.mia).toBeNull();
		expect(scout.mind.felt?.quietMs, 'it feels the engine').toBe(0);
		expect(apart(scout.mind.felt!.at, bike)).toBeLessThan(2);
		expect(scout.position.x, 'and has gone after it, away from the rider').toBeGreaterThan(x + 3);
		expect(apart(scout.position, rider)).toBeGreaterThan(SCOUT.sure * 2);
		// Stopped, there is no engine to feel: only where it last was.
		const later = seen[Math.min(seen.length - 1, stop + 60)]!.run.scouts!.find(scoutUp)!;
		expect(later.mind.felt?.quietMs ?? Infinity).toBeGreaterThan(900);
	});

	it('shakes the ground for a Shock Trooper while it rolls', () => {
		const [, second] = jumped(street(rules, 40), rules, 1);
		const bike = bikeOf(second!.run, rules)!;
		const felt = shakesOf(second!, rules).filter((s) => apart(s.at, bike) < 0.01);
		expect(felt).toHaveLength(1);
	});

	it('makes no sound that draws them with its tank dry, but still rolls', () => {
		const from = street(rules, 30);
		const seen = jumped({ ...from, drive: { ...from.drive!, dry: true } }, rules, 30);
		const bike = bikeOf(seen.at(-1)!.run, rules)!;
		expect(bike.loose).toBe('off');
		expect(bike.x - from.drive!.x).toBeGreaterThan(10);
		expect(runsLoose(bike)).toBe(false);
	});

	it('is got on again only once it has nearly stopped, where it stopped', () => {
		const seen = jumped(street(rules, 34), rules, 600);
		const beside = (run: Run): Run => {
			const b = bikeOf(run, rules)!;
			return { ...run, foot: { ...run.foot!, position: at(b.x, b.z - 0.9, b.y), yaw: 0 } };
		};
		expect(driveOffer(beside(seen[30]!.run), rules)).toBeNull();
		const end = beside(seen.at(-1)!.run);
		expect(driveOffer(end, rules)).toBe('in');
		expect(stepRun(end, STILL, rules).run.drive ?? null).toBeNull();
	});
});
