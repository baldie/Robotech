import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORE_ITEMS } from '../../core/economy/economy';
import { HOLD_MS, pressFill, timedInput, type PressTimers } from '../../core/input/tapHold';
import { setUseKeyScheme, useKeyScheme } from '../../core/input/bindings';
import type { RunInput } from '../../core/run';
import { createFlightInput as createDevice, type FlightInputOptions } from './flightInput';
import { controlsHint } from '../../ui/hud/controls';

class FlightCanvas extends EventTarget {
	getBoundingClientRect() {
		return { left: 20, top: 30, width: 200, height: 100 };
	}
	focus() {
		page.activeElement = this;
	}
}

const canvas = new FlightCanvas();
const page = Object.assign(new EventTarget(), {
	activeElement: canvas as EventTarget,
	hidden: false,
	hasFocus: (): boolean => true
});
let pads: (ReturnType<typeof pad> | null)[];
let input: ReturnType<typeof createFlightInput>;

/**
 * The device with the run's timers over it, as a step reads them (#2430,
 * core/input/tapHold): the device says a button is down or let go, and what
 * was a tap or a hold is timed on `sampleStep`.
 */
function createFlightInput(on: HTMLCanvasElement, opts?: FlightInputOptions) {
	const device = createDevice(on, opts);
	let left: PressTimers | undefined;
	const old = () => useKeyScheme() === 'old';
	const tick = <T>(dtMs: number, read: (step: RunInput) => T): T => {
		const record: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
			transform: () => device.consumeTransform(),
			transformDown: () => device.transformDown,
			transformUp: () => device.consumeTransformUp(),
			exitDown: () => device.exitDown(),
			exitUp: () => device.consumeExitUp()
		};
		const timed = timedInput(left, record, dtMs, old());
		const out = read(timed.input);
		left = timed.left();
		return out;
	};
	const timed = {
		sampleStep(dtMs: number) {
			const intent = device.sampleStep(dtMs);
			tick(dtMs, () => {});
			return intent;
		},
		consumeTransform: () => tick(0, (s) => s.transform!()),
		consumeHold: () => tick(0, (s) => s.hold!()),
		exitHeld: () => tick(0, (s) => s.exitHeld!()),
		consumeExitTap: () => tick(0, (s) => s.exitTap!()),
		useHoldFill: () => tick(0, () => {}) ?? pressFill(left?.exit, old())
	};
	return Object.assign(Object.create(device) as typeof device, timed);
}

function pad(index: number, x = 0, y = 0) {
	return {
		index,
		mapping: 'standard',
		connected: true,
		axes: [x, y, 0, 0],
		buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
	};
}
function emit(target: EventTarget, type: string, fields = {}) {
	const event = Object.assign(new Event(type, { cancelable: true }), fields);
	target.dispatchEvent(event);
	return event;
}
beforeEach(() => {
	pads = [];
	page.activeElement = canvas;
	page.hidden = false;
	vi.stubGlobal('document', page);
	vi.stubGlobal('window', new EventTarget());
	vi.stubGlobal('navigator', { getGamepads: () => pads });
	input = createFlightInput(canvas as unknown as HTMLCanvasElement);
});
afterEach(() => {
	input.dispose();
	vi.unstubAllGlobals();
});

it('never turns with the cursor: the keys turn (David, 2026-12-09; A/D in Fighter, #908)', () => {
	emit(canvas, 'mousemove', { clientX: 170, clientY: 55 });
	expect(input.reticle).toEqual({ x: 0, y: 0 });
	for (let i = 0; i < 4; i++) {
		input.pollFrame();
		expect(input.sampleStep(16)).toMatchObject({ yaw: 0, pitch: 0 });
	}
	emit(canvas, 'mousemove', { clientX: 10, clientY: 80 });
	expect(input.sampleStep(16).yaw).toBe(0);
	emit(canvas, 'keydown', { code: 'KeyD' });
	expect(input.sampleStep(16).yaw).toBe(1);
});

it('W noses down, S noses up (#128); the arrows are the throttle (#920)', () => {
	emit(canvas, 'keydown', { code: 'KeyW' });
	expect(input.sampleStep(400)).toMatchObject({ pitch: -1, throttle: 0.5 });
	emit(canvas, 'keyup', { code: 'KeyW' });
	emit(canvas, 'keydown', { code: 'KeyS' });
	expect(input.sampleStep(16).pitch).toBe(1);
	emit(canvas, 'keyup', { code: 'KeyS' });
	emit(canvas, 'keydown', { code: 'ArrowUp' });
	expect(input.sampleStep(16).pitch).toBe(0);
	emit(canvas, 'keydown', { code: 'KeyS' });
	expect(input.sampleStep(16).pitch).toBe(1);
});

it('?pitch=invert flips W/S', () => {
	input.dispose();
	input = createFlightInput(canvas as unknown as HTMLCanvasElement, { invertPitch: true });
	emit(canvas, 'keydown', { code: 'KeyW' });
	expect(input.sampleStep(16).pitch).toBe(1);
	emit(canvas, 'keyup', { code: 'KeyW' });
	emit(canvas, 'keydown', { code: 'KeyS' });
	expect(input.sampleStep(16).pitch).toBe(-1);
});

it('adjusts third-person camera distance and switches to first person on the wheel (#3396)', () => {
	const wheel = (deltaY: number, fields = {}) =>
		emit(canvas, 'wheel', { deltaX: 0, deltaY, deltaMode: 0, ...fields });
	expect(input.cameraZoom).toEqual({ scale: 1, firstPerson: false });
	const click = wheel(-100);
	expect(click.defaultPrevented).toBe(true);
	expect(input.cameraZoom).toEqual({ scale: 0.9, firstPerson: false });
	// The wheel takes the active device back from a pad, and leaves Fighter throttle untouched.
	expect(input.device).toBe('mouse');
	expect(input.throttle).toBe(0.5);
	// Four more notches reach closest third person (0.5).
	for (let i = 0; i < 4; i++) wheel(-100);
	expect(input.cameraZoom).toEqual({ scale: 0.5, firstPerson: false });
	// One more notch switches to first person.
	wheel(-100);
	expect(input.cameraZoom).toEqual({ scale: 0.5, firstPerson: true });
	// Scrolling further in stays in first person.
	wheel(-300);
	expect(input.cameraZoom).toEqual({ scale: 0.5, firstPerson: true });
	// One notch back out returns to the closest third-person distance.
	wheel(100);
	expect(input.cameraZoom).toEqual({ scale: 0.5, firstPerson: false });
	// Continuing outward clamps at max (1.5).
	for (let i = 0; i < 15; i++) wheel(100);
	expect(input.cameraZoom).toEqual({ scale: 1.5, firstPerson: false });
	// Ctrl + wheel stays the browser's page zoom, and moves nothing here.
	expect(wheel(-100, { ctrlKey: true }).defaultPrevented).toBe(false);
	expect(input.cameraZoom).toEqual({ scale: 1.5, firstPerson: false });
	// Focus on a HUD button (Mute) does not deaden the wheel over the game.
	page.activeElement = new EventTarget();
	wheel(-100);
	expect(input.cameraZoom).toEqual({ scale: 1.4, firstPerson: false });
	// A hidden tab takes nothing.
	page.hidden = true;
	wheel(-100);
	expect(input.cameraZoom).toEqual({ scale: 1.4, firstPerson: false });
	page.hidden = false;
	// While a menu or overlay is open (canZoom false), wheel does not prevent default or move the camera.
	let menuOpen = true;
	input.setCanZoom(() => !menuOpen);
	const overMenu = wheel(-100);
	expect(overMenu.defaultPrevented).toBe(false);
	expect(input.cameraZoom).toEqual({ scale: 1.4, firstPerson: false });
	menuOpen = false;
	wheel(-100);
	expect(input.cameraZoom).toEqual({ scale: 1.3, firstPerson: false });
});

it('?wheel=invert flips the wheel for natural scrolling', () => {
	input.dispose();
	input = createFlightInput(canvas as unknown as HTMLCanvasElement, { invertWheel: true });
	emit(canvas, 'wheel', { deltaX: 0, deltaY: 100, deltaMode: 0 });
	expect(input.cameraZoom).toEqual({ scale: 0.9, firstPerson: false });
});

it('↑ and ↓ move the throttle while held, for players without a wheel (#920)', () => {
	emit(canvas, 'keydown', { code: 'ArrowUp' });
	expect(input.sampleStep(400).throttle).toBeCloseTo(0.7);
	emit(canvas, 'keyup', { code: 'ArrowUp' });
	emit(canvas, 'keydown', { code: 'ArrowDown' });
	expect(input.sampleStep(2000).throttle).toBe(0);
	emit(canvas, 'keyup', { code: 'ArrowDown' });
	// R and F no longer: F is the Use key, R only flies again after a run.
	for (const code of ['KeyR', 'KeyF']) {
		emit(canvas, 'keydown', { code });
		expect(input.sampleStep(400).throttle).toBe(0);
		emit(canvas, 'keyup', { code });
	}
	// Ctrl+↑ is the page's: modified keys are not flight keys.
	const modified = emit(canvas, 'keydown', { code: 'ArrowUp', ctrlKey: true });
	expect(modified.defaultPrevented).toBe(false);
});

it('accumulates throttle only on steps, and clears held flight keys when focus leaves', () => {
	// → rolls the fighter (#908); W pitches, the arrows throttling since #920.
	for (const code of ['ArrowRight', 'ShiftLeft', 'KeyW']) emit(canvas, 'keydown', { code });
	input.pollFrame();
	input.pollFrame();
	expect(input.throttle).toBe(0.5);
	expect(input.sampleStep(400)).toMatchObject({ throttle: 0.5, pitch: -1, roll: 1, boost: true });
	emit(canvas, 'keydown', { code: 'ArrowUp' });
	expect(input.sampleStep(200).throttle).toBeCloseTo(0.6);
	emit(canvas, 'blur');
	page.activeElement = new EventTarget();
	expect(input.sampleStep(400)).toEqual({
		throttle: 0.6,
		pitch: 0,
		yaw: 0,
		roll: 0,
		boost: false,
		ground: { turn: 0, strafe: 0 }
	});
	emit(canvas, 'mousemove', { clientX: 220, clientY: 80 });
	expect(input.sampleStep(16).yaw).toBe(0);
	input.reset();
	expect(input.throttle).toBe(0.5);
});

it('uses deliberate changes to select the controller and falls back on disconnect', () => {
	const first = pad(0, 0.15),
		second = pad(1);
	pads = [first, second];
	input.pollFrame();
	expect(input.device).toBe('mouse');
	expect(input.sampleStep(16).yaw).toBe(0);
	first.axes[0] = 0.575;
	input.pollFrame();
	expect(input.sampleStep(16).yaw).toBeCloseTo(0.5);
	second.axes[1] = -1;
	second.buttons[0] = { pressed: true, value: 1 };
	second.buttons[5] = { pressed: true, value: 1 };
	second.buttons[7] = { pressed: true, value: 0.5 };
	input.pollFrame();
	input.pollFrame();
	expect(input.device).toBe('gamepad');
	expect(input.sampleStep(400)).toMatchObject({
		// Stick forward noses down, flight-stick style (#128).
		pitch: -1,
		yaw: 0,
		boost: true,
		roll: 1,
		throttle: 0.6
	});
	pads[1] = null;
	input.pollFrame();
	expect(input.sampleStep(16)).toMatchObject({ pitch: 0, boost: false, roll: 0 });
	expect(input.sampleStep(16).yaw).toBeCloseTo(0.5);
	pads = [];
	input.pollFrame();
	expect(input.device).toBe('mouse');
});

it('allows mouse takeover despite a held pad, then suppresses held boost across tab suspension', () => {
	const controller = pad(0, 1);
	pads = [controller];
	input.pollFrame();
	emit(canvas, 'mousemove', { clientX: 70, clientY: 80 });
	input.pollFrame();
	// The mouse took over, and the cursor does not turn: the pad's held stick is ignored.
	expect(input.device).toBe('mouse');
	expect(input.sampleStep(16).yaw).toBe(0);
	controller.buttons[0] = { pressed: true, value: 1 };
	input.pollFrame();
	expect(input.sampleStep(16).boost).toBe(true);
	page.hidden = true;
	emit(page, 'visibilitychange');
	page.hidden = false;
	input.pollFrame();
	expect(input.sampleStep(16).boost).toBe(false);
	controller.axes[0] = 0;
	controller.buttons[0] = { pressed: false, value: 0 };
	input.pollFrame();
	controller.buttons[0] = { pressed: true, value: 1 };
	input.pollFrame();
	expect(input.sampleStep(16).boost).toBe(true);
});

// Touch (#76). The canvas is 200x100, so a full drag is 0.15 x 100 = 15 px.
function touch(type: string, id: number, x: number, y: number) {
	return emit(canvas, type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y });
}
function orient(beta: number | null, gamma: number | null) {
	emit(window as unknown as EventTarget, 'deviceorientation', { beta, gamma });
}
function withScheme(scheme: 'tilt' | 'drag') {
	input.dispose();
	input = createFlightInput(canvas as unknown as HTMLCanvasElement, { scheme });
}

it('drag: the right half aims from where the finger landed, with no mouse reticle jump', () => {
	withScheme('drag');
	const down = touch('pointerdown', 1, 150, 60);
	expect(down.defaultPrevented).toBe(true);
	expect(input.device).toBe('touch');
	expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
	touch('pointermove', 1, 165, 45);
	expect(input.sampleStep(16)).toMatchObject({ pitch: 1, yaw: 1 });
	// The reticle shows the stick, so a touch player sees where they steer.
	expect(input.reticle).toEqual({ x: 1, y: -1 });
	// A compatibility mousemove from the same tap must not grab the mouse.
	emit(canvas, 'mousemove', { clientX: 20, clientY: 30 });
	expect(input.device).toBe('touch');
	touch('pointerup', 1, 165, 45);
	expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
});

