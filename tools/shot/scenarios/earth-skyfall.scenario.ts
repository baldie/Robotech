import { EARTH, type Scenario } from './common.ts';

export const order = 1729;

/** Where they come down from: the middle of the main street, and a house's roof by it, the nearer bunch ahead. */
const STREET = '0:0:0:58';
const ROOF = '-22.7:10.8:21.1:58';

/** Wave 4 `s` seconds on its way down out of the sky (#3431), as the player sees it with their eyes up. */
const wave = (about: string, s: number, spot = STREET, more: Partial<Scenario> = {}): Scenario => ({
	about,
	query: `${EARTH}&at=chase&wave=4&death=off&shotsky=${s}&shotpilot=${spot}`,
	frame: 12,
	camera: 'pilot,0,~0,24,2',
	...more
});

export default {
	'earth-skyfall-stars': wave('A wave out of the sky: stars, from the street (#3431)', 6),
	'earth-skyfall-shapes': wave('...shapes coming out of them (#3431)', 18),
	'earth-skyfall-touchdown': wave('...touching down out on the sand (#3431)', 30, STREET, {
		camera: 'pilot,0,~0,4,2'
	}),
	'earth-skyfall-in': wave('...and on their way in (#3431)', 40, STREET, {
		camera: 'pilot,0,~0,0,2'
	}),
	'earth-skyfall-roof-stars': wave('A wave out of the sky, from a roof: stars (#3431)', 6, ROOF),
	'earth-skyfall-roof-shapes': wave('...shapes, from the roof (#3431)', 18, ROOF),
	'earth-skyfall-roof-touchdown': wave('...touching down, from the roof (#3431)', 30, ROOF, {
		camera: 'pilot,0,~0,4,2'
	}),
	'earth-skyfall-roof-in': wave('...and on their way in, from the roof (#3431)', 40, ROOF, {
		camera: 'pilot,0,~0,0,2'
	}),
	'earth-skyfall-phone': wave(
		'...stars from the street on a phone held sideways (#3431)',
		6,
		STREET,
		{
			device: 'phone-landscape'
		}
	)
} satisfies Record<string, Scenario>;
