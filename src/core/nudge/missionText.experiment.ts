import { choice } from '../experimentEntry';

// `?missiontext=first|every` (core/nudge pickMissionText): `sim`.
export const order = 281;

export default choice({
	param: 'missiontext',
	label: 'Mission text',
	about:
		'A short line of what to do in space: Chase the intruder, and where the breach is if you are lost',
	issue: 3829,
	options: [
		{ value: 'off', label: 'Off' },
		{ value: 'first', label: 'First time only' },
		{ value: 'every', label: 'Every run' }
	]
});
