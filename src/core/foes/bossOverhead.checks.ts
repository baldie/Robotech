/**
 * The boss's landings and take-offs by what stands over the street (#3104):
 * her own step, then the contact step, as run.ts steps them. Shared by
 * bossOverhead.test.ts (a sample) and bossOverhead.sweep.test.ts (every spot).
 */
import type { Lead } from '../guide/lead';
import { ROAM, stepRoam, type Quarry, type RoamRules, type RoamStep } from '../guide/roam';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { clearAt } from '../world/contact';
import { BOSS_MOVES, createBoss, stepBoss, type BossFeet, type BossTuning } from './bossMoves';
import { onStreet } from './unstick';
import { contact, foeAt } from './unstick.checks';

/** The most she may move in one tick, m: the ticket's bar. Her fastest own move is 0.3 m. */
export const JUMP = 1;

/** Her height over the highway and the bridges, m: 27 to 31 at their tops, and her feet 8.4 under her. */
const CLEAR_OF_DECKS = 36;

/** The roam standing still: her feet, alone. */
const idle = (foe: Lead): RoamStep => ({
	lead: { ...foe, before: foe.position, moving: false },
	shots: [],
	blasts: []
});

export interface Watch {
	/** The furthest she moved in one tick, m, and where from. */
	readonly most: number;
	readonly from: Vec3;
	/** Each state of her feet, in order. */
	readonly feet: readonly BossFeet[];
	readonly lead: Lead;
}

/** The boss at `at`, `y` up, her feet in `feet` with `feetMs` left. */
export function bossAt(
	at: { x: number; z: number },
	y: number,
	feet: BossFeet,
	feetMs: number,
	rules: RoamRules,
	t: BossTuning = BOSS_MOVES
): Lead {
	const position = { x: at.x, y, z: at.z };
	const boss = { ...createBoss(rules.world.seed, 0, t), feet, feetMs };
	return { ...foeAt('boss', at, rules), position, before: position, boss };
}

/** `foe` stepped until `until` says so, or for `seconds`. */
export function watch(
	foe: Lead,
	rules: RoamRules,
	quarry: Quarry,
	seconds: number,
	until: (foe: Lead) => boolean,
	t: BossTuning = BOSS_MOVES,
	roam: (foe: Lead) => RoamStep = idle
): Watch {
	let lead = foe;
	let most = 0;
	let from = foe.position;
	const feet: BossFeet[] = [foe.boss!.feet];
	for (let k = 0; k < (seconds * 1000) / STEP_MS; k++) {
		const was = lead.position;
		lead = contact(stepBoss(lead, roam(lead), quarry, rules.world, t, STEP_MS).lead, rules);
		const p = lead.position;
		const d = Math.hypot(p.x - was.x, p.y - was.y, p.z - was.z);
		if (d > most) [most, from] = [d, was];
		if (feet.at(-1) !== lead.boss!.feet) feet.push(lead.boss!.feet);
		if (until(lead)) break;
	}
	return { most, from, feet, lead };
}

/** Someone to fight, `d` m along x and `dz` along z from `at`. */
export const foeOff = (at: { x: number; z: number }, d: number, dz = d): Quarry => ({
	position: { x: at.x + d, y: 40, z: at.z + dz },
	afoot: false,
	forward: null
});

/** A spot on the street by a deck of the city: under its middle, or off to its side. */
export interface Spot {
	readonly x: number;
	readonly z: number;
	/** Whether her body fits there standing on the street, and hovering at the roam's height. */
	readonly stands: boolean;
	readonly flies: boolean;
}

/** Which of `at` are on the street, and whether her body fits there. */
export function spotsAt(at: readonly { x: number; z: number }[], rules: RoamRules): Spot[] {
	const w = rules.world;
	const fitsAt = (p: { x: number; z: number }, y: number) =>
		clearAt(w.occluders, 'miriya', { ...p, y }, y);
	return at
		.filter((p) => onStreet(w, p.x, p.z, 0))
		.map(({ x, z }) => ({
			x,
			z,
			stands: fitsAt({ x, z }, BOSS_MOVES.stand),
			flies: fitsAt({ x, z }, ROAM.height.hunt)
		}));
}

/** The spots by every deck of the city (the highway, the bridges, the tram's stations), one in `every`. */
export function deckSpots(rules: RoamRules, every = 1): Spot[] {
	const at = (rules.world.decks?.boxes ?? []).flatMap((b) =>
		[0, 4, 8].map((d) => ({ x: b.center.x + d, z: b.center.z + d }))
	);
	return spotsAt(
		at.filter((_, k) => k % every === 0),
		rules
	);
}

const say = (p: { x: number; z: number }, w: Watch) =>
	`(${p.x.toFixed(1)}, ${p.z.toFixed(1)}): ${w.most.toFixed(2)} m from y ${w.from.y.toFixed(1)}, ${w.feet.join(' > ')}`;

/** Takes off from every one of `spots`: which jumped, and which never got back into the air. */
export function takeOffs(spots: readonly Spot[], rules: RoamRules) {
	const jumped: string[] = [];
	const stayed: string[] = [];
	const from = spots.filter((p) => p.stands);
	for (const p of from) {
		const foe = bossAt(p, BOSS_MOVES.stand, 'afoot', 0, rules);
		const w = watch(foe, rules, foeOff(p, 300), 40, (f) => f.boss!.feet === 'air');
		if (w.most > JUMP) jumped.push(say(p, w));
		if (w.feet.at(-1) !== 'air') stayed.push(say(p, w));
	}
	return { tried: from.length, jumped, stayed };
}

/** Thinks of landing over every one of `spots`: which jumped, and how many came down. */
export function landings(spots: readonly Spot[], rules: RoamRules) {
	const jumped: string[] = [];
	let landed = 0;
	const from = spots.filter((p) => p.flies);
	for (const p of from) {
		const foe = bossAt(p, ROAM.height.hunt, 'air', 0, rules);
		const w = watch(foe, rules, foeOff(p, 300), 4, (f) => f.boss!.feet === 'afoot');
		if (w.most > JUMP) jumped.push(say(p, w));
		if (w.feet.includes('afoot')) landed++;
	}
	return { tried: from.length, jumped, landed };
}

/**
 * Fires her swarm on her feet at every one of `spots`, at a target off either
 * way down the street or askew, then flies on as she roams: which jumped, and
 * which never got back up to the roam's height.
 */
export function salvos(spots: readonly Spot[], rules: RoamRules) {
	const jumped: string[] = [];
	const stayed: string[] = [];
	const from = spots.filter((p) => p.stands);
	for (const p of from)
		for (const [dx, dz] of [
			[300, 300],
			[300, 0],
			[0, 300]
		] as const) {
			const quarry = foeOff(p, dx, dz);
			const foe = bossAt(p, BOSS_MOVES.stand, 'afoot', 1e9, rules);
			const locked: Lead = {
				...foe,
				boss: { ...foe.boss!, bay: 'lock', bayMs: 0, lockedAt: quarry.position }
			};
			const up = (f: Lead) =>
				f.boss!.bay === 'reload' && f.boss!.feet === 'air' && f.position.y > CLEAR_OF_DECKS;
			const w = watch(locked, rules, quarry, 45, up, BOSS_MOVES, (f) =>
				stepRoam(f, rules, quarry, STEP_MS)
			);
			if (w.most > JUMP) jumped.push(say(p, w));
			if (!up(w.lead)) stayed.push(say(p, w));
		}
	return { tried: from.length, jumped, stayed };
}
