/**
 * What an Invid's bearing should say of what is on its mind (#4059), for whoever draws or
 * sounds it (#4060, #4061, #4064). It reads that one's own record and changes nothing, and
 * nothing in core reads it back. Null: a pose of the game's own has it (down, flying, after
 * somebody, its claw up, under orders).
 */
import type { Scout } from '../scout';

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

export function expressionOf(s: Scout, tick: number): Expression | null {
	void [s, tick];
	return null;
}
