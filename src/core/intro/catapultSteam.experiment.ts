import { toggle } from '../experimentEntry';

// `?catapultsteam=on` (core/intro/catapultSteam pickCatapultSteam): `view`.
// Cel-shaded steam puffs erupt from the Prometheus catapult track behind your
// Veritech at launch (#2140). Off by default.
export const order = 150;

export default toggle({
	param: 'catapultsteam',
	on: 'on',
	label: 'Catapult steam',
	about: 'Steam bursts off the Prometheus catapult track behind your Veritech at launch',
	issue: 2140
});