it('drag: the left half moves the throttle, and the keyboard still flies afterwards', () => {
	withScheme('drag');
	touch('pointerdown', 1, 150, 60);
	touch('pointerdown', 2, 50, 60);
	touch('pointermove', 2, 50, 45);
	expect(input.sampleStep(400).throttle).toBeCloseTo(0.7);
	touch('pointermove', 2, 50, 20);
	expect(input.sampleStep(16).boost).toBe(true);
	touch('pointercancel', 2, 50, 20);
	touch('pointerup', 1, 150, 60);
	// A desktop with a touchscreen: the keys still fly after a touch.
	emit(canvas, 'keydown', { code: 'KeyD' });
	expect(input.device).toBe('mouse');
	expect(input.sampleStep(16).yaw).toBe(1);
});

it('drag: lifting the aiming thumb leaves the throttle held (#82 review)', () => {
	withScheme('drag');
	touch('pointerdown', 1, 150, 60);
	touch('pointerdown', 2, 50, 60);
	touch('pointermove', 2, 50, 20);
	touch('pointerup', 1, 150, 60);
	expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0, boost: true });
	// The next finger down on the right aims; the left still holds boost.
	touch('pointerdown', 3, 150, 60);
	touch('pointermove', 3, 165, 60);
	expect(input.sampleStep(16)).toMatchObject({ yaw: 1, boost: true });
});

it('ignores a mouse pointer on the touch path', () => {
	emit(canvas, 'pointerdown', { pointerType: 'mouse', pointerId: 1, clientX: 100, clientY: 60 });
	expect(input.device).toBe('mouse');
});

it('tilt: steers relative to the attitude at calibration, one finger boosts', () => {
	withScheme('tilt');
	orient(40, 0);
	input.calibrate();
	touch('pointerdown', 1, 100, 60);
	expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0, boost: true });
	touch('pointerup', 1, 100, 60);
	orient(52, 0);
	const pulled = input.sampleStep(16);
	expect(pulled.pitch).toBeGreaterThan(0.3);
	expect(pulled.boost).toBe(false);
	orient(40, 20);
	expect(input.sampleStep(16).yaw).toBeGreaterThan(0.3);
	// Recalibrating makes the current attitude centre.
	input.calibrate();
	expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
});

describe('tilt steers only the fighter (#931)', () => {
	it('Guardian and Battloid ignore tilt and the fingers drag; Fighter tilts as before', () => {
		withScheme('tilt');
		orient(40, 0);
		input.calibrate();
		// A tap: the phone is what flies.
		touch('pointerdown', 1, 100, 60);
		touch('pointerup', 1, 100, 60);
		orient(40, 20);
		expect(input.sampleStep(16).yaw).toBeGreaterThan(0.3);
		input.setFighter(false);
		expect(input.touchScheme).toBe('drag');
		expect(input.tiltUnavailable).toBe(false);
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0, ground: { turn: 0 } });
		// The thumbs steer instead: the left thumb strafes, the right turns.
		touch('pointerdown', 1, 100, 60);
		touch('pointermove', 1, 115, 60);
		expect(input.sampleStep(16)).toMatchObject({ boost: false, ground: { strafe: 1, turn: 0 } });
	});

	it('hands over cleanly: no lurch as tilt drops out, and it re-centres when Fighter comes back', () => {
		withScheme('tilt');
		orient(40, 0);
		input.calibrate();
		// A finger held to boost, drifted a little, as a thumb does.
		touch('pointerdown', 1, 100, 60);
		touch('pointermove', 1, 112, 50);
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0, boost: true });
		// Into Guardian: the held finger is re-anchored, so it does not read as a drag.
		input.setFighter(false);
		expect(input.sampleStep(16)).toMatchObject({
			pitch: 0,
			yaw: 0,
			ground: { turn: 0, strafe: 0 }
		});
		touch('pointerup', 1, 112, 50);
		// The phone moves while walking; back in Fighter it is the new centre.
		orient(55, 15);
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
		input.setFighter(true);
		expect(input.touchScheme).toBe('tilt');
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
		orient(55, 35);
		expect(input.sampleStep(16).yaw).toBeGreaterThan(0.3);
	});

	it('with ?tiltall=on tilt still steers Guardian and Battloid', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			scheme: 'tilt',
			tiltAll: true
		});
		orient(40, 0);
		input.calibrate();
		touch('pointerdown', 1, 100, 60);
		touch('pointerup', 1, 100, 60);
		input.setFighter(false);
		orient(40, 20);
		expect(input.touchScheme).toBe('tilt');
		expect(input.sampleStep(16).ground?.turn).toBeGreaterThan(0.3);
	});
});

// The canvas is 100 px on its short side, so the drag radius is 15 px: 5 px is a drift, 25 a full slide.
describe('tilt: sliding the finger rolls (#2845)', () => {
	function fly(opts: FlightInputOptions = {}) {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			scheme: 'tilt',
			slideRoll: true,
			...opts
		});
		orient(40, 0);
		input.calibrate();
		input.sampleStep(16);
	}
	const step = (n = 1) => {
		let out = input.sampleStep(16);
		for (let i = 1; i < n; i++) out = input.sampleStep(16);
		return out;
	};

	it('held still first, it boosts, then rolls both ways while boosting, and stops in the middle or lifted', () => {
		fly();
		touch('pointerdown', 1, 100, 60);
		expect(step()).toMatchObject({ roll: 0, boost: true });
		step(40);
		touch('pointermove', 1, 105, 90);
		expect(step()).toMatchObject({ roll: 0, boost: true });
		touch('pointermove', 1, 125, 60);
		expect(step()).toMatchObject({ roll: 1, boost: true, pitch: 0, yaw: 0 });
		touch('pointermove', 1, 75, 60);
		expect(step()).toMatchObject({ roll: -1, boost: true });
		touch('pointermove', 1, 100, 60);
		expect(step()).toMatchObject({ roll: 0, boost: true });
		touch('pointermove', 1, 125, 60);
		touch('pointerup', 1, 125, 60);
		expect(step()).toMatchObject({ roll: 0, boost: false });
	});

	it('slid straight away, it boosts from the landing, then only rolls until it lifts', () => {
		fly();
		touch('pointerdown', 1, 100, 60);
		expect(step()).toMatchObject({ roll: 0, boost: true });
		touch('pointermove', 1, 125, 60);
		expect(step(60)).toMatchObject({ roll: 1, boost: false });
		touch('pointermove', 1, 100, 60);
		expect(step()).toMatchObject({ roll: 0, boost: false });
		touch('pointerup', 1, 100, 60);
		touch('pointerdown', 2, 100, 60);
		expect(step()).toMatchObject({ roll: 0, boost: true });
	});

	it('two fingers brake without rolling, and the one left starts fresh', () => {
		fly();
		touch('pointerdown', 1, 60, 60);
		step(40);
		touch('pointerdown', 2, 160, 60);
		touch('pointermove', 1, 90, 60);
		touch('pointermove', 2, 190, 60);
		expect(step()).toMatchObject({ roll: 0, boost: false });
		touch('pointerup', 2, 190, 60);
		expect(step()).toMatchObject({ roll: 0, boost: true });
		touch('pointermove', 1, 65, 60);
		expect(step().roll).toBe(-1);
	});

	it.each([false, true])(
		'never rolls out of Fighter, nor carries a slide across (tiltAll %s)',
		(tiltAll) => {
			fly({ tiltAll });
			touch('pointerdown', 1, 60, 60);
			step(40);
			touch('pointermove', 1, 90, 60);
			expect(step().roll).toBe(1);
			expect(input.slideRolls).toBe(true);
			input.setFighter(false);
			expect(input.slideRolls).toBe(false);
			expect(step().roll).toBe(0);
			touch('pointermove', 1, 60, 60);
			expect(step().roll).toBe(0);
			input.setFighter(true);
			expect(step()).toMatchObject({ roll: 0, boost: true });
		}
	);

	it('out on foot, lifting the look thumb leaves the running thumb be', () => {
		fly();
		touch('pointerdown', 1, 60, 60);
		expect(step().boost).toBe(true);
		touch('pointerup', 1, 60, 60);
		input.setFoot(true);
		touch('pointerdown', 1, 60, 60);
		touch('pointermove', 1, 60, 30);
		touch('pointerdown', 2, 160, 60);
		const running = input.sampleFoot(16).forward;
		expect(running).toBeGreaterThan(0);
		touch('pointerup', 2, 160, 60);
		expect(input.sampleFoot(16).forward).toBe(running);
	});

	it('off, a slide only boosts; steering by drag, the switch changes nothing', () => {
		fly({ slideRoll: false });
		touch('pointerdown', 1, 60, 60);
		touch('pointermove', 1, 90, 60);
		expect(step()).toMatchObject({ roll: 0, boost: true });
		expect(input.slideRolls).toBe(false);
		const drag = (slideRoll: boolean) => {
			fly({ scheme: 'drag', slideRoll });
			expect(input.slideRolls).toBe(false);
			touch('pointerdown', 1, 60, 60);
			touch('pointerdown', 2, 160, 60);
			touch('pointermove', 1, 70, 52);
			touch('pointermove', 2, 150, 66);
			const both = step();
			touch('pointerup', 2, 150, 66);
			return [both, step()];
		};
		const off = drag(false);
		expect(off[1]!.roll).toBeGreaterThan(0);
		expect(drag(true)).toEqual(off);
	});
});

it('tilt: a turned screen takes its centre once the grip settles, not mid-turn (#82 review)', () => {
	const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
	try {
		withScheme('tilt');
		orient(40, 0);
		input.calibrate();
		touch('pointerdown', 1, 100, 60);
		touch('pointerup', 1, 100, 60);
		// The hand is mid-turn when the OS commits the rotation.
		orient(60, 0);
		emit(window as unknown as EventTarget, 'orientationchange', {});
		clock.mockReturnValue(1100);
		orient(55, 0);
		// The grip settles at 45.
		clock.mockReturnValue(1500);
		orient(45, 0);
		orient(45, 0);
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
	} finally {
		clock.mockRestore();
	}
});

it('tilt: turning the phone holds level, then centres in the new axes, by angle alone (#325)', () => {
	const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
	const orientation = Object.assign(new EventTarget(), { angle: 0 });
	vi.stubGlobal('screen', { orientation });
	try {
		withScheme('tilt');
		// Portrait, tipped back 50 degrees: centred.
		orient(50, 0);
		input.calibrate();
		touch('pointerdown', 1, 100, 60);
		touch('pointerup', 1, 100, 60);
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
		// Turned to landscape (top at left): the same grip now reads beta 0,
		// gamma -50. The angle changes with no event at all (a browser that sends none).
		orientation.angle = 90;
		clock.mockReturnValue(100);
		orient(0, -50);
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
		// The grip rests; after the settle it is the centre, and the old one is gone.
		for (let t = 116; t <= 900; t += 16) {
			clock.mockReturnValue(t);
			orient(0, -50);
		}
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
		// Lower the screen's right edge (the device top, at screen left, goes up): a right turn.
		orient(15, -50);
		expect(input.sampleStep(16).yaw).toBeGreaterThan(0.2);
		// And the announced way back: the event, then the readings of the new grip.
		clock.mockReturnValue(1000);
		orientation.angle = 0;
		emit(orientation, 'change');
		orient(50, 0);
		expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0 });
		for (let t = 1016; t <= 1700; t += 16) {
			clock.mockReturnValue(t);
			orient(50, 0);
		}
		orient(50, 15);
		expect(input.sampleStep(16).yaw).toBeGreaterThan(0.2);
	} finally {
		clock.mockRestore();
	}
});

it('tilt: with no sensor reading yet, holds level and one finger boosts, as the hint says (#182 review)', () => {
	withScheme('tilt');
	orient(null, null);
	touch('pointerdown', 1, 100, 60);
	touch('pointermove', 1, 115, 60);
	expect(input.touchScheme).toBe('tilt');
	expect(controlsHint('touch', input.touchScheme)).toContain('hold to boost');
	expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 0, boost: true });
});

it('tilt: while the iOS prompt is open the hint and the fingers agree (#182 review)', () => {
	const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
	vi.stubGlobal('DeviceOrientationEvent', {
		requestPermission: () => new Promise<string>(() => {})
	});
	try {
		withScheme('tilt');
		input.calibrate();
		clock.mockReturnValue(5000);
		touch('pointerdown', 1, 100, 60);
		touch('pointermove', 1, 115, 60);
		const hint = controlsHint('touch', input.touchScheme, input.tiltUnavailable);
		const step = input.sampleStep(16);
		// Whatever the hint names, the one finger does.
		if (hint.startsWith('Tilt')) expect(step).toMatchObject({ yaw: 0, boost: true });
		else expect(step).toMatchObject({ yaw: 1, boost: false });
		expect(hint.startsWith('Tilt')).toBe(true);
	} finally {
		clock.mockRestore();
	}
});

it('tilt: once the sensor is called silent, the hint and the fingers both say drag', () => {
	const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
	try {
		withScheme('tilt');
		input.calibrate();
		clock.mockReturnValue(3000);
		touch('pointerdown', 1, 200, 60);
		touch('pointermove', 1, 215, 60);
		expect(controlsHint('touch', input.touchScheme, input.tiltUnavailable)).toMatch(
			/^Motion off: drag/
		);
		expect(input.sampleStep(16)).toMatchObject({ yaw: 1, boost: false });
	} finally {
		clock.mockRestore();
	}
});

