// Jumping off the Cyclone at speed (#3816), played through `stepRun`: the rider
// sliding to a stop (#4042), the bike rolling on, and the Invid that feel its engine.
import { describe, expect, it } from 'vitest';
import { CYCLONE_FLAT_OUT, pushedInto, rollingShown, runsLoose } from '../drive/bail.checks';
import { pushClear } from '../onfoot/pilot';
import { driveOffer, stepRun, streetWorld, windowed, type Run, type RunRules } from '../run';
import { hands } from '../players/hands.checks';
import { bailRules, bikeOf, EAST, jumped, paceOf, street } from './bail.checks';
import { SCOUT, scoutAt, scoutUp, type Scout } from './scout';
import { apart, at } from './scout.checks';
import { STILL } from './armourSkid.checks';
import { shakesOf } from './trooperStep';

const rules = bailRules();
/** The most any step may take off the slide (m/s): it slows, it is not stopped. */
const EASES = 1;

/** A Scout that has the rider in its eyes, `x` along the main street, facing them. */
const hunter = (r: RunRules, x: number, z: number, run: Run): Scout => {
	const s = scoutAt(r.scouts!.world, { x, z }, -EAST, 1);
	const seen = { ...run.foot!.position };
	return { ...s, alert: { ...s.alert, state: 'spotted', sees: true, at: seen } };
};

describe('jumping off the Cyclone at speed (#3816)', () => {
	it('slides the rider on the way the bike was going, slowing over time to a stop, further the faster it went (#4042)', () => {
		let last = 0;
		for (const speed of [8, 20, 34, CYCLONE_FLAT_OUT]) {
			const from = street(rules, speed);
			const looking: Run = { ...from, foot: { ...from.foot!, yaw: EAST + 0.7, pitch: -0.2 } };
			expect(driveOffer(looking, rules), 'the prompt says so').toBe('out');
			const seen = jumped(looking, rules, 240);
			expect(seen[0]!.drive).toMatchObject({ out: true, bike: true });
			const start = seen[0]!.run.foot!;
			expect(start.vx, 'the speed of the bike').toBeCloseTo(speed, 5);
			expect(apart(start.position, looking.drive!)).toBeLessThan(2);
			let was = speed;
			for (const [t, { run }] of seen.entries()) {
				const v = paceOf(run);
				expect(v, `${speed} m/s, tick ${t}: never faster`).toBeLessThanOrEqual(was + 1e-6);
				if (was > 3) expect(was - v, `${speed} m/s, tick ${t}: slows`).toBeLessThan(EASES);
				expect(!!run.foot!.slide, `tick ${t}: sliding while it goes`).toBe(v > 0);
				expect(run.foot!.grounded).toBe(true);
				was = v;
			}
			const end = seen.at(-1)!.run;
			expect(paceOf(end)).toBe(0);
			expect(end.foot).not.toHaveProperty('slide');
			expect([end.foot!.yaw, end.foot!.pitch]).toEqual([EAST + 0.7, -0.2]);
			expect(end.death.mia).toBeNull();
			expect(end.pilotHurt, 'it does no harm').toBeUndefined();
			const far = end.foot!.position.x - start.position.x;
			expect(Math.abs(end.foot!.position.z - start.position.z), 'straight on').toBeLessThan(0.1);
			expect(far, `${speed} m/s: further than slower`).toBeGreaterThan(last + 0.5);
			last = far;
		}
		expect(last).toBeLessThan(80);
	});

	it('ends the slide early at a wall, in nothing (#4042)', () => {
		let walls = 0;
		const v = 45;
		const free =
			jumped(street(rules, v), rules, 240).at(-1)!.run.foot!.position.x - street(rules, v).drive!.x;
		for (const [k, heading] of [0, 0.4, 2.7, Math.PI, 3.6].entries()) {
			const from = street(rules, v, -100 + 25 * k);
			const drive = {
				...from.drive!,
				heading,
				vx: Math.sin(heading) * v,
				vz: Math.cos(heading) * v
			};
			const seen = jumped({ ...from, drive }, rules, 240);
			const start = seen[0]!.run.foot!.position;
			for (const { run } of seen) {
				const { x, y, z } = run.foot!.position;
				const p = { x, z };
				const { radius, stepUp } = rules.foot!.tuning;
				// As the rider's own step meets it: a home's open doorway is a way in.
				const street = streetWorld(run, rules);
				const met = windowed(rules.ruins?.open(street, run.foot!.position) ?? street, run, rules);
				pushClear(met.near(x, z, 2, y - 2, y + 3), p, y + stepUp, y + 1, radius);
				expect(apart(p, { x, z }), `heading ${heading}: in a wall`).toBeLessThan(0.02);
			}
			const end = seen.at(-1)!.run.foot!;
			expect(end).not.toHaveProperty('slide');
			if (seen.some((s) => (s.foot?.bump ?? 0) > 5)) {
				walls++;
				expect(apart(end.position, start), `heading ${heading}`).toBeLessThan(free - 1);
			}
		}
		expect(walls).toBeGreaterThan(1);
	});

	it('is theirs to look round and shoot in, low, and not to run or jump out of (#4042)', () => {
		const first = jumped(street(rules, 34), rules, 0)[0]!.run;
		const still = stepRun(first, STILL, rules).run.foot!;
		const wild = hands({
			foot: () => ({ forward: -1, right: 1, turn: 0.05, tilt: 0.01, sprint: true, jump: true })
		});
		const step = stepRun(first, wild, rules);
		const foot = step.run.foot!;
		expect([foot.vx, foot.vz, foot.grounded]).toEqual([still.vx, still.vz, true]);
		expect(step.foot?.jumped).toBeUndefined();
		expect(foot.yaw).toBeCloseTo(first.foot!.yaw + 0.05, 6);
		// The body comes round with the look, and the gun arm with it.
		let run = first;
		for (let t = 0; t < 30; t++) run = stepRun(run, wild, rules).run;
		expect(run.foot!.slide).toBe(true);
		expect(run.foot!.facing).toBeCloseTo(run.foot!.yaw, 1);
		expect(run.foot!.crouch).toBeGreaterThan(0.9);
		const shot = stepRun(run, hands({ shoot: () => true }), rules);
		expect(shot.blaster?.shot).toBeTruthy();
		expect(shot.run.foot!.slide).toBe(true);
		// No footsteps from somebody sliding.
		expect(jumped(street(rules, 34), rules, 60).some((s) => s.foot?.footfall)).toBe(false);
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
