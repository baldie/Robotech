/**
 * Which of what the Invid show of something they noticed (core/earth/colony/cues) is heard
 * (#4064): the odd one, near you, and only of what is new to them. Engine-free; it names a
 * sound the Scouts' voice has already (./invidVoices), and src/ui/invidAudio plays it by the
 * voice's own distances, voices and bus. It reads core's events and changes none.
 *
 * Most have no sound yet: those are hooks, silent, each with the name of the file it waits for
 * (`missing`). The list is in tools/invid/swarm/colony.sounds.md; David's own is #3748. What
 * they do when they notice *you* is not here: that has its sounds (./invidAlert, ./invid).
 *
 * Taste call (taste:audio): every number here is a guess, not yet heard by David.
 */
import type { InvidAct } from '../earth/invidActs';
import type { InvidCue, InvidCueKind } from '../earth/colony/cues';
import { carries, INVID_HEARD } from './invid';
import type { Ear } from './intruder';
import type { InvidVoice } from './invidPick';
import type { InvidSound } from './invidVoices';

/**
 * The sound each has in the Scouts' voice, where one is picked. Null: none fits. `notice` would
 * say it is after you, and `hurt` that it is hit.
 */
export const REACTION_SOUNDS: Readonly<Record<InvidCueKind, (InvidSound & 'lost') | null>> = {
	startle: null,
	curious: null,
	wary: null,
	// The questioning click of one that gives up on you: here, on what it went to see.
	lost: 'lost',
	settle: null
};

export const REACTIONS = {
	/** After one is heard, none of any of them for this long (ms)... */
	restMs: 4000,
	/** ...nor of that same one for this long. */
	eachMs: 15000,
	/** A thing this new to it (0..1) is news. Met before, it makes no sound of it. */
	novel: 0.9,
	/** None for this long (ms) after one is after you, has lost you, puts its claw up or charges a gun: that is what to listen for. */
	yieldMs: 3000
} as const;

export interface ReactionHearing {
	/** When the last was heard, and when there was last something that matters more, ms. */
	readonly lastMs: number;
	readonly yieldedMs: number;
	/** When each Invid was last heard, by id: none longer ago than `eachMs`. */
	readonly each: Readonly<Record<number, number>>;
}
export const REACTIONS_UNHEARD: ReactionHearing = {
	lastMs: -Infinity,
	yieldedMs: -Infinity,
	each: {}
};

/** The sound `cue` has in `voice`; null for a silent hook. The voices are only a Scout's. */
export const reactionSound = (cue: Pick<InvidCue, 'kind' | 'what'>, voice: InvidVoice | null) =>
	voice && cue.kind === 'scout' ? REACTION_SOUNDS[cue.what] : null;

const NAMES: Readonly<Record<InvidCue['kind'], string>> = {
	scout: 'scout',
	soldier: 'soldier',
	shockTrooper: 'trooper',
	enforcer: 'enforcer',
	royalCommand: 'battloid'
};
/** The file a silent `cue` waits for, named as those of #3748 are. */
export const missing = ({ kind, what }: Pick<InvidCue, 'kind' | 'what'>): string =>
	`earth_${NAMES[kind]}_${what}`;

const MATTERS: readonly InvidAct['what'][] = ['notice', 'lost', 'raise'];

/**
 * One step at `nowMs` of the run's clock: the one of `cues` that is heard from `ear`, if any,
 * as what the voice plays (`play`); and those a sound is missing for that it would have been
 * worth having for (`silent`). `acts` and `warned` are the same step's.
 */
export function hearReactions(
	was: ReactionHearing,
	nowMs: number,
	{
		cues = [],
		acts = [],
		warned = false
	}: {
		readonly cues?: readonly InvidCue[] | undefined;
		readonly acts?: readonly InvidAct[] | undefined;
		/** Whether any, of any kind, found you in it or did something with its guns. */
		readonly warned?: boolean;
	},
	ear: Ear | null,
	voice: InvidVoice | null
): {
	readonly state: ReactionHearing;
	readonly play: InvidAct | null;
	readonly silent: readonly InvidCue[];
} {
	// A clock gone back is another run's.
	let state = Math.max(was.lastMs, was.yieldedMs) > nowMs ? REACTIONS_UNHEARD : was;
	if (warned || acts.some((a) => MATTERS.includes(a.what))) state = { ...state, yieldedMs: nowMs };
	if (!cues.length || !ear || nowMs - state.yieldedMs < REACTIONS.yieldMs)
		return { state, play: null, silent: [] };
	const { eye } = ear;
	const near = cues
		.filter((c) => c.novel >= REACTIONS.novel)
		.map((cue) => {
			const d = Math.hypot(cue.at.x - eye.x, cue.at.y - eye.y, cue.at.z - eye.z);
			return { cue, by: carries(d, INVID_HEARD.sounds.lost), d };
		})
		.filter(({ by }) => by > 0)
		// The nearest, and of two as near the same one whatever order they come in.
		.sort((a, b) => a.d - b.d || a.cue.id - b.cue.id);
	const silent = near.flatMap(({ cue }) => (reactionSound(cue, voice) ? [] : [cue]));
	const first =
		nowMs - state.lastMs < REACTIONS.restMs
			? undefined
			: near.find(
					({ cue }) =>
						reactionSound(cue, voice) &&
						nowMs - (state.each[cue.id] ?? -Infinity) >= REACTIONS.eachMs
				)?.cue;
	if (!first) return { state, play: null, silent };
	const each = Object.fromEntries(
		Object.entries(state.each).filter(([, ms]) => nowMs - ms < REACTIONS.eachMs)
	);
	return {
		state: { ...state, lastMs: nowMs, each: { ...each, [first.id]: nowMs } },
		play: { id: first.id, what: reactionSound(first, voice)!, at: first.at },
		silent
	};
}
