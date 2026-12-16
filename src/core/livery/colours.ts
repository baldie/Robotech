/**
 * The five seat colours (#1556, spec section 7.1), in join order: red, blue,
 * green, yellow and purple. Player marks, never a named pilot's livery.
 *
 * Here, not in core/net/mp, so single player's livery (./livery, #1578) can
 * read them without pulling the multiplayer stack into the boot chunk
 * (render/mp/mp.test).
 */
export const SEAT_COLOURS = [
	{ name: 'red', hex: '#d8322c' },
	{ name: 'blue', hex: '#2f6fe0' },
	{ name: 'green', hex: '#3aa655' },
	{ name: 'yellow', hex: '#e8c22e' },
	{ name: 'purple', hex: '#8a4fd6' }
] as const satisfies readonly { readonly name: string; readonly hex: string }[];
