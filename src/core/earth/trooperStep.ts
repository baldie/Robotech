/**
 * The Shock Troopers (#3425, ./trooper) in the run: what shakes the ground for them to
 * feel, and what the discs they let go meet. `core/run` steps them among the Scouts.
 *
 * A disc hurts the player, breaks a window, and takes a little off a house, which it
 * sets smoking and can never bring down (./houseHarm `FELLS`).
 */
import { heightAt } from '../onfoot/pilot';
import { box } from '../collision/proxy';
import { groundTop } from '../city/ground';
import { scale, sub, length, type Vec3 } from '../math';
import { STEP_MS } from '../loop';
import {
	applyHit,
	streetWorld,
	type DiscLanded,
	type Hit,
	type Run,
	type RunRules,
	type RunStep
} from '../run';
import type { Pulse } from './feel';
import type { Shelter } from './flowers';
import type { InvidHit, Rumble } from './houseHarm';
import type { InvidKind } from './tremors';
import { ROYAL } from './royal';
import type { AirTarget, InvidBlow } from './airHunt';
import { AIR, meetsJet } from './airTuning';
import { DISCS, discsFrom, stepDiscs, type Disc } from './invidDiscs';
import { SCOUT_DISCS } from './scoutDiscs';
import { type Scout, type ScoutQuarry, type ScoutWorld } from './scout';
import { shaken, stepTrooper, TROOPER, type Shake, type TrooperStep } from './trooper';
import { caughtOffer, graspOf, gripped, landedHarm, struggleOf, type Grasp } from './trooperGrab';

/** What shakes the ground, and how far off that is felt under it (m). Guesses. */
export const SHAKES = {
	/** A pilot's feet at a jog and at a sprint; at a walk or crouched, nothing. */
	jog: 38,
	sprint: 55,
	walk: 3.2,
	/** A Cyclone with its engine running, and its armour's own feet from `stride` m/s. */
	engine: 110,
	armour: 70,
	stride: 2,
	/** A missile, a mine or a car going off. */
	blast: 150
} as const;

/** What one of their discs takes off a house, of its 80: a burst on one wall is a claw's work for some seconds. A guess. */
export const DISC_HARM = 1.5;

/** ...and any other's, by whose it is. */
const HARM = {
	shockTrooper: DISC_HARM,
	royalCommand: ROYAL.harm.disc,
	scout: SCOUT_DISCS.harm
} as const;

/** How far behind the face of a wall its glass may be (m). */
const GLASS = 0.5;

/** Off the ground by more than this (m), on a floor or a roof, feet are not felt in it. */
const OFF = 1;

/** What this step shook the ground with, before the Invid moved: a mine or a car goes off after (`blown`). */
export function shakesOf(step: RunStep, rules: RunRules): Shake[] {
	const { foot, drive: d } = step.run;
	const out: Shake[] = [];
	const kit = rules.drive;
	if (d) {
		const at = { x: d.x, y: d.y, z: d.z };
		const speed = Math.hypot(d.vx, d.vz);
		if (kit?.code.inArmour(d)) {
			if (speed > SHAKES.stride) out.push({ at, reach: SHAKES.armour });
		} else if (kit?.code.engineOn(d)) out.push({ at, reach: SHAKES.engine });
	} else if (foot?.grounded) {
		const speed = Math.hypot(foot.vx, foot.vz);
		const { jog, sprint } = rules.foot?.tuning ?? { jog: 5.2, sprint: 8.5 };
		const { position: at } = foot;
		const layout = rules.scouts?.world.layout;
		const low = !layout || at.y - groundTop(layout, at.x, at.z) < OFF;
		if (speed > SHAKES.walk && low) {
			const k = Math.min(1, Math.max(0, (speed - jog) / (sprint - jog)));
			out.push({ at, reach: SHAKES.jog + (SHAKES.sprint - SHAKES.jog) * k });
		}
	}
	// A Cyclone its rider jumped off (#3816), rolling on.
	for (const { x, y, z } of step.run.cars?.filter((c) => kit?.code.runsLoose(c)) ?? [])
		out.push({ at: { x, y, z }, reach: SHAKES.engine });
	for (const { at } of step.armour?.bursts ?? []) out.push({ at, reach: SHAKES.blast });
	return out;
}

/**
 * `step`, all of it done: those under the ground feel what went off after they had moved,
 * its mines (./mineStep), the cars that were driven (core/run `carFuses`) and the street's
 * own (city/street).
 */
export function blown(step: RunStep): RunStep {
	const { scouts } = step.run;
	const blew = [
		...(step.mines?.blew ?? []),
		...[...(step.carBlasts ?? []), ...(step.street?.blasts ?? [])].map(({ at }) => at)
	];
	if (!blew.length || !scouts?.some((s) => s.trooper)) return step;
	const shakes = blew.map((at): Shake => ({ at, reach: SHAKES.blast }));
	return { ...step, run: { ...step.run, scouts: scouts.map((s) => shaken(s, shakes)) } };
}

