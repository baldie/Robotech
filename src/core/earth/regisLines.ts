/**
 * What the Regis says (#3917): David's 71 recorded lines, which moment each is for, and
 * what has to be so for it to be said. ./regis decides when, and through whom.
 *
 * `clip` is the recording (assets/audio/sfx/`clip`.ogg) and `ms` how long it is: the
 * gesture (render/city/regisGesture) ends with the words. The words themselves are in the
 * comment beside each. Which line is for which moment is David's table on the ticket; the
 * rest is a guess (taste:audio), not yet heard by him in the game.
 */

/** What must be so for a line that says more than its moment does. Lines without one fit any time their moment comes. */
export type RegisNeeds =
	/** One of hers has somebody. */
	| 'seen'
	/** One of hers feels Protoculture now. */
	| 'felt'
	/** A house by where she speaks of. */
	| 'houses'
	/** The player they are after is in, on or near a machine; or near one, and not on it. */
	| 'machine'
	| 'offMachine'
	/** Another of hers near enough to be told. */
	| 'many'
	/** The second wave, or a later one. */
	| 'later'
	/** The player is the only one in the world. */
	| 'alone'
	/** One of hers holds its fire for a flower's sake. */
	| 'spares'
	/** A player has been stationary inside a Flower of Life for more than two continuous seconds (#4528). */
	| 'hides';

export interface RegisWords {
	readonly clip: string;
	readonly ms: number;
	readonly needs?: RegisNeeds;
}

/** Lines `from` on of recordings `regis_<name>_<n>`. */
const say = (name: string, lines: Readonly<Record<number, number | [number, RegisNeeds]>>) =>
	Object.entries(lines).map(([n, is]): RegisWords => {
		const clip = `regis_${name}_${n}`;
		return typeof is === 'number' ? { clip, ms: is } : { clip, ms: is[0], needs: is[1] };
	});

/**
 * How a line sits with the rest. `calm`: said for its own sake, and an urgent one cuts it
 * short. `plain`: waits out her quiet, and is not cut. `urgent`: waits only `REGIS.restMs`.
 */
export type RegisTone = 'calm' | 'plain' | 'urgent';

export interface RegisCue {
	readonly tone: RegisTone;
	/** She lets it go unsaid once it is this old (ms). */
	readonly freshMs: number;
	/** It is said to the one it happened to, through another if there is another. */
	readonly to?: true;
	readonly lines: readonly RegisWords[];
}

