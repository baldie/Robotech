/**
 * The meters' panel background (#2844): `?meterbg=translucent` lets the scene
 * show through the panel's fill and keeps its outline, `?meterbg=invisible`
 * drops fill and outline both. Anything else is black, today's look. `view`:
 * colour only, so the layout never moves. Drawn by style.css on
 * `body[data-meterbg]`.
 */
export type MeterBg = 'black' | 'translucent' | 'invisible';

export function pickMeterBg(search: string): MeterBg {
	const word = new URLSearchParams(search).get('meterbg');
	return word === 'translucent' || word === 'invisible' ? word : 'black';
}
