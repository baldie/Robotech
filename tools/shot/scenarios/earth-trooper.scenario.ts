import { EARTH, type Scenario } from './common.ts';

export const order = 1729;

/**
 * An Invid Shock Trooper coming for the player under a yard (#3425, Options > Experimental >
 * Bigger Invid), from their own eye at the edge of the road: `?shottrooper=` is how far off
 * it sets out. The ridge and the swell show the ground alone.
 */
const trooper = (about: string, frame: number, device?: 'phone'): Scenario => ({
	about,
	query: `${EARTH}&bigger=waves&saddlegun=off&shottrooper=40`,
	frame,
	...(device ? { device } : {})
});

export default {
	'earth-trooper-ridge': trooper('Its ridge crossing a lawn toward the player (#3425)', 155),
	'earth-trooper-swell': trooper('...the ground swelling where it stopped (#3425)', 222),
	'earth-trooper-out': trooper('...half out of it (#3425)', 325),
	'earth-trooper-burst': trooper('...and its burst (#3425)', 445),
	'earth-trooper-ridge-phone': trooper('...the ridge on a phone (#3425)', 155, 'phone')
} satisfies Record<string, Scenario>;
