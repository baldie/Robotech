/**
 * Death and the MIA stamp (#441, the roguelike loop's tracer bullet; design
 * note PR #429). With the shield down the hull takes the hits, and a few of
 * them destroy the Veritech; on foot almost any enemy hit kills the pilot.
 * The run then freezes on the killing blow, the MIA screen shows, and one
 * press goes straight back in through the ceiling breach at base bars.
 *
 * There is no hull bar (David): the warning is the cockpit alarm, sparks and
 * the smoke trail (main.ts reads `hullWarning`). Repair is #446.
 *
 * Options > Experimental > Death (`?death=on`) until David has played it. It
 * applies in Macross City only: the space run stays deathless.
 *
 * Engine-free. core/run.ts keeps a `DeathState` on the run and calls
 * `hullStruck` and `fireOn`; every number is a starting guess, tuned by feel.
 */
import { dot, length, sub, type Vec3 } from '../math';
import type { RoamRules, RoamShot } from '../guide/roam';

export interface DeathTuning {
	/** Shield-down hits that destroy the Veritech (David: "a few"). */
	readonly hullHits: number;
	/** Hull hits closer together than this count once, ms: one burst is not three hits. */
	readonly hullGapMs: number;
	/** An enemy round passing this close to the machine's centre hits it, metres. */
	readonly craftRadius: number;
	/** What one such round drains from the shield, in full hits (a fifth of it is 1). */
	readonly roundDamage: number;
	/** An impact-cannon shell bursting this close to the machine hits it, metres. */
	readonly blastRadius: number;
	/** A round landing this close to the pilot kills them, metres (David: almost any hit). */
	readonly footRadius: number;
	/** A shell bursting this close to the pilot kills them, metres. */
	readonly footBlastRadius: number;
	/** From the killing blow until a press retries, ms: the stamp has landed. */
	readonly promptMs: number;
}

export const DEATH: DeathTuning = {
	hullHits: 3,
	hullGapMs: 400,
	craftRadius: 7,
	roundDamage: 0.35,
	blastRadius: 12,
	footRadius: 1.6,
	footBlastRadius: 8,
	promptMs: 900
};

/** Killed in action: where and when the run froze, and whether the pilot was on foot. */
export interface Mia {
	/** The run's clock at the killing blow, ms. */
	readonly atMs: number;
	readonly afoot: boolean;
	/** The machine, or the pilot, when it happened. */
	readonly at: Vec3;
}

export interface DeathState {
	/** Hull hits taken: never more than `hullHits`. Only repair (#446) or a new run clears them. */
	readonly hits: number;
	/** When the last one landed, ms; -Infinity before any. */
	readonly hitAt: number;
	/** Set once, by the killing blow; the run stops there. */
	readonly mia: Mia | null;
}

export function createDeath(): DeathState {
	return { hits: 0, hitAt: -Infinity, mia: null };
}

/**
 * A hit on the bare hull at `clock` (`at`: where the machine is). Inside the
 * gap after the last one it counts as that one; the last of `hullHits` is MIA.
 */
export function hullStruck(
	death: DeathState,
	clock: number,
	at: Vec3,
	tuning: DeathTuning
): DeathState {
	if (death.mia || clock - death.hitAt < tuning.hullGapMs - 1e-6) return death;
	const hits = Math.min(tuning.hullHits, death.hits + 1);
	return {
		hits,
		hitAt: clock,
		mia: hits >= tuning.hullHits ? { atMs: clock, afoot: false, at: { ...at } } : null
	};
}

/** The pilot is hit on foot at `clock`: MIA at once. */
export function pilotKilled(death: DeathState, clock: number, at: Vec3): DeathState {
	if (death.mia) return death;
	return { ...death, mia: { atMs: clock, afoot: true, at: { ...at } } };
}

/** Shortest distance from `p` to the segment `a`-`b`. */
export function segmentDistance(a: Vec3, b: Vec3, p: Vec3): number {
	const ab = sub(b, a);
	const len2 = dot(ab, ab);
	const t = len2 > 1e-12 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / len2)) : 0;
	return length(sub(p, { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t }));
}

/** What the intruder's fire this step did to whoever is at `at`. */
export interface FireOn {
	/** Shield hits' worth of damage, summed. 0 for none. */
	readonly damage: number;
	/** Unit direction from `at` toward where it came from (the first that landed). */
	readonly from: Vec3 | null;
}

/**
 * The city intruder's rounds and shells this step (#411) against the machine
 * at `at`: a round whose line passes within `craftRadius`, a shell that bursts
 * within `blastRadius`.
 */
export function fireOnMachine(
	shots: readonly RoamShot[],
	blasts: readonly Vec3[],
	at: Vec3,
	tuning: DeathTuning
): FireOn {
	let damage = 0;
	let from: Vec3 | null = null;
	for (const shot of shots) {
		if (shot.kind !== 'pulse' || segmentDistance(shot.from, shot.to, at) > tuning.craftRadius)
			continue;
		damage += tuning.roundDamage;
		from ??= toward(at, shot.from);
	}
	for (const blast of blasts) {
		if (length(sub(blast, at)) > tuning.blastRadius) continue;
		damage += 1;
		from ??= toward(at, blast);
	}
	return { damage, from };
}

/**
 * Whether the intruder's fire this step kills the pilot standing at `soles`:
 * a round landing within `footRadius` of their middle, or a shell within
 * `footBlastRadius`.
 */
export function fireKillsPilot(
	shots: readonly RoamShot[],
	blasts: readonly Vec3[],
	soles: Vec3,
	tuning: DeathTuning
): boolean {
	const middle = { x: soles.x, y: soles.y + 0.9, z: soles.z };
	return (
		shots.some((s) => segmentDistance(s.from, s.to, middle) <= tuning.footRadius) ||
		blasts.some((b) => length(sub(b, middle)) <= tuning.footBlastRadius)
	);
}

function toward(at: Vec3, source: Vec3): Vec3 {
	const d = sub(source, at);
	const n = length(d);
	return n > 1e-9 ? { x: d.x / n, y: d.y / n, z: d.z / n } : { x: 0, y: 0, z: 1 };
}

/**
 * How loud the warning is: 0 a sound hull, 1 damaged (smoke), 2 one hit from
 * MIA (heavy smoke, sparks and the alarm).
 */
export function hullWarning(death: DeathState, tuning: DeathTuning): 0 | 1 | 2 {
	if (death.hits <= 0) return 0;
	return death.hits >= tuning.hullHits - 1 ? 2 : 1;
}

/** Ms since the killing blow, or null while the run goes on. */
export function msSinceMia(death: DeathState, clock: number): number | null {
	return death.mia ? Math.max(0, clock - death.mia.atMs) : null;
}

/** One press retries once the stamp has landed. */
export function canRetry(death: DeathState, clock: number, tuning: DeathTuning): boolean {
	const ms = msSinceMia(death, clock);
	return ms !== null && ms >= tuning.promptMs;
}

/** `?death=on` (Options > Experimental > Death, #441): the tuning, else null (deathless, as before). */
export function pickDeath(search: string): DeathTuning | null {
	const word = new URLSearchParams(search).get('death')?.trim().toLowerCase();
	return word === 'on' ? DEATH : null;
}

/**
 * The city intruder with death on: its hunt walks its fire all the way onto a
 * pilot in the open, where before it stopped `nearest` short (#411: on foot
 * had no health then).
 */
export function deadlyRoam(rules: RoamRules): RoamRules {
	return { ...rules, tuning: { ...rules.tuning, nearest: 0 } };
}
