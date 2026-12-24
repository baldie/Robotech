import { choice } from '../../core/experimentEntry';

// `?meterbg=translucent|invisible` (ui/hud/meterBg pickMeterBg): `view`.
// HUD meter background (#2844): Black keeps the panel as it is, Translucent lets
// the scene show through its fill, Invisible drops fill and outline.
export const order = 233;
export default choice({
	param: 'meterbg',
	label: 'Meter background',
	about:
		'The meters panel behind the bars: Black (today), Translucent keeps the outline, Invisible drops both. Meters stay put.',
	issue: 2844,
	options: [
		{ value: 'black', label: 'Black' },
		{ value: 'translucent', label: 'Translucent' },
		{ value: 'invisible', label: 'Invisible' }
	]
});
