import { choice } from '../experimentEntry';

// `?livery=blue|green|yellow|purple` (core/livery/livery pickLivery, render/city/pilotLivery):
// a `view` choice. The player's colour on the pilot's helmet stripe (#1578, #1550 A); the
// Veritech's parts follow after #1551.
export const order = 20;

export default choice({
	param: 'livery',
	label: 'Livery colour',
	about:
		"Your multiplayer colour on the pilot's helmet stripe, seen in single player. Red is today's; the Veritech follows later",
	issue: 1578,
	options: [
		{ value: 'red', label: 'Red' },
		{ value: 'blue', label: 'Blue' },
		{ value: 'green', label: 'Green' },
		{ value: 'yellow', label: 'Yellow' },
		{ value: 'purple', label: 'Purple' }
	]
});
