import { choice } from './experimentEntry';

// `?spacedress=wreck|deck|rim|all` (core/spaceDress pickSpaceDress; render/spaceDressView): `view`.
// The intruder chase dressed with EH98 bundle pieces (#1023): wreckage down the
// way in, UN Spacy stores on the Prometheus deck, the hull torn round the breach.
export const order = 240;

export default choice({
	param: 'spacedress',
	label: 'Space chase dressing',
	about:
		'Kit pieces in the chase to the breach: None (today), Wreckage adrift down the way in, Deck stores on the Prometheus, Torn hull round the breach, or All three',
	issue: 1023,
	options: [
		{ value: 'off', label: 'None' },
		{ value: 'wreck', label: 'A Wreckage' },
		{ value: 'deck', label: 'B Deck stores' },
		{ value: 'rim', label: 'C Torn hull' },
		{ value: 'all', label: 'D All three' }
	]
});
