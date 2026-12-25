/**
 * The meters' panel background (#2844): the scene shows through its fill and its
 * outline stays, standard since #3020. `?meterbg=black` is the kill switch,
 * back to the solid panel. `view`: colour only, so the layout never moves.
 * Drawn by style.css on `body[data-meterbg]`.
 */
export type MeterBg = 'translucent' | 'black';

export function pickMeterBg(search: string): MeterBg {
	const word = new URLSearchParams(search).get('meterbg')?.trim().toLowerCase();
	return word === 'black' ? 'black' : 'translucent';
}
