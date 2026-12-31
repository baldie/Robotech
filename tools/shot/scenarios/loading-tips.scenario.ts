import { EARTH, SHOT_CITY, type Scenario } from './common.ts';

export const order = 900;

/** The longest tip of each place (#4108), under its card. Space's card is gone before one shows here. */
const PLACES = {
	city: { query: `${SHOT_CITY}&tips=c2`, frame: 30 },
	earth: { query: `${EARTH}&tips=e4`, frame: 30 }
};
const DEVICES = {
	'': {},
	'-phone': { device: 'phone' },
	'-phone-landscape': { device: 'phone-landscape' }
} satisfies Record<string, Pick<Scenario, 'device'>>;

const scenarios: Record<string, Scenario> = {};
for (const [place, { query, frame }] of Object.entries(PLACES))
	for (const [suffix, device] of Object.entries(DEVICES))
		scenarios[`loading-tip-${place}${suffix}`] = {
			about: `The longest loading tip of ${place}, held still under its card (#4108)`,
			query: `${query}&biomecard=on`,
			frameMs: 48,
			frame,
			hud: true,
			...device
		};

// The title's own, under its bar (#4202): the longest space tip, the load held where it is.
for (const [suffix, device] of Object.entries(DEVICES))
	scenarios[`loading-tip-title${suffix}`] = {
		about: 'The longest space tip under the title’s loading bar, the load held still (#4202)',
		query: 'tips=s2',
		frame: 1,
		loading: '#intro .intro-tip',
		hud: true,
		...device
	};

export default scenarios;
