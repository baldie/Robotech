import { toggle } from '../experimentEntry';

// `?dollstare=on` (core/foes/dollStare pickDollStare): `sim`. A battle pod that
// is not fighting you stops to stare at a Minmei doll in a window (#2582).
export const order = 235;

export default toggle({
	param: 'dollstare',
	label: 'Pods stare at Minmei dolls',
	about:
		'A battle pod that comes by a doll in a window stops, squats and stares at it for about six seconds, its back to the street. A noise, a hit or the sight of you snaps it out',
	issue: 2582,
	on: 'on'
});
