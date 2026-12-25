import { toggle } from '../../core/experimentEntry';

// `?scoutshow=on` (render/city/scoutShow pickScoutShow): `view`.
// The Invid Scout's model (#3119) on show at the Earth town's start, moving a
// joint at a time. The ones that hunt you are still blocks until #2909.
export const order = 248;

export default toggle({
	param: 'scoutshow',
	on: 'on',
	label: 'Invid Scout model',
	about:
		'On Earth: the real Invid Scout by the start, walking on the spot and reaching with a claw',
	issue: 3119
});
