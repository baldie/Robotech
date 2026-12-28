// The sandstorm at the edge of the Earth town's world (#2899), met as a player
// meets it: ridden and walked into through `stepRun`.
import { describe, expect, it } from 'vitest';
import { CYCLONE_FLAT_OUT } from '../drive';
import { createHealth } from '../combat/damage';
import { DUNES } from './land';
import { scoutAt, SCOUT, type Scout } from './scout';
import {
	afoot,
	begin,
	offTown,
	rideOut,
	riding,
	rulesOf,
	stick,
	stormRules,
	whereabouts,
	wrap
} from './storm.checks';
import { atYard } from './mesa';
import { STORM, stormDepth, stormHides, stormOut, stormSight, stormTurn, stormWind } from './storm';
import { EARTH_TOWN, TOWN, townLayout } from './town';
import { stepRun, type Run } from '../run';

const rules = stormRules();
/** `n` ways out of town, all round, a little off the compass points. */
const ways = (n: number) => Array.from({ length: n }, (_, k) => ((k + 0.13) / n) * Math.PI * 2);
/** The spot `out` m out along `a` from the middle. */
function spotAt(a: number, out: number) {
	let r = out;
	while (stormOut(Math.sin(a) * r, Math.cos(a) * r) < out) r += 0.25;
	return { x: Math.sin(a) * r, z: Math.cos(a) * r };
}

