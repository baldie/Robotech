// A cutscene holds the pilot, so it holds the fuses of the burning cars too
// (#3202): a car has as much left to burn when control returns as it had when
// the scene began. The run's clock goes on under it for the trams (#2560).
import { describe, expect, it } from 'vitest';
import { cutWatching } from '../beacon/cutscene';
import { beaconPose } from '../beacon/pose';
import { WINDOW_CUT, windowCutOn } from '../guardian/windowCut';
import { STEP_MS } from '../loop';
import { stepRun, type Run, type RunInput } from '../run';
import { WAVES } from '../waves/waves';
import { withMoved } from './drive';
import { CAR_FUSE, lightFuse } from './fuse';
import { kit, rules, seated, still } from './lostWithCar.checks';

/** The pilot at the wheel of a car that burns, a car they left burning, and a parked one of the street's. */
function alight(): Run {
	const run = stepRun(seated('driver', true), still, rules).run;
	expect(run.drive!.burning).toBeDefined();
	const burning = lightFuse(run.clock);
	const { id, x } = run.drive!;
	const left = kit.code.parkCar({ ...run.drive!, id: id === 0 ? 1 : 0, x: x + 60, burning });
	const damage = run.street!.damage;
	return {
		...run,
		cars: withMoved(run.cars, left),
		street: { ...run.street!, damage: { ...damage, fuses: [{ key: streetCar, fuse: burning }] } }
	};
}

/** The street's own car, by prop id: one the evacuation left alight, burning on afresh. */
const streetCar = rules.street!.start.damage.fuses[0]!.key;

/** Ms each fuse has left to burn: the driven car's, the left one's, the street's. */
const fusesLeft = (run: Run) => ({
	driven: run.drive?.burning && run.drive.burning.until - run.clock,
	left: run.cars?.filter((c) => c.burning).map((c) => c.burning!.until - run.clock),
	street: run
		.street!.damage.fuses.filter((f) => f.key === streetCar)
		.map((f) => f.fuse.until - run.clock)
});

/** Steps while `on`, the skip pressed on step `skipAt`; how long it held, and the run as control returns. */
function watched(from: Run, on: (run: Run) => boolean, skipAt = -1) {
	expect(on(from)).toBe(true);
	let run = from;
	let steps = 0;
	for (; on(run) && steps < (60 * 1000) / STEP_MS; steps++) {
		const input: RunInput = { ...still, skip: () => steps === skipAt };
		run = stepRun(run, input, rules).run;
	}
	expect(on(run)).toBe(false);
	return { run, ms: steps * STEP_MS };
}

/** Every fuse has as much left after the scene as before it, and the pilot lives through the next step. */
function kept(before: Run, after: Run) {
	const [was, now] = [fusesLeft(before), fusesLeft(after)];
	expect(now.driven, 'the driven car').toBeCloseTo(was.driven!, 3);
	expect(now.left, 'the cars left').toHaveLength(was.left!.length);
	was.left!.forEach((ms, k) => expect(now.left![k], 'a car left').toBeCloseTo(ms, 3));
	expect(now.street, 'the street car').toHaveLength(1);
	expect(now.street[0], 'the street car').toBeCloseTo(was.street[0]!, 3);
	expect(stepRun(after, still, rules).run.death.mia).toBeNull();
}

const raidOn = (run: Run) => !!run.raid?.scene;

/** `run` with its next wave breaking in, the scene just begun. */
function toBlast(run: Run): Run {
	const waves = { index: 0, phase: 'rumble', phaseMs: WAVES.rumbleMs, escorts: [] } as const;
	let out: Run = { ...run, lead: null, waves };
	for (let i = 0; i < 5 && !raidOn(out); i++) out = stepRun(out, still, rules).run;
	return out;
}

describe('a burning car through a cutscene (#3202)', () => {
	it("a wave's: every fuse waits it out", () => {
		const blast = toBlast(alight());
		const { run, ms } = watched(blast, raidOn);
		// Long enough to have burnt most of a fuse away.
		expect(ms).toBeGreaterThan(CAR_FUSE.ms / 2);
		expect(run.clock - blast.clock, 'the clock runs on').toBeCloseTo(ms, 3);
		kept(blast, run);
	});

	it("a wave's, skipped after a second", () => {
		const blast = toBlast(alight());
		kept(blast, watched(blast, raidOn, 60).run);
	});

	it('burns on once control returns, and blows when its time is up', () => {
		const { run } = watched(toBlast(alight()), raidOn);
		const steps = Math.ceil(fusesLeft(run).driven! / STEP_MS);
		let now = run;
		let blew = 0;
		for (let i = 1; i <= steps + 1 && !blew; i++) {
			const out = stepRun(now, still, rules);
			if (out.carBlasts?.some((b) => b.id === run.drive!.id)) blew = i;
			now = out.run;
		}
		expect(Math.abs(blew - steps)).toBeLessThanOrEqual(1);
	});

	it("the Destroid's", () => {
		const run = alight();
		const { beacon } = beaconPose(run, rules, 'cut')!;
		const struck: Run = { ...run, beacon: beacon! };
		const cut = rules.beacon!.cut!.tuning;
		const on = (r: Run) => cutWatching(r.beacon, r.clock, cut, rules.beacon!.tuning);
		kept(struck, watched(struck, on).run);
	});

	it('the punch-in', () => {
		const run = alight();
		const doll = { doll: 'x', eye: run.craft.position, floor: 0 };
		const window = { pane: 'none', x: 0, y: 0, z: 0 } as never;
		const cut: Run = { ...run, windowCut: { ...doll, window, at: run.clock } };
		const { run: after, ms } = watched(cut, (r) => windowCutOn(r.windowCut, r.clock));
		expect(ms).toBeGreaterThanOrEqual(WINDOW_CUT.ms - STEP_MS);
		kept(cut, after);
	});
});
