// The pilot lost with the car (#1404, David 2026-12-14: "if the car you're in
// gets destroyed, the player is MIA"), on a real city's run stepped by
// `stepRun`: every way a car is emptied, both seats, then MIA on the step it
// blows, its fuse later (#1853, core/drive/fuse); an empty car destroyed
// and a car that survives its damage give nothing.
import { describe, expect, it } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import { applyHit, lostWithCar, stepRun, type Run, type RunInput, type RunStep } from '../run';
import { citySim } from '../city/simCity';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData, type GuardianCode } from '../net';
import { startRun } from '../net/start';
import { STEP_MS } from '../loop';
import { canGoEndless, victorious } from '../waves/waves';
import type { FootSurroundings } from '../onfoot/exit';
import { carsWorld, stepDrive, withMoved, type CarSeat, type Drive, type MovedCar } from './drive';
import { nearCars, shoveCars } from './impact';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const dataOf = (query: string) => cityRulesData(query, { seed: 5, lowPower: false, arrival: true });
// One city for both sets of rules: `?death=off` lays nothing out differently (#2713).
const sim = citySim('?cityseed=5', 5, { lowPower: false, graze: dataOf('?cityseed=5').graze });
const city = (query: string) => buildCityRules(dataOf(query), code, { sim });
// Death's rules on, as they ship (#619).
const rules = city('?cityseed=5');
const kit = rules.drive!;

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	foot: () => onFoot.STAND_STILL
};

const SEATS: readonly CarSeat[] = ['driver', 'passenger'];

/** The pilot in the drivable car nearest the craft, in `seat`; `dying`: its health gone, so its own step kills it. */
function seated(seat: CarSeat, dying = false, r = rules): Run {
	const run = startRun(r, { from: 'chase', speed: 150, stages: [{ kind: 'drive', dying }] });
	return { ...run, drive: { ...run.drive!, seat } };
}

const step = (run: Run, drive: Drive): RunStep => ({
	run: { ...run, drive },
	contact: null,
	hit: null
});

/**
 * Steps `run` (its car emptied, or emptied on its first step) still at the
 * wheel until the car blows (#1853): that step, never MIA before it.
 */
function blast(run: Run, r = rules): RunStep {
	for (let i = 0; i < 900; i++) {
		const out = stepRun(run, still, r);
		if (out.carBlasts?.length) return out;
		expect(out.run.death.mia, 'not MIA while it burns').toBeNull();
		expect(out.run.drive!.burning, 'burning').toBeDefined();
		run = out.run;
	}
	throw new Error('it never blew');
}

/** Says the pilot was lost with the car on this step: MIA, the event and the stamp. */
function expectLost(out: RunStep): void {
	expect(out.death).toEqual({ hull: false, mia: true });
	expect(out.drive?.lost).toBe(true);
	expect(out.run.death.mia).toMatchObject({ atMs: out.run.clock });
}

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

	it('is MIA on the step a car a ram emptied blows, in either seat', () => {
		// The ram's own damage (drive/impact `shoveCars`), as the run's drive step takes it.
		const base: FootSurroundings = { near: () => [] };
		for (const seat of SEATS) {
			const run = seated(seat);
			const d = run.drive!;
			const car = kit.cars[d.id]!;
			const other = kit.cars.find((c) => c.id !== d.id)!;
			// One hit left, flat out up the struck car's nose.
			let drive: Drive = {
				...d,
				health: 1,
				x: other.x,
				z: other.z - (other.hd + car.hd + 0.5),
				heading: 0,
				vx: 0,
				vz: 25
			};
			let moved: readonly MovedCar[] | undefined = [];
			let killed: Drive | null = null;
			for (let i = 0; i < 30 && !killed; i++) {
				const others = nearCars(kit.cars, moved, kit.condition, drive, 12).filter(
					(o) => o.car.id === other.id
				);
				const open = carsWorld(base, kit.cars, moved, [drive.id, other.id]);
				const s = stepDrive(drive, car, kit.code.STILL, open, STEP_MS, kit.tuning);
				const hit = shoveCars(s.drive, car, others, kit.tuning);
				for (const m of hit.struck) moved = withMoved(moved, m);
				if (hit.died) killed = hit.drive;
				else drive = hit.drive;
			}
			expect(killed, 'the ram emptied the car').not.toBeNull();
			// Not lost on the ram's step: it burns first (#1853) ...
			expect(lostWithCar({ ...run, drive }, step(run, killed!), rules).death).toBeUndefined();
			// ... and the pilot goes with it when it blows.
			expectLost(blast({ ...run, drive: killed! }));
		}
	});

	it("is MIA on the step a car the foes' fire emptied blows, in either seat", () => {
		for (const seat of SEATS) {
			const run = seated(seat);
			const last = { ...run, drive: { ...run.drive!, health: 1 } };
			const struck = applyHit(last, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
			// The car took it, not the pilot ...
			expect(struck.drive).toMatchObject({ health: 0, dead: true });
			expect(struck.death.mia).toBeNull();
			// ... not lost on that step: it burns first (#1853) ...
			expect(lostWithCar(last, step(last, struck.drive!), rules).death).toBeUndefined();
			// ... and the pilot goes with it when it blows.
			expectLost(blast(struck));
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
