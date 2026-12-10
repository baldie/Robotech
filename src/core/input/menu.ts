import { PAD, PAD_AXES, type PadAction } from './bindings';

/**
 * Menu intents (#99): what a menu needs from any device, beside the flight
 * `InputIntent`. Keyboard menus mostly get these from the browser (Tab, Enter,
 * Esc); a gamepad gets them from `createPadMenu`.
 */
export type MenuIntent = 'up' | 'down' | 'confirm' | 'back' | 'menu';

/** How far the stick must lean to count as a press, and back to release. */
const STICK_PRESS = 0.6;
const STICK_RELEASE = 0.3;

interface PadLike {
	connected?: boolean;
	mapping?: string;
	axes: readonly number[];
	buttons: readonly { pressed: boolean }[];
}

/**
 * Turns polled gamepads into fresh menu intents: a held button or stick fires
 * once, on the press. Polled every frame, open or not, so a button already down
 * when the menu opens (Start, which opened it) is not read as a second press.
 */
export function createPadMenu() {
	const held = new Set<MenuIntent>();
	return {
		poll(pads: readonly (PadLike | null)[]): MenuIntent[] {
			const down = new Set<MenuIntent>();
			const any = (action: PadAction) =>
				pads.some((pad) => PAD[action].some((i) => usable(pad) && pad.buttons[i]?.pressed));
			for (const intent of ['confirm', 'back', 'menu', 'up', 'down'] as const) {
				if (any(intent)) down.add(intent);
			}
			for (const pad of pads) {
				if (!usable(pad)) continue;
				const y = pad.axes[PAD_AXES.pitch] ?? 0;
				const limit = (intent: MenuIntent) => (held.has(intent) ? STICK_RELEASE : STICK_PRESS);
				if (y <= -limit('up')) down.add('up');
				if (y >= limit('down')) down.add('down');
			}
			const fresh = [...down].filter((intent) => !held.has(intent));
			held.clear();
			for (const intent of down) held.add(intent);
			return fresh;
		}
	};
}

/** A grid's intents (#517): the four ways across it, take and put away. */
export type GridIntent = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back';

/**
 * Turns polled gamepads into fresh grid intents, as `createPadMenu` does for a
 * list: the d-pad or the left stick each way, A to take, and B alone to put
 * away (Start is the menu's). Polled every frame, shown or not, so a button
 * already held (A sprinting up to it) is not read as a press.
 */
export function createPadGrid() {
	const held = new Set<GridIntent>();
	return {
		poll(pads: readonly (PadLike | null)[]): GridIntent[] {
			const down = new Set<GridIntent>();
			const any = (buttons: readonly number[]) =>
				pads.some((pad) => buttons.some((i) => usable(pad) && pad.buttons[i]?.pressed));
			if (any(PAD.confirm)) down.add('confirm');
			if (any(PAD.exit)) down.add('back');
			for (const way of ['up', 'down', 'left', 'right'] as const) if (any(PAD[way])) down.add(way);
			const limit = (intent: GridIntent) => (held.has(intent) ? STICK_RELEASE : STICK_PRESS);
			for (const pad of pads) {
				if (!usable(pad)) continue;
				const x = pad.axes[PAD_AXES.yaw] ?? 0;
				const y = pad.axes[PAD_AXES.pitch] ?? 0;
				if (y <= -limit('up')) down.add('up');
				if (y >= limit('down')) down.add('down');
				if (x <= -limit('left')) down.add('left');
				if (x >= limit('right')) down.add('right');
			}
			const fresh = [...down].filter((intent) => !held.has(intent));
			held.clear();
			for (const intent of down) held.add(intent);
			return fresh;
		}
	};
}

function usable(pad: PadLike | null): pad is PadLike {
	return !!pad && pad.connected !== false && pad.mapping === 'standard';
}

/** The next focus index for up/down, wrapping at the ends. */
export function stepFocus(index: number, count: number, intent: 'up' | 'down'): number {
	if (count <= 0) return -1;
	if (index < 0) return intent === 'down' ? 0 : count - 1;
	return (index + (intent === 'down' ? 1 : -1) + count) % count;
}
