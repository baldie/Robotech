// heldThrow.test.ts in a real city (#2870), too slow for the edit loop: the hold is one a player can reach.
import { expect, it } from 'vitest';
import { beaconPose } from '../../beacon/pose';
import { stepGuardian } from '../../guardian/guardian';
import { gunAim } from '../../guardian/view';
import { WINDOW_CUT } from '../../guardian/windowCut';
import { STEP_MS } from '../../loop';
import * as foot from '../../onfoot';
import { headingOf } from '../../onfoot/shape';
import { stepRun, type Run, type RunInput } from '../../run';
import { startRun } from '../start';
import { expectCarAsRoom, watchCar } from './heldThrow.checks';
import { hostedRules } from './hostedWorld';
import { HANDS, record } from './script.checks';
import { createSharedRoom } from './sharedRoom.checks';

const rules = hostedRules(5, { core: { stepGuardian }, view: { gunAim }, foot });

/** A Battloid stood on the street at `x`, `z`, facing `heading`. */
function battloid(x: number, z: number, heading: number): Run {
	const parked = beaconPose(
		startRun(rules, { from: 'deck', speed: 0, stages: [] }),
		rules,
		'carry'
	)!;
	const craft = {
		...parked.craft,
		position: { ...parked.craft.position, x, z },
		orientation: { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }
	};
	const up = (press: boolean): RunInput => ({
		launch: () => false,
		intent: () => HANDS,
		battloid: () => press
	});
	let run: Run = {
		...parked,
		craft,
		craftBefore: craft,
		foot: null,
		footBefore: null,
		beacon: { ...parked.beacon!, phase: 'shelf' },
		mode: { ...parked.mode!, park: 0, canopy: 0 }
	};
	for (let i = 0; i < 200; i++) run = stepRun(run, up(i === 0), rules).run;
	expect(run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	return run;
}

it('alone in a hosted city: lift a car, turn to a window doll, pitch it and punch in (#2870)', () => {
	// A window doll with a car across the pavement from it.
	const { window: w } = rules.reach!.windows!(() => true).find((d) => d.id === '368.w')!;
	const [ox, oz] = w.out;
	const facing = Math.atan2(-ox, -oz);
	const start = battloid(w.x + ox * 7.3 - oz * 3, w.z + oz * 7.3 + ox * 3, facing + Math.PI);
	let pulled = false;
	const h = createSharedRoom({
		players: 1,
		rules,
		world: { start: () => start },
		pipe: { delay: 100 },
		alive: false,
		script: (_, t) => {
			const run = h.pages[0]!.run;
			if (!run?.mode) return record(t);
			const off = Math.atan2(
				Math.sin(facing - headingOf(run.craft)),
				Math.cos(facing - headingOf(run.craft))
			);
			// Turned with the car overhead, till the window is in front.
			const yaw = run.mode.carry && Math.abs(off) > 0.3 ? Math.sign(off) : 0;
			const fire = !pulled && !!run.mode.carry && t > 60 && yaw === 0;
			pulled ||= fire;
			const reach = !!run.mode.threw && !run.windowCut && t % 6 === 0;
			return record(t, {
				presses: t === 1 || reach ? ['exit'] : [],
				fire,
				intent: { ...HANDS, yaw }
			});
		}
	});
	const car = () => h.pages[0]!.run?.mode?.carry?.car;
	h.run(30);
	const id = car()!;
	expect(id).toBeDefined();
	const seen = watchCar(h, id, 380);
	// The city's own hold: the whole cut, with the car in the air.
	expect(seen.held).toBeGreaterThan(WINDOW_CUT.ms / STEP_MS - 3);
	expectCarAsRoom(seen);
}, 60_000);
