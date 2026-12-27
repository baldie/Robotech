import { toggle } from '../../core/experimentEntry';

// `?dusttrails=on` (core/smoke/dustTrails pickDustTrails; render/city/biome, dustView): `view`.
// What the Invid can see is the same with it on.
export const order = 272;

export default toggle({
	param: 'dusttrails',
	on: 'on',
	label: 'Dust trails',
	about:
		'On Earth, a fast Cyclone drags a widening tail of dust over the sand, and so do the Invid',
	issue: 3238
});
