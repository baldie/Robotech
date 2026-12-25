/** What a gamepad says of itself, as `navigator.getGamepads` gives it. */
export interface PadId {
	readonly id: string;
	readonly mapping: string;
	readonly connected: boolean;
}

/** Stub: the menu says nothing of the pads yet (#3048). */
export function padLine(_pads: readonly (PadId | null)[]): string {
	return '';
}
