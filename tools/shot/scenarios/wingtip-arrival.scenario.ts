import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 1500;

export default {
	'wingtip-arrival': {
		about:
			'Wingtip condensation trails on entry into Macross City (#2143, card #2270): the fighter just in through the breach, ribbons off both wingtips; add `--query wingtiplook=soft|thin|softthin` for the looks',
		query: `${SHOT_CITY}&at=arrival&wingtiptrails=on`,
		frame: 110,
		// The game's own chase eye: the ribbons face the eye that draws, so a `?shotcam=` eye sees them edge-on.
		// Reduced motion turns the trails off.
		motion: true
	}
} satisfies Record<string, Scenario>;
