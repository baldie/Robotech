import { describe, expect, it } from 'vitest';
import { arrivalCamera } from '../arrival/arrival';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { BIKE_CAMERA, DRIVE_CAMERA, driveCamera } from '../drive/camera';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning, type FlightState } from '../flight/model';
import { streetView } from '../guardian/view';
import { defaultIntroTuning, introCamera } from '../intro/launch';
import { STEP_MS } from '../loop';
import { dot, length, sub, type Vec3 } from '../math';
import { defaultAutopilotTuning, engageAutopilot } from '../mission/autopilot';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import { buildCityRules } from '../net/cityRules';
import { code, data, sim } from '../net/cityRules.checks';
import { footCamera } from '../onfoot/camera';
import { createPilot, PILOT } from '../onfoot/pilot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { chaseCamera, type ChaseView } from './chase';
import { heldView, holdEye, startHold, type Hold } from './hold';
import {
	CAMERA_ZOOM,
	defaultCameraZoom,
	drawnCameraZoom,
	easeCameraZoom,
	isDefaultCameraZoom,
	stepCameraZoom,
	type CameraZoom,
	type EasedCameraZoom
} from './zoom';
import { liveCameraZoomOf, zoomLive } from './zoomLive';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const spaceRules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning },
	intro: { ...defaultIntroTuning },
	autopilot: { ...defaultAutopilotTuning },
	arrives: true
};

const HANDS_OFF: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};

const dist = (a: Vec3, b: Vec3) => length(sub(a, b));

/** Launch from the title the normal way (`from: 'title'`) until free flight begins. */
function launchFromTitle(): {
	run: Run;
	zoomByPhase: Map<string, Set<boolean>>;
} {
	let run = createRun(spaceRules, 'title');
	const zoomByPhase = new Map<string, Set<boolean>>();
	const record = (r: Run) => {
		const phase = r.intro!.phase;
		zoomByPhase.set(phase, (zoomByPhase.get(phase) ?? new Set()).add(zoomLive(r)));
	};
	record(run);
	// Press launch on the title screen, then step through deck and catapult launch into flight.
	run = stepRun(run, { ...HANDS_OFF, launch: () => true }, spaceRules).run;
	for (let i = 0; i < 60 * 20; i++) {
		record(run);
		if (run.intro?.phase === 'flight' && run.intro.phaseMs >= 1000) break;
		run = stepRun(run, HANDS_OFF, spaceRules).run;
	}
	return { run, zoomByPhase };
}

