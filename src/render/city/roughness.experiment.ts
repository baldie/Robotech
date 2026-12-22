import { choice } from '../../core/experimentEntry';

// `?cityrough=worn|sheen` (render/city/roughness pickCityRough; render/city/biome): `view`.
// How rough the city's asphalt and concrete are (#2444): patches that catch the light more or less.
export const order = 236;

export default choice({
	param: 'cityrough',
	label: 'Road and concrete wear',
	about:
		'How roads, pavements, roofs and concrete walls catch the ceiling’s light: Today, flat; Worn, in uneven smoother and rougher patches; or that with a brighter sheen',
	issue: 2444,
	options: [
		{ value: 'off', label: 'Today' },
		{ value: 'worn', label: 'A Worn' },
		{ value: 'sheen', label: 'B Worn, brighter sheen' }
	]
});
