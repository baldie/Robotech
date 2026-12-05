import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createFlightInput } from './flightInput';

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
	hasFocus: () => true
});
let pads: (ReturnType<typeof pad> | null)[];
let input: ReturnType<typeof createFlightInput>;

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

it('holds the offset mouse turn through frames until recentered or the pointer leaves', () => {
	emit(canvas, 'mousemove', { clientX: 170, clientY: 55 });
	expect(input.reticle).toEqual({ x: 0.5, y: -0.5 });
	for (let i = 0; i < 4; i++) {
		input.pollFrame();
		expect(input.sampleStep(16)).toMatchObject({ yaw: 0.5, pitch: 0.5 });
	}
	emit(canvas, 'mousemove', { clientX: 120, clientY: 80 });
	expect(input.sampleStep(16).yaw).toBe(0);
	emit(canvas, 'mousemove', { clientX: 220, clientY: 80 });
	emit(canvas, 'mouseleave');
	expect(input.sampleStep(16).yaw).toBe(0);
});

it('accumulates throttle only on steps, and clears held flight keys when focus leaves', () => {
	for (const code of ['KeyW', 'KeyD', 'ShiftLeft', 'ArrowUp']) emit(canvas, 'keydown', { code });
	input.pollFrame();
	input.pollFrame();
	expect(input.throttle).toBe(0.5);
	expect(input.sampleStep(400)).toMatchObject({ throttle: 0.7, pitch: 1, roll: 1, boost: true });
	emit(canvas, 'blur');
	page.activeElement = new EventTarget();
	expect(input.sampleStep(400)).toEqual({ throttle: 0.7, pitch: 0, yaw: 0, roll: 0, boost: false });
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
		pitch: 1,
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
	expect(input.sampleStep(16).yaw).toBe(-0.5);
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
