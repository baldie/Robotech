/**
 * The loading screens' tips (#4108). David: "We should cycle through game tips
 * in loading screens. Like hiding in the flower of life. Tips should be biome
 * specific". The words are Scout's, for him to cross out or reword.
 *
 * One line each, best first: they show in this order (./deck). To add one, add a
 * line here and its proof, under the same id, in tips.test.ts. About eight a place
 * and 80 characters: a better one replaces the weakest. None names a key, says
 * what a mission line says, or is about something behind a switch.
 */
import type { Biome } from '../../core/city/pick';

export interface Tip {
	/** Its own for good: what a device remembers having shown, and what its proof is filed under. */
	readonly id: string;
	readonly place: Biome;
	readonly words: string;
	/** The ticket the rule came from. */
	readonly issue: number;
	/** Kept back until this device has loaded the place before: it would give a surprise away. */
	readonly secondVisit?: true;
}

// prettier-ignore
export const TIPS: readonly Tip[] = [
	{ id: 'S1', place: 'space', issue: 221, words: 'Keep the intruder near the middle of your view to lock your missiles on.' },
	{ id: 'S2', place: 'space', issue: 2611, words: 'Your missiles don’t refill. Any you save come with you into City Section 2.' },
	{ id: 'S3', place: 'space', issue: 905, words: 'Going too fast? Change to Guardian to slow right down.' },
	{ id: 'S4', place: 'space', issue: 266, words: 'Lost the intruder? Follow the arrow at the edge of the screen.' },
	{ id: 'S5', place: 'space', issue: 692, words: 'Stay clear of trouble for a few seconds and your shield refills.' },

	{ id: 'C1', place: 'city', issue: 449, words: 'The Zentraedi hear your engines, not your footsteps. Park out of sight and walk.' },
	{ id: 'C2', place: 'city', issue: 1617, words: 'Look for a blue light on a tall mast. The depot below sells upgrades between waves.' },
	{ id: 'C3', place: 'city', issue: 446, words: 'Repairs take a kit. Carry one from a depot back to your jet fighter.' },
	{ id: 'C4', place: 'city', issue: 1822, words: 'Protoculture on a rooftop is worth twice what you find indoors.' },
	{ id: 'C5', place: 'city', issue: 2356, words: 'Battloid can lift a parked car and hold it up as a shield.' },
	{ id: 'C6', place: 'city', issue: 1108, words: 'In Battloid, crouch behind cover. You rise to shoot, then drop back down.' },
	{ id: 'C7', place: 'city', issue: 1632, words: 'If a building loses all its windows at once, get out. It’s close to coming down.' },
	{ id: 'C8', place: 'city', issue: 676, words: 'If your parked jet fighter is destroyed, your radar points to your one spare.' },

	// The example is David's own.
	{ id: 'E1', place: 'earth', issue: 3586, words: 'Hide in a Flower of Life and most Invid won’t attack you. Don’t stay too long.' },
	{ id: 'E2', place: 'earth', issue: 3438, words: 'Look for parts that shine. Scrap from them is your money here. They show on your radar.' },
	{ id: 'E3', place: 'earth', issue: 3439, words: 'Spend your scrap at the trucks. They only sell between waves.' },
	{ id: 'E4', place: 'earth', issue: 3435, words: 'Protoculture won’t repair the Cyclone. Look for a repair kit on the bench beside a garage.' },
	{ id: 'E5', place: 'earth', issue: 3439, words: 'In the Cyclone’s armour, missiles reload by themselves and never run out.' },
	{ id: 'E6', place: 'earth', issue: 3585, words: 'In the Cyclone’s armour, jump high and land on an Invid Scout to crush it.' },
	{ id: 'E7', place: 'earth', issue: 3587, words: 'Riding fast? Let go of Accelerate, then brake and steer hard to spin right round.' },
	// These wait: the first visit opens on the engine starting and every Invid turning (#2734, #3830).
	{ id: 'E8', place: 'earth', issue: 2898, secondVisit: true, words: 'The Invid feel a running engine from far away. On foot, you’re much harder to find.' },
	{ id: 'E9', place: 'earth', issue: 2900, secondVisit: true, words: 'Throw a canister of Protoculture to draw the Invid away from you.' },
	{ id: 'E10', place: 'earth', issue: 4042, secondVisit: true, words: 'Jump off the Cyclone at speed and the Invid chase the empty bike.' },
	{ id: 'E11', place: 'earth', issue: 4073, words: 'Grabbed by a Shock Trooper? Press again and again to break free before it throws you.' }
];
