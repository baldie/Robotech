/** Zentraedi crossfire (#2742): typed stubs, for the tests to fail against. */
export interface CrossfireTuning {
	/** What one pulse round takes off the foe it strikes, its shield first. */
	readonly damage: number;
}

export const CROSSFIRE: CrossfireTuning = { damage: 0 };

export function pickCrossfire(_search: string): CrossfireTuning | null {
	return null;
}
