import { EARTH, type Scenario } from './common.ts';

export const order = 1905;

/** The sun goes down (#4264, standard since #4344; `?sundown=off` holds the afternoon), the town's main street or a look into the sun: opened on the wave whose light it is. */
const light = (about: string, rest: string, more: Partial<Scenario> = {}): Scenario => ({
	about,
	query: `${EARTH}&at=chase&${rest}`,
	frame: 40,
	...more
});
const STREET = 'shotcam=-80:4:3,14,90,4';
const SUN = 'shotcam=-80:4:3,14,-38,2';

export default {
	'earth-sundown-1': light('Wave 1, the afternoon as it is (#4264)', STREET),
	'earth-sundown-2': light('Wave 2, in gold light (#4264)', `wave=2&${STREET}`),
	'earth-sundown-3': light('Wave 3, at sunset (#4264)', `wave=3&${STREET}`),
	'earth-sundown-3-sun': light('...looking into the sun (#4264)', `wave=3&${SUN}`),
	'earth-sundown-3-phone': light('...on a phone (#4264)', `wave=3&${STREET}`, {
		device: 'phone-landscape'
	}),
	'earth-sundown-lull': light(
		'Halfway through the lull after wave 1, the sun on its way down (#4264)',
		`wave=lull&${STREET}`,
		{ frame: 230, frameMs: 100 }
	),
	'earth-sundown-4': light('Wave 4, endless: back up to gold (#4264)', `wave=4&${STREET}`)
} satisfies Record<string, Scenario>;
