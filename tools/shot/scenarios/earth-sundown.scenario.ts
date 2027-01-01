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
	'earth-sundown-2': light('Wave 4, in gold light (#4264, #4358)', `wave=4&${STREET}`),
	'earth-sundown-3': light('Wave 7, at sunset (#4264, #4358)', `wave=7&${STREET}`),
	'earth-sundown-3-sun': light('...looking into the sun (#4264)', `wave=7&${SUN}`),
	'earth-sundown-3-phone': light('...on a phone (#4264)', `wave=7&${STREET}`, {
		device: 'phone-landscape'
	}),
	'earth-sundown-4': light('Wave 9, endless: back up to gold (#4264, #4358)', `wave=9&${STREET}`)
} satisfies Record<string, Scenario>;
