/**
 * Seven-segment numerals for the cel-cockpit HUD (Decisions/0011): the VF-1's
 * amber readouts, with the unlit segments ghosted the way a real display shows
 * them. Drawn as inline SVG rather than a font, so there is no font file and no
 * licence to carry. Colour and ghost strength come from the theme
 * (`.segments .on` / `.off` in src/ui/theme.css).
 */

/** Segment outlines on a 14 x 24 cell: a top, b/c right, d bottom, e/f left, g middle. */
const SEGMENTS: Record<string, string> = {
	a: '3,1 11,1 12,2 11,3 3,3 2,2',
	b: '12,2.5 13,3.5 13,10.5 12,11.5 11,10.5 11,3.5',
	c: '12,12.5 13,13.5 13,20.5 12,21.5 11,20.5 11,13.5',
	d: '3,21 11,21 12,22 11,23 3,23 2,22',
	e: '2,12.5 3,13.5 3,20.5 2,21.5 1,20.5 1,13.5',
	f: '2,2.5 3,3.5 3,10.5 2,11.5 1,10.5 1,3.5',
	g: '3,11 11,11 12,12 11,13 3,13 2,12'
};

/** Which segments each digit lights, 0 to 9. */
export const LIT_SEGMENTS = [
	'abcdef',
	'bc',
	'abdeg',
	'abcdg',
	'bcfg',
	'acdfg',
	'acdefg',
	'abc',
	'abcdefg',
	'abcdfg'
];

const CELL = 16;

/** `width` is the readout's digit count; a wider number grows it rather than lose digits. */
export function segmentSvg(text: string, width = 3): string {
	const chars = text.padStart(width, ' ').split('');
	const digits = chars.map((ch, i) => {
		const lit = /^\d$/.test(ch) ? LIT_SEGMENTS[Number(ch)]! : '';
		const polygons = Object.entries(SEGMENTS).map(
			([name, points]) =>
				`<polygon class="${lit.includes(name) ? 'on' : 'off'}" points="${points}"/>`
		);
		return `<g transform="translate(${i * CELL} 0) skewX(-8)">${polygons.join('')}</g>`;
	});
	return `<svg viewBox="-2 0 ${chars.length * CELL} 24" aria-hidden="true" focusable="false">${digits.join('')}</svg>`;
}

/**
 * Shows `source`'s number as segments in a sibling, and keeps following it.
 * `source` keeps its text, so it stays the accessible value and the HUD keeps
 * writing plain text into it; the theme hides it visually once this runs.
 */
export function mountSegments(source: HTMLElement, width = 3): void {
	const display = document.createElement('span');
	display.className = 'segments';
	display.setAttribute('aria-hidden', 'true');
	source.after(display);
	source.classList.add('has-segments');
	let shown = '';
	const draw = () => {
		const text = source.textContent ?? '';
		if (text === shown) return;
		shown = text;
		display.innerHTML = segmentSvg(text, width);
	};
	draw();
	new MutationObserver(draw).observe(source, {
		characterData: true,
		childList: true,
		subtree: true
	});
}
