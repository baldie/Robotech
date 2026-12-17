import { choice } from '../experimentEntry';

// `?endlessboss=fifth` (core/waves pickBosses, endlessLineup): a `sim` choice. Spec §8.3's
// endless waves (#1824): the boss every fifth wave (5, 10, 15), the rest bought from a budget.
export const order = 50;

export default choice({
	param: 'endlessboss',
	label: 'Endless: the boss',
	about:
		'Endless waves: the boss in every wave (today), or every fifth wave (5, 10, 15) with the rest bought from a growing budget (spec 8.3)',
	issue: 1824,
	options: [
		{ value: 'every', label: 'Every wave' },
		{ value: 'fifth', label: 'Every fifth wave' }
	]
});
