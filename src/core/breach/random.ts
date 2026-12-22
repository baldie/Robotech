/** Mulberry32: a small seeded generator, so the wound is the same hole every run. */
export function seeded(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * One draw of `seeded`'s generator from its state as a plain number: the
 * value, and the state for the next. For a record that must carry its own
 * place in the sequence (#2425): `seeded(n)`'s first value is `drawFrom(n >>> 0)`'s.
 */
export function drawFrom(state: number): { readonly value: number; readonly next: number } {
	const next = (state + 0x6d2b79f5) >>> 0;
	let t = next;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, next };
}