it('tilt: asks iOS for motion permission from the calibrating gesture, and drags if refused', async () => {
	let answer: (value: string) => void = () => {};
	const requestPermission = vi.fn(() => new Promise<string>((resolve) => (answer = resolve)));
	vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
	withScheme('tilt');
	input.calibrate();
	input.calibrate();
	expect(requestPermission).toHaveBeenCalledTimes(1);
	answer('denied');
	await Promise.resolve();
	await Promise.resolve();
	orient(40, 0);
	touch('pointerdown', 1, 200, 60);
	touch('pointermove', 1, 215, 60);
	expect(input.sampleStep(16)).toMatchObject({ yaw: 1, boost: false });
});

it('tilt: the first touch calibrates and asks, when no launch tap came first', () => {
	const requestPermission = vi.fn(() => Promise.resolve('granted'));
	vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
	withScheme('tilt');
	touch('pointerdown', 1, 100, 60);
	touch('pointerup', 1, 100, 60);
	// iOS counts touchend, not pointerup, as the gesture that may ask.
	expect(requestPermission).not.toHaveBeenCalled();
	emit(canvas, 'touchend');
	expect(requestPermission).toHaveBeenCalledTimes(1);
});

it('drag never asks for motion permission', () => {
	const requestPermission = vi.fn(() => Promise.resolve('granted'));
	vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
	input.calibrate();
	touch('pointerdown', 1, 100, 60);
	touch('pointerup', 1, 100, 60);
	emit(canvas, 'touchend');
	expect(requestPermission).not.toHaveBeenCalled();
});

it("tilt: Chromium's 'prompt' answer keeps tilt, steered by readings", async () => {
	vi.stubGlobal('DeviceOrientationEvent', { requestPermission: () => Promise.resolve('prompt') });
	withScheme('tilt');
	orient(40, 0);
	input.calibrate();
	await Promise.resolve();
	await Promise.resolve();
	expect(input.touchScheme).toBe('tilt');
	touch('pointerdown', 1, 100, 60);
	touch('pointerup', 1, 100, 60);
	orient(55, 0);
	expect(input.sampleStep(16).pitch).toBeGreaterThan(0.3);
});

it('takes the settings menu’s invert toggles at once (#128)', () => {
	emit(canvas, 'keydown', { code: 'KeyW' });
	expect(input.sampleStep(16).pitch).toBe(-1);
	input.setInvert({ invertPitch: true, invertWheel: true });
	expect(input.sampleStep(16).pitch).toBe(1);
	emit(canvas, 'wheel', { deltaX: 0, deltaY: 100, deltaMode: 0 });
	expect(input.cameraZoom).toEqual({ scale: 0.9, firstPerson: false });
	input.setInvert({ invertPitch: false, invertWheel: false });
	expect(input.sampleStep(16).pitch).toBe(-1);
});

it('leaves Esc to the page: it opens the menu, not a flight command', () => {
	expect(emit(canvas, 'keydown', { code: 'Escape' }).defaultPrevented).toBe(false);
});

it('pitches the pad flight-stick style, and the invert setting flips it with the keys (#128)', () => {
	const stickPad = pad(0, 0, -1);
	pads = [stickPad];
	input.pollFrame();
	expect(input.device).toBe('gamepad');
	// Forward (axis -1) noses down, as W does.
	expect(input.sampleStep(16).pitch).toBe(-1);
	stickPad.axes[1] = 1;
	input.pollFrame();
	expect(input.sampleStep(16).pitch).toBe(1);
	input.setInvert({ invertPitch: true, invertWheel: false });
	input.pollFrame();
	expect(input.sampleStep(16).pitch).toBe(-1);
	stickPad.axes[1] = -1;
	input.pollFrame();
	expect(input.sampleStep(16).pitch).toBe(1);
});

it('?pitch=invert flips the pad as well as the keys', () => {
	input.dispose();
	input = createFlightInput(canvas as unknown as HTMLCanvasElement, { invertPitch: true });
	pads = [pad(0, 0, -1)];
	input.pollFrame();
	expect(input.sampleStep(16).pitch).toBe(1);
});

// Invert pitch is the fighter's nose (#4001): on their legs, forward walks forward.
describe.each(['guardian', 'battloid'] as const)('invert pitch in %s (#4001)', (mode) => {
	/** As main.ts says it each frame. */
	const become = (now: 'fighter' | typeof mode) => {
		input.setMode(now);
		input.setArmed(false, now === 'fighter');
	};
	const inverted = () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			invertPitch: true
		});
		become(mode);
	};

	it.each([
		['KeyW', -1],
		['ArrowUp', -1],
		['KeyS', 1],
		['ArrowDown', 1]
	])('%s walks the way it does without invert', (code, pitch) => {
		inverted();
		emit(canvas, 'keydown', { code });
		expect(input.sampleStep(16).pitch).toBe(pitch);
	});

	it.each([-1, 1])('the pad stick at %i walks the way it does without invert', (y) => {
		inverted();
		pads = [pad(0, 0, y)];
		input.pollFrame();
		expect(input.sampleStep(16).pitch).toBe(y);
	});

	it('the flip comes and goes with the form, keys and pad held through it', () => {
		inverted();
		emit(canvas, 'keydown', { code: 'KeyW' });
		expect(input.sampleStep(16).pitch).toBe(-1);
		become('fighter');
		expect(input.sampleStep(16).pitch).toBe(1);
		emit(canvas, 'keyup', { code: 'KeyW' });
		pads = [pad(0, 0, -1)];
		input.pollFrame();
		expect(input.sampleStep(16).pitch).toBe(1);
		// No poll between: the step reads the form, not what the last poll saw.
		become(mode);
		expect(input.sampleStep(16).pitch).toBe(-1);
	});
});

// Tilt by default on phones (#182).
it('tilt: denied motion falls back to drag and says so', async () => {
	vi.stubGlobal('DeviceOrientationEvent', { requestPermission: () => Promise.resolve('denied') });
	withScheme('tilt');
	expect(input.tiltUnavailable).toBe(false);
	input.calibrate();
	await Promise.resolve();
	await Promise.resolve();
	expect(input.touchScheme).toBe('drag');
	expect(input.tiltUnavailable).toBe(true);
});

it('tilt: no sensor reading soon after the launch tap falls back to drag, and a late reading restores tilt', () => {
	const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
	try {
		withScheme('tilt');
		input.calibrate();
		expect(input.touchScheme).toBe('tilt');
		clock.mockReturnValue(1000 + 1400);
		expect(input.touchScheme).toBe('tilt');
		clock.mockReturnValue(1000 + 1600);
		expect(input.touchScheme).toBe('drag');
		expect(input.tiltUnavailable).toBe(true);
		orient(40, 0);
		expect(input.touchScheme).toBe('tilt');
		expect(input.tiltUnavailable).toBe(false);
	} finally {
		clock.mockRestore();
	}
});

it('tilt: waits for the iOS prompt before counting a missing reading against the sensor', async () => {
	const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
	let answer: (value: string) => void = () => {};
	vi.stubGlobal('DeviceOrientationEvent', {
		requestPermission: () => new Promise<string>((resolve) => (answer = resolve))
	});
	try {
		withScheme('tilt');
		input.calibrate();
		// The player reads the prompt for a while.
		clock.mockReturnValue(9000);
		expect(input.touchScheme).toBe('tilt');
		answer('granted');
		await Promise.resolve();
		await Promise.resolve();
		clock.mockReturnValue(9500);
		expect(input.touchScheme).toBe('tilt');
		clock.mockReturnValue(11000);
		expect(input.touchScheme).toBe('drag');
	} finally {
		clock.mockRestore();
	}
});

it('drag never reports tilt as unavailable', () => {
	expect(input.touchScheme).toBe('drag');
	expect(input.tiltUnavailable).toBe(false);
});

it('recentre() takes the current attitude as centre without asking for motion', () => {
	const requestPermission = vi.fn(() => Promise.resolve('granted'));
	vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
	withScheme('tilt');
	orient(40, 0);
	touch('pointerdown', 1, 100, 60);
	touch('pointerup', 1, 100, 60);
	orient(60, 0);
	expect(input.sampleStep(16).pitch).toBeGreaterThan(0.3);
	input.recentre();
	expect(input.sampleStep(16).pitch).toBe(0);
	expect(requestPermission).not.toHaveBeenCalled();
});

it('setScheme switches drag and tilt at once, and a fresh tilt asks again', async () => {
	const requestPermission = vi.fn(() => Promise.resolve('denied'));
	vi.stubGlobal('DeviceOrientationEvent', { requestPermission });
	withScheme('drag');
	expect(input.touchScheme).toBe('drag');
	input.setScheme('tilt');
	input.calibrate();
	await Promise.resolve();
	await Promise.resolve();
	expect(input.touchScheme).toBe('drag');
	requestPermission.mockImplementation(() => Promise.resolve('granted'));
	input.setScheme('drag');
	input.setScheme('tilt');
	expect(input.touchScheme).toBe('tilt');
	orient(40, 0);
	input.calibrate();
	await Promise.resolve();
	await Promise.resolve();
	expect(requestPermission).toHaveBeenCalledTimes(2);
	orient(60, 0);
	touch('pointerdown', 1, 100, 60);
	touch('pointerup', 1, 100, 60);
	expect(input.sampleStep(16).pitch).toBeGreaterThan(0.3);
	input.setScheme('drag');
	touch('pointerdown', 2, 200, 60);
	touch('pointermove', 2, 215, 60);
	expect(input.sampleStep(16)).toMatchObject({ pitch: 0, yaw: 1 });
});

it('setScheme reports whether the scheme changed, so only a real switch asks for motion', () => {
	withScheme('drag');
	expect(input.setScheme('drag')).toBe(false);
	expect(input.setScheme('tilt')).toBe(true);
	expect(input.setScheme('tilt')).toBe(false);
});

it('calibrate() settles once iOS has answered, so the menu can show a refusal at once', async () => {
	let answer: (value: string) => void = () => {};
	vi.stubGlobal('DeviceOrientationEvent', {
		requestPermission: () => new Promise<string>((resolve) => (answer = resolve))
	});
	withScheme('tilt');
	const settled = input.calibrate();
	expect(settled).toBeInstanceOf(Promise);
	expect(input.tiltUnavailable).toBe(false);
	answer('denied');
	await settled;
	expect(input.tiltUnavailable).toBe(true);
});

it('leaves X inert without Guardian mode: the pad stays the device, the page keeps the key (#252 review)', () => {
	pads = [pad(0, 0, -1)];
	input.pollFrame();
	expect(input.device).toBe('gamepad');
	expect(emit(canvas, 'keydown', { code: 'KeyX' }).defaultPrevented).toBe(false);
	expect(input.device).toBe('gamepad');
	expect(input.consumeTransform()).toBe(false);
});

it('takes X as the transform with Guardian mode on, once per press (#218; a tap, on release, #315)', () => {
	input.dispose();
	input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
	expect(emit(canvas, 'keydown', { code: 'KeyX' }).defaultPrevented).toBe(true);
	emit(canvas, 'keyup', { code: 'KeyX' });
	expect(input.consumeTransform()).toBe(true);
	expect(input.consumeTransform()).toBe(false);
});

it('Q and the pad X never transform: not in Battloid mode either (#315; Q fires, #220)', () => {
	input.dispose();
	input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
	emit(canvas, 'keydown', { code: 'KeyQ' });
	input.sampleStep(1000);
	expect(input.consumeHold()).toBe(false);
	expect(input.consumeTransform()).toBe(false);
});

describe('X transforms, in every mode (#729; alone since #920)', () => {
	const guarded = (opts: Parameters<typeof createFlightInput>[1] = {}) => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true, ...opts });
	};

	it('Fighter, with no Guardian: X is inert, and the page keeps the key', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement);
		expect(emit(canvas, 'keydown', { code: 'KeyX' }).defaultPrevented).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeTransform()).toBe(false);
		expect(input.consumeHold()).toBe(false);
		expect(input.consumeMissile()).toBe(false);
	});

	it('Fighter or Guardian: a tap is one transform press, on release, and no hold', () => {
		guarded();
		expect(emit(canvas, 'keydown', { code: 'KeyX' }).defaultPrevented).toBe(true);
		input.sampleStep(100);
		expect(input.consumeTransform()).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeTransform()).toBe(true);
		expect(input.consumeTransform()).toBe(false);
		expect(input.consumeHold()).toBe(false);
	});

	it('a hold stands up to Battloid, and its release is no tap', () => {
		guarded();
		emit(canvas, 'keydown', { code: 'KeyX' });
		input.sampleStep(HOLD_MS);
		expect(input.consumeHold()).toBe(true);
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeTransform()).toBe(false);
	});

	it('E no longer transforms (#920): X alone, and the page keeps E', () => {
		guarded();
		expect(emit(canvas, 'keydown', { code: 'KeyE' }).defaultPrevented).toBe(false);
		input.sampleStep(HOLD_MS);
		emit(canvas, 'keyup', { code: 'KeyE' });
		expect(input.consumeTransform()).toBe(false);
		expect(input.consumeHold()).toBe(false);
		emit(canvas, 'keydown', { code: 'KeyX' });
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeTransform()).toBe(true);
	});

	it('on foot: X is no jump, use or get-out press', () => {
		guarded({ foot: true });
		input.setFoot(true);
		const read = (code: string) => {
			emit(canvas, 'keydown', { code });
			emit(canvas, 'keyup', { code });
			return [
				input.consumeTransform(),
				input.consumeHold(),
				input.consumeMissile(),
				input.consumeExit()
			];
		};
		// The transform press is read (the run takes none on foot), and nothing else.
		expect(read('KeyX')).toEqual([true, false, false, false]);
		expect(input.consumeExit()).toBe(false);
	});

	it('key repeat does not restart the press', () => {
		guarded();
		emit(canvas, 'keydown', { code: 'KeyX' });
		input.sampleStep(200);
		emit(canvas, 'keydown', { code: 'KeyX', repeat: true });
		input.sampleStep(200);
		expect(input.consumeHold()).toBe(true);
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeTransform()).toBe(false);
	});
});

