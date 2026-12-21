import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 445;

/**
 * Battloid's grapple (#2313, #2355, #2395; Options > Experimental > Battloid grapple
 * and throw): a Battloid on the street with a pod 12 m in front of it
 * (`?shotgrab=12`, capture only) presses Use to grab it, its left hand on the
 * pod, then mashes Use: the pod flies ahead and comes down hard. A grunt
 * dies of the slam, so the last shot is its burst where it landed. The
 * direct-city pose loads the foe models for `?shotgrab=` (#2395,
 * render/scene `intruderLoads`); `--said grapple,slams` prints what core did.
 */
const STREET = `${SHOT_CITY}&at=backtohull&death=off&grapple=on&shotgrab=12`;
const GRAB = [{ frame: 20, press: ['KeyF'] }];
/** The grab, then five more presses a few frames apart: a grunt overpowered. */
const MASH = [...GRAB, ...[26, 32, 38, 44, 50].map((frame) => ({ frame, press: ['KeyF'] }))];
const SIDE = 'craft,45,~60,10';
const WIDE = 'craft,70,~40,12';

export default {
	'battloid-grapple-grab': {
		about:
			"Battloid's grab (#2355): Use pressed with a pod 12 m in front; its left hand out on the pod a moment later, from its left",
		query: STREET,
		steps: GRAB,
		frame: 44,
		camera: SIDE
	},
	'battloid-grapple-throw': {
		about:
			"Battloid's throw (#2355): five more presses of Use overpower the pod; it flies ahead, at the top of its arc about 0.45 s in",
		query: STREET,
		steps: MASH,
		frame: 78,
		camera: WIDE
	},
	'battloid-grapple-slam': {
		about:
			"Battloid's throw (#2355): the pod down hard where it landed, stunned, a moment after the slam's thud",
		query: STREET,
		steps: MASH,
		frame: 112,
		camera: WIDE
	}
} satisfies Record<string, Scenario>;
