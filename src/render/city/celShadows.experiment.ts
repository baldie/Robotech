import { toggle } from '../../core/experimentEntry';

// `?celshadows=on` (render/city/shadowLook pickCelShadows; render/city/shadowRig): `view`.
// Hard cel shadows in Macross City (#2247): one hard compare a pixel instead of
// #334's four-tap edge, and a darker shadow tone, so the city reads planted.
export const order = 220;

export default toggle({
	param: 'celshadows',
	on: 'on',
	label: 'Cel shadows',
	about: 'Harder, darker cast shadows across the city streets, like a painted cel',
	issue: 2247
});
