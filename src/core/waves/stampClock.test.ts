// The Victory stamp holds the world still, so it holds the run's clock too
// (#3204): however long the player waits there, the run goes on into endless
// waves, or on to the next level, as if they had not. End run's screen holds it
// too (#4466): nothing blows or falls on the player under it. The MIA screen and the
// cutscenes run the clock on, on purpose (drive/cutFuse.test).
import { describe, expect, it } from 'vitest';
import { carriedOf } from '../continue/continue';
import { CAR_FUSE, lightFuse } from '../drive/fuse';
import { RUIN } from '../city/ruin';
import type { RuinSim } from '../city/ruinSim';
import { rules, seated, sim, still } from '../drive/lostWithCar.checks';
import { HAND } from '../hand/hand';
import { STEP_MS } from '../loop';
import { applyAct } from '../net/acts';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { clockHeld, stepRun, type Run, type RunOver } from '../run';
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

describe('the Run over screen End run puts up (#4466)', () => {
	const quit = (run: Run) => stepRun(applyAct(run, rules, { kind: 'quit' }), still, rules);

	it('holds the clock from its first step, and still times its own prompt', () => {
		const run = endless(stamped(seated('driver')));
		const over = quit(run);
		expect(over.over?.why).toBe('quit');
		expect(over.run.clock).toBe(run.clock);
		expect(clockHeld(over.run, rules)).toBe(true);
		expect(canGoAgain(over.run.waves, rules.waves)).toBe(false);
		const waited = idle(over.run, WAVES.promptMs + STEP_MS);
		expect(waited.clock).toBe(run.clock);
		expect(canGoAgain(waited.waves, rules.waves)).toBe(true);
	});

	it('blows no burning street car behind it', () => {
		const base = endless(stamped(seated('driver')));
		const { damage } = base.street!;
		const key = rules.street!.start.damage.fuses[0]!.key;
		// Half a second of its fuse left.
		const fuses = [{ key, fuse: lightFuse(base.clock, 500) }];
		const run: Run = { ...base, street: { ...base.street!, damage: { ...damage, fuses } } };
		const burns = (r: Run) => r.street!.damage.fuses.some((f) => f.key === key);
		expect(burns(idle(quit(run).run, 2000))).toBe(true);
		// It was about to: played on, it blows.
		expect(burns(idle(run, 2000))).toBe(false);
	});

	it('brings no rumbling building down on the player in it', () => {
		const id = sim.layout.buildings.findIndex((b) => b.parts.length > 0 && !b.depot);
		const part = sim.layout.buildings[id]!.parts[0]!;
		const inside = { x: (part.x0 + part.x1) / 2, y: part.y0, z: (part.z0 + part.z1) / 2 };
		const start = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		const clock = 10_000;
		// Half a second of its rumble left.
		const rumbleAt = clock / 1000 - (RUIN.rumbleS - 0.5);
		const ruins = rules.ruins as RuinSim;
		ruins.stand(undefined, rumbleAt * 1000);
		ruins.ruins.finish(id, rumbleAt, inside, null);
		ruins.ruins.step(rumbleAt);
		const run: Run = {
			...placePilot(start, rules, inside, 0),
			clock,
			ruins: ruins.state,
			waves: {
				...start.waves!,
				index: 3,
				phase: 'fighting',
				phaseMs: 0,
				escorts: [],
				endless: { seed: 1 }
			}
		};
		/** Two seconds on from `from`: where it ends, and whether the building fell. */
		const on = (from: Run) => {
			let [at, fell] = [from, false];
			for (let i = stepsIn(2000); i > 0; i--) {
				const step = stepRun(at, still, rules);
				fell ||= !!step.ruins?.events?.some((e) => e.building === id && e.kind === 'fall');
				at = step.run;
			}
			return { at, fell };
		};
		const over = on(applyAct(run, rules, { kind: 'quit' }));
		expect(over.at.death.mia).toBeNull();
		expect(over.fell).toBe(false);
		// It was coming down: played on, it does.
		expect(on(run).fell).toBe(true);
	});
});

describe('the MIA screen', () => {
	it('runs the clock on, for its own timing (#441)', () => {
		const mia = idle(seated('driver', true), CAR_FUSE.ms + 1000);
		expect(mia.death.mia).not.toBeNull();
		expect(idle(mia, 1000).clock - mia.clock).toBeCloseTo(stepsIn(1000) * STEP_MS, 3);
	});
});
