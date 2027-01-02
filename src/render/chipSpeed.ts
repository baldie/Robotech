/**
 * How fast the device's chip runs just now (#4561): a small fixed sum, timed. A
 * phone that heats up slows its chip, and then the sum takes longer though the
 * game does no more than it did. On David's own devices only (ui/timings).
 */

/** About 0.3 ms on a fast machine: it must stay under 0.5 on a hot phone, as it runs between two frames. */
const ROUNDS = 150_000;

/** The same whole-number work every time; nothing is allocated. */
export function chipSum(): number {
	let x = 0x2545f491;
	for (let i = 0; i < ROUNDS; i++) {
		x ^= x << 13;
		x ^= x >>> 17;
		x ^= x << 5;
	}
	return x & 0xffff;
}

/** One run of it, ms. */
export function timeChip(now: () => number = () => performance.now()): number {
	const began = now();
	const sum = chipSum();
	const took = now() - began;
	// The sum is never 0. Asked, so that no compiler may leave the work out.
	return sum === 0 ? Number.NaN : took;
}
