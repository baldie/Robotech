import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1501;

export default {
	'wingtip-bank': {
		about:
			'Wingtip condensation trails in a hard bank over Macross City (#2143, card #2270): throttle open, boost and the right roll (→) held; add `--query wingtiplook=soft|thin|softthin` for the looks',
		query: `${SHOT_CITY}&at=chase&death=off&wingtiptrails=on`,
		steps: [{ frame: 2, down: ['ArrowUp', 'ShiftLeft', 'ArrowRight'] }],
		frame: 37,
		// The game's own chase eye: the ribbons face the eye that draws, so a `?shotcam=` eye sees them edge-on.
		// Reduced motion turns the trails off.
		motion: true
	}
} satisfies Record<string, Scenario>;
