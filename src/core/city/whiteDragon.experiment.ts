import { toggle } from '../experimentEntry';

// `?whitedragon=on` (core/city/pick pickWhiteDragon, core/city/whiteDragon): the White
// Dragon's units as a small family restaurant left mid-meal (#1318). `sim`: its tables,
// chairs and counters are solid to the pilot.
export const order = 90;

export default toggle({
	param: 'whitedragon',
	on: 'on',
	label: 'White Dragon interior',
	about:
		'Walk in under the White Dragon sign: red paper lanterns over tables left mid-meal, a till by the door, a kitchen pass at the back. The lanterns swing when the hull is hit',
	issue: 1318
});
