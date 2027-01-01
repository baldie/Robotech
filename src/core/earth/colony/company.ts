/**
 * What a Scout makes of another that has plainly noticed something (#4297): one more thing its
 * own eyes can tell it, and the only way what one Invid notices ever gets to another.
 *
 * By Decision 0021 it is a sense and no more. What it sees is how that one holds itself, by
 * ./expression, which is what the body on the screen is posed from: that it is up and looking, which
 * way its eye points, and how sure it is. It is never told what the thing is, how far off, or
 * where: it takes it to be a little way in front of the one that looks. Nothing here says what to do
 * about it. That is weighed as anything else it notices is (./attention, ./curiosity).
 *
 * It sees them as it always has (../neighbors): the nearest four, within 30 m, before its eyes,
 * and nothing between. One after the player, under orders, in the air or clawing has a pose of the
 * game's own, and shows nothing here, so none of this can give the player away.
 *
 * **It dies out.** What it has of another is always fainter than that one had it, so word gets no
 * further than a few of them and cannot go round and round. One that looks right at it is no news either.
 */
import type { RoamWorld } from '../../guide/roam';
import { neighborsSeen } from '../neighbors';
import type { Spot } from '../openGround';
import type { Scout } from '../scout';
import type { Sensed } from './evidence';
import { expressionOf, type Expression } from './expression';

/** Guesses, for development scenes to tune. */
export const COMPANY = {
	/** It has to see the other at it for so long (ticks): nobody starts because another just did. */
	after: 12,
	/** As strong to it as to the other, times this. Under `ATTENTION.strong` always, so nothing at second hand startles anybody. */
	trust: 0.69,
	/** The thing is taken to be this far (m) in front of whoever looks at it, on a grid of so many. */
	ahead: 8,
	grid: 4,
	/** One that looks no further than this (radians) to either side of it is looking at it. */
	atMe: Math.PI / 9
} as const;

/** Something another is seen to have noticed. Whose doing it is, is for a diagnosis (`shownBy`) and not in it. */
export type Shown = Pick<Sensed, 'where' | 'salience' | 'age'>;

type Hides = ((a: Spot, b: Spot) => boolean) | undefined;
type Showing = Expression & { readonly bearing: number };

/** How `s` holds itself, if anybody could tell by it that it has noticed something. */
function showing(s: Scout, tick: number): Showing | null {
	// A Soldier and the rest are no company to a Scout (../neighbors).
	if (s.kind) return null;
	const e = expressionOf(s, tick);
	if (!e || e.mood === 'quiet' || e.mood === 'lost' || e.bearing === undefined) return null;
	return e.since >= COMPANY.after ? { ...e, bearing: e.bearing } : null;
}

/** Those of `all` who show anything, and how: once a step does for everybody who looks. */
export function showingIn(all: readonly Scout[], tick: number): ReadonlyMap<Scout, Showing> {
	const out = new Map<Scout, Showing>();
	for (const s of all) {
		const e = showing(s, tick);
		if (e) out.set(s, e);
	}
	return out;
}

const onGrid = (v: number) => Math.round(v / COMPANY.grid) * COMPANY.grid + 0;

function madeOf(me: Scout, { position: p }: Scout, e: Showing): Shown | null {
	const off = Math.atan2(me.position.x - p.x, me.position.z - p.z) - e.bearing;
	if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) <= COMPANY.atMe) return null;
	const salience = Math.round(e.confidence * COMPANY.trust * 100) / 100;
	if (!salience) return null;
	return {
		where: {
			kind: 'patch',
			x: onGrid(p.x + Math.sin(e.bearing) * COMPANY.ahead),
			z: onGrid(p.z + Math.cos(e.bearing) * COMPANY.ahead),
			radius: COMPANY.ahead
		},
		...{ salience, age: e.since }
	};
}

/** Each other that shows `me` something, by its id, and what: for a tool. A Scout is given the second alone (`shownTo`). */
export function shownBy(
	me: Scout,
	all: readonly Scout[],
	at: ReadonlyMap<Scout, Showing>,
	sight: RoamWorld,
	hides: Hides
): (readonly [id: number, shown: Shown])[] {
	// Nobody else has noticed anything, which is nearly always: no line is traced.
	if (me.kind || !at.size || (at.size === 1 && at.has(me))) return [];
	return neighborsSeen(me, all, sight, hides).flatMap((s) => {
		const e = at.get(s);
		const shown = e && madeOf(me, s, e);
		return shown ? [[s.id, shown] as const] : [];
	});
}

/** What `me` has of the others in `all`, who are as the step began, and `at` what they show. */
export const shownTo = (...asked: Parameters<typeof shownBy>): Shown[] =>
	shownBy(...asked).map(([, shown]) => shown);
