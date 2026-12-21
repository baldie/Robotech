import { choice } from '../core/experimentEntry';

// `?strobespacing=moderate|dense` (render/deckStrobes pickDeckStrobeSpacing): `view`.
// Spacing and pulse rhythm of the Prometheus deck strobes (#2276, card #2269):
// A Current, B Moderate (25 % closer pairs, 25 % shorter pulse interval),
// C Dense (half the spacing, half the interval). Colour and brightness unchanged.
export const order = 211;

export default choice({
	param: 'strobespacing',
	label: 'Deck strobe spacing',
	about:
		'Spacing and pulse rhythm of the Prometheus deck strobes: Current, Moderate (25 % tighter) or Dense (half)',
	issue: 2269,
	options: [
		{ value: 'current', label: 'A Current' },
		{ value: 'moderate', label: 'B Moderate' },
		{ value: 'dense', label: 'C Dense' }
	]
});
