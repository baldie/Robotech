/**
 * How an armed Invid fires (#3296, David: "They first telegraph their shots by a pink ball
 * that grows from there gun barrels and then the discs pulse out of there"): a warning,
 * then a burst of pairs, a disc from each barrel, slow enough to see coming and step out
 * of the way of.
 *
 * Plain records on the sim clock. A `DiscGun` lives on the record of the Invid that has it;
 * a `Disc` is the run's own once it is let go, so its Invid's death does not take it back.
 * The Shock Trooper is the first with one (#3425, ./trooper, ./trooperStep).
 * A fight steps them in this order: `stepDiscs` with what the discs can strike, then each
 * gun, then `discsFrom` for any it let go. The look is render/city/discView.
 */
import { add, dot, EPSILON_MS, length, scale, sub, type Vec3 } from '../math';

/** Every number a guess (taste: pacing), not yet seen by David. */
export const DISCS = {
	/** From the ball's first glimmer to the first pair, ms. */
	warnMs: 1080,
	/** Pairs in a burst, and from each to the next, ms. */
	pairs: 4,
	gapMs: 180,
	/** m a second: 16 m off, half a second to get out of the way. A sprint is 8.5. */
	speed: 30,
	/** How far one goes with nothing in its way, m. */
	reach: 90,
	/** From its middle to its edge, m: what it strikes with, and as big as it is drawn. */
	radius: 0.55,
	/** How far to its own side of the target each of a pair passes, m: stood still, both strike you. */
	spread: 0.6
} as const;
/** Let go at a jet in the air (#4364): how fast one goes (m/s), and how far (m). Guesses. */
export const FAST = { speed: 150, reach: 430 } as const;
/**
 * Balls and discs drawn at once, all Invid together (core/city/fxBudget `invidDiscs`): one
 * firing has ten at most. Past it, the nearest are drawn.
 */
export const DISC_POOL = { desktop: 96, lowPower: 26 } as const;
/** How much of the ball is left as the last pair goes. */
const SPENT = 0.4;

/** An Invid's guns, all its barrels together. */
export interface DiscGun {
	/** Ms since it was pulled; null while it is not firing. */
	readonly heldMs: number | null;
	/** Pairs let go since then. */
	readonly gone: number;
}
/** One disc in the air. It never turns. */
export interface Disc {
	readonly id: string;
	/** The barrel it left, and its way from there (a unit). */
	readonly from: Vec3;
	readonly dir: Vec3;
	/** Which of a pair it is: -1 to the left of its way, 1 to the right, 0 from a lone barrel. */
	readonly side: -1 | 0 | 1;
	/** In the air so far. */
	readonly ageMs: number;
	/** ...and a step ago: the same while the run is held (core/run `frozen`). */
	readonly beforeMs: number;
	/** A Royal Command Battloid's (#3432), which hits a house harder, or a Scout's (#3895), a light one; absent, a Shock Trooper's. */
	readonly who?: 'royalCommand' | 'scout';
	/** At a jet in the air (#4364): it goes as `FAST` has it. */
	readonly fast?: true;
}

export const discGun = (): DiscGun => ({ heldMs: null, gone: 0 });

/**
 * One step. `pull` starts it, if it is not firing already; `up` is false once its Invid is
 * dead, thrown back or otherwise stopped, and then nothing more is let go and the ball is
 * out, even on the step a pair was due. `pairs`: how many went on this step.
 */
export function stepDiscGun(
	gun: DiscGun,
	{ pull, up }: { readonly pull: boolean; readonly up: boolean },
	stepMs: number
): { gun: DiscGun; pairs: number } {
	if (!up || (gun.heldMs === null && !pull)) return { gun: discGun(), pairs: 0 };
	const heldMs = (gun.heldMs ?? 0) + stepMs;
	const due = Math.floor((heldMs - DISCS.warnMs + EPSILON_MS) / DISCS.gapMs) + 1;
	const gone = Math.min(DISCS.pairs, Math.max(0, due));
	return {
		gun: gone === DISCS.pairs ? discGun() : { heldMs, gone },
		pairs: gone - gun.gone
	};
}

/** How big the ball at each barrel is, of its whole size: it grows through the warning and shrinks as the pairs go. */
export function swell({ heldMs }: DiscGun): number {
	if (heldMs === null) return 0;
	if (heldMs < DISCS.warnMs) return heldMs / DISCS.warnMs;
	const spent = (heldMs - DISCS.warnMs) / (DISCS.gapMs * Math.max(1, DISCS.pairs - 1));
	return 1 - (1 - SPENT) * Math.min(1, spent);
}

const unit = (v: Vec3): Vec3 => scale(v, 1 / (length(v) || 1));

/**
 * A disc from each of `barrels`, as they are at this moment, at the target `at`. Two or
 * more go to either side of it, by the side their barrel is on. `shot` names them: one
 * word for each time any gun lets go, never used twice in a run.
 */
export function discsFrom(shot: string, barrels: readonly Vec3[], at: Vec3): Disc[] {
	const middle = scale(
		barrels.reduce((sum, b) => add(sum, b), { x: 0, y: 0, z: 0 }),
		1 / Math.max(1, barrels.length)
	);
	const ahead = sub(at, middle);
	// To the right of the way there, on the level.
	const right = unit({ x: ahead.z, y: 0, z: -ahead.x });
	return barrels.map((from, n) => {
		const off = dot(sub(from, middle), right);
		const side = Math.abs(off) < 1e-6 ? 0 : off > 0 ? 1 : -1;
		const to = side ? add(at, scale(right, side * Math.min(DISCS.spread, Math.abs(off)))) : at;
		const dir = unit(sub(to, from));
		return { id: `${shot}:${n}`, from: { ...from }, dir, side, ageMs: 0, beforeMs: 0 };
	});
}

/** Where its middle is; `backMs` before now, for a picture between two steps, and no further back than the last. */
export const discAt = ({ from, dir, ageMs, beforeMs, fast }: Disc, backMs = 0): Vec3 =>
	add(from, scale(dir, ((fast ? FAST : DISCS).speed * Math.max(beforeMs, ageMs - backMs)) / 1000));

/**
 * One step of every disc in the air. `lands` is what they can strike: where on the way
 * `from`, `to` a disc of `DISCS.radius` first meets something, or null. One that lands or
 * comes to its reach is gone.
 */
export function stepDiscs(
	discs: readonly Disc[],
	lands: (from: Vec3, to: Vec3, disc: Disc) => Vec3 | null,
	stepMs: number
): { discs: readonly Disc[]; landed: { id: string; at: Vec3 }[] } {
	const landed: { id: string; at: Vec3 }[] = [];
	const left: Disc[] = [];
	for (const disc of discs) {
		const next = { ...disc, ageMs: disc.ageMs + stepMs, beforeMs: disc.ageMs };
		const at = lands(discAt(disc), discAt(next), disc);
		if (at) landed.push({ id: disc.id, at });
		else {
			const { speed, reach } = disc.fast ? FAST : DISCS;
			if ((next.ageMs * speed) / 1000 < reach) left.push(next);
		}
	}
	return { discs: left, landed };
}
