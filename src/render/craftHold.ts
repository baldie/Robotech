/**
 * When the craft's merged copies are made (#2869). Leaving Fighter splits the
 * legs from the body and returning joins them again (#2311), so each copy is
 * made afresh. The live parts draw until the new pose settles, so none of that
 * is due in the frame the form changes: each copy takes a later frame of its own.
 */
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
	const make = (i: number, splitLegs: boolean) => {
		makers[i]!(splitLegs);
		made[i] = splitLegs;
	};
	return {
		now(splitLegs) {
			wanted = splitLegs;
			for (let i = 0; i < makers.length; i++) make(i, splitLegs);
		},
		want(splitLegs) {
			wanted = splitLegs;
		},
		step() {
			if (wanted === null) return;
			const i = made.findIndex((split) => split !== wanted);
			if (i >= 0) make(i, wanted);
		}
	};
}
