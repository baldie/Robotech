/**
 * A Soldier (#3424, ./soldier) in the run: what there is for it to hear, what it says
 * passed on to the rest of them, and what its laser meets. `core/run` steps it among
 * the Scouts.
 *
 * Its laser hurts the player, breaks a window and stops at a wall, and that is all: a
 * house takes nothing from it, so it never brings one down.
 */
import type { Rumble } from './houseHarm';
import { FEEL, type Pulse } from './feel';
import type { Shelter } from './flowers';
import { STEP_MS } from '../loop';
import { heard, type Noise } from '../guide/alert';
import { INVID_SOLDIER } from '../guide/skill';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import {
	applyHit,
	streetWorld,
	type Hit,
	type Run,
	type RunRules,
	type RunStep,
	type SoldierBeam
} from '../run';
import type { AirTarget, InvidBlow } from './airHunt';
import { among, call, cutStrings, dismiss, give, idle, keepOn, toldOn } from './invidOrders';
import { scoutUp, type Scout, type ScoutQuarry, type ScoutWorld } from './scout';
import type { RoyalStep } from './royal';
import { callerOf, SOLDIER, stepSoldier, type SoldierStep } from './soldier';

/** How far off it hears what the player does (m): far less than a Zentraedi, who has a city of noise to hear it over. Guesses. */
export const HEARS = {
	/** An engine running: about as far as a voice carries, a quarter of what a Scout feels of it. */
	engine: 60,
	/** The hand blaster, or the Cyclone's guns. */
	shot: 45,
	guns: 90,
	/** A missile or a mine going off, where it does. */
	blast: 150
} as const;

/** What a step made that a Soldier could hear before it moved, an engine (one of `pulses`) among it. A mine goes off after: `blown`. */
export function noisesOf(step: RunStep, pulses: readonly Pulse[]): Noise[] {
	const { blaster, armour } = step;
	const out: Noise[] = [];
	const engine = pulses.find((p) => p.runs && !p.loose && !p.rooted);
	if (engine) out.push({ at: engine.at, reach: (HEARS.engine * engine.reach) / FEEL.engine });
	if (blaster?.shot) out.push({ at: blaster.shot.from, reach: HEARS.shot });
	if (armour?.shot) out.push({ at: armour.shot.from, reach: HEARS.guns });
	for (const { at } of armour?.bursts ?? []) out.push({ at, reach: HEARS.blast, fire: true });
	return out;
}

/**
 * `step` once its mines have gone off (./mineStep), which is after everybody has
 * moved: a Soldier in earshot that has nobody in its eyes knows where, and goes to look.
 */
export function blown(step: RunStep): RunStep {
	const { scouts } = step.run;
	const blew = step.mines?.blew;
	if (!blew?.length || !scouts) return step;
	const noise = blew.map((at): Noise => ({ at, reach: HEARS.blast, fire: true }));
	const now = scouts.map((s) => {
		// On its way down out of the sky (#3431) it hears nothing.
		if (s.kind !== 'soldier' || !scoutUp(s) || s.flight?.sky) return s;
		if (s.alert.state === 'spotted' || s.alert.shot) return s;
		const ear = { ...s.position, y: s.position.y + SOLDIER.eye };
		const at = heard(ear, noise, INVID_SOLDIER.ear)?.at;
		if (!at) return s;
		return { ...s, alert: { ...s.alert, state: 'heard' as const, at, ms: 0, unseenMs: 0 } };
	});
	return { ...step, run: { ...step.run, scouts: now } };
}

