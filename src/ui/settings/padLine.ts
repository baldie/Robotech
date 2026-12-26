/** What a gamepad says of itself, as `navigator.getGamepads` gives it. */
export interface PadId {
	readonly id: string;
	readonly mapping: string;
	readonly connected: boolean;
}

/**
 * The menu's line on the gamepads the browser reports (#3048), one a line, ''
 * with none. The game reads only a pad with the browser's standard mapping, or one
 * put into it because its layout is known (core/input/padLayouts, #3256): any
 * other has its buttons and sticks in an order nobody knows, and was passed over
 * without a word, which looked like a pad the game never saw.
 */
export function padLine(pads: readonly (PadId | null)[]): string {
	return pads
		.filter((pad) => pad?.connected)
		.map((pad) => {
			const name = pad!.id || 'Unnamed gamepad';
			return pad!.mapping === 'standard'
				? `${name}: ready`
				: `${name}: this browser does not know its button layout, so the game cannot read it. Another browser may`;
		})
		.join('\n');
}
