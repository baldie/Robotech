import { choice } from '../experimentEntry';

// `?regultlab=on|gen2|patient` (guide/regultLab pickGeneration): `sim`. Gen 1 keeps the
// word `on` it had as a switch, so a pick saved before Gen 2 still means Gen 1.
export const order = 190;
export default choice({
	param: 'regultlab',
	label: 'Regult AI',
	about:
		'What drives one walking Regult in Macross City: Rules (today), or the learned Gen 1 or Gen 2 tactics. Gen 2 gives up a building search after 3 s, Patient Gen 2 after 8 s. Press I to inspect or switch.',
	issue: 2100,
	options: [
		{ value: 'rules', label: 'Rules' },
		{ value: 'on', label: 'Gen 1' },
		{ value: 'gen2', label: 'Gen 2' },
		{ value: 'patient', label: 'Patient Gen 2' }
	]
});
