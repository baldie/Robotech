import { choice } from '../experimentEntry';

// `?invidvoice=crab|walker|hive` (core/audio/invidPick pickInvidVoice): `view`. Sound only: they do what they did.
export const order = 279.7;

export default choice({
	param: 'invidvoice',
	label: 'Invid voice',
	about:
		'On Earth, what a Scout sounds like (besides footsteps, which use the Zentraedi step): noticing you, its claw going up, and the rest. The bigger Invid sound the same whichever you pick',
	issue: 3433,
	tag: 'view',
	options: [
		{ value: 'today', label: "Today's sounds" },
		{ value: 'crab', label: 'A · Crab' },
		{ value: 'walker', label: 'B · Walker' },
		{ value: 'hive', label: 'C · Hive' }
	]
});
