/**
 * A pad the browser gives no standard mapping, whose layout is known (#3256):
 * the Retroid Pocket's built-in "Xbox Wireless Controller", as Chrome on Android
 * reports it, plays as a standard pad does in flight, the menus and the name entry.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPadMenu } from '../../core/input/menu';
import { createNameEntry } from '../../ui/hud/nameEntry';
import { createPadReplay } from '../../ui/hud/replay';
import { padLine } from '../../ui/settings/padLine';
import { createFlightInput } from './flightInput';
import { gamepads } from './gamepads';

const RETROID = 'Xbox Wireless Controller (Vendor: 2022 Product: 3002)';

type Presses = Readonly<Record<number, number>>;
const buttons = (count: number, pressed: Presses) =>
	Array.from({ length: count }, (_, i) => ({
		pressed: (pressed[i] ?? 0) > 0.1,
		touched: (pressed[i] ?? 0) > 0,
		value: pressed[i] ?? 0
	}));
const standard = (pressed: Presses = {}, axes = [0, 0, 0, 0]) => ({
	id: 'Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)',
	index: 0,
	connected: true,
	mapping: 'standard',
	axes,
	buttons: buttons(17, pressed)
});
/**
 * Chromium's `UnknownGamepadMappings` for Android: the first 17 buttons and 4
 * axes, then the device's spare ones (M1 and M2, a trigger's second axis).
 */
const retroid = (pressed: Presses = {}, axes = [0, 0, 0, 0]) => ({
	id: RETROID,
	index: 0,
	connected: true,
	mapping: '',
	axes: [...axes, -1],
	buttons: buttons(19, pressed)
});
type Make = typeof standard;

let pads: ReturnType<Make>[] = [];
const plug = (...now: ReturnType<Make>[]) => {
	pads = now;
	vi.stubGlobal('navigator', { getGamepads: () => pads });
};
afterEach(() => vi.unstubAllGlobals());

/** Every button on its own, half and whole, and each stick each way. */
const STATES: [Presses, number[]?][] = [
	[{}],
	...Array.from({ length: 17 }, (_, i): [Presses] => [{ [i]: 1 }]),
	[{ 6: 0.4 }],
	[{ 7: 0.4 }],
	...[0, 1, 2, 3].flatMap((axis) =>
		[-1, 0.5].map((v): [Presses, number[]] => [
			{},
			[0, 0, 0, 0].map((_, i) => (i === axis ? v : 0))
		])
	)
];

function fly(make: Make, seat: 'fighter' | 'guardian' | 'foot') {
	class Canvas extends EventTarget {
		getBoundingClientRect() {
			return { left: 0, top: 0, width: 200, height: 100 };
		}
		focus() {}
	}
	const canvas = new Canvas();
	vi.stubGlobal(
		'document',
		Object.assign(new EventTarget(), { activeElement: canvas, hidden: false, hasFocus: () => true })
	);
	vi.stubGlobal('window', new EventTarget());
	const input = createFlightInput(canvas as unknown as HTMLCanvasElement, {
		guardian: seat !== 'fighter'
	});
	input.setArmed(true, seat === 'fighter');
	input.setFoot(seat === 'foot');
	const poll = (...state: [Presses, number[]?]) => {
		plug(make(...state));
		input.pollFrame();
		return {
			step: input.sampleStep(16),
			foot: seat === 'foot' ? input.sampleFoot(16) : null,
			device: input.device,
			tilt: input.lookTilt,
			transform: input.consumeTransform(),
			transformDown: input.transformDown,
			exitDown: input.exitDown()
		};
	};
	const seen = STATES.map((state) => [poll(...state), poll({})]);
	input.dispose();
	return seen;
}

describe('a known pad without the standard mapping (#3256)', () => {
	it.each(['fighter', 'guardian', 'foot'] as const)('flies as a standard pad: %s', (seat) => {
		expect(fly(retroid, seat)).toEqual(fly(standard, seat));
	});

	it('works the menus: every intent, by button and by stick', () => {
		const run = (make: Make) => {
			const menu = createPadMenu();
			return STATES.map((state) => {
				plug(make(...state));
				const fresh = menu.poll(gamepads());
				plug(make());
				menu.poll(gamepads());
				return fresh;
			});
		};
		const said = run(standard);
		expect(new Set(said.flat())).toEqual(new Set(['confirm', 'back', 'menu', 'up', 'down']));
		expect(run(retroid)).toEqual(said);
	});

	it('enters a name: the letters turn and move, X deletes, B skips', () => {
		const run = (make: Make) => {
			const el = () => ({
				...{ hidden: false, value: '', textContent: '', selectionStart: 0, dataset: {} },
				...{ classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {} },
				...{ addEventListener() {}, append() {}, focus() {}, select() {} },
				type: '',
				setSelectionRange(at: number) {
					this.selectionStart = at;
				}
			});
			const made: ReturnType<typeof el>[] = [];
			const page = {
				createElement: () => (made.push(el()), made.at(-1)),
				body: el(),
				activeElement: null as unknown
			};
			vi.stubGlobal('document', page);
			vi.stubGlobal('localStorage', { getItem: () => 'RICK', setItem() {} });
			let skipped = 0;
			const entry = createNameEntry(el() as unknown as HTMLElement, {
				saved: async () => null,
				skipped: () => void skipped++
			});
			entry.show({ score: 1, kills: 1, ms: 1 });
			const field = made.find((e) => e.type === 'text')!;
			page.activeElement = field;
			const press = (...state: [Presses, number[]?]) => {
				plug(make(...state));
				entry.pollPads(gamepads());
				plug(make());
				entry.pollPads(gamepads());
				return [field.value, field.selectionStart, skipped];
			};
			return [
				press({ 12: 1 }),
				press({ 15: 1 }),
				press({}, [1, 0, 0, 0]),
				press({ 13: 1 }),
				press({ 14: 1 }),
				press({ 2: 1 }),
				press({ 1: 1 })
			];
		};
		const said = run(standard);
		expect(said.at(-1)).toEqual([expect.not.stringMatching(/^RICK$/), expect.any(Number), 1]);
		expect(run(retroid)).toEqual(said);
	});

	it('is ready on the menu’s line, under its own name', () => {
		plug(retroid());
		expect(padLine(gamepads())).toBe(`${RETROID}: ready`);
	});

	it('launches and replays on A and Start as before', () => {
		for (const button of [0, 9]) {
			plug(retroid({ [button]: 1 }));
			expect(createPadReplay().pressed(gamepads())).toBe(true);
		}
	});
});

describe('a pad whose layout is not known (#3048)', () => {
	const unknown = (over: object) => {
		plug({ ...retroid({ 0: 1 }), ...over });
		expect(padLine(gamepads())).toMatch(/cannot read/);
		expect(createPadMenu().poll(gamepads())).toEqual([]);
	};
	it('another id is left alone', () => {
		unknown({ id: 'USB Joystick (Vendor: 0079 Product: 0006)' });
		unknown({ id: 'Xbox Wireless Controller (Vendor: 045e Product: 02e0)' });
		// The ids under another name, and with Firefox's way of writing them.
		unknown({ id: 'Retroid Pocket Controller (Vendor: 2022 Product: 3002)' });
		unknown({ id: '2022-3002-Xbox Wireless Controller' });
	});
	it('the same id in another shape is another layout: desktop Linux’s raw 11 buttons and 8 axes', () => {
		unknown({ buttons: buttons(11, { 0: 1 }), axes: Array(8).fill(0) });
	});
});
