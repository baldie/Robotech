import { standardPad } from '../../core/input/padLayouts';

/**
 * The pads the browser reports now, none where it will not say. The one place
 * they are polled, so every reader (flight, the menus, the name entry) gets a
 * pad of known layout as a standard one (#3256).
 */
export function gamepads(): readonly (Gamepad | null)[] {
	try {
		return Array.from(navigator.getGamepads?.() ?? [], (pad) => pad && standardPad(pad));
	} catch {
		// Embedded previews can disable the Gamepad API via Permissions Policy.
		return [];
	}
}
