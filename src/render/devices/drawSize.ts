/**
 * A limit on how many pixels a phone or tablet draws (#3365, on by default
 * there since David's A on #3399, `?drawcap=off` turns it off): `view`. The game draws a pixel for each CSS pixel, so a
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

/**
 * Whether the limit applies (#3365, #3399): on for a phone or tablet (`lowPower`,
 * any coarse pointer) and never on a desktop computer, whatever the link says.
 * `?drawcap=off` turns it off, to compare captures; `?drawcap=on` is the default
 * and still works from an old link. `view`.
 */
export function pickDrawCap(search: string, lowPower: boolean): boolean {
	const word = new URLSearchParams(search).get('drawcap')?.trim().toLowerCase();
	return lowPower && word !== 'off';
}

/** CSS pixels to one drawn pixel, each way (Babylon's hardware scaling level): 1 up to the limit. */
export function drawScale(width: number, height: number, cap = DRAW_CAP_PIXELS): number {
	return Math.max(1, Math.sqrt((width * height) / cap));
}
