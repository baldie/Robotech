/**
 * What a player who waits (./held, #3011) gets back of their own: their body as
 * it was, but never a machine that is no longer theirs (#3042). On a real city.
 */
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { createShield } from '../collision/shield';
import { levelAt, parkedWheels, wheelHeight } from '../spare/takeoff';
import { DEATH } from '../death/death';
import type { Run, RunRules } from '../run';
import { afoot, calm, city, hands, start } from './stepWorld.checks';
import { createWorld, joinWorld, seatOf, stepWorld, type World } from './world';

const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const ADA: ReadonlySet<string> = new Set(['ada']);

/** Landed on its wheels in the calm city, a hit from lost, its pilot on foot out of a blast's reach. */
function landed(r: RunRules): Run {
	const run = afoot(r);
	const orientation = levelAt(0);
	const feet = run.craft.position.y - r.guardian!.tuning.parkFootHeight;
	const position = { ...run.craft.position, y: feet + wheelHeight(orientation) };
	const craft = { ...run.craft, position, orientation, speed: 0 };
	const at = run.foot!.position;
	const foot = { ...run.foot!, position: { ...at, x: at.x + 60 } };
	return {
		...run,
		craft,
		craftBefore: craft,
		mode: { ...run.mode!, form: 'fighter', progress: 0, park: 0, grounded: false, vy: 0 },
		wheels: { ...parkedWheels(), taxi: true },
		foot,
		footBefore: foot,
		shield: { ...createShield(), spent: 99, touchedAt: run.clock, hitAt: run.clock },
		death: { hits: DEATH.hullHits - 1, hitAt: null, mia: null }
	};
}

/** `run` with a Destroid's volley about to come down on its parked machine. */
function shelled(run: Run): Run {
	const to = run.craft.position;
	const landAt = run.clock + STEP_MS / 2;
	const round = { kind: 'shell', from: to, to, launchAt: 0, landAt, arc: 0 } as const;
	const strike = { from: to, post: to, outAt: 0, fireAt: 0, landed: 0, backAt: null };
	return {
		...run,
		beacon: {
			phase: 'planted',
			planted: { at: to, building: 0, clock: 0 },
			strike: { ...strike, rounds: Array.from({ length: 12 }, () => round) },
			marked: []
		}
	};
}
/** Ada's machine shelled and lost, then `ticks` more; she waits throughout, or her page answers every tick. */
function lose(r: RunRules, waiting: boolean, ticks: number): Run {
	let world: World = joinWorld(createWorld(shelled(landed(r)), 'ada'), 'ben', start(r));
	for (let t = 0; t <= ticks; t++)
		world = stepWorld(
			world,
			{ ada: hands(), ben: hands() },
			r,
			undefined,
			waiting ? ADA : undefined
		).world;
	return seatOf(world, 'ada');
}

describe('a machine lost while its pilot waits (#3042)', () => {
	it.each([
		['in the hangar', '', 0],
		['still in the hangar 10 s on', '', 600],
		['on its way up a street bay', '&sparehangar=off', 200],
		['up a street bay', '&sparehangar=off', 600],
		['up a street bay, standing in Guardian', '&sparehangar=off&sparewait=off', 600]
	])('the spare stands %s, where it would have been had they not waited', (_, search, ticks) => {
		const r = search ? city(false, search) : calm;
		const wreck = landed(r).craft.position;
		const [waited, played] = [lose(r, true, ticks), lose(r, false, ticks)];
		for (const run of [waited, played]) {
			expect(run.hangar!.spares).toBe(0);
			expect(run.hangar!.wreck!.at).toEqual(wreck);
			expect(run.death.mia).toBeNull();
		}
		expect(flat(played.craft.position, wreck)).toBeGreaterThan(400);
		// To the millimetre: in Guardian its feet settle onto the street only once somebody steps it.
		for (const axis of ['x', 'y', 'z'] as const)
			expect(waited.craft.position[axis]).toBeCloseTo(played.craft.position[axis], 3);
		expect(waited.craft.orientation).toEqual(played.craft.orientation);
		expect(waited.mode!.form).toBe(played.mode!.form);
		expect(waited.wheels).toEqual(played.wheels);
		expect(waited.hangar).toEqual(played.hangar);
		// Their own body has not moved a bit.
		expect(waited.foot!.position).toEqual(landed(r).foot!.position);
	});
});
