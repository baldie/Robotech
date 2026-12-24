import { PAD, PAD_AXES, type PadAction } from './bindings';

/**
 * Menu intents (#99): what a menu needs from any device, beside the flight
 * `InputIntent`. Keyboard menus mostly get these from the browser (Tab, Enter,
 * Esc); a gamepad gets them from `createPadMenu`.
 */
export type MenuIntent = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'menu';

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
			for (const intent of ['confirm', 'back', 'menu', 'up', 'down', 'left', 'right'] as const) {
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

function usable(pad: PadLike | null): pad is PadLike {
	return !!pad && pad.connected !== false && pad.mapping === 'standard';
}

/** The next focus index for up/down, wrapping at the ends. */
export function stepFocus(index: number, count: number, intent: 'up' | 'down'): number {
	if (count <= 0) return -1;
	if (index < 0) return intent === 'down' ? 0 : count - 1;
	return (index + (intent === 'down' ? 1 : -1) + count) % count;
}
