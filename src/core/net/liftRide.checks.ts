// What liftRide.test.ts and liftRide.sweep.test.ts share (#2713).
import { buttonCentre, buttonPanel } from '../city/liftButtons';
import { hasLift, liftFor, type Lift } from '../city/lifts';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import * as onFoot from '../onfoot';
import type { FootIntent, Pilot } from '../onfoot';
import type { FootWorld } from '../onfoot/world';
import { seatOf, stepWorld, type World } from '../players/world';
import type { Run, RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { createLatches, handsOnly, latch, replayInput } from './input';
import type { InputRecord } from './messages';
import { record } from './mp/script.checks';
import { cityRulesData, type GuardianCode } from './rules';
import { startRun } from './start';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
export const city = (search = '') =>
	buildCityRules(
		cityRulesData(`?cityseed=5${search}`, { seed: 5, lowPower: false, arrival: false }),
		code
	);
export const rules = city();
export const { layout, interior } = rules.foot!.world as FootWorld;

/** The first building whose lift goes to the roof. */
export const lift: Lift = (() => {
	for (let id = 0; id < layout.buildings.length; id++) {
		if (!hasLift(layout.buildings[id]!)) continue;
		const l = liftFor(layout, interior(id));
		if (l?.stops.at(-1)?.label === 'R') return l;
	}
	throw new Error('no lift to a roof in this city');
})();
export const ROOF = lift.stops.length - 1;
export const ground = lift.stops[0]!;
export const roof = lift.stops[ROOF]!;

/** `pilot` turned until their eyes rest on button `want` of stop `at`'s panel. */
export function lookAt(pilot: Pilot, at: number, want: number): Pilot {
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
export function inCar(want: number, r: RunRules = rules): Run {
	const at = { x: ground.stand[0], y: ground.y, z: ground.stand[1] };
	const run = startRun(r, {
		from: 'chase',
		speed: 150,
		stages: [{ kind: 'pilot', at, yaw: ground.facing }]
	});
	const foot = lookAt(run.foot!, 0, want);
	return { ...run, foot, footBefore: foot };
}

export const walk = (over: Partial<FootIntent> = {}) => ({
	foot: { ...onFoot.STAND_STILL, ...over }
});
export const USE = walk({ use: true, radar: true });

/** A world stepped from what each player's records say, as they cross a socket. */
export function session(world: World, r: RunRules = rules) {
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
