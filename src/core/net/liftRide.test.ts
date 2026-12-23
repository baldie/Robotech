/**
 * The buildings' lifts ride in the step (#2430; multiplayer spec section 10,
 * phase 4a item 8), on a real city's rules, from input records alone: the use
 * press with the look on a button starts the ride, the car carries the pilot,
 * and nothing a record says about where the pilot is counts.
 */
import { describe, expect, it } from 'vitest';
import { buttonCentre, buttonPanel } from '../city/liftButtons';
import { hasLift, liftFor, LIFTS, rideSeconds, type Lift } from '../city/lifts';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import * as onFoot from '../onfoot';
import type { FootIntent, Pilot } from '../onfoot';
import type { FootWorld } from '../onfoot/world';
import { createWorld, joinWorld, seatOf, stepWorld, type World } from '../players/world';
import type { Run, RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { createLatches, handsOnly, latch, replayInput } from './input';
import type { InputRecord } from './messages';
import { record } from './mp/script.checks';
import { cityRulesData, type GuardianCode } from './rules';
import { startRun } from './start';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
const city = (search = '') =>
	buildCityRules(
		cityRulesData(`?cityseed=5${search}`, { seed: 5, lowPower: false, arrival: false }),
		code
	);
const rules = city();
const { layout, interior } = rules.foot!.world as FootWorld;

/** The first building whose lift goes to the roof. */
const lift: Lift = (() => {
	for (let id = 0; id < layout.buildings.length; id++) {
		if (!hasLift(layout.buildings[id]!)) continue;
		const l = liftFor(layout, interior(id));
		if (l?.stops.at(-1)?.label === 'R') return l;
	}
	throw new Error('no lift to a roof in this city');
})();
const ROOF = lift.stops.length - 1;
const ground = lift.stops[0]!;
const roof = lift.stops[ROOF]!;

/** `pilot` turned until their eyes rest on button `want` of stop `at`'s panel. */
function lookAt(pilot: Pilot, at: number, want: number): Pilot {
	const [bx, by, bz] = buttonCentre(buttonPanel(lift, at), want);
	for (let k = 0; k < 8; k++) {
		const { head } = onFoot.lookFrom(pilot, onFoot.PILOT);
		const yaw = Math.atan2(bx - head.x, bz - head.z);
		const pitch = Math.atan2(by - head.y, Math.hypot(bx - head.x, bz - head.z));
		pilot = { ...pilot, yaw, pitch };
	}
	return pilot;
}

/** On foot in the car at the street, looking at button `want`. */
function inCar(want: number, r: RunRules = rules): Run {
	const at = { x: ground.stand[0], y: ground.y, z: ground.stand[1] };
	const run = startRun(r, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'pilot', at, yaw: ground.facing }]
	});
	const foot = lookAt(run.foot!, 0, want);
	return { ...run, foot, footBefore: foot };
}

const walk = (over: Partial<FootIntent> = {}) => ({ foot: { ...onFoot.STAND_STILL, ...over } });
const USE = walk({ use: true, radar: true });

/** A world stepped from what each player's records say, as they cross a socket. */
function session(world: World, r: RunRules = rules) {
	const latches = createLatches();
	let tick = 0;
	return {
		at: (id: string) => seatOf(world, id),
		step(hands: Record<string, Parameters<typeof record>[1]>) {
			const inputs = Object.fromEntries(
				Object.entries(hands).map(([id, over]) => {
					const sent = JSON.parse(JSON.stringify(record(tick, over))) as InputRecord;
					latch(latches.of(id), sent);
					return [id, replayInput(latches.of(id), handsOnly(sent))];
				})
			);
			world = stepWorld(world, inputs, r).world;
			tick++;
		}
	};
}

