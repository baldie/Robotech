import type { LineUp } from '../../core/nudge/lines';

/** A box on screen, px. */
export interface Rect {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

export interface LineLook {
	readonly text: string;
	/** Blinks twice as it comes, the marker with it (unless motion is reduced). */
	readonly flash: boolean;
}

export function lineLook(line: LineUp | null): LineLook | null {
	void line;
	return null;
}

/** Whether the line stands under its place: what is chased is behind it there. `low` is where it stood. */
export function dodges(place: Rect, target: Rect | null, low: boolean): boolean {
	void place;
	void target;
	void low;
	return false;
}