describe('the storm (#2899)', () => {
	it('stands round the town in a ring with no straight side and no corner (#3445)', () => {
		const rims = [STORM.from, STORM.blind, STORM.turn].map((out) =>
			ways(72).map((a) => {
				const { x, z } = spotAt(a, out);
				return { x, z, r: Math.hypot(x, z) };
			})
		);
		for (const rim of rims) {
			// As far off whichever way one rides, near enough: an eighth at the most.
			const far = rim.map((p) => p.r);
			expect(Math.max(...far) / Math.min(...far)).toBeLessThan(1.125);
			rim.forEach((b, k) => {
				const [a, c] = [rim.at(k - 1)!, rim[(k + 1) % rim.length]!];
				const turn = wrap(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z));
				// 5 degrees each on a true circle.
				expect((turn * 180) / Math.PI).toBeGreaterThan(3);
				expect((turn * 180) / Math.PI).toBeLessThan(7);
			});
		}
	});

	it('thickens from nothing where the town is barely seen to blind, all the way round', () => {
		for (const a of ways(16)) {
			const at = (out: number) => spotAt(a, out);
			expect(stormDepth(at(STORM.from - 5).x, at(STORM.from - 5).z)).toBe(0);
			let last = Infinity;
			for (let out = STORM.from + 2; out < STORM.turn; out += 10) {
				const see = stormSight(at(out).x, at(out).z);
				expect(see).toBeLessThanOrEqual(last);
				last = see;
			}
			expect(last).toBeCloseTo(STORM.sight[1]);
			expect(stormDepth(at(STORM.turn).x, at(STORM.turn).z)).toBe(1);
		}
		// A run starts well out of it.
		const { x, z } = begin(rules).foot!.position;
		expect(stormSight(x, z)).toBe(Infinity);
		expect(stormOut(x, z)).toBeLessThan(TOWN.mainReach);
	});

	it('is heard coming: a wind that rises all the way in, and none in town', () => {
		for (const a of ways(8)) {
			let last = 0;
			for (let out = 0; out < STORM.turn; out += 20) {
				const { x, z } = spotAt(a, out);
				const wind = stormWind(x, z);
				expect(wind).toBeGreaterThanOrEqual(last);
				last = wind;
				if (out < 200) expect(wind).toBe(0);
				// Well before the dust itself.
				if (out > STORM.from - 60) expect(wind).toBeGreaterThan(0.15);
			}
			expect(last).toBeGreaterThan(0.95);
		}
	});

	it('leaves the town and room to fight outside it, on flat sand where it turns you', () => {
		const t = townLayout(5);
		for (const { lot } of t.buildings)
			for (const x of [lot.x0, lot.x1])
				for (const z of [lot.z0, lot.z1]) expect(stormOut(x, z)).toBeLessThan(STORM.from - 400);
		const { ground } = EARTH_TOWN;
		for (const a of ways(32)) {
			const { x, z } = spotAt(a, STORM.wall);
			expect(x > ground.x0 && x < ground.x1 && z > ground.z0 && z < ground.z1).toBe(true);
		}
		const dunes = t.land!.filter((m) => m.kind === 'dune');
		for (const { box: b } of dunes)
			expect(stormOut(b.center.x, b.center.z) + b.half.x).toBeLessThan(STORM.turn - STORM.back);
		// The sand still rolls right up to it.
		expect(DUNES.to).toBeGreaterThan(STORM.from);
	});

	it('gives nobody a place past its heart, from any position, however far', () => {
		for (const a of ways(24))
			for (const out of [STORM.turn + 0.01, STORM.turn + 1, STORM.turn + 40, 5000])
				for (const facing of ways(9)) {
					const at = spotAt(a, out);
					// The corner the yard has (#2905), which nobody in the storm can get to.
					if (atYard(at.x, at.z)) continue;
					const turn = stormTurn(at, facing)!;
					expect(turn).not.toBeNull();
					expect(stormOut(turn.x, turn.z)).toBeLessThanOrEqual(STORM.turn + 1e-6);
					expect(stormOut(turn.x, turn.z)).toBeGreaterThan(STORM.blind);
					expect(offTown(turn, facing + turn.yaw)).toBeLessThanOrEqual(STORM.facing + 1e-6);
				}
		expect(stormTurn(spotAt(1, STORM.turn - 0.1), 1)).toBeNull();
	});

	it('sends a Cyclone ridden flat out in any direction back out facing town', () => {
		for (const a of ways(8)) {
			const from = spotAt(a, STORM.from - 60);
			const { run, turns } = rideOut(
				riding(rules, from.x, from.z, a),
				() => stick(1, 0, true),
				rules,
				60 * 20,
				`way ${a}`
			);
			expect(turns).toBe(1);
			const now = whereabouts(run);
			expect(stormOut(now.x, now.z)).toBeLessThan(STORM.from);
			expect(offTown(now, now.facing)).toBeLessThan(0.1);
			// Slowed by the sand on the way (#3445), and at the pace it rode in at again.
			expect(Math.hypot(run.drive!.vx, run.drive!.vz)).toBeGreaterThan(CYCLONE_FLAT_OUT * 0.95);
			expect(run.drive!.health).toBe(rules.drive!.tuning.classes.cyclone.health);
		}
	});

	it('does the same to a pilot on foot, only slower', () => {
		for (const a of ways(4)) {
			const from = spotAt(a, STORM.blind - 5);
			const { run, turns } = rideOut(
				afoot(rules, from.x, from.z, a),
				() => stick(1, 0, true),
				rules,
				60 * 40,
				`on foot ${a}`
			);
			expect(turns).toBe(1);
			const now = whereabouts(run);
			expect(stormOut(now.x, now.z)).toBeLessThan(STORM.from);
			expect(offTown(now, now.facing)).toBeLessThan(0.1);
		}
	});

	it('is not got past backwards, sideways, or turning all the way', () => {
		const at = spotAt(0.7, STORM.blind + 5);
		const facing = 0.7 + Math.PI;
		const tries = {
			backwards: stick(-1),
			'backwards at a run': stick(-1, 0, true),
			sideways: stick(0, 1, true),
			askew: stick(-1, 1, true),
			circling: stick(1, 0.4, true, 0.01)
		};
		for (const [what, input] of Object.entries(tries)) {
			// Facing town as they go: a run back out faces it still.
			const { run, turns } = rideOut(
				afoot(rules, at.x, at.z, facing),
				() => input,
				rules,
				900,
				what
			);
			if (what.startsWith('backwards')) {
				expect(turns, what).toBeGreaterThan(0);
				expect(offTown(whereabouts(run), run.foot!.yaw), what).toBeLessThan(0.1);
			}
		}
		// The Cyclone in reverse, and thrown sideways into it.
		const back = rideOut(
			riding(rules, at.x, at.z, facing, 0),
			() => stick(-1),
			rules,
			900,
			'reversing'
		);
		expect(back.turns).toBeGreaterThan(0);
		rideOut(riding(rules, at.x, at.z, 0.7 + 1.5), () => stick(1, 1, true), rules, 900, 'skidding');
	});

	it('turns the whole of them at once: the look, the speed, and where they were a step ago', () => {
		const at = spotAt(2, STORM.turn - 0.3);
		const start = riding(rules, at.x, at.z, 2);
		const { steps } = rideOut(start, () => stick(1, 0, true), rules, 3, 'one turn');
		const step = steps.find((s) => s.storm)!;
		expect(step).toBeDefined();
		const { drive, foot, footBefore } = step.run;
		expect(foot!.position).toMatchObject({ x: drive!.x, z: drive!.z });
		expect(foot!.yaw).toBeCloseTo(drive!.heading);
		// Moving the way it now faces, not still going out.
		expect(Math.atan2(drive!.vx, drive!.vz)).toBeCloseTo(drive!.heading, 3);
		// Drawn between two steps, nobody is seen swinging round.
		expect(footBefore!.yaw).toBeCloseTo(foot!.yaw);
		expect(footBefore!.position).toEqual(foot!.position);
	});

	it('brings nobody new, and says nothing while they are out of it', () => {
		const r = stormRules('');
		const from = spotAt(1, STORM.from - 30);
		const { run, steps } = rideOut(
			riding(r, from.x, from.z, 1),
			() => stick(1, 0, true),
			r,
			700,
			'with the Scout'
		);
		expect(run.scouts).toHaveLength(1);
		expect(steps.filter((s) => s.storm)).toHaveLength(1);
	});

	it('is the Earth town’s alone, and `?sandstorm=off` takes it away', () => {
		expect(rules.storm).toBeTruthy();
		expect(stormRules('&sandstorm=off').storm).toBeFalsy();
		expect(rulesOf('city', '').storm).toBeFalsy();
	});
});