/** What she speaks to, the least pressing first: of several at once she says the last. */
export const CUES = {
	// "The flowers thrive here." "They built all of this, and then they burned it." "We wandered
	// so long to find this place." "Such a strange form, the human." "Sleep, little ones. I will
	// keep watch." "This world remembers them. It will forget."
	idle: {
		tone: 'calm',
		freshMs: 5000,
		lines: say('idle', { 2: 2027, 3: 3378, 4: 2997, 5: 2924, 6: 3400, 8: 3485 })
	},
	// "I will guide you, my child." "Be still. I am with you now." "Your eyes are mine." "Now they face me."
	control: {
		tone: 'calm',
		freshMs: 5000,
		lines: say('control', { 1: 2103, 2: 2794, 3: 2102, 4: [1675, 'seen'] })
	},
	// "Tend them gently, my children."
	tends: { tone: 'calm', freshMs: 5000, lines: say('flower', { 5: 2374 }) },
	// "Something stirs. Find it." "I feel Protoculture. Seek it out." "Search the dwellings."
	// "They are near. Be patient." "Listen for their machines." "Spread out, my children."
	search: {
		tone: 'calm',
		freshMs: 5000,
		lines: say('search', {
			1: 2614,
			2: [3270, 'felt'],
			3: [1749, 'houses'],
			4: 2368,
			5: 1922,
			6: [1920, 'many']
		})
	},
	// "You are alone, human. I never am." "This is our home now." "I have a thousand children."
	// "Put down your weapon and it will be quick." "Your kind had its time."
	player: {
		tone: 'calm',
		freshMs: 5000,
		lines: say('player', { 1: [3540, 'alone'], 2: 2161, 3: 2155, 4: 2535, 5: 2097 })
	},
	// "Descend, my children." "Send more!" "You have only delayed us." "Let them see how many we
	// are." A wave takes half a minute to come down, and then has to walk in.
	wave: {
		tone: 'plain',
		freshMs: 75_000,
		lines: say('wave', { 1: 2001, 2: 1200, 3: [1638, 'later'], 4: 2694 })
	},
	// "Destroy them!" "Surround them!" "All of you, now!" "Destroy their machines!" "Leave them
	// nowhere to run!" "Drive them into the open!" "Do not let them reach their machines!"
	attack: {
		tone: 'plain',
		freshMs: 3000,
		lines: say('attack', {
			1: 1370,
			2: [1357, 'many'],
			3: [1696, 'many'],
			4: [1996, 'machine'],
			5: 2085,
			6: 1762,
			7: [2501, 'offMachine']
		})
	},
	// "I felt that." "My child..." "Every one you destroy, I mourn." "You will answer for them."
	down: {
		tone: 'plain',
		freshMs: 4000,
		lines: say('loss', { 1: 1568, 2: 1487, 3: 2985, 4: 2127 })
	},
	// "Where have they gone?" "They are hiding. Keep searching." "The trail is cold." "Return to
	// your rounds." "They will reveal themselves. Humans always do."
	lost: {
		tone: 'plain',
		freshMs: 5000,
		lines: say('lost', { 1: 1544, 2: 2347, 3: 1706, 4: 1807, 5: 3766 })
	},
	// "There. The human." "You are found." "You cannot hide from all of my eyes." "They have shown themselves."
	spotted: {
		tone: 'urgent',
		freshMs: 4000,
		lines: say('spotted', { 1: 2033, 2: 1400, 3: 2866, 4: 1897 })
	},
	// "Swarm them!" "Scouts, to me!"
	scout: { tone: 'urgent', freshMs: 4000, lines: say('scout', { 1: 1348, 2: 1647 }) },
	// "Hold your fire! The flower must not be harmed!" "You dare hide among the flowers?" "Step away from what is sacred."
	flowers: {
		tone: 'urgent',
		freshMs: 4000,
		lines: say('flower', { 1: [3713, 'spares'], 2: [2973, 'hides'], 3: 2553 })
	},
	// "Why do you hesitate, daughter?" "Do not pity them."
	pink: { tone: 'urgent', freshMs: 4000, to: true, lines: say('pink', { 1: 2266, 2: 1506 }) },
	// "Leave nothing standing, my son." "Control your rage."
	green: { tone: 'urgent', freshMs: 4000, to: true, lines: say('green', { 1: 2806, 2: 2275 }) },
	// "Rise from below!" The one line that is an order: see ./regis `obeyed` (#4338).
	trooper: { tone: 'urgent', freshMs: 3000, to: true, lines: say('trooper', { 1: 1635 }) },
	// "Burn it down!" "Bring down those walls!"
	enforcer: {
		tone: 'urgent',
		freshMs: 2500,
		to: true,
		lines: say('enforcer', { 1: 1501, 2: [2803, 'houses'] })
	},
	// "There! Protoculture!"
	decoy: { tone: 'urgent', freshMs: 3000, lines: say('decoy', { 1: 2558 }) },
	// "A trick. How very human." "Do not be deceived again!"
	decoyed: { tone: 'urgent', freshMs: 5000, lines: say('decoy', { 2: 2655, 3: 2421 }) },
	// "Thief! That is our life you tear from the ground!"
	torn: { tone: 'urgent', freshMs: 6000, lines: say('flower', { 4: 3999 }) },
	// "Fall back to me!" "Impossible. They are only human." "Why do you still fight?" "What are you?"
	losing: {
		tone: 'urgent',
		freshMs: 6000,
		lines: say('losing', { 1: [1693, 'many'], 2: 2758, 3: 2018, 4: 1388 })
	},
	// "ENOUGH!"
	bigDown: { tone: 'urgent', freshMs: 5000, lines: say('loss', { 5: 946 }) },
	// "They weaken. Finish it!" "You are so very fragile."
	hurt: { tone: 'urgent', freshMs: 4000, lines: say('winning', { 1: 2520, 2: 2180 }) },
	// "Rest now, human." "It is over. Return to the Hive."
	fallen: { tone: 'urgent', freshMs: 4000, lines: say('winning', { 3: 1790, 4: 2822 }) }
} as const satisfies Readonly<Record<string, RegisCue>>;

export type RegisMoment = keyof typeof CUES;
export const MOMENTS = Object.keys(CUES) as readonly RegisMoment[];
/** `CUES`, each as any of them. */
export const cueOf = (moment: RegisMoment): RegisCue => CUES[moment];
/** Every recording there is, once. */
export const REGIS_WORDS: readonly RegisWords[] = MOMENTS.flatMap((m) => cueOf(m).lines);

/**
 * What she says in the opening of every run (#4330, ./opening), whether or not she is in the
 * rest of it: "They are hiding. Keep searching." A guess at which line (taste:audio).
 */
export const SEARCH_ORDER = { moment: 'lost', line: 1, ...CUES.lost.lines[1]! } as const;

/**
 * ...and as the Cyclone the player has filled starts, and they all turn to it (#4505):
 * "There! Protoculture!" The ticket says only "the Protoculture line"; which is a guess (taste:audio).
 */
export const ALARM = { moment: 'decoy', line: 0, ...CUES.decoy.lines[0]! } as const;
