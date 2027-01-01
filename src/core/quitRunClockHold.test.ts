import { describe, expect, it } from 'vitest';
import { RUIN } from './city/ruin';
import type { RuinSim } from './city/ruinSim';
import { placePilot } from './onfoot/placePilot';
import { clockHeld, quitRun, stepRun, type Run } from './run';
import { canGoAgain, WAVES } from './waves/waves';
import { rules, sim, still } from './drive/lostWithCar.checks';
import { startRun } from './net/start';

// End run in an endless run (#1590) holds the world and its clock, as the victory stamp does
// (#3204): a building left rumbling must not fall on the pilot under "Run over" (#4466).
describe('End run in Endless mode holds the sim clock and world (#4466)', () => {
	it('freezes rumbling buildings and prevents MIA on top of the Run over screen', () => {
		const start = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		// A non-depot building, so it can collapse when damaged.
		const id = sim.layout.buildings.findIndex((b) => b.parts.length > 0 && !b.depot);
		expect(id).toBeGreaterThanOrEqual(0);
		const part = sim.layout.buildings[id]!.parts[0]!;
		const inside = { x: (part.x0 + part.x1) / 2, y: part.y0, z: (part.z0 + part.z1) / 2 };

		// The pilot on foot inside it, in an endless run.
		const base: Run = {
			...placePilot(start, rules, inside, 0),
			waves: {
				...start.waves!,
				index: 3,
				phase: 'fighting',
				phaseMs: 0,
				escorts: [],
				endless: { seed: 1 }
			}
		};

		// The building rumbling, to fall about 0.5 s on if play went on.
		const ruins = rules.ruins as RuinSim;
		const clock = 10_000;
		const rumbleAt = clock / 1000 - (RUIN.rumbleS - 0.5);
		ruins.stand(undefined, rumbleAt * 1000);
		ruins.ruins.finish(id, rumbleAt, inside, null);
		ruins.ruins.step(rumbleAt);
		const rumbling: Run = { ...base, clock, ruins: ruins.state };

		// End run from the pause menu.
		const ended = quitRun(rumbling);
		expect(ended.waves?.quit).toBe(true);

		const first = stepRun(ended, still, rules);
		expect(first.over?.why).toBe('quit');
		expect(first.run.waves?.over).toBe('quit');

		// Two seconds under "Run over".
		let run = first.run;
		let fell = false;
		for (let i = 0; i < 120; i++) {
			const s = stepRun(run, still, rules);
			if (s.ruins?.events?.some((e) => e.building === id && e.kind === 'fall')) fell = true;
			run = s.run;
		}

		expect(run.death.mia).toBeNull();
		expect(fell).toBe(false);
		expect(canGoAgain(run.waves, rules.waves)).toBe(true);
		expect(run.waves!.phaseMs).toBeGreaterThanOrEqual(WAVES.promptMs);
		expect(clockHeld(first.run, rules)).toBe(true);
		expect(first.run.clock).toBe(clock);
		expect(run.clock).toBe(clock);
	});
});
