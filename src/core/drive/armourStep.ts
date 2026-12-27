/**
 * The Cyclone's armour (#2915) in `stepRun`: the change, its walk, its guns and
 * the blows it takes. The rules are ./armour's; the order is `stepRun`'s own.
 */
import { scoutBodiesNear, scoutBody, scoutTargets, scoutUp } from '../earth/scout';
import { STEP_MS } from '../loop';
import { dot, length, scale, sub, type Vec3 } from '../math';
import {
	copyMissiles,
	noseOf,
	stepMissiles,
	type Burst,
	type MissileState,
	type MissileTuning
} from '../missile/missile';
import type { BlasterShot, BlasterTuning } from '../onfoot/blaster';
import type { FootSurroundings } from '../onfoot/exit';
import type { FootIntent, Pilot } from '../onfoot/pilot';
import { canShootNow } from '../place/place';
import {
	applyHit,
	occludersOf,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import { rayDistance } from '../world/occlusion';
import {
	armourBusy,
	changingIntent,
	inArmour,
	launcherAt,
	lookAhead,
	standsArmoured,
	stepChange,
	walkedTo,
	walkerOf,
	walkingIntent,
	type ArmourTuning
} from './armour';
import { carBox, carsWorld, forwardSpeed, STILL, type Drive } from './drive';

/** What it did this step (`RunStep.armour`). */
export interface ArmourEvent {
	/** It started to fold round its rider, or back into a motorcycle. */
	readonly change?: 'up' | 'down';
	/** Its parts began to move this step, that way: how long they have to go (ms). At speed it brakes first, so this comes after `change`. */
	readonly moves?: number;
	/** A foot came down. */
	readonly footfall?: true;
	/** It jumped (#3299): its back thrusters lit. */
	readonly jumped?: true;
	/** It came down from the air this step, this fast (m/s). */
	readonly landed?: number;
	/** It took a blow meant for its rider. */
	readonly hurt?: true;
	/** The gun's round, and its heat's sound. */
	readonly shot?: BlasterShot;
	readonly cue?: 'overheat' | 'dry';
	/** Missiles that left the forearms, whether a salvo began, and where each that burst did. */
	readonly launched?: number;
	readonly salvo?: true;
	readonly bursts?: readonly Burst[];
}

/** Missiles flying on once their Cyclone's rider is off it (`Run.aloft`): whose they were, and they. */
export interface Aloft {
	/** The Cyclone's id. */
	readonly id: number;
	readonly missiles: MissileState;
}

const tuningOf = (rules: RunRules, d: Drive): ArmourTuning | undefined =>
	rules.drive?.tuning.classes[d.cls].armour;

const told = (step: RunStep, more: ArmourEvent): RunStep =>
	Object.keys(more).length ? { ...step, armour: { ...step.armour, ...more } } : step;

/** What the armour made of the ridden Cyclone's step. */
export interface ArmourMove {
	/** The Cyclone with its change a step on; or, `pilot` with it, where its own legs took it. */
	readonly drive: Drive;
	readonly pilot?: Pilot;
	/** What its wheels are told, where it is still on them. */
	readonly intent: FootIntent | null;
	readonly event?: ArmourEvent;
}

/** The ridden Cyclone's change this step, and its walk once it stands. `world` is the street without it. Null: a class with no armour. */
export function moveArmour(
	run: Run,
	d: Drive,
	press: boolean,
	intent: FootIntent | null,
	world: FootSurroundings,
	rules: RunRules
): ArmourMove | null {
	const t = tuningOf(rules, d);
	const pilot = run.foot;
	if (!t || !pilot || !rules.foot || d.drivenBy !== undefined || d.dead) return null;
	const speed = forwardSpeed(d);
	const { armour, change, moves } = stepChange(
		d.armour,
		press,
		!!d.dry,
		Math.abs(speed),
		STEP_MS,
		t
	);
	if (!armour) return null;
	const drive = armour === d.armour ? d : { ...d, armour };
	const event = { ...(change ? { change } : {}), ...(moves ? { moves } : {}) };
	if (!standsArmoured(drive))
		return {
			drive,
			intent: armour.up || armour.k > 0 ? changingIntent(armour, intent ?? STILL, speed) : intent,
			event
		};
	const { x, y, z } = d;
	const reach = 2.5 + (Math.hypot(d.vx, d.vz) * STEP_MS) / 1000;
	const [low, high] = [y - 3, y + t.legs.height + 3];
	const boxes = [
		...world.near(x, z, reach, low, high),
		// Outdoors only, as on its wheels.
		...(rules.drive?.fence?.near(x, z, reach, low, high) ?? []),
		...scoutBodiesNear(run.scouts, x, z, reach)
	];
	const walker = walkerOf(pilot, d);
	const step = rules.foot.code.stepPilot(
		walker,
		walkingIntent(intent ?? STILL),
		STEP_MS,
		t.legs,
		boxes
	);
	return {
		...walkedTo(drive, step.pilot, STEP_MS, rules.drive!.tuning.air, t),
		intent: null,
		event: { ...event, ...(step.footfall ? { footfall: true as const } : {}) }
	};
}

/** The Scout a salvo would go for: up, in the cone round where the arms point, nothing between, the nearest the middle. */
function targetOf(
	run: Run,
	rules: RunRules,
	craft: ReturnType<typeof launcherAt>,
	t: ArmourTuning
) {
	const nose = noseOf(craft);
	const occluders = occludersOf(rules);
	let best: { readonly id: number; readonly at: Vec3 } | null = null;
	let most = Math.cos((t.cone * Math.PI) / 180);
	for (const s of (run.scouts ?? []).filter(scoutUp)) {
		const at = scoutBody(s).center;
		const way = sub(at, craft.position);
		const far = length(way);
		if (far > t.missiles.lockRange || far < 1e-3) continue;
		const dir = scale(way, 1 / far);
		const near = dot(dir, nose);
		if (near < most) continue;
		if (occluders && rayDistance(occluders, craft.position, dir, far, 'missile') !== null) continue;
		most = near;
		best = { id: s.id, at };
	}
	return best;
}

/** What the Cyclone's missiles meet, `id` its own: that never stops them. */
function missilesMeet(run: Run, rules: RunRules, id: number) {
	const { cars } = rules.drive!;
	const scouts = (run.scouts ?? []).filter(scoutUp);
	return {
		occluders: occludersOf(rules),
		cars: (run.cars ?? [])
			.filter((c) => c.id !== id && c.drivenBy === undefined && cars[c.id])
			.map((c) => carBox(cars[c.id]!, c)),
		foes: scouts.map((s) => ({ id: s.id, at: scoutBody(s).center }))
	};
}

/** `run` with every Scout those `bursts` met hurt. */
function struckBy(run: Run, bursts: readonly Burst[], t: ArmourTuning, rules: RunRules): Run {
	const shooter = (run.foot ?? run.craft).position;
	for (const { foe } of bursts)
		if (foe !== undefined) {
			const victim = { kind: 'scout' as const, id: foe };
			run = applyHit(run, { victim, damage: t.missileDamage, shooter }, rules).run;
		}
	return run;
}

/** `now` with what the armour of the Cyclone `was` rode had in the air flying on, its rider off it (#3298). */
export function leftAloft(was: Run, now: Run): Run {
	const d = was.drive;
	if (!d?.armour || now.drive?.id === d.id) return now;
	const { missiles } = d.armour;
	return missiles.slots.some((m) => m.live) ? { ...now, aloft: { id: d.id, missiles } } : now;
}

/** Those a step on: they home, burst and hurt as if they were still ridden with. */
function fliesOn(step: RunStep, rules: RunRules): RunStep {
	const { aloft, ...run } = step.run;
	const cls = aloft && rules.drive?.cars[aloft.id]?.cls;
	const t = cls && rules.drive!.tuning.classes[cls].armour;
	if (!aloft || !t) return step;
	const missiles = copyMissiles(aloft.missiles);
	const world = { ...missilesMeet(run, rules, aloft.id), target: null };
	const tuning = t.missiles as unknown as MissileTuning;
	const { bursts } = stepMissiles(missiles, false, false, run.craft, world, STEP_MS, tuning);
	const next = struckBy(run, bursts, t, rules);
	const left = missiles.slots.some((m) => m.live) ? { aloft: { id: aloft.id, missiles } } : {};
	return told({ ...step, run: { ...next, ...left } }, bursts.length ? { bursts } : {});
}

/**
 * Its guns, once everybody stands where this step leaves them: Fire held is the
 * gun, a press of the missiles' button a salvo. On its feet only; its heat, its
 * reload and what is in the air go on whatever it is.
 *
 * Whether firing draws the Invid more than the engine does is David's to say
 * (#2915): until then it does not.
 *
 * `was`: the run before this step. Missiles in the air as its rider got off it
 * this step fly on without it (`Run.aloft`).
 */
export function armourFires(was: Run, stepped: RunStep, input: RunInput, rules: RunRules): RunStep {
	const left = leftAloft(was, stepped.run);
	const step = fliesOn(left === stepped.run ? stepped : { ...stepped, run: left }, rules);
	const { run } = step;
	const d = run.drive;
	const t = d && tuningOf(rules, d);
	const pilot = run.foot;
	const kit = rules.foot;
	if (!d?.armour || !t || !pilot || !kit || !armourBusy(d.armour)) return step;
	const fire = input.fire?.() ?? false;
	const launch = input.missile?.() ?? false;
	const ready = standsArmoured(d) && !d.dry && !run.death.mia && canShootNow(run.places);
	const guns = t.gun as BlasterTuning;
	const {
		blaster: gun,
		fires,
		cue
	} = kit.code.stepBlaster(d.armour.gun, fire, ready, STEP_MS, guns);
	const missiles = copyMissiles(d.armour.missiles);
	const targets = scoutTargets((run.scouts ?? []).filter(scoutUp));
	const shot =
		fires || (ready && (launch || missiles.queued > 0))
			? kit.code.traceBlaster(
					pilot,
					t.legs,
					carsWorld(kit.world, rules.drive!.cars, run.cars, d.id),
					rules.windows ?? null,
					run.broken?.length ? new Set(run.broken) : null,
					targets.boxes,
					1,
					guns,
					kit.world.doorways?.(pilot.position.x, pilot.position.z)
				)
			: null;
	const aim = shot?.to ?? lookAhead(pilot, t.gun.range, t);
	const arms = launcherAt(pilot, aim, t);
	const target = ready && (launch || missiles.queued > 0) ? targetOf(run, rules, arms, t) : null;
	const flew = stepMissiles(
		missiles,
		launch,
		ready,
		target ? launcherAt(pilot, target.at, t, t.loft) : launcherAt(pilot, aim, t, t.level),
		{
			...missilesMeet(run, rules, d.id),
			target: target?.at ?? null,
			targetId: target?.id ?? null
		},
		STEP_MS,
		t.missiles as unknown as MissileTuning
	);
	let next: Run = { ...run, drive: { ...d, armour: { ...d.armour, gun, missiles } } };
	const struck = fires && shot?.body !== undefined ? targets.whose[shot.body] : undefined;
	if (struck) {
		const victim = { kind: 'scout' as const, id: struck.id };
		next = applyHit(next, { victim, damage: t.gun.damage, shooter: pilot.position }, rules).run;
	}
	next = struckBy(next, flew.bursts, t, rules);
	return told(
		{ ...step, run: next },
		{
			...(fires && shot ? { shot } : {}),
			...(cue ? { cue } : {}),
			...(flew.launched ? { launched: flew.launched } : {}),
			...(flew.salvo ? { salvo: true as const } : {}),
			...(flew.bursts.length ? { bursts: [...(step.armour?.bursts ?? []), ...flew.bursts] } : {})
		}
	);
}

/** Says that the armour took a blow this step, whatever dealt it. */
export function armourHurt(was: Run, step: RunStep): RunStep {
	const [before, now] = [was.drive, step.run.drive];
	if (!before || !now || step.run.death.mia || now.health >= before.health || !inArmour(now))
		return step;
	return told(step, { hurt: true });
}

/** The Cyclone standing whole again, a cell poured in its tank: `run` with its blows mended. */
export function mended(run: Run, rules: RunRules): Run {
	const kit = rules.drive;
	if (!kit || !run.cars) return run;
	const whole = (id: number) => {
		const cls = kit.cars[id]?.cls;
		return cls && kit.tuning.classes[cls].armour ? kit.tuning.classes[cls].health : 0;
	};
	const hurt = (c: { id: number; health: number; dead: boolean }) =>
		!c.dead && c.health < whole(c.id);
	if (!run.cars.some(hurt)) return run;
	return { ...run, cars: run.cars.map((c) => (hurt(c) ? { ...c, health: whole(c.id) } : c)) };
}
