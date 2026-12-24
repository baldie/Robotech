/**
 * How often each source (a wounded foe by number, a cutscene muzzle) may puff
 * (#2925). Engine-free so a test can drive it; `main.ts` holds one per kind.
 */
export interface Spacing {
	/** True, and stamps `now`, when `key` is due at `now`. */
	due(key: number, now: number): boolean;
	/** A new run starts its clock at 0 and numbers its foes again: forget every stamp. */
	reset(): void;
}

export function createSpacing(everyMs: number): Spacing {
	const last: number[] = [];
	return {
		due(key, now) {
			if (now - (last[key] ?? -Infinity) < everyMs) return false;
			last[key] = now;
			return true;
		},
		reset() {
			// Not yet: the stamps outlive the run (#2925).
		}
	};
}