/** One Shock Trooper a step on, among `others`. `body`: where its quarry is, whether it can be seen or not. */
export const stepOne = (
	s: Scout,
	quarry: ScoutQuarry | null,
	body: Vec3,
	world: ScoutWorld,
	shakes: readonly Shake[],
	others: readonly Scout[],
	fallen?: (building: number) => boolean,
	rumbles: readonly Rumble[] = [],
	shelter?: Shelter,
	pulses: readonly Pulse[] = [],
	grasp: Grasp | null = null
): TrooperStep =>
	stepTrooper(s, quarry, world, STEP_MS, {
		shakes,
		pulses,
		others,
		rumbles,
		quarryAt: body,
		grasp,
		crowded: (p) => Math.hypot(p.x - body.x, p.z - body.z) < TROOPER.spot.near,
		...(fallen ? { fallen } : {}),
		...(shelter ? { shelter } : {})
	});

/**
 * `run` with every disc in the air a step on, and those `went` let go off: what each met,
 * the player hurt by one that met them, and what the houses take. A throw (#4073) that
 * came down this step does its harm first.
 */
export function flying(
	run: Run,
	went: readonly TrooperStep[],
	quarry: ScoutQuarry,
	rules: RunRules,
	/** Who else there is to be hit, with a jet up in a shared world (#4364, ./airHunt). */
	others: readonly AirTarget[] = []
): {
	readonly run: Run;
	readonly landed: readonly DiscLanded[];
	readonly harm: readonly InvidHit[];
	readonly blows: readonly InvidBlow[];
} {
	const fresh = went.flatMap(({ fires }) =>
		fires
			? discsFrom(fires.shot, fires.barrels, fires.at).map((d): Disc => ({
					...d,
					...(fires.who ? { who: fires.who } : {}),
					...(fires.fast ? { fast: true as const } : {})
				}))
			: []
	);
	run = landedHarm(run, rules);
	const kit = rules.foot;
	if (!kit || (!run.discs?.length && !fresh.length))
		return { run, landed: [], harm: [], blows: [] };
	const landed: DiscLanded[] = [];
	const harm: InvidHit[] = [];
	const blows: InvidBlow[] = [];
	const from = new Map<
		string,
		{ readonly source: Vec3; readonly who: InvidKind; readonly of: AirTarget }
	>();
	if (run.discs?.length) {
		const world = streetWorld(run, rules);
		const broken = run.broken?.length ? new Set(run.broken) : null;
		const riding = !!run.drive;
		const marks: readonly AirTarget[] = [quarry, ...others];
		const [jet] = marks.filter((m) => m.flying);
		const onGround = marks.filter((m) => !m.flying);
		const shapes = onGround.map((m) => {
			const { x, y, z } = m.position;
			const walks = m.afoot && !(m === quarry && riding);
			// As wide as whoever it is, and as a disc is.
			const half = (walks ? 0.35 : 0.55) + DISCS.radius * 0.8;
			const crouch = m === quarry ? (run.foot?.crouch ?? 0) : 0;
			const tall = walks ? heightAt(crouch, kit.tuning) : 2;
			return {
				body: box({ x, y: y + tall / 2, z }, { x: half, y: tall / 2 + 0.1, z: half }),
				chest: { x, y: y + tall * 0.6, z }
			};
		});
		const bodies = shapes.map((b) => b.body);
		const meets = (a: Vec3, b: Vec3, bodies: Parameters<typeof kit.code.traceBeam>[6]) => {
			const way = sub(b, a);
			const far = length(way);
			if (far < 1e-6) return null;
			// A window's glass stands a little behind the face of its wall: looked for that much further.
			const dir = scale(way, 1 / far);
			const { windows = null } = rules;
			const met = kit.code.traceBeam(a, dir, far + GLASS, world, windows, broken, bodies);
			return met.pane || length(sub(met.at, a)) <= far ? met : null;
		};
		const flown = stepDiscs(
			run.discs,
			(a, b, disc: Disc) => {
				const who = disc.who ?? 'shockTrooper';
				if (jet && meetsJet(a, b, jet.position, DISCS.radius)) {
					landed.push({ at: b, hit: true });
					from.set(disc.id, { source: disc.from, who, of: jet });
					return b;
				}
				let met = meets(a, b, bodies);
				// Its edge has reached round to where they are, but there is a wall between.
				if (
					met?.body !== undefined &&
					meets(met.at, shapes[met.body]!.chest, [])?.lands === 'world'
				)
					met = meets(a, b, []);
				if (!met || met.lands === 'none') return null;
				const hit = met.body !== undefined;
				landed.push({
					at: met.at,
					...(met.pane ? { pane: met.pane } : {}),
					...(hit ? { hit: true as const } : {})
				});
				if (met.body !== undefined)
					from.set(disc.id, { source: disc.from, who, of: onGround[met.body]! });
				else harm.push({ who, at: met.at, damage: HARM[who] });
				return met.at;
			},
			STEP_MS
		);
		run = { ...run, discs: flown.discs };
		for (const { source, who, of } of from.values()) {
			const damage = who === 'scout' ? SCOUT_DISCS.damage : of.flying ? AIR.harm.disc : 1;
			const hit: Hit = {
				victim: { kind: 'pilot' },
				damage,
				source,
				invid: who,
				...(who === 'scout' ? { light: true as const } : {})
			};
			if (of.id !== undefined) blows.push({ to: of.id, hit });
			else if (!run.death.mia) run = applyHit(run, hit, rules).run;
		}
	}
	return { run: { ...run, discs: [...(run.discs ?? []), ...fresh] }, landed, harm, blows };
}

/** What `RunRules.scouts.troopers` brings with it, where there are any. */
export const TROOPER_CODE = {
	shakesOf,
	stepOne,
	flying,
	blown,
	caughtOffer,
	graspOf,
	gripped,
	struggleOf
} as const;
