// The pilot lost with the car (#1404, David 2026-12-14: "if the car you're in
// gets destroyed, the player is MIA"), on a real city's run stepped by
// `stepRun`: every way a car is emptied, both seats, then MIA on the step it
// blows, its fuse later (#1853, core/drive/fuse); an empty car destroyed
// and a car that survives its damage give nothing.
import { describe, expect, it } from 'vitest';
import { applyHit, lostWithCar, stepRun, type Run } from '../run';
import { STEP_MS } from '../loop';
import { canGoEndless, victorious } from '../waves/waves';
import { withMoved, type MovedCar } from './drive';
import {
	city,
	rules,
	kit,
	still,
	SEATS,
	seated,
	step,
	blast,
	expectLost
} from './lostWithCar.checks';

describe('the pilot lost with the car (#1404)', () => {
	it('starts with a pilot sitting in a car that runs, not MIA', () => {
		for (const seat of SEATS) {
			const run = seated(seat);
			expect(run.drive).toMatchObject({ seat, dead: false });
			expect(run.drive!.health).toBeGreaterThan(0);
			expect(run.death.mia).toBeNull();
		}
	});

	it('is MIA on the step a car the drive emptied (a crash) blows, in either seat', () => {
		for (const seat of SEATS) {
			const run = seated(seat, true);
			const first = stepRun(run, still, rules);
			// The drive code emptied it this step, as a crash does: it burns (#1853).
			expect(first.run.drive).toMatchObject({ dead: true, health: 0 });
			expect(first.run.death.mia).toBeNull();
			const out = blast(first.run);
			expectLost(out);
			// No escape hatch: the run holds on it, the pilot still in the wreck.
			const next = stepRun(out.run, { ...still, exit: () => true }, rules);
			expect(next.run.drive).not.toBeNull();
			expect(next.run.death.mia).toEqual(out.run.death.mia);
		}
	});

	it('lets a hit on a car that is already a wreck reach the pilot', () => {
		const run = seated('passenger');
		const wreck = { ...run, drive: { ...run.drive!, health: 0, dead: true, blown: true as const } };
		const struck = applyHit(wreck, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
		expect(struck.death.mia).not.toBeNull();
	});

	it('gives nothing for a damaged car that survives', () => {
		for (const seat of SEATS) {
			const run = seated(seat);
			const struck = applyHit(run, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
			expect(struck.drive!.health).toBe(run.drive!.health - 1);
			expect(struck.drive!.dead).toBe(false);
			const out = lostWithCar(run, step(run, struck.drive!), rules);
			expect(out.death).toBeUndefined();
			expect(out.run.death.mia).toBeNull();
			// And a whole step in the car is nothing either.
			const stepped = stepRun(run, still, rules);
			expect(stepped.run.death.mia).toBeNull();
			expect(stepped.drive?.lost).toBeUndefined();
		}
	});

	it('gives nothing for a car destroyed with nobody in it', () => {
		// The pilot out of the car and standing off; the car, moved and left, takes a killing hit.
		const run = seated('driver');
		const d = run.drive!;
		const left: MovedCar = kit.code.parkCar({ ...d, health: 1 });
		const empty: Run = {
			...run,
			drive: null,
			cars: withMoved(run.cars, left),
			carStrikes: [
				{ id: d.id, due: run.clock + STEP_MS, damage: 1, point: { x: d.x, y: d.y + 1, z: d.z } }
			]
		};
		const out = stepRun(empty, still, rules);
		expect(out.cars).toEqual([expect.objectContaining({ id: d.id, died: true })]);
		expect(out.run.cars!.find((c) => c.id === d.id)).toMatchObject({ dead: true, health: 0 });
		expect(out.death?.mia ?? false).toBe(false);
		expect(out.run.death.mia).toBeNull();
		// And straight from the rule: no car in the step before, no pilot to lose.
		const wreck = { ...d, health: 0, dead: true };
		expect(lostWithCar({ ...run, drive: null }, step(run, wreck), rules).death).toBeUndefined();
	});

	it('gives nothing with death off (`?death=off`), as every MIA', () => {
		const off = city('?cityseed=5&death=off');
		const out = stepRun(seated('driver', true, off), still, off);
		expect(out.run.drive).toMatchObject({ dead: true });
		expect(out.run.death.mia).toBeNull();
		expect(out.drive?.lost).toBeUndefined();
	});
});

describe('the car dies on the tick the victory stamp lands (#1585)', () => {
	/**
	 * A run with the boss fallen and the stamp `lead` steps from landing;
	 * `dying`: its car burning (#1853), its fuse burnt down on the next step.
	 */
	function wonRun(lead: number, dying: boolean): Run {
		const sat = seated('driver');
		const run = dying
			? {
					...sat,
					drive: { ...sat.drive!, health: 0, dead: true, burning: { until: sat.clock + STEP_MS } }
				}
			: sat;
		const victoryMs = rules.waves!.victoryMs;
		return {
			...run,
			waves: { ...run.waves!, phase: 'won', phaseMs: victoryMs - STEP_MS * lead, escorts: [] }
		};
	}

	it('is MIA and never also victorious', () => {
		let run = stepRun(wonRun(1, true), still, rules).run;
		expect(run.death.mia).not.toBeNull();
		for (let i = 0; i < 60; i++) run = stepRun(run, still, rules).run;
		expect(run.death.mia).not.toBeNull();
		expect(victorious(run.waves, rules.waves)).toBe(false);
		// One screen (#1590): no Victory choice under the MIA either.
		expect(canGoEndless(run.waves, rules.waves)).toBe(false);
	});

	it('leaves a plain victory on the same tick unchanged', () => {
		const run = stepRun(wonRun(1, false), still, rules).run;
		expect(run.death.mia).toBeNull();
		expect(victorious(run.waves, rules.waves)).toBe(true);
	});
});
