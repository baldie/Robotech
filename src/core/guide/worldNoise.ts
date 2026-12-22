/**
 * World noise (#1150). David, 2026-12-12: the foes should "path towards
 * noise"; #627 asked for "every sound in the world, not only the player's".
 *
 * Till now a foe heard only what the player did (guide/alert `noises`). A
 * friend firing two blocks away, or going down, was silent to it, so a
 * firefight drew nobody who had not heard the player's own guns. Now the
 * step's other loud things are noises too, and a foe that hears one shows it
 * (the ?, as for any sound) and comes to look, by the streets (guide/wayfind):
 *
 * - `guns`: another foe firing, at that foe (the foe's: heard by none, #1253).
 * - `death`: another foe going down, where it fell (the player's).
 * - `blast`: an impact-cannon shell landing (the foe's: heard by none, #1253).
 * - `strike`: the Destroid's rounds landing (#927; the player's).
 *
 * **Each kind heeds its own** (`heed`, a row per unit type):
 * - The Regult (a grunt) comes to look at anything, a crater included: it can
 *   be drawn off. Its ear is the grunt's shorter one (#909, guide/skill).
 * - The Glaug (the officer) goes to the fight: guns and deaths. It knows a
 *   shell's crater or a barrage is not where its enemy stands.
 * - The boss minds only its dead: where one of its own went down, it comes.
 *
 * **Your sound outranks the world's.** A world sound only raises a foe that
 * is unaware, or moves a lead that was itself a world sound. A foe that heard
 * *you* keeps that lead; a foe that has spotted you is neither kept on you nor
 * drawn off by one. An officer's hunch about which building you are in
 * (guide/tactics) reads only your sounds. A foe never hears its own.
 *
 * **Only the player's doing alerts (#1253).** David, 2026-12-13: "make sure
 * the intruders are not alerting each other by their own gunfire or their
 * destruction of buildings ... I'm nowhere near them on the map." So each
 * sound is tagged with who caused it (`by`, guide/alert `Cause`): a foe's
 * guns and its shells landing are the intruders' own (`foe`) and raise no
 * alert; a foe going down (the player's rounds felled it) and the Destroid's
 * rounds (the player called them, #927) are the player's. `heardWorld` and
 * the learned minds pass over a `foe` sound. The heed rows still list `guns`
 * and `blast`, so lifting the rule is one line in `heardWorld`.
 *
 * Not here yet: a building coming down and a car alarm. The first still lives
 * in a render kit (`RuinKit`), which core cannot read (#813); the alarms are
 * the run's since #2425 (core/city/street) and can become a source here.
 *
 * How it sits in the sim (#813): the noises are made in core/run `racket`
 * from the step's own events (`RunStep.events`, `intruderFire`, `beacon`),
 * kept on `run.noise` with the player's, and heard on the next fixed step in
 * guide/alert `stepAlert`. The lead is on the foe's own `Alert` (`world`).
 * Engine-free, no clock, no chance.
 *
 * Standard; `?worldnoise=off` is the kill switch (`sim`: it changes the rules).
 * Every number in WORLD_NOISE is a guess (taste:pacing), not yet seen by David.
 */
import type { BodyEvent } from '../body/events';
import { length, sub, type Vec3 } from '../math';
import type { Role } from '../waves/waves';
import type { Cause, Noise, WorldSound } from './alert';

export interface WorldNoiseTuning {
	/** Earshot of each sound, metres (the player's own gun pod is 700, guide/alert). */
	readonly hear: Readonly<Record<WorldSound, number>>;
	/** The sounds each unit type comes to look at. */
	readonly heed: Readonly<Record<Role, readonly WorldSound[]>>;
}

/**
 * Who causes each sound (#1253): the intruders' own guns and shells are
 * theirs; a foe going down is the player's doing (no foe's fire fells
 * another, as far as core tracks: assumed), and so is the Destroid's barrage.
 */
export const CAUSE: Readonly<Record<WorldSound, Cause>> = {
	guns: 'foe',
	blast: 'foe',
	death: 'player',
	strike: 'player'
};

/** Whether a sound may raise an alert (#1253): the player's own, or the player's doing. */
export function playerCaused(n: Noise): boolean {
	return n.world?.by !== 'foe';
}

export const WORLD_NOISE: WorldNoiseTuning = {
	hear: { guns: 450, blast: 350, death: 600, strike: 700 },
	heed: {
		tactical: ['guns', 'blast', 'death', 'strike'],
		officer: ['guns', 'death'],
		armour: ['guns', 'death'],
		boss: ['death'],
		siege: ['guns', 'death']
	}
};

/** `?worldnoise=off` (#1150): the kill switch; a foe hears only the player. On otherwise. */
export function worldNoiseEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('worldnoise')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/** What a foe of `role` heeds; with no role (a run without waves), the officer's. */
export function heedOf(t: WorldNoiseTuning, role: Role | undefined): readonly WorldSound[] {
	return t.heed[role ?? 'officer'];
}

/** What a step made heard that the player did not make directly. */
export interface WorldRacket {
	/** The foes' event log (core/body/events): `fire` and `down` are heard. */
	readonly events?: readonly BodyEvent[] | undefined;
	/** Where the foes' shells landed. */
	readonly blasts?: readonly Vec3[] | undefined;
	/** Where the Destroid's rounds landed (#927). */
	readonly strikes?: readonly Vec3[] | undefined;
}

const sound = (kind: WorldSound, foe?: number): NonNullable<Noise['world']> =>
	foe === undefined ? { kind, by: CAUSE[kind] } : { kind, foe, by: CAUSE[kind] };

/** The world's noises of one step, each tagged with who caused it (#1253). */
export function worldNoises(r: WorldRacket, t: WorldNoiseTuning = WORLD_NOISE): Noise[] {
	const out: Noise[] = [];
	for (const e of r.events ?? []) {
		if (e.kind === 'fire')
			out.push({ at: e.at, reach: t.hear.guns, world: sound('guns', e.who.foe) });
		else if (e.kind === 'down')
			out.push({ at: e.at, reach: t.hear.death, world: sound('death', e.who.foe) });
	}
	for (const at of r.blasts ?? []) out.push({ at, reach: t.hear.blast, world: sound('blast') });
	for (const at of r.strikes ?? []) out.push({ at, reach: t.hear.strike, world: sound('strike') });
	return out;
}

/** `all` without the sounds foe `foe` (its id, #1540) made itself; `all` itself if none. */
export function notOwn<T extends readonly Noise[] | undefined>(all: T, foe: number): T {
	if (!all?.some((n) => n.world?.foe === foe)) return all;
	return all.filter((n) => n.world?.foe !== foe) as unknown as T;
}

/**
 * The world sound it hears from `ear`: the nearest of those it heeds whose
 * earshot (a `share` of it, #909) reaches it, never one the intruders caused
 * themselves (#1253); null for none.
 */
export function heardWorld(
	ear: Vec3,
	all: readonly Noise[] | undefined,
	share: number,
	heeds: readonly WorldSound[]
): Noise | null {
	if (!all) return null;
	let best: Noise | null = null;
	let gap = Infinity;
	for (const n of all) {
		if (!n.world || !playerCaused(n) || !heeds.includes(n.world.kind)) continue;
		const d = length(sub(n.at, ear));
		if (d <= n.reach * share && d < gap) {
			gap = d;
			best = n;
		}
	}
	return best;
}
