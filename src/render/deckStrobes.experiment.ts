import { toggle } from '../core/experimentEntry';

// `?deckstrobes=on` (render/deckStrobes pickDeckStrobes; render/scene): `view`.
// Amber-green runway guide strobes flanking the Prometheus catapult lane (#2142):
// slow rhythmic bow-ward wave during the deck orbit, rapid chase during launch.
export const order = 210;

export default toggle({
	param: 'deckstrobes',
	on: 'on',
	label: 'Deck strobes',
	about:
		'Amber-green runway guide strobes racing down the Prometheus launch lane during the opening and catapult launch',
	issue: 2142
});