describe('X taps and holds (#315)', () => {
	beforeEach(() => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
	});

	it('the Battloid button presses once per tap, and a reset forgets it (#324)', () => {
		input.pressBattloid();
		expect(input.consumeBattloid()).toBe(true);
		expect(input.consumeBattloid()).toBe(false);
		// It is no transform tap or hold.
		input.pressBattloid();
		expect(input.consumeTransform()).toBe(false);
		expect(input.consumeHold()).toBe(false);
		input.clear();
		expect(input.consumeBattloid()).toBe(false);
		// Out of the city it is inert.
		input.setGuardian(false);
		input.pressBattloid();
		expect(input.consumeBattloid()).toBe(false);
	});

	it('a tap fires on release, once, and is no hold', () => {
		emit(canvas, 'keydown', { code: 'KeyX' });
		input.sampleStep(100);
		expect(input.consumeTransform()).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeTransform()).toBe(true);
		expect(input.consumeTransform()).toBe(false);
		expect(input.consumeHold()).toBe(false);
	});

	it('a hold fires at the threshold with the key down, and its release is no tap', () => {
		emit(canvas, 'keydown', { code: 'KeyX' });
		input.sampleStep(HOLD_MS - 1);
		expect(input.consumeHold()).toBe(false);
		input.sampleStep(1);
		expect(input.consumeHold()).toBe(true);
		expect(input.consumeHold()).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeTransform()).toBe(false);
	});

	it('key repeat does not restart the press', () => {
		emit(canvas, 'keydown', { code: 'KeyX' });
		input.sampleStep(200);
		emit(canvas, 'keydown', { code: 'KeyX', repeat: true });
		input.sampleStep(200);
		expect(input.consumeHold()).toBe(true);
	});

	it('the pad Y taps and holds the same way', () => {
		const p = pad(0);
		pads = [p];
		p.buttons[3] = { pressed: true, value: 1 };
		input.pollFrame();
		input.sampleStep(100);
		p.buttons[3] = { pressed: false, value: 0 };
		input.pollFrame();
		expect(input.consumeTransform()).toBe(true);
		p.buttons[3] = { pressed: true, value: 1 };
		input.pollFrame();
		input.sampleStep(HOLD_MS);
		expect(input.consumeHold()).toBe(true);
		p.buttons[3] = { pressed: false, value: 0 };
		input.pollFrame();
		expect(input.consumeTransform()).toBe(false);
	});

	it('a pad unplugged with Y down lets go: X is not dead after (#315 review)', () => {
		const p = pad(0);
		pads = [p];
		p.buttons[3] = { pressed: true, value: 1 };
		input.pollFrame();
		pads = [];
		input.pollFrame();
		input.consumeTransform();
		emit(canvas, 'keydown', { code: 'KeyX' });
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeTransform()).toBe(true);
	});

	it('a Y held through a reset needs a fresh press (#315 review)', () => {
		const p = pad(0);
		pads = [p];
		p.buttons[3] = { pressed: true, value: 1 };
		input.pollFrame();
		input.clear();
		input.pollFrame();
		p.buttons[3] = { pressed: false, value: 0 };
		input.pollFrame();
		expect(input.consumeTransform()).toBe(false);
		expect(input.consumeHold()).toBe(false);
		p.buttons[3] = { pressed: true, value: 1 };
		input.pollFrame();
		p.buttons[3] = { pressed: false, value: 0 };
		input.pollFrame();
		expect(input.consumeTransform()).toBe(true);
	});

	it('the on-screen button taps and holds the same way', () => {
		input.pressTransformDown();
		input.sampleStep(50);
		input.pressTransformUp();
		expect(input.consumeTransform()).toBe(true);
		input.pressTransformDown();
		input.sampleStep(HOLD_MS);
		expect(input.consumeHold()).toBe(true);
		input.pressTransformUp();
		expect(input.consumeTransform()).toBe(false);
	});

	it('a press left over never carries across Guardian going away', () => {
		emit(canvas, 'keydown', { code: 'KeyX' });
		input.setGuardian(false);
		input.setGuardian(true);
		input.sampleStep(1000);
		expect(input.consumeHold()).toBe(false);
	});
});

describe('the gun pod’s trigger (#220)', () => {
	const mouse = (type: string, target: EventTarget = canvas) =>
		emit(target, type, { pointerType: 'mouse', button: 0 });
	beforeEach(() => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
	});

	it('Q holds it, for as long as it is down', () => {
		expect(input.firing).toBe(false);
		expect(emit(canvas, 'keydown', { code: 'KeyQ' }).defaultPrevented).toBe(true);
		expect(input.firing).toBe(true);
		emit(canvas, 'keyup', { code: 'KeyQ' });
		expect(input.firing).toBe(false);
	});

	it('the mouse’s left button holds it, let go anywhere', () => {
		mouse('pointerdown');
		expect(input.firing).toBe(true);
		mouse('pointerup', window);
		expect(input.firing).toBe(false);
		// The right button is not the trigger.
		emit(canvas, 'pointerdown', { pointerType: 'mouse', button: 2 });
		expect(input.firing).toBe(false);
	});

	it('the on-screen Fire button holds it', () => {
		input.pressFire(true);
		expect(input.firing).toBe(true);
		input.pressFire(false);
		expect(input.firing).toBe(false);
	});

	it('the right trigger fires only while armed, and then leaves the throttle be', () => {
		const p = pad(0);
		pads = [p];
		p.buttons[7] = { pressed: true, value: 1 };
		input.pollFrame();
		// Not armed (Fighter): the trigger is the throttle.
		expect(input.firing).toBe(false);
		const before = input.throttle;
		input.sampleStep(500);
		expect(input.throttle).toBeGreaterThan(before);
		input.setArmed(true);
		input.pollFrame();
		expect(input.firing).toBe(true);
		const armed = input.throttle;
		input.sampleStep(500);
		expect(input.throttle).toBe(armed);
		p.buttons[7] = { pressed: false, value: 0 };
		input.pollFrame();
		expect(input.firing).toBe(false);
	});

	it('armed in Fighter (#547): the right trigger stays the throttle, and B fires', () => {
		const p = pad(0);
		pads = [p];
		input.setArmed(true, true);
		p.buttons[7] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.firing).toBe(false);
		const before = input.throttle;
		input.sampleStep(500);
		expect(input.throttle).toBeGreaterThan(before);
		p.buttons[7] = { pressed: false, value: 0 };
		p.buttons[1] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.firing).toBe(true);
		// B is the gun's here, never a get-out press banked for later.
		expect(input.consumeExit()).toBe(false);
		input.setArmed(false);
		input.pollFrame();
		expect(input.firing).toBe(false);
	});

	it('lets go when focus leaves, and when Guardian goes', () => {
		emit(canvas, 'keydown', { code: 'KeyQ' });
		mouse('pointerdown');
		input.pressFire(true);
		input.clear();
		expect(input.firing).toBe(false);
		mouse('pointerdown');
		input.setGuardian(false);
		expect(input.firing).toBe(false);
	});

	it('takes the click and Q without Guardian: the Fighter’s gun in space (#855)', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement);
		mouse('pointerdown');
		expect(input.firing).toBe(true);
		mouse('pointerup', window);
		expect(input.firing).toBe(false);
		expect(emit(canvas, 'keydown', { code: 'KeyQ' }).defaultPrevented).toBe(true);
		expect(input.firing).toBe(true);
		emit(canvas, 'keyup', { code: 'KeyQ' });
		// The right button stays the missiles'.
		emit(canvas, 'pointerdown', { pointerType: 'mouse', button: 2 });
		expect(input.firing).toBe(false);
		expect(input.consumeMissile()).toBe(true);
	});

	it('takes neither Q nor the click without Guardian under ?mousefire=off (#855)', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { mouseFire: false });
		expect(emit(canvas, 'keydown', { code: 'KeyQ' }).defaultPrevented).toBe(false);
		mouse('pointerdown');
		expect(input.firing).toBe(false);
	});
});

describe('the missiles’ press (#221)', () => {
	beforeEach(() => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement);
	});

	it('X presses once, taken with or without Guardian; a repeat is no press', () => {
		expect(input.consumeMissile()).toBe(false);
		expect(emit(canvas, 'keydown', { code: 'KeyZ' }).defaultPrevented).toBe(true);
		expect(input.consumeMissile()).toBe(true);
		expect(input.consumeMissile()).toBe(false);
		emit(canvas, 'keydown', { code: 'KeyZ', repeat: true });
		expect(input.consumeMissile()).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyZ' });
	});

	it('X is no missile press any more: it is the transform (#729)', () => {
		emit(canvas, 'keydown', { code: 'KeyX' });
		emit(canvas, 'keyup', { code: 'KeyX' });
		expect(input.consumeMissile()).toBe(false);
	});

	it('the mouse’s right button, and the on-screen button, press it', () => {
		emit(canvas, 'pointerdown', { pointerType: 'mouse', button: 2 });
		expect(input.consumeMissile()).toBe(true);
		// The left button is not it.
		emit(canvas, 'pointerdown', { pointerType: 'mouse', button: 0 });
		expect(input.consumeMissile()).toBe(false);
		input.pressMissile();
		expect(input.consumeMissile()).toBe(true);
	});

	it('the pad’s X presses once per press', () => {
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		p.buttons[2] = { pressed: true, value: 1 };
		input.pollFrame();
		input.pollFrame();
		expect(input.consumeMissile()).toBe(true);
		input.pollFrame();
		expect(input.consumeMissile()).toBe(false);
		p.buttons[2] = { pressed: false, value: 0 };
		input.pollFrame();
		p.buttons[2] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.consumeMissile()).toBe(true);
	});

	it('a reset forgets a press', () => {
		input.pressMissile();
		input.clear();
		expect(input.consumeMissile()).toBe(false);
	});
});

