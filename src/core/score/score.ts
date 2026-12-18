/** The high score (#1589): stub, the formula lands after its tests. */
export interface ScoreInputs {
	readonly kills: number;
	readonly worth: number;
	readonly ms: number;
}

export function scoreOf(_: ScoreInputs): number {
	return 0;
}

export const SCORE = { perKill: 1000 } as const;
