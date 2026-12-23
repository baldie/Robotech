import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { arrivalRoute } from '../arrival/arrival';
import { cityEntry, type EntryKind } from '../arrival/wall';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning, type FlightState } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { length, sub } from '../math';
import { MISSILE, stepLock } from '../missile/missile';
import { pointAt } from '../mission/path';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { WAVES } from '../waves/waves';
import { ALERT, clearLine } from './alert';
import { ENTRY, entrySpot } from './entry';
import { LEAD } from './lead';
import { roamRules, roamWorld } from './roam';
import { boulevardZ, leadRoute } from './route';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

/** A seed's city and the world its foes roam, built once for every test here (#2713). */
const cities = new Map<number, ReturnType<typeof build>>();
function build(seed: number) {
	const layout = cityLayout(seed);
	return { layout, world: roamWorld(layout, cityWorld(layout)) };
}
function cityOf(seed: number) {
	const c = cities.get(seed) ?? build(seed);
	cities.set(seed, c);
	return c;
}

function cityRules(seed: number, over: Partial<RunRules> = {}, kind: EntryKind = 'wall'): RunRules {
	const { layout, world } = cityOf(seed);
	const breach = cityEntry(layout, kind);
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		gravity: { ...defaultGravity },
		arrival: breach,
		lead: leadRoute(breach, boulevardZ(layout, breach)),
		roam: roamRules(world, undefined, null, ALERT),
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		...over
	};
}

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
const pilot: RunInput = { launch: () => false, intent: () => level };

const gap = (run: Run) => length(sub(run.lead!.position, run.craft.position));

/** The best lock the craft could build on the lead from where it is: its nose turned straight onto it. */
function bestLock(run: Run): number {
	const to = sub(run.lead!.position, run.craft.position);
	const d = length(to);
	const aimed: FlightState = {
		...run.craft,
		orientation: lookRotation({ x: to.x / d, y: to.y / d, z: to.z / d })
	};
	let lock = { progress: 0, locked: false };
	for (let i = 0; i < 60; i++) lock = stepLock(lock, aimed, run.lead!.position, true, 1000 / 60);
	return lock.progress;
}

/** Steps from the black through the descent and `after` ms of the stick, calling `each` every step. */
function arrive(r: RunRules, after: number, each: (run: Run) => void): Run {
	let run = createRun(r, 'arrival', 150);
	let flown = 0;
	while (flown < after) {
		run = stepRun(run, pilot, r).run;
		each(run);
		if (run.arrival!.phase !== 'descent') flown += 1000 / 60;
	}
	return run;
}

// Through the wall's doors (#594, the way in now) and through the ceiling (`?entry=ceiling`).
describe.each(['wall', 'ceiling'] as const)(
	'where the intruder is as the player comes into the city (#499), through the %s',
	(kind) => {
		const seeds = [7, 1, 2, 3, 42];
		const city = (seed: number, over: Partial<RunRules> = {}) => cityRules(seed, over, kind);

		it('waits at an intersection out of lock range of the arrival, behind the buildings', () => {
			for (const seed of seeds) {
				const { layout, world: w } = cityOf(seed);
				const path = arrivalRoute(cityEntry(layout, kind));
				const end = pointAt(path, path.total);
				const spot = entrySpot(w, end);
				expect(length(sub(spot, end))).toBeGreaterThanOrEqual(ENTRY.clear);
				expect(ENTRY.clear).toBeGreaterThan(MISSILE.lockRange * 1.15);
				expect(w.xs).toContain(spot.x);
				expect(w.zs).toContain(spot.z);
				// Hidden, wherever an intersection that far is: the avenue's open line
				// (#664) can lay a whole far end bare, and then it waits in the open.
				const hides = w.xs.some((x) =>
					w.zs.some((z) => {
						const at = { x, y: spot.y, z };
						return length(sub(at, end)) >= ENTRY.clear && !clearLine(w, end, at);
					})
				);
				expect(clearLine(w, end, spot), `seed ${seed}`).toBe(!hides);
			}
		});

		it('cannot be locked at the start: out of reach from the black through the handover and the first second', () => {
			for (const seed of seeds) {
				const r = city(seed);
				arrive(r, ARRIVAL_AND_A_SECOND, (run) => {
					expect(gap(run)).toBeGreaterThan(MISSILE.lockRange);
					expect(bestLock(run)).toBe(0);
					expect(run.missiles!.lock.progress).toBe(0);
				});
			}
		});

		it('is unaware of the player at the start: out of earshot and out of sight', () => {
			for (const seed of seeds) {
				const r = city(seed);
				const run = arrive(r, ARRIVAL_AND_A_SECOND, (run) => {
					expect(run.lead!.roam!.alert?.state ?? 'unaware').toBe('unaware');
				});
				expect(gap(run)).toBeGreaterThan(ALERT.hear.boost);
				expect(gap(run)).toBeGreaterThan(ALERT.sight.machine);
			}
		});

		it('is loose in the city from the start, and comes back toward a Veritech holding off within a minute', () => {
			const r = city(7);
			let run = createRun(r, 'arrival', 150);
			expect(run.lead!.roam).toBeTruthy();
			const start = gap(run);
			// The player hangs back where the stick came back, over the roofs.
			const path = arrivalRoute(r.arrival!);
			const hold: FlightState = {
				position: pointAt(path, path.total),
				orientation: lookRotation({ x: 1, y: 0, z: 0 }),
				speed: 0
			};
			let nearest = Infinity;
			for (let i = 0; i < 60 * 60; i++) {
				run = stepRun({ ...run, craft: hold, craftBefore: hold }, pilot, r).run;
				nearest = Math.min(nearest, gap(run));
			}
			expect(nearest).toBeLessThan(start - 500);
		});

		it('is the first wave at its slot tier with waves on, still out of reach', () => {
			const r = city(7, { waves: WAVES });
			const run = arrive(r, ARRIVAL_AND_A_SECOND, () => {});
			expect(run.lead!.health.max).toBe(createRun(r, 'chase', 150).lead!.health.max);
			expect(gap(run)).toBeGreaterThan(MISSILE.lockRange);
		});

		it('keeps the lead-in on the route for the test start (#392) and with ?roam=off', () => {
			const chase = createRun(city(7), 'chase', 150);
			expect(chase.lead!.roam ?? null).toBeNull();
			expect(gap(chase)).toBeLessThan(LEAD.wait);
			const off = city(7, { roam: null });
			const run = createRun(off, 'arrival', 150);
			expect(run.lead!.roam ?? null).toBeNull();
			expect(gap(run)).toBeCloseTo(LEAD.ahead, 0);
		});
	}
);

const ARRIVAL_AND_A_SECOND = 1000 + 900;
