/**
 * A limit on how many pixels a phone or tablet draws (#3365, `?drawcap=on`,
 * off by default): `view`. The game draws a pixel for each CSS pixel, so a
 * phone showing a very large page (Chrome's desktop site) draws up to 12
 * times what the same phone does on its usual page. Past the limit, the scene
 * is drawn smaller and the browser stretches it; the HUD is DOM, so it stays
 * sharp. A usual phone page (about 0.33 million) is far below it.
 */

/**
 * About 822x1602, the largest page David's phone has been captured on (#2811)
 * with its middle frame near 60 a second.
 */
export const DRAW_CAP_PIXELS = 1_320_000;

/** `?drawcap=on` (#3365): `view`. */
export function pickDrawCap(search: string): boolean {
	return new URLSearchParams(search).get('drawcap')?.trim().toLowerCase() === 'on';
}

/** CSS pixels to one drawn pixel, each way (Babylon's hardware scaling level): 1 up to the limit. */
export function drawScale(width: number, height: number, cap = DRAW_CAP_PIXELS): number {
	return Math.max(1, Math.sqrt((width * height) / cap));
}
