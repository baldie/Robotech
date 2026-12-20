/**
 * Seat colours (#1556, spec section 7.1): the first five in join order are
 * red, blue, green, yellow and purple. A seat takes the lowest one free, and
 * frees it when it goes. Player marks, never a named pilot's livery.
 */
import { SEAT_COLOURS } from '../../livery/colours';

export { SEAT_COLOURS };

/**
 * The colour for a new seat: the lowest of the five not in `taken`. Past five
 * (the generated colours are a later phase) the five go round again.
 */
export function pickColour(taken: readonly string[], wanted?: string): string {
	if (wanted && SEAT_COLOURS.some((c) => c.hex === wanted) && !taken.includes(wanted)) {
		return wanted;
	}
	const free = SEAT_COLOURS.find((c) => !taken.includes(c.hex));
	return (free ?? SEAT_COLOURS[taken.length % SEAT_COLOURS.length]!).hex;
}