describe('on foot (#222)', () => {
	const guardianInput = (foot = true) => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true, foot });
	};

	it('takes F and the pad’s B as one get-out press each, only where Guardian is (#920: F, not G)', () => {
		emit(canvas, 'keydown', { code: 'KeyF' });
		emit(canvas, 'keyup', { code: 'KeyF' });
		expect(input.consumeExit()).toBe(false);
		guardianInput();
		// G no longer uses: the page keeps it.
		expect(emit(canvas, 'keydown', { code: 'KeyG' }).defaultPrevented).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyG' });
		expect(input.consumeExit()).toBe(false);
		const key = emit(canvas, 'keydown', { code: 'KeyF' });
		expect(key.defaultPrevented).toBe(true);
		expect(input.consumeExit()).toBe(true);
		expect(input.consumeExit()).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyF' });
		const p = pad(0);
		p.buttons[1] = { pressed: true, value: 1 };
		pads = [p];
		input.pollFrame();
		input.pollFrame();
		expect(input.consumeExit()).toBe(true);
		expect(input.consumeExit()).toBe(false);
		input.pressExit();
		expect(input.consumeExit()).toBe(true);
	});

	it('leaves F, the pad’s B and the wheel be with On foot off (Options > Experimental)', () => {
		guardianInput(false);
		const key = emit(canvas, 'keydown', { code: 'KeyF' });
		expect(key.defaultPrevented).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyF' });
		const p = pad(0);
		p.buttons[1] = { pressed: true, value: 1 };
		pads = [p];
		input.pollFrame();
		input.pollFrame();
		expect(input.consumeExit()).toBe(false);
	});

	it('zooms the camera on foot too and leaves parked throttle untouched (#3396)', () => {
		guardianInput();
		const before = input.sampleStep(16).throttle;
		input.setFoot(true);
		for (let i = 0; i < 6; i++) emit(canvas, 'wheel', { deltaY: -100, deltaMode: 0 });
		expect(input.cameraZoom).toEqual({ scale: 0.5, firstPerson: true });
		emit(canvas, 'wheel', { deltaY: 100, deltaMode: 0 });
		expect(input.cameraZoom).toEqual({ scale: 0.5, firstPerson: false });
		input.setFoot(false);
		expect(input.sampleStep(16).throttle).toBe(before);
	});

	it('keeps the wheel zoom the same on foot, in armour and on the bike (#3395)', () => {
		guardianInput();
		const wheel = (deltaY: number) => emit(canvas, 'wheel', { deltaY, deltaMode: 0 });
		for (const [foot, changes] of [
			[true, false],
			[true, true],
			[false, false]
		] as const) {
			input.setFoot(foot);
			input.setChanges(changes);
			input.reset();
			wheel(-100);
			expect(input.cameraZoom).toEqual({ scale: 0.9, firstPerson: false });
			for (let i = 0; i < 5; i++) wheel(-100);
			expect(input.cameraZoom).toEqual({ scale: 0.5, firstPerson: true });
			wheel(100);
			expect(input.cameraZoom).toEqual({ scale: 0.5, firstPerson: false });
		}
		// A change of mode leaves the player's own distance where they set it.
		wheel(100);
		input.setFoot(true);
		input.setChanges(true);
		expect(input.cameraZoom).toEqual({ scale: 0.6, firstPerson: false });
	});

	it('runs on W/A/S/D, turns on the arrows, never on the mouse, and sprints on Shift', () => {
		guardianInput();
		input.setFoot(true);
		emit(canvas, 'keydown', { code: 'KeyW' });
		emit(canvas, 'keydown', { code: 'KeyD' });
		emit(canvas, 'keydown', { code: 'ShiftLeft' });
		// The mouse does not turn or look (David, 2026-12-09, #360).
		emit(canvas, 'mousemove', { clientX: 100, clientY: 50, movementX: 100, movementY: -20 });
		const step = input.sampleFoot(16);
		expect(step.forward).toBe(1);
		expect(step.right).toBe(1);
		expect(step.sprint).toBe(true);
		expect(step.turn).toBe(0);
		expect(step.tilt).toBe(0);
		emit(canvas, 'keydown', { code: 'ArrowRight' });
		expect(input.sampleFoot(16).turn).toBeGreaterThan(0);
	});

	describe('a blur with the pad held (#4003)', () => {
		const blur = () => {
			page.hasFocus = () => false;
			emit(canvas, 'blur');
		};
		const refocus = () => {
			page.hasFocus = () => true;
			emit(canvas, 'focus');
		};
		afterEach(() => {
			page.hasFocus = () => true;
		});

		it('lets go of the sticks and the held buttons, though the page is still visible', () => {
			guardianInput();
			input.setFoot(true);
			const p = pad(0, 0, -1);
			p.axes[2] = 1;
			p.buttons[0] = { pressed: true, value: 1 };
			p.buttons[4] = { pressed: true, value: 1 };
			p.buttons[7] = { pressed: true, value: 1 };
			p.buttons[1] = { pressed: true, value: 1 };
			pads = [p];
			input.pollFrame();
			expect(input.sampleFoot(16)).toMatchObject({ forward: 1, sprint: true, crouch: true });
			expect(input.sampleFoot(16).turn).toBeGreaterThan(0);
			blur();
			// Let go while unfocused: nothing polls, so only the blur can have cleared it.
			p.axes[0] = p.axes[1] = p.axes[2] = 0;
			for (const i of [0, 1, 4, 7]) p.buttons[i] = { pressed: false, value: 0 };
			input.pollFrame();
			for (let i = 0; i < 60; i++) {
				const step = input.sampleFoot(16);
				expect(step.forward).toBe(0);
				expect(step.turn).toBe(0);
				expect(step.sprint).toBe(false);
				expect(step.crouch).toBe(false);
				expect(step.radar).toBe(false);
			}
			expect(input.exitDown()).toBe(false);
		});

		it('reads nothing as held while blurred, even with the pad still down', () => {
			guardianInput();
			input.setFoot(true);
			const p = pad(0, 0, -1);
			p.buttons[7] = { pressed: true, value: 1 };
			p.buttons[1] = { pressed: true, value: 1 };
			pads = [p];
			input.pollFrame();
			blur();
			expect(input.sampleFoot(16)).toMatchObject({ forward: 0, radar: false });
			expect(input.exitDown()).toBe(false);
		});

		it('a trigger or B still held when focus returns is not a new press', () => {
			guardianInput();
			input.setFoot(true);
			const p = pad(0);
			p.buttons[7] = { pressed: true, value: 1 };
			p.buttons[1] = { pressed: true, value: 1 };
			pads = [p];
			input.pollFrame();
			input.sampleFoot(16);
			input.consumeExit();
			blur();
			refocus();
			input.pollFrame();
			expect(input.sampleFoot(16).use).toBe(false);
			expect(input.consumeExit()).toBe(false);
			// Let go and press again: that one counts.
			p.buttons[7] = { pressed: false, value: 0 };
			input.pollFrame();
			p.buttons[7] = { pressed: true, value: 1 };
			input.pollFrame();
			expect(input.sampleFoot(16).use).toBe(true);
		});
	});

	it('holds the Accelerate button by Shift, the pad’s A or the phone’s own, never by a thumb (#3294)', () => {
		guardianInput();
		input.setFoot(true);
		const gas = () => !!input.sampleFoot(16).gas;
		expect(gas()).toBe(false);
		emit(canvas, 'keydown', { code: 'ShiftLeft' });
		expect(gas()).toBe(true);
		emit(canvas, 'keyup', { code: 'ShiftLeft' });
		expect(gas()).toBe(false);
		const p = pad(0);
		p.buttons[0] = { pressed: true, value: 1 };
		pads = [p];
		input.pollFrame();
		expect(gas()).toBe(true);
		pads = [pad(0)];
		input.pollFrame();
		expect(gas()).toBe(false);
		input.pressGas(true);
		expect(input.sampleFoot(16)).toMatchObject({ gas: true, sprint: false });
		input.pressGas(false);
		expect(gas()).toBe(false);
		// Dropped with the rest of what is held, as the page loses focus.
		input.pressGas(true);
		input.clear();
		expect(gas()).toBe(false);
	});

	it('holds jump across keyboard, gamepad and touch without re-triggering the press (#3596)', () => {
		guardianInput();
		input.setFoot(true);
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: false });

		// Keyboard: Space press edge once, held until keyup; key repeats do not re-trigger jump.
		emit(canvas, 'keydown', { code: 'Space' });
		expect(input.sampleFoot(16)).toMatchObject({ jump: true, up: true });
		emit(canvas, 'keydown', { code: 'Space', repeat: true });
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: true });
		emit(canvas, 'keyup', { code: 'Space' });
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: false });

		// Gamepad: X press edge once, held while button stays pressed, cleared on release.
		const p = pad(0);
		p.buttons[2] = { pressed: true, value: 1 };
		pads = [p];
		input.pollFrame();
		expect(input.sampleFoot(16)).toMatchObject({ jump: true, up: true });
		input.pollFrame();
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: true });
		pads = [pad(0)];
		input.pollFrame();
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: false });

		// Touch: pressHop + holdHop(true) holds jump until holdHop(false), clear() or leaving foot mode.
		input.pressHop();
		input.holdHop(true);
		expect(input.sampleFoot(16)).toMatchObject({ jump: true, up: true });
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: true });
		input.holdHop(false);
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: false });
		input.holdHop(true);
		input.clear();
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: false });
		input.holdHop(true);
		input.setFoot(false);
		input.setFoot(true);
		expect(input.sampleFoot(16)).toMatchObject({ jump: false, up: false });
	});

	it('drops the presses made under a cover, and keeps what is still held (#3304)', () => {
		guardianInput();
		input.setMode('foot');
		input.pressHop();
		input.pressCrouch(true);
		input.dropPresses();
		const step = input.sampleFoot(16);
		expect(step.jump).toBe(false);
		expect(step.crouch).toBe(true);
	});

	it('jumps on the Jump button and crouches while Crouch is held, on foot only (#416, #971 S5)', () => {
		guardianInput();
		input.setMode('foot');
		expect(input.onFoot).toBe(true);
		input.pressHop();
		expect(input.sampleFoot(16).jump).toBe(true);
		expect(input.sampleFoot(16).jump).toBe(false);
		input.pressCrouch(true);
		expect(input.sampleFoot(16).crouch).toBe(true);
		input.pressCrouch(false);
		expect(input.sampleFoot(16).crouch).toBe(false);
		// Back in Battloid the button is the thruster hop again, and a held crouch is let go.
		input.pressCrouch(true);
		input.setMode('battloid');
		expect(input.onFoot).toBe(false);
		input.pressHop();
		expect(input.sampleStep(16).hop).toBe(true);
		input.setMode('foot');
		expect(input.sampleFoot(16).crouch).toBe(false);
		input.pressCrouch(true);
		input.setMode('guardian');
		input.pressCrouch(true);
		input.setMode('foot');
		expect(input.sampleFoot(16).crouch).toBe(false);
	});

	it('crouches a Battloid while C or the Crouch button is held, in the machine (#1108)', () => {
		guardianInput();
		input.setMode('battloid');
		expect(input.sampleStep(16).crouch).toBeUndefined();
		emit(canvas, 'keydown', { code: 'KeyC' });
		expect(input.sampleStep(16).crouch).toBe(true);
		expect(input.sampleStep(16).crouch).toBe(true);
		emit(canvas, 'keyup', { code: 'KeyC' });
		expect(input.sampleStep(16).crouch).toBeUndefined();
		input.pressCrouch(true);
		expect(input.sampleStep(16).crouch).toBe(true);
		input.pressCrouch(false);
		expect(input.sampleStep(16).crouch).toBeUndefined();
	});

	it('on foot, reads the pad in use, not an idle one the browser lists first (#3048)', () => {
		guardianInput();
		input.setFoot(true);
		const idle = pad(0);
		const poll = (used: ReturnType<typeof pad>) => {
			pads = [idle, used];
			input.pollFrame();
			return input.sampleFoot(16);
		};
		poll(pad(1));
		expect(poll(pad(1, 0, -1)).forward).toBeGreaterThan(0.5);
		const jump = () => {
			const used = pad(1);
			used.buttons[2] = { pressed: true, value: 1 };
			return poll(used).jump;
		};
		// Each press jumps once, with the pad let go in between.
		expect([jump(), jump(), poll(pad(1)).jump, jump()]).toEqual([true, false, false, true]);
	});

	it('in Guardian, the right stick of the pad in use tilts the view past an idle one (#3048)', () => {
		guardianInput();
		const used = pad(1);
		pads = [pad(0), used];
		input.pollFrame();
		used.axes[3] = -1;
		input.pollFrame();
		expect(input.lookTilt).toBeGreaterThan(0);
	});

	it('splits a touch screen: the left thumb runs, the right thumb looks', () => {
		guardianInput();
		input.setFoot(true);
		// The canvas spans x 20..220: the left half is under 120.
		emit(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 50, clientY: 80 });
		emit(canvas, 'pointermove', { pointerId: 1, clientX: 50, clientY: 60 });
		emit(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 180, clientY: 80 });
		emit(canvas, 'pointermove', { pointerId: 2, clientX: 190, clientY: 80 });
		const step = input.sampleFoot(16);
		expect(step.forward).toBeGreaterThan(0.5);
		expect(step.right).toBeCloseTo(0, 6);
		expect(step.turn).toBeGreaterThan(0);
	});

	it('presses what the reticle is on with Q, a click, RT or a still tap on the look half, once each (#577)', () => {
		guardianInput();
		input.setFoot(true);
		expect(input.sampleFoot(16).use).toBe(false);
		emit(canvas, 'keydown', { code: 'KeyQ' });
		expect(input.sampleFoot(16).use).toBe(true);
		expect(input.sampleFoot(16).use).toBe(false);
		// With the look held (the pointer locked), the left button presses.
		Object.assign(page, { pointerLockElement: canvas });
		emit(canvas, 'pointerdown', {
			pointerType: 'mouse',
			button: 0,
			pointerId: 9,
			clientX: 100,
			clientY: 50
		});
		expect(input.sampleFoot(16).use).toBe(true);
		Object.assign(page, { pointerLockElement: null });
		// A still tap on the look half presses; a drag there only looks.
		emit(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 180, clientY: 80 });
		emit(canvas, 'pointerup', { pointerType: 'touch', pointerId: 2, clientX: 180, clientY: 80 });
		expect(input.sampleFoot(16).use).toBe(true);
		emit(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 3, clientX: 150, clientY: 80 });
		emit(canvas, 'pointermove', { pointerId: 3, clientX: 200, clientY: 80 });
		emit(canvas, 'pointerup', { pointerType: 'touch', pointerId: 3, clientX: 200, clientY: 80 });
		expect(input.sampleFoot(16).use).toBe(false);
		// The right trigger, once a pull.
		const p = pad(0, 0, 0);
		p.buttons[7] = { pressed: true, value: 1 };
		pads = [p];
		input.pollFrame();
		input.pollFrame();
		expect(input.sampleFoot(16).use).toBe(true);
		input.pollFrame();
		expect(input.sampleFoot(16).use).toBe(false);
	});

	describe('the right half is the camera only; the radar is touched (#1477)', () => {
		// The radar's circle: top left, as #radar sits (x 30..130, y 40..140 is off the canvas's
		// right half, under 120).
		const radarBox = { left: 25, top: 35, width: 60, height: 60 };
		let radarShown = true;
		const radarAt = () => (radarShown ? radarBox : null);
		const footInput = () => {
			input.dispose();
			input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
				guardian: true,
				foot: true,
				radarAt
			});
			input.setFoot(true);
		};
		const finger = (type: string, id: number, x: number, y: number) =>
			emit(canvas, type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y });
		afterEach(() => {
			radarShown = true;
		});

		it('a look finger held still for 2 s never presses the radar, and then turns at the normal speed', () => {
			footInput();
			const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
			finger('pointerdown', 2, 180, 80);
			for (let t = 0; t <= 2000; t += 16) {
				clock.mockReturnValue(1000 + t);
				expect(input.sampleFoot(16).radar).toBe(false);
			}
			finger('pointermove', 2, 200, 80);
			const held = input.sampleFoot(16);
			expect(held.radar).toBe(false);
			finger('pointerup', 2, 200, 80);
			expect(input.sampleFoot(16).use).toBe(false);
			// The same drag from a fresh finger turns the same: no slowed look.
			finger('pointerdown', 3, 180, 80);
			finger('pointermove', 3, 200, 80);
			const fresh = input.sampleFoot(16);
			expect(held.turn).toBeGreaterThan(0);
			expect(held.turn).toBeCloseTo(fresh.turn, 12);
			finger('pointerup', 3, 200, 80);
			clock.mockRestore();
		});

		it('a still tap on the look half is still the Use press (#577)', () => {
			footInput();
			const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
			finger('pointerdown', 2, 180, 80);
			clock.mockReturnValue(1100);
			finger('pointerup', 2, 180, 80);
			expect(input.sampleFoot(16).use).toBe(true);
			clock.mockRestore();
		});

		it('a finger on the radar presses it for as long as it is down, and lets go on lift', () => {
			footInput();
			const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
			expect(input.sampleFoot(16).radar).toBe(false);
			finger('pointerdown', 4, 55, 65);
			for (let t = 0; t <= 2000; t += 100) {
				clock.mockReturnValue(1000 + t);
				const step = input.sampleFoot(16);
				expect(step.radar).toBe(true);
				// The radar's own press, not the Use.
				expect(step.use).toBe(false);
			}
			finger('pointerup', 4, 55, 65);
			const after = input.sampleFoot(16);
			expect(after.radar).toBe(false);
			expect(after.use).toBe(false);
			// A quick touch between two steps still reads as one step held.
			finger('pointerdown', 5, 55, 65);
			finger('pointerup', 5, 55, 65);
			expect(input.sampleFoot(16).radar).toBe(true);
			expect(input.sampleFoot(16).radar).toBe(false);
			clock.mockRestore();
		});

		it('a finger on the radar neither turns the camera nor runs, and leaves the other thumbs theirs', () => {
			footInput();
			finger('pointerdown', 4, 55, 65);
			finger('pointermove', 4, 110, 20);
			const step = input.sampleFoot(16);
			expect(step.radar).toBe(true);
			expect(step.turn).toBe(0);
			expect(step.tilt).toBe(0);
			expect(step.forward).toBe(0);
			expect(step.right).toBe(0);
			expect(input.pendingLook()).toEqual({ turn: 0, tilt: 0 });
			// The left thumb still runs and the right still looks while the radar is held.
			finger('pointerdown', 1, 60, 110);
			finger('pointermove', 1, 60, 90);
			finger('pointerdown', 2, 180, 80);
			finger('pointermove', 2, 190, 80);
			const both = input.sampleFoot(16);
			expect(both.radar).toBe(true);
			expect(both.forward).toBeGreaterThan(0.5);
			expect(both.turn).toBeGreaterThan(0);
		});

		it('the radar enlarged past the middle never takes a look finger on the right half', () => {
			footInput();
			// Grown to 3x from its top left corner: x 25..205 reaches past the middle (120).
			radarBox.width = radarBox.height = 180;
			try {
				finger('pointerdown', 4, 55, 65);
				finger('pointerdown', 2, 150, 110);
				finger('pointermove', 2, 170, 110);
				const step = input.sampleFoot(16);
				expect(step.radar).toBe(true);
				expect(step.turn).toBeGreaterThan(0);
				finger('pointerup', 4, 55, 65);
				expect(input.sampleFoot(16).radar).toBe(false);
			} finally {
				radarBox.width = radarBox.height = 60;
			}
		});

		it('a hidden radar takes no touch: the left half runs there', () => {
			footInput();
			radarShown = false;
			finger('pointerdown', 4, 55, 65);
			finger('pointermove', 4, 55, 45);
			const step = input.sampleFoot(16);
			expect(step.radar).toBe(false);
			expect(step.forward).toBeGreaterThan(0.5);
		});

		it('the keys and the pad still hold the radar as before', () => {
			footInput();
			emit(canvas, 'keydown', { code: 'KeyQ' });
			expect(input.sampleFoot(16).radar).toBe(true);
			expect(input.sampleFoot(16).radar).toBe(true);
			emit(canvas, 'keyup', { code: 'KeyQ' });
			expect(input.sampleFoot(16).radar).toBe(false);
			const p = pad(0, 0, 0);
			p.buttons[7] = { pressed: true, value: 1 };
			pads = [p];
			input.pollFrame();
			expect(input.sampleFoot(16).radar).toBe(true);
			p.buttons[7] = { pressed: false, value: 0 };
			input.pollFrame();
			expect(input.sampleFoot(16).radar).toBe(false);
		});
	});

	it('shows the frame the look’s travel before the step takes it, counted once (#1008)', () => {
		guardianInput();
		input.setFoot(true);
		Object.assign(page, { pointerLockElement: canvas });
		emit(canvas, 'pointermove', {
			pointerType: 'mouse',
			pointerId: 9,
			clientX: 100,
			clientY: 50,
			movementX: 40,
			movementY: -10
		});
		const seen = input.pendingLook();
		expect(seen.turn).toBeGreaterThan(0);
		expect(seen.tilt).toBeGreaterThan(0);
		// Looking does not take it: the next frame sees the same, and more travel adds on.
		expect(input.pendingLook()).toEqual(seen);
		const step = input.sampleFoot(16);
		expect(step.turn).toBeCloseTo(seen.turn, 12);
		expect(step.tilt).toBeCloseTo(seen.tilt, 12);
		expect(input.pendingLook()).toEqual({ turn: 0, tilt: 0 });
		// The arrows are a rate: the step's alone.
		emit(canvas, 'keydown', { code: 'ArrowRight' });
		expect(input.pendingLook()).toEqual({ turn: 0, tilt: 0 });
		Object.assign(page, { pointerLockElement: null });
		input.setFoot(false);
		expect(input.pendingLook()).toEqual({ turn: 0, tilt: 0 });
	});

	it('asks for raw mouse travel on getting out, and the plain lock where that is not supported (#1008)', async () => {
		const asked: unknown[] = [];
		let supported = true;
		Object.assign(canvas, {
			requestPointerLock(options?: unknown) {
				asked.push(options);
				return options && !supported
					? Promise.reject(Object.assign(new Error('no'), { name: 'NotSupportedError' }))
					: Promise.resolve();
			}
		});
		guardianInput();
		input.setFoot(true);
		expect(asked).toEqual([{ unadjustedMovement: true }]);
		input.setFoot(false);
		supported = false;
		asked.length = 0;
		input.setFoot(true);
		await Promise.resolve();
		await Promise.resolve();
		expect(asked).toEqual([{ unadjustedMovement: true }, undefined]);
		input.setFoot(false);
		delete (canvas as { requestPointerLock?: unknown }).requestPointerLock;
	});

	it('stands still off foot, whatever is held', () => {
		guardianInput();
		emit(canvas, 'keydown', { code: 'KeyW' });
		expect(input.sampleFoot(16)).toEqual({ forward: 0, right: 0, turn: 0, tilt: 0, sprint: false });
	});
});

