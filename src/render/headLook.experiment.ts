import { toggle } from '../core/experimentEntry';

// `?headlook=on` (render/headLook pickHeadLook; render/transform `look`, main.ts): `view`.
// The Battloid's head turns toward the point under the reticle (#2603, David's
// change on #2584), within a neck's limits, the body following.
export const order = 233;

export default toggle({
	param: 'headlook',
	on: 'on',
	label: 'Battloid looks at your cursor',
	about: 'The Battloid’s head turns to face the point you are aiming at',
	issue: 2603
});
