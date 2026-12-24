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
 * order breaks exact ties. `wander` roams the street grid (and goes to look
 * at what it heard, #449); `havoc` hovers and shoots up the buildings at
 * hand; `wary` breaks off from a Veritech and holds its fire; `hunt` comes
 * after you: a pilot on foot, or the machine once it has spotted it (#585).
 */
export const CITY_ACTIONS = ['wander', 'havoc', 'wary', 'hunt'] as const;
export type CityAction = (typeof CITY_ACTIONS)[number];

/**
 * Its rules, read by the same scorer and editable in the same editor (#286).
 *
 * Taste call (pacing), a guess not yet seen by David: it roams; with its guns
 * cool (`ammo`) it stops to shoot up a street; a pilot on foot it does not
 * fear, and in the mood (`whim`) it comes after one in the open inside 520 m.
 * Spotted, it charges, on foot or in the machine (#585, David: "They're not
 * really coming to fight unless they see me walking around on foot"): a
 * Veritech it has spotted it fights inside 800 m, fading out by 1200 m, mood
 * or not. Only badly hurt does it break off from one (`wary`, which stirs
 * under 25% and is all-out by 10%): inside 800 m it outscores the fight below
 * about 11%. Only the kinds that fall back do (#2940, #2988, guide/fallback
 * `breaksOff`, `neverRuns`). Nothing here reacts to a Veritech it has not spotted:
 * it hears one, and goes to look (#449).
 */
export const CITY_BEHAVIOUR: Behaviour<CityAction> = {
	/** Roams: what it does when nothing else scores. */
	wander: { weight: 0.45, considerations: [] },
	/** Shoots up the buildings at hand till its guns are spent (`ammo` reads 0 till they have cooled). */
	havoc: {
		weight: 0.7,
		considerations: [{ input: 'ammo', curve: { kind: 'ramp', from: 0, to: 0.2 } }]
	},
	/** Breaks off from a Veritech it has spotted, when it is badly hurt. */
	wary: {
		weight: 0.95,
		considerations: [
			{ input: 'armed', curve: { kind: 'ramp', from: 0, to: 1 } },
			{ input: 'spotted', curve: { kind: 'ramp', from: 0, to: 1 } },
			{ input: 'health', curve: { kind: 'ramp', from: 0.25, to: 0.1 } }
		]
	},
	/** Comes after a pilot on foot in the open, close enough, when the mood takes it... */
	hunt: {
		weight: 0.9,
		considerations: [
			{ input: 'exposed', curve: { kind: 'ramp', from: 0, to: 1 } },
			{ input: 'distance', curve: { kind: 'ramp', from: 520, to: 260 } },
			{ input: 'whim', curve: { kind: 'ramp', from: 0.35, to: 0.6 } }
		],
		/** ...or charges a Veritech it has spotted, whatever its mood (#585). */
		or: {
			weight: 0.9,
			considerations: [
				{ input: 'armed', curve: { kind: 'ramp', from: 0, to: 1 } },
				{ input: 'spotted', curve: { kind: 'ramp', from: 0, to: 1 } },
				{ input: 'distance', curve: { kind: 'ramp', from: 1200, to: 800 } }
			]
		}
	}
};