/** One Soldier a step on, among `others`. */
export const stepOne = (
	s: Scout,
	quarry: ScoutQuarry | null,
	world: ScoutWorld,
	step: RunStep,
	pulses: readonly Pulse[],
	others: readonly Scout[],
	fallen?: (building: number) => boolean,
	rumbles: readonly Rumble[] = [],
	shelter?: Shelter,
	players: readonly Vec3[] = []
): SoldierStep =>
	stepSoldier(s, quarry, world, STEP_MS, {
		noise: noisesOf(step, pulses),
		others,
		rumbles,
		players,
		wrecked: (id) => !!step.run.ruins?.buildings.hurt[id]?.wound,
		lures: pulses.flatMap((p) => (p.loose ? [p.at] : [])),
		...(fallen ? { fallen } : {}),
		...(shelter ? { shelter } : {})
	});

/** All of them a step on from what they were told. */
export const heeding = (invid: readonly Scout[]): readonly Scout[] =>
	invid.map((s) => toldOn(s, STEP_MS));

/** What those who lead them did in `went`, passed on to `now`: one down, one calling, an arm come down, or a Royal Command Battloid (#3432) saying again where. */
export function relay(
	now: readonly Scout[],
	went: readonly (SoldierStep & Pick<RoyalStep, 'looks'>)[]
): readonly Scout[] {
	for (const { scout, down, calls, order, over, looks } of went) {
		if (scout.kind !== 'soldier' && scout.kind !== 'royalCommand') continue;
		if (down) now = cutStrings(now, scout.id);
		if (over) now = dismiss(now, scout.id);
		const me = callerOf(scout);
		const say = (invid: readonly Scout[]) => {
			if (calls) invid = call(invid, me);
			return order ? (scout.royal ? keepOn : give)(invid, me, order) : invid;
		};
		// Sent only to look about (#3432), those who are after somebody or have been told already are left be.
		now = looks ? among(now, (s) => idle(s, me.id), say) : say(now);
	}
	return now;
}

/** The player's body, for a laser to meet: a pilot, or one on or in a Cyclone. */
function bodyBox({ position: { x, y, z }, afoot }: ScoutQuarry, riding: boolean): Box {
	const wide = afoot && !riding ? 0.35 : 0.55;
	return {
		center: { x, y: y + 0.9, z },
		half: { x: wide, y: 0.95, z: wide },
		orientation: { x: 0, y: 0, z: 0, w: 1 }
	};
}

/** `run` with every laser that fired in `went` let go: what each met, and the player hurt by one that met them. */
export function firing(
	run: Run,
	went: readonly SoldierStep[],
	quarry: ScoutQuarry,
	rules: RunRules,
	/** Who else there is to be hit, with a jet up in a shared world (#4364, ./airHunt). */
	others: readonly AirTarget[] = []
): {
	readonly run: Run;
	readonly beams: readonly SoldierBeam[];
	readonly blows: readonly InvidBlow[];
} {
	const beams: SoldierBeam[] = [];
	const blows: InvidBlow[] = [];
	const marks: readonly AirTarget[] = [quarry, ...others];
	const kit = rules.foot;
	for (const { beam, scout } of went) {
		if (!beam || !kit || run.death.mia) continue;
		const met = kit.code.traceBeam(
			beam.from,
			beam.dir,
			SOLDIER.laser.range,
			streetWorld(run, rules),
			rules.windows ?? null,
			run.broken?.length ? new Set(run.broken) : null,
			marks.map((m) => bodyBox(m, m === quarry && !!run.drive))
		);
		const hit = met.body !== undefined;
		beams.push({
			from: beam.from,
			to: met.at,
			...(met.pane ? { pane: met.pane } : {}),
			...(hit ? { hit: true as const } : {})
		});
		if (met.body === undefined) continue;
		const blow: Hit = {
			victim: { kind: 'pilot' },
			damage: 1,
			source: scout.position,
			invid: 'soldier'
		};
		const { id } = marks[met.body]!;
		if (id === undefined) run = applyHit(run, blow, rules).run;
		else blows.push({ to: id, hit: blow });
	}
	return { run, beams, blows };
}

/** What `RunRules.scouts.soldiers` brings with it, where there are any. */
export const SOLDIER_CODE = { heeding, stepOne, relay, firing, blown } as const;
