// The burning car's fuse leaves time to escape (#2050, David 2026-12-18: "i
// couldn't stop the car and get far enough away before it killed me"). A car
// emptied on the move is dead: no throttle, no brake, it coasts at `deadDrag`
// (drive/drive stepDrive). From the fastest any car rolls (the roof car,
// #1857, at full boost, #1393) on open street, it must coast down to
// `GET_OUT_SPEED`, let the pilot out, and still leave a couple of seconds to
// run before CAR_FUSE burns down.
import { describe, expect, it } from 'vitest';
import { box } from '../collision/proxy';
import type { FootSurroundings } from '../onfoot/exit';
import { PILOT } from '../onfoot/pilot';
import { STEP_MS } from '../loop';
import { ROOF_CAR_TOP } from '../city/roofCar';
import { CAR_FUSE } from './fuse';
import {
	boardCar,
	DRIVE,
	drivableCars,
	leaveCar,
	slowEnoughToLeave,
	STILL,
	stepDrive
} from './drive';

const street = box({ x: 0, y: -1, z: 0 }, { x: 2000, y: 1, z: 2000 });
const open: FootSurroundings = { near: () => [street] };
const [hatch] = drivableCars([
	{ item: 'rivercars/hatch', x: 0, y: 0, z: 0, yaw: 0, scale: 1, prop: 0 }
]);
/** The roof car: the small car's class, its top scaled (city/roofCar). */
const roofCar = { ...hatch!, topScale: ROOF_CAR_TOP };
/** Seconds to run clear once out: "a couple of seconds to spare". */
const SPARE_MS = 2000;

describe('the burning car leaves time to get out and clear (#2050)', () => {
	it('from the fastest car at full boost, it coasts to a walk, lets the pilot out, and 2 s remain', () => {
		const k = DRIVE.classes[roofCar.cls];
		const top = k.top * ROOF_CAR_TOP * DRIVE.boost.top;
		// Heading 0 faces +z: rolling flat out, just emptied (dead, the engine off).
		let d = { ...boardCar({ car: roofCar, runs: true }, []), vx: 0, vz: top, dead: true };
		let ms = 0;
		while (!slowEnoughToLeave(d)) {
			d = stepDrive(d, roofCar, STILL, open, STEP_MS).drive;
			ms += STEP_MS;
			expect(ms).toBeLessThan(CAR_FUSE.ms);
		}
		// Out on the step the car is slow enough: the press is one more step.
		ms += STEP_MS;
		const pilot = leaveCar(d, roofCar, open, PILOT);
		expect(pilot).not.toBeNull();
		expect(ms + SPARE_MS).toBeLessThanOrEqual(CAR_FUSE.ms);
		// Two seconds' sprint puts the pilot well clear of the wreck.
		expect((PILOT.sprint * SPARE_MS) / 1000).toBeGreaterThan(15);
	});
});
