import { EARTH, type Scenario } from './common.ts';

export const order = 1609.5;

/** Bought one after another, in armour. */
const canister = (frame: number) => [
	{ frame, down: ['Digit5'] },
	{ frame: frame + 1, up: ['Digit5'] }
];

export default {
	'earth-truck-spill': {
		about:
			'Four canisters bought in Cyclone armour with a tick burnt: the tank and the belt full, and what the last had no room for on the ground (#3966)',
		query: `${EARTH}&scout=off&shottruck=0&shotcam=pilot,5,~2.4,0.45`,
		frameMs: 48,
		steps: [
			{ frame: 4, down: ['KeyF'] },
			{ frame: 6, up: ['KeyF'] },
			{ frame: 12, down: ['KeyX'] },
			{ frame: 14, up: ['KeyX'] },
			...[176, 179, 182, 185].flatMap(canister)
		],
		frame: 198,
		hud: true
	}
} satisfies Record<string, Scenario>;
