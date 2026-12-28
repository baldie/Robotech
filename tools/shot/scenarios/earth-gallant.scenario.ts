import { EARTH, type Scenario } from './common.ts';

export const order = 1535;

/** The Gallant (#3245) in the sun of the Earth town's street; aim `--camera pilot,1.7,~100,8,1.25` and the like. */
const show = (about: string, rest: Partial<Scenario>): Scenario => ({
	about,
	query: `${EARTH}&shotpilot=66:0:-6:0&shotcam=pilot,1.8,~120,8,1.1`,
	frame: 16,
	frameMs: 48,
	...rest
});

export default {
	'earth-gallant': show('The Gallant H-90 at the pilot’s side (#3245)', {}),
	'earth-gallant-run': show('The Gallant H-90 on the run (#3245)', {
		steps: [{ frame: 2, down: ['KeyW'] }]
	}),
	'earth-gallant-fire': show('The Gallant H-90 a moment after a shot (#3245)', {
		steps: [{ frame: 6, press: ['KeyZ'] }]
	}),
	'earth-gallant-left': {
		about: 'The Gallant H-90 in the left hand, a cell of Protoculture in the right (#3245)',
		query: `${EARTH}&scout=off&shotpilot=128.6:0:12.6:290&shotcam=pilot,1.8,~-100,8,1.1`,
		steps: [
			{ frame: 20, down: ['KeyF'] },
			{ frame: 24, up: ['KeyF'] },
			{ frame: 32, press: ['KeyZ'] }
		],
		frame: 38
	}
} satisfies Record<string, Scenario>;
