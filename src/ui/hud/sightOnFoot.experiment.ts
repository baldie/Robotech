import { toggle } from '../../core/experimentEntry';

// `?sightfoot=on` (main sets body[data-sight-foot], theme.css hides #sight): `view`.
// Card #2306: the small centre square is a second aiming reference while piloting,
// so try it on foot only. The green reticle and the beacon X are unchanged.
export const order = 212;

export default toggle({
	param: 'sightfoot',
	on: 'on',
	label: 'Centre square on foot only',
	about: 'Show the small centre-screen square only on foot, not in a car or a Veritech',
	issue: 2306
});
