/**
 * When the craft's merged copies are made (#2869). Leaving Fighter splits the
 * legs from the body and returning joins them again (#2311), so each copy is
 * made afresh. The live parts draw until the new pose settles, so none of that
 * is due in the frame the form changes: each copy takes a later frame of its own.
 */

/**
 * Frames left alone after the ask. The first two are the change's own long ones
 * (its live parts all drawing again), and the pose moves for far longer.
 */
export const HOLD_WAIT_FRAMES = 6;

export interface CraftHold {
	/** Makes every copy at once: a craft just fitted. */
	now(splitLegs: boolean): void;
	/** Asks for the copies with the legs split off or not; `step` makes them. */
	want(splitLegs: boolean): void;
	/** Once a frame, before `want`: makes the next copy that is not as asked. */
	step(): void;
}

export function createCraftHold(makers: readonly ((splitLegs: boolean) => void)[]): CraftHold {
	const made: (boolean | null)[] = makers.map(() => null);
	let wanted: boolean | null = null;
	let wait = 0;
	const make = (i: number, splitLegs: boolean) => {
		makers[i]!(splitLegs);
		made[i] = splitLegs;
	};
	return {
		now(splitLegs) {
			wanted = splitLegs;
			wait = 0;
			for (let i = 0; i < makers.length; i++) make(i, splitLegs);
		},
		want(splitLegs) {
			if (splitLegs !== wanted) wait = HOLD_WAIT_FRAMES;
			wanted = splitLegs;
		},
		step() {
			if (wanted === null || wait-- > 0) return;
			const i = made.findIndex((split) => split !== wanted);
			if (i >= 0) make(i, wanted);
		}
	};
}
