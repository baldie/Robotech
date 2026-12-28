import type { FootIntent } from '../onfoot/pilot';

export interface BrakeSlideTuning {
	readonly from: number;
	readonly turn: number;
}

/** Stub (#3587). */
export const BRAKE_SLIDE: BrakeSlideTuning = { from: 12.5, turn: 4.6 };

/** The back wheel loose, or gripping again after. */
export interface BrakeSlide {
	readonly side: 1 | -1;
	readonly left: number;
	readonly grips?: true;
}

export function pickBrakeSlide(_search: string): boolean {
	return false;
}

export function asksSlide(_intent: Pick<FootIntent, 'forward' | 'right' | 'gas'>): boolean {
	return false;
}
