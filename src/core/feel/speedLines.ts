/**
 * Hand-drawn speed lines (#270): at full boost, 12 to 20 hairlines flicker in
 * at the frame's edges, aimed at the fighter's vanishing point, redrawn on
 * twos like cels. Engine-free: when they show and where they lie; the canvas
 * is ui/hud/speedLines.
 *
 * Options > Experimental > Speed lines (`?speedlines=on`, the debug word).
 * #158: speed cues stay light and fine, so they are hairlines, sparse, edge-only.
 */

/** Off by default: on only with the Options toggle or `?speedlines=on`. */
export function pickSpeedLines(search: string): boolean {
	const raw = new URLSearchParams(search).get('speedlines')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/** They show above this share of the boost speed. */
export const SPEED_LINES_FROM = 0.9;
/** How many lines a cel holds. */
export const SPEED_LINES_MIN = 12;
export const SPEED_LINES_MAX = 20;
/** A cel is held for this many frames: redrawn on twos. */
export const SPEED_LINES_HOLD = 2;
/** Each line's length, as a share of the frame's diagonal. */
export const SPEED_LINE_LENGTH: readonly [number, number] = [0.08, 0.2];
/** The strokes' alpha. Their width is one device pixel, set where they are drawn. */
export const SPEED_LINE_ALPHA = 0.35;
/** Lines lie only beyond this share of the way from the frame's centre to its edge: the outer third. */
export const SPEED_LINES_INNER = 2 / 3;

/** Lines show while boosting above 90% of the boost speed, and never under reduced motion. */
export function speedLinesActive(
	boosting: boolean,
	speed: number,
	boostSpeed: number,
	reducedMotion: boolean
): boolean {
	return !reducedMotion && boosting && Math.abs(speed) > SPEED_LINES_FROM * boostSpeed;
}

export interface SpeedLine {
	/** Pixels from the frame's top left: the edge end, and the end toward the vanishing point. */
	readonly x0: number;
	readonly y0: number;
	readonly x1: number;
	readonly y1: number;
}

/** How far a point is from the centre toward the edge: 0 at the centre, 1 on the frame's edge. */
export function edgeShare(x: number, y: number, width: number, height: number): number {
	return Math.max(Math.abs(x / width - 0.5) * 2, Math.abs(y / height - 0.5) * 2);
}

/**
 * The bottom centre, where the afterburner's diamonds sit (#90): no line starts
 * or ends there. Shares of the frame.
 */
export function inDiamonds(x: number, y: number, width: number, height: number): boolean {
	return Math.abs(x / width - 0.5) < 0.2 && y / height > 0.7;
}

/**
 * One cel's lines. `vanish` is the vanishing point in pixels, null when it is
 * behind the camera (no lines then). `rand` gives [0, 1).
 */
export function speedLineCel(
	rand: () => number,
	width: number,
	height: number,
	vanish: { readonly x: number; readonly y: number } | null
): SpeedLine[] {
	if (!vanish || width <= 0 || height <= 0) return [];
	const count = SPEED_LINES_MIN + Math.floor(rand() * (SPEED_LINES_MAX - SPEED_LINES_MIN + 1));
	const diagonal = Math.hypot(width, height);
	const lines: SpeedLine[] = [];
	for (let tries = 0; lines.length < count && tries < count * 8; tries++) {
		// A point on the frame's edge, by perimeter.
		const along = rand() * 2 * (width + height);
		let x0: number;
		let y0: number;
		if (along < width) [x0, y0] = [along, 0];
		else if (along < width + height) [x0, y0] = [width, along - width];
		else if (along < 2 * width + height) [x0, y0] = [2 * width + height - along, height];
		else [x0, y0] = [0, 2 * (width + height) - along];
		const dx = vanish.x - x0;
		const dy = vanish.y - y0;
		const far = Math.hypot(dx, dy);
		if (far < 1) continue;
		let length =
			(SPEED_LINE_LENGTH[0] + rand() * (SPEED_LINE_LENGTH[1] - SPEED_LINE_LENGTH[0])) * diagonal;
		// Held to the outer third: shorten until its inner end is out there.
		let x1 = x0;
		let y1 = y0;
		for (let shrink = 0; shrink < 8; shrink++) {
			x1 = x0 + (dx / far) * length;
			y1 = y0 + (dy / far) * length;
			if (edgeShare(x1, y1, width, height) >= SPEED_LINES_INNER) break;
			length *= 0.75;
		}
		if (edgeShare(x1, y1, width, height) < SPEED_LINES_INNER) continue;
		if (inDiamonds(x0, y0, width, height) || inDiamonds(x1, y1, width, height)) continue;
		lines.push({ x0, y0, x1, y1 });
	}
	return lines;
}