describe('the right stick looks up and down in the machine (#546)', () => {
	const rightStick = (y: number) => {
		const p = pad(0);
		p.axes = [0, 0, 0, y];
		return p;
	};

	it('pushed up tilts the view up, pulled back tilts it down, with Guardian on', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
		pads = [rightStick(-1)];
		input.pollFrame();
		expect(input.lookTilt).toBeCloseTo(1, 9);
		pads = [rightStick(0.6)];
		input.pollFrame();
		expect(input.lookTilt).toBeLessThan(0);
		pads = [rightStick(0.05)];
		input.pollFrame();
		expect(input.lookTilt).toBe(0);
	});

	it('does nothing without Guardian, or on foot, where the look is the pilot’s', () => {
		pads = [rightStick(-1)];
		input.pollFrame();
		expect(input.lookTilt).toBe(0);
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		input.setFoot(true);
		input.pollFrame();
		expect(input.lookTilt).toBe(0);
	});

	it('switches device to gamepad when the right stick tilts vertically in Guardian or Battloid (#4580)', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
		input.setMode('battloid');
		emit(canvas, 'pointermove', { pointerType: 'mouse', clientX: 120, clientY: 60 });
		expect(input.device).toBe('mouse');
		expect(input.cursor).not.toBeNull();
		pads = [rightStick(-1)];
		input.pollFrame();
		expect(input.device).toBe('gamepad');
		expect(input.cursor).toBeNull();
		expect(input.lookTilt).toBeCloseTo(1, 9);
		// A stationary held right stick does not steal control back from a mouse click/move.
		emit(canvas, 'mousemove');
		expect(input.device).toBe('mouse');
		input.pollFrame();
		expect(input.device).toBe('mouse');
	});

	it('touch right thumb tilts look up and down in Guardian and Battloid, and holds when lifted (#4580)', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
		for (const mode of ['guardian', 'battloid'] as const) {
			input.setMode(mode);
			// Canvas is left=20, width=200 (mid=120), height=100 (radius=15).
			emit(canvas, 'pointerdown', {
				pointerType: 'touch',
				pointerId: 10,
				clientX: 180,
				clientY: 80
			});
			emit(canvas, 'pointermove', {
				pointerType: 'touch',
				pointerId: 10,
				clientX: 180,
				clientY: 65
			});
			input.sampleStep(16);
			const up = input.lookTilt;
			expect(up).toBeGreaterThan(0.9);
			emit(canvas, 'pointermove', {
				pointerType: 'touch',
				pointerId: 10,
				clientX: 180,
				clientY: 95
			});
			input.sampleStep(16);
			expect(input.lookTilt).toBeCloseTo(-up, 9);
			// Lifting the right thumb immediately returns tilt rate to 0 so the view stays put.
			emit(canvas, 'pointerup', { pointerType: 'touch', pointerId: 10, clientX: 180, clientY: 95 });
			expect(input.lookTilt).toBe(0);
			input.sampleStep(16);
			expect(input.lookTilt).toBe(0);
		}
		// In Fighter, on foot, or without Guardian, touch does not drive lookTilt.
		input.setMode('fighter');
		emit(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 11, clientX: 180, clientY: 80 });
		emit(canvas, 'pointermove', { pointerType: 'touch', pointerId: 11, clientX: 180, clientY: 60 });
		input.sampleStep(16);
		expect(input.lookTilt).toBe(0);
		emit(canvas, 'pointerup', { pointerType: 'touch', pointerId: 11, clientX: 180, clientY: 60 });
		input.setMode('battloid');
		input.setGuardian(false);
		emit(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 12, clientX: 180, clientY: 80 });
		emit(canvas, 'pointermove', { pointerType: 'touch', pointerId: 12, clientX: 180, clientY: 60 });
		input.sampleStep(16);
		expect(input.lookTilt).toBe(0);
		emit(canvas, 'pointerup', { pointerType: 'touch', pointerId: 12, clientX: 180, clientY: 60 });
	});
});

describe('strafing on the ground (#657)', () => {
	it("reads D as the fighter's yaw (#908) and the walker's strafe, never its turn", () => {
		emit(canvas, 'keydown', { code: 'KeyD' });
		expect(input.sampleStep(16)).toMatchObject({ yaw: 1, roll: 0, ground: { turn: 0, strafe: 1 } });
		emit(canvas, 'keyup', { code: 'KeyD' });
		emit(canvas, 'keydown', { code: 'KeyA' });
		expect(input.sampleStep(16)).toMatchObject({ yaw: -1, ground: { turn: 0, strafe: -1 } });
		// The arrows roll the fighter, and turn the walker.
		emit(canvas, 'keydown', { code: 'ArrowRight' });
		expect(input.sampleStep(16)).toMatchObject({ roll: 1, ground: { turn: 1, strafe: -1 } });
	});

	it("strafes on the pad's left stick and turns on its right stick", () => {
		const p = pad(0, 1);
		pads = [p];
		input.pollFrame();
		expect(input.sampleStep(16)).toMatchObject({ yaw: 1, ground: { turn: 0, strafe: 1 } });
		p.axes = [0, 0, -1, 0];
		input.pollFrame();
		expect(input.sampleStep(16)).toMatchObject({ yaw: 0, ground: { turn: -1, strafe: 0 } });
	});

	it('drag: the left half strafes and the right half turns', () => {
		withScheme('drag');
		touch('pointerdown', 1, 50, 60);
		touch('pointermove', 1, 65, 60);
		expect(input.sampleStep(16)).toMatchObject({ ground: { turn: 0, strafe: 1 } });
		touch('pointerdown', 2, 150, 60);
		touch('pointermove', 2, 135, 60);
		expect(input.sampleStep(16)).toMatchObject({ yaw: -1, ground: { turn: -1, strafe: 1 } });
	});

	it('with ?strafe=off reads no ground, so A and D turn the machine as before', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { strafe: false });
		// On its legs: out of Fighter, where A/D yaw (#908).
		input.setFighter(false);
		emit(canvas, 'keydown', { code: 'KeyD' });
		const step = input.sampleStep(16);
		expect(step.roll).toBe(1);
		expect(step.ground).toBeUndefined();
	});
});

describe('Battloid’s thruster hop (#705)', () => {
	beforeEach(() => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
	});

	it('Space hops once a press, in the step’s intent; a repeat is no press', () => {
		expect(emit(canvas, 'keydown', { code: 'Space' }).defaultPrevented).toBe(true);
		expect(input.sampleStep(16).hop).toBe(true);
		expect(input.sampleStep(16).hop).toBeUndefined();
		emit(canvas, 'keydown', { code: 'Space', repeat: true });
		expect(input.sampleStep(16).hop).toBeUndefined();
		emit(canvas, 'keyup', { code: 'Space' });
	});

	it('leaves Space to the page without Guardian, and to the pilot’s jump on foot', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement);
		expect(emit(canvas, 'keydown', { code: 'Space' }).defaultPrevented).toBe(false);
		expect(input.sampleStep(16).hop).toBeUndefined();
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
		input.setFoot(true);
		emit(canvas, 'keydown', { code: 'Space' });
		input.setFoot(false);
		expect(input.sampleStep(16).hop).toBeUndefined();
	});

	it('the pad’s X and the on-screen button hop too', () => {
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		p.buttons[2] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.sampleStep(16).hop).toBe(true);
		input.pollFrame();
		expect(input.sampleStep(16).hop).toBeUndefined();
		input.pressHop();
		expect(input.sampleStep(16).hop).toBe(true);
	});

	it('a reset forgets a press', () => {
		input.pressHop();
		input.clear();
		expect(input.sampleStep(16).hop).toBeUndefined();
	});
});

