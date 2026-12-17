import { toggle } from '../experimentEntry';

// `?economy=on` (core/economy pickEconomy; ui/hud/storeHud): `sim`.
// The endless-waves economy (#1616): dolls are Protoculture to spend, a countdown between
// waves, the U.N. Spacy depots sell in it, as a list in the middle of the screen (#1723).
export const order = 40;

export default toggle({
	param: 'economy',
	on: 'on',
	label: 'Endless economy',
	about:
		'Dolls become Protoculture to spend: a countdown between waves, and at a depot 1-4 buy a beacon, missiles or a max upgrade; N is Ready',
	issue: 1616
});
