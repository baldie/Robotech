import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1180;

/** One end of a long open-plan floor (building 261's first, 65 m), the pilot's eyes looking down its length. */
const OFFICE_LENGTH = `${SHOT_CITY}&at=chase&shotpilot=-198:4.05:-589:90`;

export default {
	'office-length': {
		about:
			"Indoors, down a long office floor (#1861): its far desks' chairs and screens drawn from the far end, not filling in as the pilot walks over",
		query: OFFICE_LENGTH,
		frame: 30,
		camera: 'pilot,0,~0,-6'
	},
	'office-length-phone': {
		about: 'The same office floor on a phone (#1861)',
		query: OFFICE_LENGTH,
		frame: 30,
		camera: 'pilot,0,~0,-6',
		device: 'phone'
	}
} satisfies Record<string, Scenario>;
