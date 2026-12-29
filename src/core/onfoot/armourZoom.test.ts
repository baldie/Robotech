import { describe, expect, it } from 'vitest';
import { CAMERA_ZOOM, defaultCameraZoom, stepCameraZoom, type CameraZoom } from '../camera/zoom';
import { ARMOUR } from '../drive/armour';
import { STEP_MS } from '../loop';
import { footCamera, SHOULDER, type FootView } from './camera';
import { createPilot, lookFrom, PILOT, type Pilot, type PilotTuning } from './pilot';

/**
 * The Cyclone's armour takes the same wheel zoom as the pilot on foot (#3395, #3396): the same
 * shoulder boom scaled by the same factor, and the same first person at full zoom, standing and
 * walking. Both ride `footCamera`, differing only in the tuning (the armour's legs).
 */
const SUITS: readonly (readonly [string, PilotTuning])[] = [
	['on foot', PILOT],
	['in armour', ARMOUR.legs]
];
const AT = { x: 0, y: 0, z: 0 };
const third = (scale: number): CameraZoom => ({ scale, firstPerson: false });
const first: CameraZoom = { scale: CAMERA_ZOOM.min, firstPerson: true };

/** The view once the pilot has stood, or walked a while. */
function settle(tuning: PilotTuning, zoom: CameraZoom | undefined, walking: boolean): FootView {
	let pilot: Pilot = { ...createPilot(AT, 0), pitch: 0 };
	let view: FootView | null = null;
	for (let i = 0; i < 90; i++) {
		if (walking) pilot = { ...pilot, position: { ...pilot.position, z: pilot.position.z + 0.08 } };
		view = footCamera(pilot, view, STEP_MS, tuning, [], [], 0, zoom);
	}
	return view!;
}
describe.each([
	['standing', false],
	['moving', true]
] as const)('armour zoom matches on foot, %s (#3395)', (_, walking) => {
	it.each([CAMERA_ZOOM.min, 0.8, CAMERA_ZOOM.default, CAMERA_ZOOM.max])(
		'scales the boom by %s the same way',
		(scale) => {
			for (const [, tuning] of SUITS) {
				// Closer and farther in order.
				const eyeAt = (s: number) => settle(tuning, third(s), walking).eye.z;
				const out = eyeAt(CAMERA_ZOOM.max);
				const home = eyeAt(CAMERA_ZOOM.default);
				const near = eyeAt(CAMERA_ZOOM.min);
				expect(out).toBeLessThan(home);
				expect(home).toBeLessThan(near);
			}
			const [foot, suit] = SUITS.map(([, t]) => {
				const home = settle(t, third(1), walking).eye.z;
				return (settle(t, third(scale), walking).eye.z - home) / SHOULDER.back;
			});
			expect(suit).toBeCloseTo(foot!, 6);
		}
	);

	it('shows the unzoomed view at the default scale, and none given', () => {
		for (const [, tuning] of SUITS) {
			expect(settle(tuning, third(1), walking)).toEqual(settle(tuning, undefined, walking));
			expect(settle(tuning, defaultCameraZoom(), walking)).toEqual(
				settle(tuning, undefined, walking)
			);
		}
	});

	it('goes to the head in first person, looking where the pilot looks', () => {
		for (const [, tuning] of SUITS) {
			const pilot = { ...createPilot({ x: 2, y: 0, z: 3 }, 0.6), pitch: 0.3 };
			const v = footCamera(pilot, null, STEP_MS, tuning, [], [], 0, first);
			const { head, dir } = lookFrom(pilot, tuning);
			expect(v.eye).toEqual(head);
			const look = { x: v.target.x - v.eye.x, y: v.target.y - v.eye.y, z: v.target.z - v.eye.z };
			const l = Math.hypot(look.x, look.y, look.z);
			expect(look.x / l).toBeCloseTo(dir.x, 9);
			expect(look.y / l).toBeCloseTo(dir.y, 9);
			expect(look.z / l).toBeCloseTo(dir.z, 9);
		}
	});

	it('scrolls in to first person and back out to the closest third person', () => {
		for (const [, tuning] of SUITS) {
			let zoom = defaultCameraZoom();
			for (let i = 0; i < 6; i++) zoom = stepCameraZoom(zoom, 1);
			expect(zoom.firstPerson).toBe(true);
			expect(settle(tuning, zoom, walking).reach).toBe(0);
			zoom = stepCameraZoom(zoom, -1);
			expect(zoom).toMatchObject({ firstPerson: false, scale: CAMERA_ZOOM.min });
			expect(settle(tuning, zoom, walking).reach).toBeGreaterThan(0);
		}
	});
});
