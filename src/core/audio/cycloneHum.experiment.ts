import { choice } from '../experimentEntry';

// `?cyclonehum=throb|glass|wire` (core/audio/cycloneHum pickCycloneHum): `view`.
export const order = 240;

export default choice({
	param: 'cyclonehum',
	label: 'Cyclone engine',
	about: 'What the Cyclone sounds like on Earth: get on, ride, and run its tank dry',
	issue: 2904,
	options: [
		{ value: 'car', label: 'Car (today)' },
		{ value: 'throb', label: 'Throb' },
		{ value: 'glass', label: 'Glass' },
		{ value: 'wire', label: 'Live wire' }
	]
});