describe("the lift's ride is the step's (#2430)", () => {
	it('the use press on a button rides there, the pilot stood in the car all the way', () => {
		const s = session(createWorld(inCar(ROOF), 'ada'));
		s.step({ ada: USE });
		const heights = [s.at('ada').foot!.position.y];
		// Walking, jumping and pressing on: going nowhere but up.
		const pushing = walk({ forward: 1, jump: true, use: true });
		const metres = roof.y - ground.y;
		const ticks = Math.ceil(((LIFTS.shut + rideSeconds(metres)) * 1000) / STEP_MS) + 1;
		for (let i = 0; i < ticks; i++) {
			const { x, z } = s.at('ada').foot!.position;
			s.step({ ada: i < ticks - 2 ? pushing : {} });
			const now = s.at('ada').foot!;
			expect([now.position.x, now.position.z]).toEqual([x, z]);
			heights.push(now.position.y);
		}
		// The doors shut first, then up, never back.
		expect(heights[Math.floor((LIFTS.shut * 1000) / STEP_MS) - 2]).toBe(ground.y);
		for (let i = 1; i < heights.length; i++)
			expect(heights[i]!).toBeGreaterThanOrEqual(heights[i - 1]!);
		expect(s.at('ada').foot!.position.y).toBeCloseTo(roof.y, 6);
		expect(s.at('ada').foot!.grounded).toBe(true);
		// Let go of: out of the doors onto the roof.
		const { x, z } = s.at('ada').foot!.position;
		for (let i = 0; i < 40; i++) s.step({ ada: walk({ forward: 1 }) });
		const out = s.at('ada').foot!.position;
		expect(Math.hypot(out.x - x, out.z - z)).toBeGreaterThan(0.2);
	});

	it("is started by nothing but a press on another floor's button, in a car, with lifts on", () => {
		const rises = (run: Run, first: typeof USE, r = rules) => {
			const s = session(createWorld(run, 'ada'), r);
			s.step({ ada: first });
			for (let i = 0; i < 90; i++) s.step({ ada: {} });
			return s.at('ada').foot!.position.y > ground.y + 1;
		};
		expect(rises(inCar(ROOF), USE)).toBe(true);
		expect(rises(inCar(ROOF), walk())).toBe(false);
		expect(rises(inCar(0), USE)).toBe(false);
		const away = inCar(ROOF);
		const turned = { ...away.foot!, yaw: away.foot!.yaw + Math.PI };
		expect(rises({ ...away, foot: turned, footBefore: turned }, USE)).toBe(false);
		const off = city('&elevators=off');
		expect(rises(inCar(ROOF, off), USE, off)).toBe(false);
	});

	it("takes the press from the suit's radar button", () => {
		const s = session(createWorld(inCar(ROOF), 'ada'));
		for (let i = 0; i < 5; i++) s.step({ ada: USE });
		expect(s.at('ada').foot!.radar?.on ?? false).toBe(false);
		expect(s.at('ada').foot!.radar?.presses ?? 0).toBe(0);
	});

	it('a record with `warp`, `ride` or `taken` set moves no pilot', () => {
		const at = roof.stand;
		for (const forged of [
			{ warp: { x: at[0], y: roof.y, z: at[1], facing: 0 } },
			{ ride: roof.y },
			{ taken: true, ride: roof.y + 3, warp: { x: 0, y: 200, z: 0, facing: 1 } }
		]) {
			const honest = session(createWorld(inCar(ROOF), 'ada'));
			const cheat = session(createWorld(inCar(ROOF), 'ada'));
			for (let i = 0; i < 10; i++) {
				honest.step({ ada: walk() });
				cheat.step({ ada: walk(forged as Partial<FootIntent>) });
			}
			expect(cheat.at('ada').foot).toEqual(honest.at('ada').foot);
		}
	});

	it('is each player’s own: one rides, the other in the same car stays', () => {
		const both = joinWorld(createWorld(inCar(ROOF), 'ada'), 'ben', inCar(ROOF));
		const s = session(both);
		s.step({ ada: USE, ben: walk() });
		for (let i = 0; i < 120; i++) s.step({ ada: {}, ben: walk() });
		expect(s.at('ada').foot!.position.y).toBeGreaterThan(ground.y + 3);
		expect(s.at('ben').foot!.position.y).toBeCloseTo(ground.y, 6);
	});
});
