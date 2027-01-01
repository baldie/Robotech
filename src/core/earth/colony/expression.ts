/**
 * What an Invid's bearing should say of what is on its mind (#4059), for whoever draws or
 * sounds it (#4060, #4061, #4064), and for another Scout that sees it (#4297, ./company, which
 * alone in core goes by it). It reads that one's own record and changes nothing. Null: a pose of the game's own has it (down, flying, after
 * somebody, its claw up, under orders).
 */
import { buried, scoutUp, type Scout } from '../scout';
import { ATTENTION, bearingTo } from './attention';

export const MOODS = [
	'quiet',
	/** Something new, and it cannot tell what. */
	'uncertain',
	/** Going to see, or looking it over. */
	'inspecting',
	/** Something strong, just now. */
	'startled',
	/** Drawing off with its mind on it. */
	'wary',
	/** Two things at once, each where it knows. */
	'torn',
	/** What it was after is gone, or could not be got to. */
	'lost'
] as const;
export type Mood = (typeof MOODS)[number];

export interface Expression {
	readonly mood: Mood;
	/** Where it perceives the thing (radians on the map); absent where there is none. */
	readonly bearing?: number;
	/** ...and the thing before that, for a look from one to the other. */
	readonly other?: number;
	/** Ticks since the thing took its mind, or since the mood began. */
	readonly since: number;
	/** 0 to 1: how strong it is to it. */
	readonly confidence: number;
}

/** For this long (ticks) after something strong it is startled, and lost after losing one. */
export const MOOD_TICKS = { startled: 30, lost: 60 } as const;

/** Off a page's Invid (`Scout.shows`, #4065) it is as the server worked it out, whatever the `tick`. */
export function expressionOf(s: Scout, tick: number): Expression | null {
	if (s.shows) return s.shows;
	if (!scoutUp(s) || s.alert.state !== 'unaware') return null;
	// A Royal Command Battloid is at home in the air (#4060); for the rest a flight has the body.
	if (s.claw || s.told || (s.flight && !s.royal) || s.flight?.sky) return null;
	if (s.knocked || buried(s) || s.royal?.point || s.royal?.act) return null;
	if (s.soldier?.point || s.soldier?.laser) return null;
	const { focus, doing, before, ended } = s.attention ?? {};
	if (!focus) {
		const since = ended ? tick - ended.at : 0;
		const lost = ended && ended.how !== 'done' && since < MOOD_TICKS.lost;
		return { mood: lost ? 'lost' : 'quiet', since, confidence: 0 };
	}
	const { where, salience, since, last } = focus;
	const other = before && before.until > tick ? bearingTo(s.position, before.where) : undefined;
	const mood: Mood =
		salience >= ATTENTION.strong && tick - since < MOOD_TICKS.startled
			? 'startled'
			: doing?.does === 'withdraw'
				? 'wary'
				: doing?.does === 'inspect'
					? 'inspecting'
					: other !== undefined
						? 'torn'
						: 'uncertain';
	return {
		mood,
		bearing: bearingTo(s.position, where),
		...(mood === 'torn' ? { other: other! } : {}),
		since: tick - since,
		confidence: salience * Math.max(0, 1 - (tick - last) / ATTENTION.forget)
	};
}

/** Ticks since `s` got to what it went to look at; -1 where it has not. */
export function thereFor(s: Scout, tick: number): number {
	const { there } = s.attention?.doing ?? {};
	return s.shows?.there ?? (there === undefined ? -1 : tick - there);
}
