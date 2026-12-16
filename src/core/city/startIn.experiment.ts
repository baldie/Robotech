import { choice } from '../experimentEntry';

// `?at=inside`, the interior's own capture pose, opens in the city (core/city/pick);
// `?interior=<n>` still picks a building. Kept until the pilot can leave the
// Veritech in the city and walk round (David, 2026-12-09).
// `?at=chase` (#392, core/city/pick wantsChase, core/run 'chase'): the city,
// the arrival already over and the intruder ahead.
export const order = 60;

export default choice({
	param: 'at',
	label: 'Start in',
	about: 'Where a new run opens: the usual start, inside a building, or the city mid-chase',
	issue: 392,
	options: [
		{ value: 'normal', label: 'Normal start' },
		{ value: 'inside', label: 'Inside a building' },
		{ value: 'chase', label: 'City chase' }
	]
});
