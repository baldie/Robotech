// The Victory stamp holds the world still, so it holds the run's clock too
// (#3204): however long the player waits there, the run goes on into endless
// waves, or on to the next level, as if they had not. The MIA screen and the
// cutscenes run the clock on, on purpose (drive/cutFuse.test).
import { describe, expect, it } from 'vitest';
import { carriedOf } from '../continue/continue';
import { CAR_FUSE } from '../drive/fuse';
import { rules, seated, still } from '../drive/lostWithCar.checks';
import { HAND } from '../hand/hand';
import { STEP_MS } from '../loop';
import { applyAct } from '../net/acts';
import { stepRun, type Run, type RunOver } from '../run';
import { canGoAgain, msSinceVictory, victorious, WAVES } from './waves';

const stepsIn = (ms: number) => Math.ceil(ms / STEP_MS);

function idle(run: Run, ms: number): Run {
	for (let i = stepsIn(ms); i > 0; i--) run = stepRun(run, still, rules).run;
	return run;
}

/** `run` with the boss just down, played on until the stamp lands. */
function stamped(run: Run): Run {
	const waves = { index: 2, phase: 'won', phaseMs: 0, escorts: [] } as const;
	let out: Run = { ...run, lead: null, waves };
	for (let i = 0; i < 200 && !victorious(out.waves, rules.waves); i++)
		out = stepRun(out, still, rules).run;
	expect(victorious(out.waves, rules.waves)).toBe(true);
	expect(out.death.mia).toBeNull();
	return out;
}

const endless = (run: Run) => applyAct(run, rules, { kind: 'endless' });

/** The run ended from the ESC menu, straight after "Go for high score". */
function ended(run: Run): RunOver {
	return stepRun(applyAct(endless(run), rules, { kind: 'quit' }), still, rules).over!;
}

describe('waiting on the Victory screen (#3204)', () => {
	it('costs no score, in endless waves or on the next level', () => {
		const won = stamped(seated('driver'));
		const waited = idle(won, 60_000);
		expect(ended(waited).ms).toBe(ended(won).ms);
		expect(ended(waited).score).toBe(ended(won).score);
		expect(carriedOf(waited)).toEqual(carriedOf(won));
	});

	it('sends nothing left lying home', () => {
		const run = seated('driver');
		const kit = {
			id: 0,
			item: { kind: 'kit', heldMs: 0 },
			at: run.craft.position,
			yaw: 0,
			downAt: run.clock
		} as const;
		const won = stamped({ ...run, hand: { dropped: [kit], next: 1 } });
		const on = stepRun(endless(idle(won, HAND.homeMs + 5000)), still, rules).run;
		expect(on.hand!.dropped.map((d) => d.id)).toEqual([0]);
	});

	it("burns nothing off a burning car's fuse", () => {
		const won = stamped(stepRun(seated('driver', true), still, rules).run);
		const left = won.drive!.burning!.until - won.clock;
		expect(left).toBeGreaterThan(CAR_FUSE.ms / 2);
		const on = stepRun(endless(idle(won, CAR_FUSE.ms + 3000)), still, rules).run;
		expect(on.death.mia).toBeNull();
		expect(on.drive!.burning!.until - on.clock).toBeCloseTo(left - STEP_MS, 3);
	});

	it("still runs the stamp's own clock, for its prompt", () => {
		const won = stamped(seated('driver'));
		expect(canGoAgain(won.waves, rules.waves)).toBe(false);
		const waited = idle(won, WAVES.promptMs + STEP_MS);
		expect(canGoAgain(waited.waves, rules.waves)).toBe(true);
		expect(msSinceVictory(waited.waves, rules.waves)).toBeGreaterThanOrEqual(WAVES.promptMs);
	});
});

describe('the MIA screen', () => {
	it('runs the clock on, for its own timing (#441)', () => {
		const mia = idle(seated('driver', true), CAR_FUSE.ms + 1000);
		expect(mia.death.mia).not.toBeNull();
		expect(idle(mia, 1000).clock - mia.clock).toBeCloseTo(stepsIn(1000) * STEP_MS, 3);
	});
});
