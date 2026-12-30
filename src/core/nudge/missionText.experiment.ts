import { choice } from '../experimentEntry';

// `?missiontext=first|every` (core/nudge pickMissionText): `sim`.
export const order = 281;

export default choice({
	param: 'missiontext',
	label: 'Mission text',
	about:
		'A short line of what to do next, in space and in the yard on Earth; it comes back if you are stuck',
	issue: 3829,
	options: [
		{ value: 'off', label: 'Off' },
		{ value: 'first', label: 'First time only' },
		{ value: 'every', label: 'Every run' }
	]
});
