import { choice } from './experimentEntry';

// `?spacedress=deck` (core/spaceDress pickSpaceDress; render/spaceDressView): `view`.
// UN Spacy stores on the Prometheus deck in the space chase (#1023). The other
// two try-outs, the wreckage and the torn hull, are standard since #2456.
export const order = 240;

export default choice({
	param: 'spacedress',
	label: 'Space chase dressing',
	about:
		'UN Spacy containers, generators and trucks on the Prometheus deck: None (today) or Deck stores',
	issue: 1023,
	options: [
		{ value: 'off', label: 'None' },
		{ value: 'deck', label: 'Deck stores' }
	]
});
