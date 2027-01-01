import { EARTH, type Scenario } from './common.ts';

export const order = 1592;

/**
 * The Cyclone's armour destroyed under six Scouts (#4089), who are fought but not drawn
 * (`?shotinvid=off`): up by frame 30, three steps a frame. `at` is the frame of the last blow;
 * the picture stops 21 frames after it.
 */
const lost = (
	about: string,
	at: number,
	after: number,
	{
		stop,
		jump,
		camera,
		more = ''
	}: { stop?: number; jump?: number; camera?: string; more?: string } = {}
): Scenario => ({
	about: `${about} (#4089)`,
	query: `${EARTH}&saddlegun=off&shotbunch=6&shotinvid=off${more}`,
	frameMs: 48,
	steps: [
		{ frame: 12, down: ['KeyX'] },
		{ frame: 14, up: ['KeyX'] },
		{ frame: 30, down: ['KeyW', 'ShiftLeft'] },
		...(stop ? [{ frame: stop, up: ['KeyW', 'ShiftLeft'] }] : []),
		...(jump ? [{ frame: jump, down: ['Space'] }] : [])
	],
	frame: at + after,
	hud: false,
	...(camera ? { camera } : {})
});
const STOOD = { stop: 140 };
const FLIES = { stop: 130, jump: 187 };

export default {
	'armour-lost-thrown': lost('Thrown by the last blow, a boot out to catch it', 191, 6, STOOD),
	'armour-lost-drops': lost('Going down', 191, 10, STOOD),
	'armour-lost': lost('On its knees, burnt out, just before the picture stops', 191, 19, STOOD),
	'armour-lost-glide': lost('Lost in a glide, on its knees', 180, 19),
	'armour-lost-air': lost('Lost in a jump, on its knees on the ground', 191, 19, FLIES),
	'armour-lost-off': lost('Lost with the fall off, burnt out on its side at once', 191, 19, {
		...STOOD,
		more: '&armourfall=off'
	})
} satisfies Record<string, Scenario>;
