import { choice } from '../core/experimentEntry';

// `?wingtiplook=soft|thin|softthin` (render/wingtipTrails pickWingtipLook): `view`.
// The look of the wingtip condensation ribbons for card #2270: A today's cel-shaded
// ribbons, B smooth with no ink outline, C cel at half width, D smooth and half width.
// Duration and flight path are the same in every look.
export const order = 211;

export default choice({
	param: 'wingtiplook',
	label: 'Wingtip trails look',
	about:
		'Current cel-shaded ribbons, Soft (smooth, no ink outline), Thin (half width), or Soft and thin',
	issue: 2270,
	options: [
		{ value: 'current', label: 'Current' },
		{ value: 'soft', label: 'Soft' },
		{ value: 'thin', label: 'Thin' },
		{ value: 'softthin', label: 'Soft and thin' }
	]
});
