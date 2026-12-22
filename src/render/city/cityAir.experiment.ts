import { choice } from '../../core/experimentEntry';

// `?cityair=far|film` (render/city/cityAir pickCityAir; render/scene, city/haze, city/filmPass): `view`.
// The city's air (#2441): where its haze starts, and a filmic curve over the frame.
export const order = 233;

export default choice({
	param: 'cityair',
	label: 'City air',
	about:
		'How the city’s air is drawn: Today, Haze only at a distance, or that with film contrast, for darker darks and richer colours (phones get the haze alone)',
	issue: 2441,
	options: [
		{ value: 'off', label: 'Today' },
		{ value: 'far', label: 'A Far haze' },
		{ value: 'film', label: 'B Far haze, film contrast' }
	]
});
