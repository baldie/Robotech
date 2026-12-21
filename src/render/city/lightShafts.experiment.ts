import { toggle } from '../../core/experimentEntry';

// `?shafts=on` (render/city/lightShafts pickLightShafts; render/city/biome): `view`.
// Ceiling light shafts in Macross City (#2248): pale shafts slanting down from
// the ceiling's lights, a street-level fog under the haze, and the lights
// glowing through it. Phones get the fog and the glow, not the shafts.
export const order = 222;

export default toggle({
	param: 'shafts',
	on: 'on',
	label: 'Ceiling light shafts',
	about: 'Light shafts from the ceiling, glowing lights and a street-level mist in the city',
	issue: 2248
});
