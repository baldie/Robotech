/**
 * Seat colours (#1556, spec section 7.1): the first five in join order are
 * red, blue, green, yellow and purple. A seat takes the lowest one free, and
 * frees it when it goes. Player marks, never a named pilot's livery.
 */
export const SEAT_COLOURS: readonly { readonly name: string; readonly hex: string }[] = [
	{ name: 'red', hex: '#d8322c' },
	{ name: 'blue', hex: '#2f6fe0' },
	{ name: 'green', hex: '#3aa655' },
	{ name: 'yellow', hex: '#e8c22e' },
	{ name: 'purple', hex: '#8a4fd6' }
];

/**
 * The colour for a new seat: the lowest of the five not in `taken`. Past five
 * (the generated colours are a later phase) the five go round again.
 */
export function pickColour(taken: readonly string[]): string {
	const free = SEAT_COLOURS.find((c) => !taken.includes(c.hex));
	return (free ?? SEAT_COLOURS[taken.length % SEAT_COLOURS.length]!).hex;
}