describe('an Invid Scout and the storm (#2899)', () => {
	const r = stormRules('');
	/** The pilot at (x, z) with the Scout `off` m further in, facing them. */
	function chased(at: { x: number; z: number }, off: number): Run {
		const run = afoot(r, at.x, at.z, Math.atan2(at.x, at.z));
		const d = Math.hypot(at.x, at.z);
		const behind = { x: at.x * (1 - off / d), z: at.z * (1 - off / d) };
		const scout = scoutAt(r.scouts!.world, behind, Math.atan2(at.x, at.z));
		// It can follow them out there: no edge of its own in the way.
		expect(Math.hypot(scout.position.x - at.x, scout.position.z - at.z)).toBeCloseTo(off, 1);
		return { ...run, scouts: [scout] };
	}
	const played = (run: Run, ticks: number): Run[] => {
		const out: Run[] = [];
		for (let t = 0; t < ticks; t++) {
			run = stepRun(run, stick(0), r).run;
			out.push(run);
		}
		return out;
	};

	it('sees no further in the dust than a player does, either way', () => {
		const [clear, thick] = [spotAt(1, STORM.from - 40), spotAt(1, STORM.blind)];
		const near = spotAt(1, STORM.blind - 20);
		expect(stormHides(clear, spotAt(1, STORM.from - 100))).toBe(false);
		expect(stormHides(near, thick)).toBe(true);
		expect(stormHides(thick, near)).toBe(true);
		// Never blind to what its claw could reach.
		const touching = { x: thick.x, z: thick.z - SCOUT.claw.reach - SCOUT.claw.slack };
		expect(stormHides(thick, touching)).toBe(false);
	});

	it('finds a pilot on the open sand, and not one the same way off in the thick of it', () => {
		const open = played(chased(spotAt(1, STORM.from - 60), 25), 90).at(-1)!;
		expect(open.scouts![0]!.alert.state).toBe('spotted');
		const hid = played(chased(spotAt(1, STORM.blind), 25), 90).at(-1)!;
		expect(hid.scouts![0]!.alert.state).not.toBe('spotted');
	});

	it('loses the one it was after, looks where it lost them, and goes home by itself', () => {
		const start = chased(spotAt(1, STORM.from - 60), 25);
		const on = played(start, 60).at(-1)!;
		const hunter: Scout = on.scouts![0]!;
		expect(hunter.alert.state).toBe('spotted');
		// Gone into the thick of it, off to one side.
		const deep = spotAt(1.06, STORM.blind + 5);
		expect(stormHides(hunter.position, deep)).toBe(true);
		const run: Run = { ...afoot(r, deep.x, deep.z, 0), scouts: [hunter] };
		const went = played(run, 60 * 60);
		expect(went.some((n) => n.scouts![0]!.alert.state === 'heard')).toBe(true);
		const end = went.at(-1)!;
		expect(end.death.mia).toBeNull();
		const scout = end.scouts![0]!;
		expect(scout.alert.state).not.toBe('spotted');
		expect(scout.health).toEqual(createHealth('grunt'));
		// It is out of the dust and back among the houses' side of the sand.
		expect(stormOut(scout.position.x, scout.position.z)).toBeLessThan(STORM.from - 60);
	}, 20_000);
});
