/**
 * The intruder's behaviour examples (#192): one rule per action, read by the
 * utility scorer. This table is the whole of its tactical personality, and the
 * place to tune it. Distances in metres; threat, health, ammo and cover 0-1.
 *
 * Taste call (pacing), a guess not yet seen by David: it presses a player who
 * is not aiming at it, comes back for one who has fallen behind, slips out of
 * the sights of one who is, breaks off when the player is right on it, and
 * hugs the hull when outgunned with the hull at hand.
 */
import type { Behaviour } from './utility';

export const INTRUDER_BEHAVIOUR: Behaviour = {
	/** Presses: cuts across the player's nose while they are not aiming at it. */
	attack: {
		weight: 0.9,
		considerations: [
			{ input: 'threat', curve: { kind: 'ramp', from: 0.6, to: 0.1 } },
			{ input: 'distance', curve: { kind: 'bell', low: 80, peak: 300, high: 650 } },
			{ input: 'health', curve: { kind: 'ramp', from: 0.2, to: 0.6 } },
			{ input: 'ammo', curve: { kind: 'ramp', from: 0, to: 0.3 } }
		],
		/**
		 * Presses a weak player whatever their aim: from 40% shield, where it
		 * starts to flicker, to all-out at 15%, inside 900 m and hardest inside
		 * 300 m. A guess, not yet seen by David.
		 */
		or: {
			weight: 1,
			considerations: [
				{ input: 'foe', curve: { kind: 'ramp', from: 0.4, to: 0.15 } },
				{ input: 'distance', curve: { kind: 'ramp', from: 900, to: 300 } }
			]
		}
	},
	/** Baits: swings back towards a player who has dropped back. */
	approach: {
		weight: 0.8,
		considerations: [
			{ input: 'threat', curve: { kind: 'ramp', from: 0.7, to: 0.2 } },
			{ input: 'distance', curve: { kind: 'ramp', from: 350, to: 650 } }
		]
	},
	/** Slips sideways out of the player's sights. Without thrusters it is a slow sidestep. */
	flank: {
		weight: 0.85,
		considerations: [
			{ input: 'threat', curve: { kind: 'ramp', from: 0.2, to: 0.7 } },
			{ input: 'distance', curve: { kind: 'bell', low: 60, peak: 350, high: 800 } }
		],
		needs: { capability: 'thrusters', without: 0.5 }
	},
	/** Breaks off and runs when the player is on top of it and aiming. */
	retreat: {
		weight: 0.9,
		considerations: [
			{ input: 'threat', curve: { kind: 'ramp', from: 0.3, to: 0.9 } },
			{ input: 'distance', curve: { kind: 'ramp', from: 300, to: 100 } }
		]
	},
	/** Hugs the hull when outgunned and the hull is close. */
	cover: {
		weight: 0.95,
		considerations: [
			{ input: 'threat', curve: { kind: 'ramp', from: 0.3, to: 0.8 } },
			{ input: 'cover', curve: { kind: 'ramp', from: 0, to: 0.8 } }
		]
	}
};

/**
 * The city intruder's actions (#411), once it is loose in Macross City: the
 * order breaks exact ties. `wander` roams the street grid; `havoc` hovers and
 * shoots up the buildings at hand; `wary` keeps its distance from a Veritech
 * and holds its fire; `hunt` stalks a pilot on foot.
 */
export const CITY_ACTIONS = ['wander', 'havoc', 'wary', 'hunt'] as const;
export type CityAction = (typeof CITY_ACTIONS)[number];

/**
 * Its rules, read by the same scorer and editable in the same editor (#286).
 *
 * Taste call (pacing), a guess not yet seen by David: it roams; with its guns
 * cool (`ammo`) it stops to shoot up a street; a Veritech inside 600 m, or
 * one aiming at it, puts it on its guard; a pilot on foot it does not fear,
 * and in the mood (`whim`) it comes after one in the open inside 520 m.
 */
export const CITY_BEHAVIOUR: Behaviour<CityAction> = {
	/** Roams: what it does when nothing else scores. */
	wander: { weight: 0.45, considerations: [] },
	/** Shoots up the buildings at hand till its guns are spent (`ammo` reads 0 till they have cooled). */
	havoc: {
		weight: 0.7,
		considerations: [{ input: 'ammo', curve: { kind: 'ramp', from: 0, to: 0.2 } }]
	},
	/** On its guard against a Veritech close by... */
	wary: {
		weight: 0.95,
		considerations: [
			{ input: 'armed', curve: { kind: 'ramp', from: 0, to: 1 } },
			{ input: 'distance', curve: { kind: 'ramp', from: 600, to: 250 } }
		],
		/** ...or one aiming at it, wherever it is. */
		or: {
			weight: 0.95,
			considerations: [
				{ input: 'armed', curve: { kind: 'ramp', from: 0, to: 1 } },
				{ input: 'threat', curve: { kind: 'ramp', from: 0.15, to: 0.5 } }
			]
		}
	},
	/** Comes after a pilot on foot in the open, close enough, when the mood takes it. */
	hunt: {
		weight: 0.9,
		considerations: [
			{ input: 'exposed', curve: { kind: 'ramp', from: 0, to: 1 } },
			{ input: 'distance', curve: { kind: 'ramp', from: 520, to: 260 } },
			{ input: 'whim', curve: { kind: 'ramp', from: 0.35, to: 0.6 } }
		]
	}
};