describe('space wheel zoom after a normal launch (#4584)', () => {
	it('enables wheel zoom once the real title launch reaches flight', () => {
		const { run, zoomByPhase } = launchFromTitle();
		expect(run.intro).not.toBeNull();
		expect(run.intro?.phase).toBe('flight');
		expect(Object.fromEntries([...zoomByPhase].map(([p, s]) => [p, [...s]]))).toEqual({
			title: [false],
			deck: [false],
			launch: [false],
			flight: [true]
		});

		// Scroll in to the cockpit and back out in space after a real launch.
		let wheel = defaultCameraZoom();
		for (let i = 0; i < 6; i++) wheel = stepCameraZoom(wheel, 1);
		expect(liveCameraZoomOf(run, wheel)).toMatchObject({
			scale: CAMERA_ZOOM.min,
			firstPerson: true
		});
		wheel = stepCameraZoom(wheel, -1);
		expect(liveCameraZoomOf(run, wheel)).toMatchObject({
			scale: CAMERA_ZOOM.min,
			firstPerson: false
		});
	});

	it('glides each wheel click and the cockpit transition over ~1/6 s without single-frame jumps', () => {
		const { run } = launchFromTitle();
		const pose = run.craft;
		const dt = 1000 / 60;

		// Single notch closer (1.0 -> 0.9, ~3.3 m total): never jumps all of it in one frame.
		let drawn: EasedCameraZoom = drawnCameraZoom(defaultCameraZoom());
		let view = chaseCamera(pose, null, dt, 0.12, drawn);
		const startEye = view.eye;
		const oneClick = stepCameraZoom(defaultCameraZoom(), 1);
		const endEye = chaseCamera(pose, null, dt, 0.12, oneClick).eye;
		const totalClick = dist(startEye, endEye);
		expect(totalClick).toBeGreaterThan(3);

		drawn = easeCameraZoom(drawn, oneClick, dt);
		const afterOneFrame = chaseCamera(pose, view, dt, 0.12, drawn);
		const firstStep = dist(startEye, afterOneFrame.eye);
		expect(firstStep).toBeGreaterThan(0.1);
		expect(firstStep).toBeLessThan(totalClick * 0.4);

		// After ~1/6 s (10 frames), most of the glide has settled.
		view = afterOneFrame;
		for (let i = 0; i < 9; i++) {
			drawn = easeCameraZoom(drawn, oneClick, dt);
			view = chaseCamera(pose, view, dt, 0.12, drawn);
		}
		expect(dist(view.eye, endEye)).toBeLessThan(totalClick * 0.15);

		// Last notch into the cockpit (0.5 -> firstPerson, ~18.7 m total) and back out.
		const nearThird: CameraZoom = { scale: CAMERA_ZOOM.min, firstPerson: false };
		const cockpit: CameraZoom = { scale: CAMERA_ZOOM.min, firstPerson: true };
		drawn = drawnCameraZoom(nearThird);
		view = chaseCamera(pose, null, dt, 0.12, drawn);
		const nearEye = view.eye;
		const cockpitEye = chaseCamera(pose, null, dt, 0.12, cockpit).eye;
		const totalCockpit = dist(nearEye, cockpitEye);
		expect(totalCockpit).toBeGreaterThan(18);

		let maxStepIn = 0;
		for (let i = 0; i < 30; i++) {
			const prev = view;
			drawn = easeCameraZoom(drawn, cockpit, dt);
			view = chaseCamera(pose, prev, dt, 0.12, drawn);
			maxStepIn = Math.max(maxStepIn, dist(prev.eye, view.eye));
		}
		expect(maxStepIn).toBeLessThan(totalCockpit * 0.4);
		expect(dist(view.eye, cockpitEye)).toBeLessThan(0.05);

		// And back out from cockpit to closest third-person.
		let maxStepOut = 0;
		for (let i = 0; i < 30; i++) {
			const prev = view;
			drawn = easeCameraZoom(drawn, nearThird, dt);
			view = chaseCamera(pose, prev, dt, 0.12, drawn);
			maxStepOut = Math.max(maxStepOut, dist(prev.eye, view.eye));
		}
		expect(maxStepOut).toBeLessThan(totalCockpit * 0.4);
		expect(dist(view.eye, nearEye)).toBeLessThan(0.05);
	});

	it('glides smoothly when the autopilot takes over in space, from third-person and cockpit zoom', () => {
		const { run: launched } = launchFromTitle();
		const breach = launched.mission.ship.breach;
		const dt = STEP_MS;

		for (const chosen of [
			{ scale: CAMERA_ZOOM.max, firstPerson: false },
			{ scale: CAMERA_ZOOM.min, firstPerson: false },
			{ scale: CAMERA_ZOOM.min, firstPerson: true }
		] as const) {
			// Place the launched craft just inside the autopilot cone flying straight toward the breach.
			const into: Vec3 = { x: -breach.normal.x, y: -breach.normal.y, z: -breach.normal.z };
			const startPos: Vec3 = {
				x: breach.center.x + breach.normal.x * 500,
				y: breach.center.y + breach.normal.y * 500,
				z: breach.center.z + breach.normal.z * 500
			};
			let run: Run = {
				...launched,
				doors: true,
				autopilot: null,
				craft: {
					position: startPos,
					orientation: lookRotation(into),
					speed: 120
				}
			};
			// Steady frame before autopilot takes over: player's chosen zoom is live.
			const before = liveCameraZoomOf(run, chosen);
			expect(before).toEqual(chosen);
			let drawn: EasedCameraZoom = drawnCameraZoom(before);
			let camera: ChaseView = chaseCamera(run.craft, null, dt, 0.12, drawn);
			let holdAt: Hold | null = null;
			const baselineStep = (run.craft.speed * dt) / 1000;
			const auto = engageAutopilot(run.craft, breach, defaultAutopilotTuning);

			// Now autopilot engages and holds for 60 frames (~1 s).
			let maxEyeStep = 0;
			for (let i = 0; i < 60; i++) {
				const prevEye = camera.eye;
				const nextPos: Vec3 = {
					x: run.craft.position.x + into.x * baselineStep,
					y: run.craft.position.y + into.y * baselineStep,
					z: run.craft.position.z + into.z * baselineStep
				};
				run = {
					...run,
					clock: run.clock + dt,
					autopilot: auto,
					craft: { ...run.craft, position: nextPos }
				};
				const live = liveCameraZoomOf(run, chosen);
				expect(live).toBeUndefined();
				drawn = easeCameraZoom(drawn, live, dt);
				const baseChase = chaseCamera(run.craft, camera, dt, 0.12);
				const zoomed = chaseCamera(run.craft, camera, dt, 0.12, drawn);
				holdAt ??= startHold(baseChase, run.craft, breach, run.clock);
				const offset = isDefaultCameraZoom(drawn) ? undefined : sub(zoomed.eye, baseChase.eye);
				camera = heldView(zoomed, breach, holdAt, run.clock, offset);
				maxEyeStep = Math.max(maxEyeStep, dist(prevEye, camera.eye));
				// Aim never flips behind the camera while easing out of the cockpit.
				const look = sub(camera.target, camera.eye);
				expect(dot(look, into)).toBeGreaterThan(0);
			}
			// Never a 16.5 m (or 35 m) single-frame jump; settles onto the standard hold trajectory.
			expect(maxEyeStep).toBeLessThan(10);
			expect(dist(camera.eye, holdEye(holdAt!, run.clock))).toBeLessThan(0.05);
		}
	});

	it('glides smoothly when the city arrival hands control back with a saved space zoom', () => {
		const cityRules = buildCityRules(data(), code, { sim: sim() });
		const dt = STEP_MS;

		for (const savedZoom of [
			{ scale: CAMERA_ZOOM.max, firstPerson: false },
			{ scale: CAMERA_ZOOM.min, firstPerson: false },
			{ scale: CAMERA_ZOOM.min, firstPerson: true }
		] as const) {
			let run = createRun(cityRules, 'arrival', 150);
			let camera: ChaseView | null = null;
			let drawn: EasedCameraZoom = drawnCameraZoom(liveCameraZoomOf(run, savedZoom));
			let handedOff = false;
			let firstHandoverStep = 0;
			let maxPostDescentStep = 0;

			for (let i = 0; i < 60 * 6; i++) {
				const prevPhase = run.arrival!.phase;
				const prevCamera = camera;
				const live = liveCameraZoomOf(run, savedZoom);
				drawn = camera === null ? drawnCameraZoom(live) : easeCameraZoom(drawn, live, dt);
				const next: ChaseView =
					(run.intro && introCamera(run.intro, spaceRules.intro!)) ||
					(run.arrival &&
						cityRules.arrival &&
						arrivalCamera(
							run.arrival,
							cityRules.arrival,
							run.craft,
							chaseCamera(run.craft, null, dt, 0.12)
						)) ||
					chaseCamera(run.craft, camera, dt, 0.12, drawn);

				if (prevCamera && prevPhase === 'handover') {
					// Subtract the craft's own travel to isolate the zoom's camera motion.
					const step = dist(
						sub(next.eye, run.craft.position),
						sub(prevCamera.eye, run.craftBefore.position)
					);
					if (!handedOff) {
						handedOff = true;
						firstHandoverStep = step;
					}
					maxPostDescentStep = Math.max(maxPostDescentStep, step);
				}
				camera = next;
				run = stepRun(run, HANDS_OFF, cityRules).run;
			}

			expect(handedOff).toBe(true);
			// The first handover frame glides a fraction of the 16.5 m / 35 m zoom distance, never all at once.
			expect(firstHandoverStep).toBeGreaterThan(0.5);
			expect(maxPostDescentStep).toBeLessThan(10);
			// By the end of the handover, the camera has settled onto the player's saved zoom.
			expect(drawn.scale).toBeCloseTo(savedZoom.scale, 2);
			expect(drawn.firstPerson).toBe(savedZoom.firstPerson);
		}
	});

	it('glides into first person in sibling modes too (Guardian, Battloid, on foot, car, Cyclone)', () => {
		const dt = 1000 / 60;
		const nearThird: CameraZoom = { scale: CAMERA_ZOOM.min, firstPerson: false };
		const fp: CameraZoom = { scale: CAMERA_ZOOM.min, firstPerson: true };
		const pose: FlightState = {
			position: { x: 0, y: 12, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			speed: 0
		};
		const pilot = createPilot({ x: 0, y: 0, z: 0 }, 0);
		const chase = chaseCamera(pose, null, dt, 0.12, nearThird);

		const checkGlide = (sample: (z: CameraZoom) => Vec3) => {
			const start = sample(nearThird);
			const end = sample(fp);
			const total = dist(start, end);
			expect(total).toBeGreaterThan(1);
			const mid = sample(easeCameraZoom(drawnCameraZoom(nearThird), fp, dt));
			const firstStep = dist(start, mid);
			expect(firstStep).toBeGreaterThan(0.05);
			expect(firstStep).toBeLessThan(total * 0.5);
		};

		// Guardian (stand = 0) and Battloid (stand = 1).
		checkGlide((z) => streetView(chase, pose, 1, 0, 0, z).eye);
		checkGlide((z) => streetView(chase, pose, 1, 1, 0, z).eye);
		// On foot.
		checkGlide((z) => footCamera(pilot, null, dt, PILOT, [], [], 0, z).eye);
		// Car and Cyclone.
		checkGlide((z) => driveCamera(pilot, null, dt, [], DRIVE_CAMERA, z).eye);
		checkGlide((z) => driveCamera(pilot, null, dt, [], BIKE_CAMERA, z).eye);
	});
});
