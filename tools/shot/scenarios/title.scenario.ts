import type { Step } from '../../visual/capture.ts';
import type { Scenario } from './common.ts';

export const order = 901;

/** The title (#4495): the campaign, Multiplayer and its servers, with each answer the server can give. */
const title = (about: string, more: Partial<Scenario> = {}): Scenario => ({
	about: `The title (#4495): ${about}`,
	query: 'tips=s2',
	frame: 20,
	hud: true,
	...more
});
/** A phone's tap first: no marker while a finger is in use. */
const TAPPED: Step[] = [
	{ frame: 6, touch: { x: 0.5, y: 0.02 } },
	{ frame: 7, touch: 'up' }
];
const PHONE = { device: 'phone', steps: TAPPED } as const;
const SIDEWAYS = { device: 'phone-landscape', steps: TAPPED } as const;
/** Two ups from the campaign passes Top scores onto Start a new server. */
const CHOOSE: Step[] = [{ frame: 12, press: ['ArrowUp', 'ArrowUp', 'Enter'] }];

export default {
	'title-loading': title('loading, the servers still looked for', { loading: '#intro .intro-tip' }),
	'title-loading-phone': title('loading on a phone', {
		device: 'phone',
		loading: '#intro .intro-tip'
	}),
	'title-servers': title('two servers found, the marker on one', {
		servers: 'some',
		steps: [{ frame: 12, press: ['ArrowDown'] }]
	}),
	'title-many': title('more servers than fit, one of them full', { servers: 'many' }),
	'title-none': title('no server found, a new one on offer'),
	'title-offline': title('the server out of reach', { servers: 'down', frameMs: 250, frame: 40 }),
	'title-choose': title('City or Earth for a new server', { steps: CHOOSE }),
	'title-join': title('the join window for a game that is on', {
		servers: 'some',
		steps: [{ frame: 12, press: ['ArrowDown', 'ArrowDown', 'Enter'] }]
	}),
	'title-servers-phone': title('servers found, on a phone', { servers: 'many', ...PHONE }),
	'title-choose-phone': title('City or Earth on a phone', {
		device: 'phone',
		steps: [{ frame: 12, tap: '#mp-new' }]
	}),
	'title-servers-phone-landscape': title('servers found, on a phone held sideways', {
		servers: 'many',
		...SIDEWAYS
	}),
	'title-scores': title('Top scores open on the right on a PC (#4496)', {
		servers: 'some',
		scores: 'sample',
		steps: [{ frame: 12, click: '#title-scores-btn' }]
	}),
	'title-scores-phone': title('Top scores slid over the title on a phone upright (#4496)', {
		device: 'phone',
		servers: 'some',
		scores: 'sample',
		steps: [{ frame: 12, tap: '#title-scores-btn' }]
	}),
	'title-scores-phone-landscape': title('Top scores on a phone held sideways (#4496)', {
		device: 'phone-landscape',
		servers: 'some',
		scores: 'sample',
		steps: [{ frame: 12, tap: '#title-scores-btn' }]
	}),
	'title-scores-down': title('Top scores open when scores cannot be reached (#4496)', {
		servers: 'some',
		scores: 'down',
		steps: [{ frame: 12, click: '#title-scores-btn' }]
	})
} satisfies Record<string, Scenario>;