describe("the fighter's keys (#908)", () => {
	const fly = (code: string) => {
		emit(canvas, 'keydown', { code });
		const step = input.sampleStep(16);
		emit(canvas, 'keyup', { code });
		return { yaw: step.yaw, roll: step.roll };
	};

	it('rolls on the arrows and yaws on A/D in Fighter', () => {
		expect(fly('ArrowLeft')).toEqual({ yaw: 0, roll: -1 });
		expect(fly('ArrowRight')).toEqual({ yaw: 0, roll: 1 });
		expect(fly('KeyA')).toEqual({ yaw: -1, roll: 0 });
		expect(fly('KeyD')).toEqual({ yaw: 1, roll: 0 });
	});

	it('keeps the arrows turning and A/D on the table out of Fighter', () => {
		input.setFighter(false);
		expect(fly('ArrowRight')).toEqual({ yaw: 1, roll: 0 });
		expect(fly('KeyD')).toEqual({ yaw: 0, roll: 1 });
		input.setFighter(true);
		expect(fly('ArrowRight')).toEqual({ yaw: 0, roll: 1 });
	});

	it('flies the old way under ?fighterkeys=old', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { fighterKeys: false });
		expect(fly('ArrowRight')).toEqual({ yaw: 1, roll: 0 });
		expect(fly('KeyD')).toEqual({ yaw: 0, roll: 1 });
	});

	it('leaves the pad as it was: the stick yaws, the shoulders roll', () => {
		pads = [pad(0, 1)];
		input.pollFrame();
		expect(input.sampleStep(16)).toMatchObject({ yaw: 1, roll: 0 });
	});
});

describe('the drop press on foot (#918)', () => {
	beforeEach(() => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
	});

	it('G drops once a press (#924), on foot only; in the machine G stays the page’s', () => {
		expect(emit(canvas, 'keydown', { code: 'KeyG' }).defaultPrevented).toBe(false);
		expect(input.consumeDrop()).toBe(false);
		input.setFoot(true);
		expect(emit(canvas, 'keydown', { code: 'KeyG' }).defaultPrevented).toBe(true);
		expect(input.consumeDrop()).toBe(true);
		expect(input.consumeDrop()).toBe(false);
		emit(canvas, 'keydown', { code: 'KeyG', repeat: true });
		expect(input.consumeDrop()).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyG' });
	});

	it('the pad’s Y drops on foot and does not transform; in the machine it transforms', () => {
		input.setFoot(true);
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		p.buttons[3] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.consumeDrop()).toBe(true);
		p.buttons[3] = { pressed: false, value: 0 };
		input.pollFrame();
		expect(input.consumeTransform()).toBe(false);
		input.setFoot(false);
		p.buttons[3] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.consumeDrop()).toBe(false);
	});

	it('on the Cyclone the pad’s Y transforms and drops nothing, getting off with it held too (#2915)', () => {
		input.setFoot(true);
		input.setChanges(true);
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		p.buttons[3] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.transformDown).toBe(true);
		input.setChanges(false);
		input.pollFrame();
		expect(input.consumeDrop()).toBe(false);
		p.buttons[3] = { pressed: false, value: 0 };
		input.pollFrame();
		expect(input.consumeTransformUp()).toBe(true);
	});

	it('the on-screen Drop button drops; a reset or getting in forgets a press', () => {
		input.setFoot(true);
		input.pressDrop();
		expect(input.consumeDrop()).toBe(true);
		input.pressDrop();
		input.clear();
		expect(input.consumeDrop()).toBe(false);
		input.pressDrop();
		input.setFoot(false);
		expect(input.consumeDrop()).toBe(false);
	});

	it('`?usekey=old`: G is the Use again and V drops, never both on one key', () => {
		setUseKeyScheme('old');
		try {
			input.setFoot(true);
			emit(canvas, 'keydown', { code: 'KeyG' });
			emit(canvas, 'keyup', { code: 'KeyG' });
			expect(input.consumeDrop()).toBe(false);
			emit(canvas, 'keydown', { code: 'KeyV' });
			emit(canvas, 'keyup', { code: 'KeyV' });
			expect(input.consumeDrop()).toBe(true);
		} finally {
			setUseKeyScheme('new');
		}
	});

	it('F never drops', () => {
		input.setFoot(true);
		emit(canvas, 'keydown', { code: 'KeyF' });
		emit(canvas, 'keyup', { code: 'KeyF' });
		expect(input.consumeDrop()).toBe(false);
	});
});

describe('the Use key (#920)', () => {
	const onFoot = () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		input.setFoot(true);
	};
	afterEach(() => setUseKeyScheme('new'));

	it('F taps: a press let go before HOLD_MS is one tap, and no hold', () => {
		onFoot();
		emit(canvas, 'keydown', { code: 'KeyF' });
		input.sampleStep(100);
		expect(input.exitHeld()).toBe(false);
		emit(canvas, 'keyup', { code: 'KeyF' });
		input.sampleStep(16);
		expect(input.consumeExit()).toBe(true);
		expect(input.consumeExitTap()).toBe(true);
		expect(input.consumeExitTap()).toBe(false);
	});

	it('F held is a hold from HOLD_MS on, and its release is no tap', () => {
		onFoot();
		emit(canvas, 'keydown', { code: 'KeyF' });
		input.sampleStep(HOLD_MS - 16);
		expect(input.exitHeld()).toBe(false);
		input.sampleStep(16);
		expect(input.exitHeld()).toBe(true);
		emit(canvas, 'keyup', { code: 'KeyF' });
		input.sampleStep(16);
		expect(input.exitHeld()).toBe(false);
		expect(input.consumeExitTap()).toBe(false);
	});

	it("the Use's press fills toward a hold over HOLD_MS, for the lift's ring (#1842)", () => {
		onFoot();
		expect(input.useHoldFill()).toBe(0);
		emit(canvas, 'keydown', { code: 'KeyF' });
		input.sampleStep(HOLD_MS / 2);
		expect(input.useHoldFill()).toBeCloseTo(0.5, 6);
		expect(input.exitHeld()).toBe(false);
		input.sampleStep(HOLD_MS / 2);
		expect(input.useHoldFill()).toBe(1);
		expect(input.exitHeld()).toBe(true);
		emit(canvas, 'keyup', { code: 'KeyF' });
		input.sampleStep(16);
		expect(input.useHoldFill()).toBe(0);
	});

	it('a press and release between two steps still taps', () => {
		onFoot();
		emit(canvas, 'keydown', { code: 'KeyF' });
		emit(canvas, 'keyup', { code: 'KeyF' });
		input.sampleStep(16);
		expect(input.consumeExitTap()).toBe(true);
	});

	it('the pad’s B and the on-screen prompt tap and hold the same way', () => {
		onFoot();
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		p.buttons[1] = { pressed: true, value: 1 };
		input.pollFrame();
		input.sampleStep(HOLD_MS);
		expect(input.exitHeld()).toBe(true);
		p.buttons[1] = { pressed: false, value: 0 };
		input.pollFrame();
		input.sampleStep(16);
		expect(input.consumeExitTap()).toBe(false);
		input.pressExit();
		input.holdExit(true);
		input.sampleStep(50);
		input.holdExit(false);
		input.sampleStep(16);
		expect(input.consumeExitTap()).toBe(true);
	});

	it('on foot ↑/↓ run as W/S, and the parked machine’s throttle stays where it was', () => {
		onFoot();
		const before = input.throttle;
		emit(canvas, 'keydown', { code: 'ArrowUp' });
		expect(input.sampleFoot(16).forward).toBe(1);
		input.sampleStep(400);
		expect(input.throttle).toBe(before);
		emit(canvas, 'keyup', { code: 'ArrowUp' });
		emit(canvas, 'keydown', { code: 'ArrowDown' });
		expect(input.sampleFoot(16).forward).toBe(-1);
	});

	it('on their legs ↑/↓ walk as W/S; in Fighter they throttle', () => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, { guardian: true });
		input.setArmed(false, false);
		emit(canvas, 'keydown', { code: 'ArrowUp' });
		expect(input.sampleStep(400)).toMatchObject({ pitch: -1, throttle: 0.5 });
		input.setArmed(false, true);
		expect(input.sampleStep(400)).toMatchObject({ pitch: 0 });
		expect(input.throttle).toBeCloseTo(0.7);
	});

	it('`?usekey=old` puts back G, R/F throttle, the arrows pitching, E and the press alone', () => {
		setUseKeyScheme('old');
		onFoot();
		emit(canvas, 'keydown', { code: 'KeyF' });
		emit(canvas, 'keyup', { code: 'KeyF' });
		expect(input.consumeExit()).toBe(false);
		emit(canvas, 'keydown', { code: 'KeyG' });
		input.sampleStep(16);
		expect(input.consumeExit()).toBe(true);
		// Held at once, as before, and no tap.
		expect(input.exitHeld()).toBe(true);
		emit(canvas, 'keyup', { code: 'KeyG' });
		input.sampleStep(16);
		expect(input.consumeExitTap()).toBe(false);
		input.setFoot(false);
		emit(canvas, 'keydown', { code: 'KeyR' });
		expect(input.sampleStep(400).throttle).toBeCloseTo(0.7);
		emit(canvas, 'keyup', { code: 'KeyR' });
		emit(canvas, 'keydown', { code: 'ArrowUp' });
		expect(input.sampleStep(16).pitch).toBe(-1);
		emit(canvas, 'keyup', { code: 'ArrowUp' });
		emit(canvas, 'keydown', { code: 'KeyE' });
		emit(canvas, 'keyup', { code: 'KeyE' });
		expect(input.consumeTransform()).toBe(true);
	});
});

describe('the store on a pad (#1687)', () => {
	beforeEach(() => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
	});
	const press = (p: ReturnType<typeof pad>, button: number, down: boolean) => {
		p.buttons[button] = { pressed: down, value: down ? 1 : 0 };
		input.pollFrame();
	};

	it('on foot the d-pad moves the store cursor up and down its lines, and right buys, once a press (#1822)', () => {
		input.setFoot(true);
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		const tap = (button: number) => {
			press(p, button, true);
			press(p, button, true);
			press(p, button, false);
		};
		expect(input.storeCursor()).toBe(0);
		tap(15);
		expect(input.consumeBuy('swarm')).toBe(true);
		expect(input.consumeBuy('swarm')).toBe(false);
		tap(13);
		tap(13);
		expect(input.storeCursor()).toBe(2);
		tap(15);
		expect(input.consumeBuy('beacon')).toBe(true);
		// Up from the top wraps to the last line, armour plating.
		tap(12);
		tap(12);
		tap(12);
		expect(input.storeCursor()).toBe(STORE_ITEMS.length - 1);
		tap(15);
		expect(input.consumeBuy('armour')).toBe(true);
		for (const item of STORE_ITEMS) expect(input.consumeBuy(item)).toBe(false);
	});

	it('buys what the store there lists: 1 and 2, and the d-pad, at a truck on Earth (#2903)', () => {
		input.setFoot(true);
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		const tap = (button: number) => {
			press(p, button, true);
			press(p, button, false);
		};
		// Further down a depot's list than a truck's goes.
		tap(13);
		tap(13);
		tap(13);
		input.setStock(['tank', 'mines']);
		expect(input.storeCursor()).toBe(0);
		tap(15);
		expect(input.consumeBuy('tank')).toBe(true);
		tap(13);
		tap(15);
		expect(input.consumeBuy('mines')).toBe(true);
		tap(13);
		expect(input.storeCursor()).toBe(0);
		expect(input.consumeBuy('swarm')).toBe(false);
		// The same list said again leaves the cursor where it is.
		tap(13);
		input.setStock(['tank', 'mines']);
		expect(input.storeCursor()).toBe(1);
	});

	it('in the machine the d-pad buys nothing, and a press held on getting out needs a fresh one', () => {
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		press(p, 15, true);
		expect(input.consumeBuy('swarm')).toBe(false);
		input.setFoot(true);
		input.pollFrame();
		expect(input.consumeBuy('swarm')).toBe(false);
		press(p, 15, false);
		press(p, 15, true);
		expect(input.consumeBuy('swarm')).toBe(true);
	});

	it('Back is Ready, once a press, on foot or in the machine', () => {
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		press(p, 8, true);
		press(p, 8, true);
		expect(input.consumeReady()).toBe(true);
		expect(input.consumeReady()).toBe(false);
		press(p, 8, false);
		input.setFoot(true);
		press(p, 8, true);
		expect(input.consumeReady()).toBe(true);
	});
});

describe('split-screen touch controls (#2054)', () => {
	it('Guardian/Battloid: left half moves and strafes, right half turns and aims, both at once', () => {
		input.setFighter(false);
		// Left half (x < 150 on 300px canvas): push up to move forward, right to strafe.
		touch('pointerdown', 1, 80, 60);
		touch('pointermove', 1, 95, 45);
		// Right half (x >= 150): drag left and up to turn left and aim up.
		touch('pointerdown', 2, 220, 60);
		touch('pointermove', 2, 205, 45);
		const both = input.sampleStep(16);
		expect(both.pitch).toBe(-1); // negative pitch drives forward in guardian.ts
		expect(both.ground).toEqual({ turn: -1, strafe: 1 });
		expect(input.reticle).toEqual({ x: -1, y: -1 });

		// Lifting left finger stops movement while right finger keeps aiming.
		touch('pointerup', 1, 95, 45);
		const aimOnly = input.sampleStep(16);
		expect(aimOnly.pitch).toBe(0);
		expect(aimOnly.ground).toEqual({ turn: -1, strafe: 0 });
		expect(input.reticle).toEqual({ x: -1, y: -1 });

		// On-screen buttons (fire, transform) work without disturbing active sticks.
		input.pressFire(true);
		expect(input.firing).toBe(true);
		input.pressFire(false);
		touch('pointerup', 2, 205, 45);
		expect(input.sampleStep(16)).toMatchObject({
			pitch: 0,
			yaw: 0,
			ground: { turn: 0, strafe: 0 }
		});
	});

	it('Fighter (tilt off): left half throttles/boosts/rolls, right half pitches and yaws', () => {
		input.setFighter(true);
		touch('pointerdown', 1, 80, 60);
		touch('pointermove', 1, 95, 20);
		touch('pointerdown', 2, 220, 60);
		touch('pointermove', 2, 235, 45);
		const step = input.sampleStep(400);
		expect(step.boost).toBe(true);
		expect(step.throttle).toBeCloseTo(0.7);
		expect(step.roll).toBe(1);
		expect(step.yaw).toBe(1);
		expect(step.pitch).toBe(1);
		expect(input.reticle).toEqual({ x: 1, y: -1 });
	});
});

