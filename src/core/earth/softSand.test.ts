// The deep sand at the storm's edge (#3445), met as a player meets it: ridden and
// walked into through `stepRun`, and got out of again.
import { describe, expect, it } from 'vitest';
import { engineBlend, engineHeard } from '../audio/cycloneEngine';
import { CYCLONE_FLAT_OUT, engineOn } from '../drive';
import { stepRun, type Run, type RunInput } from '../run';
import { bogAt, SOFT, sinkAt } from './softSand';
import { afoot, begin, riding, stick, stormRules, whereabouts } from './storm.checks';
import { STORM, stormOut } from './storm';

const rules = stormRules();
/** The spot `out` m out along `a`, by the storm's own measure. */
const spotAt = (a: number, out: number) => {
	const k = out / stormOut(Math.sin(a), Math.cos(a));
	return { x: Math.sin(a) * k, z: Math.cos(a) * k };
};
/** Along the axes and between them, near enough: due west the mesa (./mesa) is in the way. */
const WAYS = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => (k * Math.PI) / 4 + 0.2);
const GAS = stick(1, 0, true);
const speedOf = (run: Run) => {
	const { vx, vz } = run.drive ?? run.foot!;
	return Math.hypot(vx, vz);
};
const outOf = (run: Run) => stormOut(whereabouts(run).x, whereabouts(run).z);
function play(run: Run, input: RunInput, ticks: number): Run[] {
	const all: Run[] = [];
	for (let t = 0; t < ticks; t++) all.push((run = stepRun(run, input, rules).run));
	return all;
}

describe('the soft sand (#3445)', () => {
	it('is only the outermost stretch, deepening all the way, the same in every direction', () => {
		for (const a of WAYS) {
			let last = 0;
			for (let out = 0; out <= STORM.turn; out += 5) {
				const { x, z } = spotAt(a, out);
				const bog = bogAt(x, z);
				if (out <= SOFT.from) expect(bog).toBeCloseTo(0);
				expect(bog).toBeGreaterThanOrEqual(last);
				last = bog;
			}
			expect(last).toBe(1);
		}
		// Hidden by the dust already where it is deep, and nowhere near where a run is played.
		expect(SOFT.from).toBeGreaterThan(STORM.from);
		const { x, z } = begin(rules).foot!.position;
		expect(bogAt(x, z)).toBe(0);
	});

	it('bogs a Cyclone down under full throttle, evenly, whichever way it is ridden in', () => {
		for (const a of WAYS) {
			const at = spotAt(a, SOFT.from - 5);
			const runs = play(riding(rules, at.x, at.z, a), GAS, 60 * 5);
			const deep = runs.filter((r) => outOf(r) > STORM.blind + 1);
			expect(deep.length, `way ${a}`).toBeGreaterThan(10);
			for (const r of deep) expect(speedOf(r), `way ${a}`).toBeLessThan(CYCLONE_FLAT_OUT / 5);
			// Never a wall: hardly harder than its own brakes (30 m/s²), coming down off a dune's hop too.
			runs.reduce((was, r) => {
				expect(speedOf(was) - speedOf(r), `way ${a}`).toBeLessThan(36 / 60);
				return r;
			});
		}
	});

	it('never holds one fast: from a standstill in the deepest of it, it pulls away and out', () => {
		for (const a of WAYS) {
			const at = spotAt(a, STORM.turn - 1);
			const runs = play(riding(rules, at.x, at.z, a + Math.PI, 0), GAS, 60 * 12);
			expect(speedOf(runs[59]!), `way ${a}`).toBeGreaterThan(SOFT.slowest);
			// All its speed again by the time the air is clear.
			const clear = runs.find((r) => outOf(r) < STORM.from)!;
			expect(clear, `way ${a}`).toBeDefined();
			expect(speedOf(clear), `way ${a}`).toBeGreaterThan(CYCLONE_FLAT_OUT * 0.9);
		}
	});

	it('leaves the steering: it can be turned round in there', () => {
		const at = spotAt(0.7, STORM.blind - 2);
		const turned = play(riding(rules, at.x, at.z, 0.7, 5), stick(1, 1, true), 90).at(-1)!;
		expect(Math.abs(turned.drive!.heading - 0.7)).toBeGreaterThan(Math.PI / 2);
	});

	it('slows whoever is on foot, less, and lets go of them', () => {
		const pace = (out: number) => {
			const at = spotAt(1, out);
			return speedOf(play(afoot(rules, at.x, at.z, 1), GAS, 60).at(-1)!);
		};
		const [firm, deep] = [pace(SOFT.from - 40), pace(STORM.blind + 1)];
		expect(deep).toBeLessThan(firm * 0.7);
		expect(deep).toBeGreaterThan(firm * 0.4);
	});

	it('takes nothing off anyone in the air over it', () => {
		const at = spotAt(1, STORM.blind);
		const run = riding(rules, at.x, at.z, 1, 40);
		const flying = { ...run, drive: { ...run.drive!, y: 3, vy: 2, air: true as const } };
		expect(speedOf(play(flying, GAS, 1)[0]!)).toBeCloseTo(40, 1);
	});

	it('lets them sink a little, never under', () => {
		const at = { ...spotAt(1, STORM.turn), y: 0 };
		expect(sinkAt(at)).toBeGreaterThan(0.1);
		// Under the Cyclone's axles, and a pilot's knees.
		expect(sinkAt(at)).toBeLessThan(0.3);
		expect(sinkAt({ ...at, y: 2 })).toBe(0);
		expect(sinkAt({ ...spotAt(1, SOFT.from), y: 0 })).toBeCloseTo(0);
	});

	it('keeps the engine low however hard it is floored', () => {
		const heard = (bog: number, speed: number) =>
			engineBlend(
				engineHeard({ cls: 'cyclone', vx: speed, vz: 0, boost: 1, gas: 1 }, true, 34, bog)
			);
		// All but idling in the deepest of it, and on the road wound right up.
		expect(heard(1, 8).cyclone_idle.share).toBeGreaterThan(0.95);
		expect(heard(1, 8).cyclone_boost_loop.share).toBe(0);
		expect(heard(0, 34).cyclone_boost_loop.share).toBeGreaterThan(0.9);
		// As ridden: it only winds down on the way in.
		const at = spotAt(2, SOFT.from + 20);
		const wound = play(riding(rules, at.x, at.z, 2), GAS, 60 * 3)
			.filter((r) => outOf(r) < STORM.turn - 1)
			.map((r) => {
				const d = r.drive!;
				return engineHeard(d, engineOn(d), 34, bogAt(d.x, d.z)).speed;
			});
		expect(wound.at(-1)!).toBeLessThan(wound[0]! * 0.4);
	});
});
