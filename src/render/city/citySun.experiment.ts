import { choice } from '../../core/experimentEntry';

// `?citysun=angled|long` (render/city/citySun pickCitySun; render/scene, city/haze, city/shadowRig): `view`.
// The city's daylight (#2442): its angle, and building shadows over the whole hold.
export const order = 234;

export default choice({
	param: 'citysun',
	label: 'Building shadows',
	about:
		'How the ceiling’s light falls on the city: Today, Angled so towers shade the avenues and lower roofs all over the city, or that with longer, deeper shadows',
	issue: 2442,
	options: [
		{ value: 'off', label: 'Today' },
		{ value: 'angled', label: 'A Angled' },
		{ value: 'long', label: 'B Long and deep' }
	]
});