describe('the hand blaster’s press on foot (#2896)', () => {
	beforeEach(() => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		input.setFoot(true);
		input.setLeftFires(true);
		input.setBlaster(true);
		Object.assign(page, { pointerLockElement: canvas });
	});
	afterEach(() => {
		Object.assign(page, { pointerLockElement: null });
	});
	const click = () => {
		emit(canvas, 'pointerdown', { pointerType: 'mouse', button: 0 });
		emit(window, 'pointerup', { pointerType: 'mouse', button: 0 });
	};

	it('fires once a press of the left button (#3376), Z, the pad’s RB or Fire on touch', () => {
		click();
		expect([input.consumeShoot(), input.consumeShoot()]).toEqual([true, false]);
		emit(canvas, 'keydown', { code: 'KeyZ' });
		emit(canvas, 'keydown', { code: 'KeyZ', repeat: true });
		expect([input.consumeShoot(), input.consumeShoot()]).toEqual([true, false]);
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		p.buttons[5] = { pressed: true, value: 1 };
		input.pollFrame();
		input.pollFrame();
		expect([input.consumeShoot(), input.consumeShoot()]).toEqual([true, false]);
		input.pressFire(true);
		input.pressFire(false);
		expect([input.consumeShoot(), input.consumeShoot()]).toEqual([true, false]);
	});

	it('launches the armour’s missiles on the pad’s RB, and only jumps on X (#3299)', () => {
		const p = pad(0);
		pads = [p];
		input.pollFrame();
		p.buttons[2] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.consumeMissile()).toBe(false);
		expect(input.sampleFoot(16).jump).toBe(true);
		p.buttons[2] = { pressed: false, value: 0 };
		p.buttons[5] = { pressed: true, value: 1 };
		input.pollFrame();
		input.pollFrame();
		expect([input.consumeMissile(), input.consumeMissile()]).toEqual([true, false]);
		expect(input.sampleFoot(16).jump).toBe(false);
		// In the machine X launches, as ever.
		p.buttons[5] = { pressed: false, value: 0 };
		input.setFoot(false);
		input.pollFrame();
		p.buttons[2] = { pressed: true, value: 1 };
		input.pollFrame();
		expect(input.consumeMissile()).toBe(true);
	});

	it('leaves the suit’s radar button on the right button, Q and the right trigger', () => {
		click();
		expect(input.consumeShoot()).toBe(true);
		expect(input.sampleFoot(16).radar).toBe(false);
		emit(canvas, 'pointerdown', { pointerType: 'mouse', button: 2 });
		expect(input.sampleFoot(16).radar).toBe(true);
		emit(window, 'pointerup', { pointerType: 'mouse', button: 2 });
		expect(input.sampleFoot(16).radar).toBe(false);
		emit(canvas, 'keydown', { code: 'KeyQ' });
		expect(input.sampleFoot(16).radar).toBe(true);
		expect(input.consumeShoot()).toBe(false);
	});

	it('is nothing without the blaster, in the machine, or left over from before', () => {
		click();
		expect(input.consumeShoot()).toBe(true);
		input.setBlaster(false);
		click();
		expect(input.consumeShoot()).toBe(false);
		input.setBlaster(true);
		click();
		input.setFoot(false);
		expect(input.consumeShoot()).toBe(false);
		click();
		expect(input.consumeShoot()).toBe(false);
	});
});

describe('the mouse’s two buttons on foot (#3376)', () => {
	const button = (type: string, which: number, buttons: number) =>
		emit(type === 'pointerup' ? window : canvas, type, {
			pointerType: 'mouse',
			button: which,
			buttons
		});
	const lock = (on: boolean) => Object.assign(page, { pointerLockElement: on ? canvas : null });
	/** What main.ts says each frame, for the biome the pilot is in. */
	const biome = (earth: boolean) => {
		input.setLeftFires(earth);
		input.setBlaster(earth);
	};
	beforeEach(() => {
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		input.setFoot(true);
		lock(true);
	});
	afterEach(() => void lock(false));

	it('the right button holds the radar in the city and on Earth, until let go', () => {
		for (const earth of [false, true, false]) {
			biome(earth);
			button('pointerdown', 2, 2);
			expect(input.sampleFoot(16).radar, String(earth)).toBe(true);
			expect(input.sampleFoot(16)).toMatchObject({ radar: true, use: false });
			expect(input.consumeShoot()).toBe(false);
			button('pointerup', 2, 0);
			expect(input.sampleFoot(16).radar).toBe(false);
		}
	});

	it('a right click between two steps still reads for one', () => {
		button('pointerdown', 2, 2);
		button('pointerup', 2, 0);
		expect([input.sampleFoot(16).radar, input.sampleFoot(16).radar]).toEqual([true, false]);
	});

	it('the left button is the city’s radar and Earth’s trigger, after a change of biome too', () => {
		for (const earth of [false, true, false, true]) {
			biome(earth);
			button('pointerdown', 0, 1);
			expect(input.consumeShoot(), String(earth)).toBe(earth);
			expect(input.sampleFoot(16)).toMatchObject({ radar: !earth, use: true });
			button('pointerup', 0, 0);
		}
	});

	it('a left button held as the biome changes lets the radar go', () => {
		biome(false);
		button('pointerdown', 0, 1);
		biome(true);
		expect(input.sampleFoot(16).radar).toBe(false);
		expect(input.consumeShoot()).toBe(false);
	});

	it('the click that takes the mouse back after a menu neither fires nor opens the radar', () => {
		biome(true);
		lock(false);
		button('pointerdown', 0, 1);
		expect(input.firing).toBe(false);
		button('pointerup', 0, 0);
		button('pointerdown', 2, 2);
		expect(input.consumeMissile()).toBe(false);
		button('pointerup', 2, 0);
		expect(input.consumeShoot()).toBe(false);
		expect(input.sampleFoot(16)).toMatchObject({ radar: false, use: false });
	});

	it('reads one button pressed and let go while the other is down', () => {
		biome(true);
		// A second button comes as a pointermove that names it.
		button('pointerdown', 0, 1);
		expect(input.consumeShoot()).toBe(true);
		button('pointermove', 2, 3);
		expect(input.sampleFoot(16).radar).toBe(true);
		// A plain move names none.
		button('pointermove', -1, 3);
		expect(input.consumeShoot()).toBe(false);
		emit(window, 'pointermove', { pointerType: 'mouse', button: 2, buttons: 1 });
		expect(input.sampleFoot(16).radar).toBe(false);
		button('pointerup', 0, 0);
	});

	it('in the machine the right button is the missiles’ alone', () => {
		input.setFoot(false);
		button('pointerdown', 2, 2);
		expect(input.consumeMissile()).toBe(true);
		input.setFoot(true);
		expect(input.sampleFoot(16).radar).toBe(false);
	});
});

describe('pointer lock across menu open/close and unexpected unlock (#4585)', () => {
	function stubLock(grant = true) {
		let asks = 0;
		Object.assign(canvas, {
			requestPointerLock() {
				asks++;
				if (!grant)
					return Promise.reject(Object.assign(new Error('refused'), { name: 'SecurityError' }));
				Object.assign(page, { pointerLockElement: canvas });
				page.dispatchEvent(new Event('pointerlockchange'));
				return Promise.resolve();
			}
		});
		Object.assign(page, {
			pointerLockElement: null,
			exitPointerLock() {
				if (!(page as { pointerLockElement?: unknown }).pointerLockElement) return;
				Object.assign(page, { pointerLockElement: null });
				page.dispatchEvent(new Event('pointerlockchange'));
			}
		});
		return {
			asks: () => asks,
			setGrant: (next: boolean) => {
				grant = next;
			},
			dropExternally: () => {
				Object.assign(page, { pointerLockElement: null });
				page.dispatchEvent(new Event('pointerlockchange'));
			}
		};
	}

	afterEach(() => {
		Object.assign(page, { pointerLockElement: null });
		delete (canvas as { requestPointerLock?: unknown }).requestPointerLock;
		delete (page as { exitPointerLock?: unknown }).exitPointerLock;
	});

	it('re-locks on requestLook() so mouse turns at once and the very first click fires/uses', () => {
		const lock = stubLock(true);
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		input.setFoot(true);
		input.setLeftFires(true);
		input.setBlaster(true);
		expect(input.lookLocked).toBe(true);

		// Menu opens -> releases lock; menu closes -> requests lock back.
		input.releaseLook();
		expect(input.lookLocked).toBe(false);
		input.requestLook();
		expect(input.lookLocked).toBe(true);

		// Mouse turns immediately without needing a click first.
		emit(canvas, 'pointermove', { pointerType: 'mouse', movementX: 30, movementY: -10 });
		const looked = input.sampleFoot(16);
		expect(looked.turn).toBeGreaterThan(0);
		expect(looked.tilt).toBeGreaterThan(0);

		// The very first click after coming back fires and uses at once.
		emit(canvas, 'pointerdown', { pointerType: 'mouse', button: 0, buttons: 1 });
		expect(input.consumeShoot()).toBe(true);
		expect(input.sampleFoot(16).use).toBe(true);
		emit(window, 'pointerup', { pointerType: 'mouse', button: 0, buttons: 0 });
		expect(lock.asks()).toBe(2);
	});

	it('leaves lookLocked false when the browser refuses requestLook(), and never locks in machines or on touch', () => {
		const lock = stubLock(false);
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		input.setFoot(true);
		input.requestLook();
		expect(input.lookLocked).toBe(false);

		// In Fighter, Guardian and Battloid the mouse stays a free cursor.
		lock.setGrant(true);
		for (const mode of ['fighter', 'guardian', 'battloid'] as const) {
			input.setMode(mode);
			input.requestLook();
			expect(input.lookLocked, mode).toBe(false);
		}

		// On touch, requestLook() never locks the pointer (#1474).
		input.setFoot(true);
		emit(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 1, clientX: 50, clientY: 50 });
		emit(canvas, 'pointerup', { pointerType: 'touch', pointerId: 1, clientX: 50, clientY: 50 });
		expect(input.lookLocked).toBe(false);
		input.requestLook();
		expect(input.lookLocked).toBe(false);
	});

	it('fires onLookLost only when lock drops unexpectedly, never on intentional releases', () => {
		const lock = stubLock(true);
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		let lost = 0;
		input.setOnLookLost(() => lost++);
		input.setFoot(true);
		expect(input.lookLocked).toBe(true);

		// Intentional: menu, name entry, chat, Victory, MIA, Earth ending all call releaseLook().
		input.releaseLook();
		expect(lost).toBe(0);

		// Re-lock, then get back into the machine (setFoot(false)) -> intentional.
		input.requestLook();
		expect(input.lookLocked).toBe(true);
		input.setFoot(false);
		expect(lost).toBe(0);

		// Re-lock, then touch screen unlocks -> intentional.
		input.setFoot(true);
		expect(input.lookLocked).toBe(true);
		emit(canvas, 'pointerdown', { pointerType: 'touch', pointerId: 2, clientX: 50, clientY: 50 });
		emit(canvas, 'pointerup', { pointerType: 'touch', pointerId: 2, clientX: 50, clientY: 50 });
		expect(lost).toBe(0);

		// Switch back to mouse, lock, then browser drops lock (e.g. Esc) -> unexpected!
		emit(canvas, 'pointermove', { pointerType: 'mouse', clientX: 100, clientY: 50 });
		emit(canvas, 'pointerdown', { pointerType: 'mouse', button: 0, buttons: 1 });
		emit(window, 'pointerup', { pointerType: 'mouse', button: 0, buttons: 0 });
		// pointerdown on unlocked canvas locks when pointer === 'mouse'; wait out TOUCH_MOUSE_QUIET_MS via fresh input
		input.dispose();
		input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
			guardian: true,
			foot: true
		});
		input.setOnLookLost(() => lost++);
		input.setFoot(true);
		expect(input.lookLocked).toBe(true);
		lock.dropExternally();
		expect(lost).toBe(1);
	});
});

it('every device looks round in the Cyclone’s armour as it does on foot (#3395)', () => {
	const point = (type: string, fields: object) => emit(canvas, type, { pointerId: 1, ...fields });
	const stick = pad(0);
	stick.axes = [0, 0, 0.8, -0.6];
	const looks: Record<string, () => void> = {
		mouse: () => {
			Object.assign(page, { pointerLockElement: canvas });
			point('pointermove', { pointerType: 'mouse', button: -1, movementX: 40, movementY: -25 });
		},
		arrows: () => emit(canvas, 'keydown', { code: 'ArrowRight' }),
		pad: () => {
			pads = [stick];
			input.pollFrame();
		},
		touch: () => {
			const finger = { pointerType: 'touch', clientX: 170, clientY: 80 };
			point('pointerdown', finger);
			point('pointermove', { ...finger, clientX: 190, clientY: 65 });
		}
	};
	for (const [device, look] of Object.entries(looks)) {
		const [foot, armour] = [false, true].map((on) => {
			input.dispose();
			pads = [];
			Object.assign(page, { pointerLockElement: null });
			input = createFlightInput(canvas as unknown as HTMLCanvasElement);
			input.setFoot(true);
			input.setLeftFires(true);
			// As main.ts says it each frame, in armour.
			input.setChanges(on);
			input.setArmed(on);
			look();
			const { turn, tilt } = input.sampleFoot(16);
			return { turn, tilt };
		});
		expect(armour, device).toEqual(foot);
		expect(armour!.turn, device).toBeGreaterThan(0);
		// The arrows only turn: up and down run.
		if (device !== 'arrows') expect(armour!.tilt, device).toBeGreaterThan(0);
	}
	Object.assign(page, { pointerLockElement: null });
});
