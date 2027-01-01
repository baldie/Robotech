import { choice } from '../experimentEntry';

// `?colony=reference` (./colonyOption pickColony; net/cityRules): `sim`. A known `?swarm=` word comes before it.
export const order = 283;

export default choice({
	param: 'colony',
	label: 'Invid colony',
	about:
		'On Earth, played alone: whether the Invid notice what happens near them (dust, smoke, blasts, birds going up, one of theirs falling), look, go to see or draw off, and show it. Its weights are set by hand, not learned',
	issue: 4065,
	tag: 'sim',
	options: [
		{ value: 'today', label: "Today's Invid" },
		{ value: 'reference', label: 'They notice things (hand-set)' }
	]
});
