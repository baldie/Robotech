/** The pads the browser reports now, none where it will not say. */
export function gamepads(): readonly (Gamepad | null)[] {
	try {
		return navigator.getGamepads?.() ?? [];
	} catch {
		// Embedded previews can disable the Gamepad API via Permissions Policy.
		return [];
	}
}
