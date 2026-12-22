import { choice } from '../../core/experimentEntry';

// `?citylights=lived|evening` (render/city/cityLights pickCityLights; render/scene, city/haze, city/shader): `view`.
// The city's own warm light (#2443): lit windows, street lamps and their pools, rooftop lights.
export const order = 235;

export default choice({
	param: 'citylights',
	label: 'City lights',
	about:
		'Warm light in the city against the cold ceiling: Today, Lived in with some windows, the street lamps and roof lights lit amber, or Evening with many more windows and stronger pools under the lamps (phones get no pools)',
	issue: 2443,
	options: [
		{ value: 'off', label: 'Today' },
		{ value: 'lived', label: 'A Lived in' },
		{ value: 'evening', label: 'B Evening' }
	]
});
