/**
 * The gun's part of `stepRun` (#1811, moved out of core/run as it stood): the
 * trigger each step, the gun pod in the city (#220) and the space gun (#905),
 * and the foe a round crosses. `stepRun` calls `fire` where it always has; the
 * order list stays in core/run.
 */
import { capsOf } from '../playerMode';
import { grounded } from '../guardian/mode';
import type { CameraZoom } from '../camera/zoom';
import type { FlightState } from '../flight/model';
import { STEP_MS } from '../loop';
import { type Sight } from './aim';
import { allFoes, idOf, slotOf } from '../body/foes';
import { foeBody } from '../foes/bodies';
import { struckAt } from '../foes/mien';
import { leadAlive, type Lead } from '../guide/lead';
import {
	aimAt,
	clipAim,
	crosses,
	GUN,
	gunReady,
	stepGun,
	type Aim,
	type FiredLine,
	type GunTuning,
	type RoundsLanded
} from './gun';
import { damageScale, podTicks, refillScale } from '../economy/economy';
import { DAMAGE, type HitEvent } from '../combat/damage';
import {
	fitGun,
	gunCharged,
	spendRounds,
	stepGunCharge,
	stepGunLock,
	type GunCue
} from '../meters/meters';
import { add, dot, sub, type Vec3 } from '../math';
import {
	type Run,
	type RunInput,
	type RunRules,
	type RunStep,
	applyHit,
	flying,
	foesOf,
	forwardOf,
	gunTuningOf,
	gunWindows,
	missileTarget,
	occludersOf,
	pickFoe,
	spaceGunOf,
	spaceGunReady,
	youOf
} from '../run';

/**
 * The foe the gun's line passes through (#1032): of those whose hit sphere
 * it crosses, the nearest along it, so a round aimed at one foe never lands
 * on another it was not pointed at. With several on the line, the nearest a
 * round would land on (`lands`, #2720): one a wall hides is refused (core/gun
 * aimAt, #2108), and does not shield the next. When none would be hit, still
 * the nearest: the round then meets the wall. An index into foesOf, or null
 * for none.
 */
export function pickCrossed(
	run: Run,
	origin: Vec3,
	direction: Vec3,
	t: GunTuning,
	lands: (at: Vec3) => boolean
): number | null {
	const crossed: { readonly i: number; readonly at: Vec3; readonly along: number }[] = [];
	foesOf(run).forEach((foe, i) => {
		if (!foe || !crosses(origin, direction, foe.position, t)) return;
		crossed.push({ i, at: foe.position, along: dot(sub(foe.position, origin), direction) });
	});
	if (crossed.length > 1) crossed.sort((a, b) => a.along - b.along);
	// One alone needs no rays here: the gun itself refuses it if a wall hides it.
	const hit = crossed.length > 1 ? crossed.find((c) => lands(c.at)) : undefined;
	return (hit ?? crossed[0])?.i ?? null;
}

/**
 * Where on `victim` a round fired down `line` struck (#2722): by its aim when
 * it was fired. The line moves with the foe since then, so one that walked on
 * while the round flew is struck where it was aimed at.
 */
function struckBy(line: FiredLine, victim: Lead, rules: RunRules): Vec3 {
	const moved = line.target ? sub(victim.position, line.target) : { x: 0, y: 0, z: 0 };
	const from = add(line.from, moved);
	return struckAt(foeBody(victim, rules.pods), from, line.direction, victim.position);
}

/** The pod has a round's charge, or no meters count it (#442). */
const charged = (run: Run, rules: RunRules): boolean =>
	!run.meters || gunCharged(run.meters, rules.meters ?? undefined);

/**
 * The pod's charge after a step (#442, #799), in the city and in space (#2611):
 * it drains by the `fired` rounds that went and refills once they stop. Fully
 * out it locks until full; a press on the lock is told, where the gun could
 * otherwise fire (`armed`).
 */
function spendCharge(
	run: Run,
	trigger: boolean,
	fired: number,
	armed: boolean,
	rules: RunRules
): { meters: Run['meters']; cue: GunCue } {
	if (!run.meters || !rules.meters) return { meters: run.meters, cue: null };
	// The pilot's capacity (#1981): the wallet's ticks on whatever machine this is.
	const extra = podTicks(run.wallet, rules.economy);
	const meters = stepGunCharge(
		spendRounds(fitGun(run.meters, extra), fired, rules.meters),
		fired > 0,
		STEP_MS,
		rules.meters,
		// Capacity's refill keeps pace with its meter (#1822 review 1): the lock never lengthens.
		rules.economy ? refillScale(run.wallet, rules.meters.gun.base, rules.economy) : 1,
		extra
	);
	return stepGunLock(meters, trigger, fired, armed, rules.meters, extra);
}

/**
 * The gun pod in space (#855): the Fighter's line down the nose, nothing to
 * strike but the space intruder, whose health its rounds wear as the
 * missiles' do (#390), never below 1.
 */
export function fireInSpace(
	step: RunStep,
	trigger: boolean,
	aimOf: (craft: FlightState) => Aim,
	rules: RunRules,
	sight: Sight | null,
	/** The player's camera (#3396): the walker's line is its. */
	zoom?: CameraZoom
): RunStep {
	const { run } = step;
	if (!run.gun) return step;
	const armed = spaceGunReady(run, rules);
	// With the meters (#2611) it fires while it has charge, as in the city.
	const ready = armed && charged(run, rules);
	// Guardian or Battloid (#905): the walker's line, through the reticle, tilted with the view.
	const walker = rules.guardian?.space && grounded(run.mode) ? rules.guardian.aim : null;
	// The SDF-1's hull stops its rounds, and hides the intruder behind it (#971 S2).
	const occluders = occludersOf(rules);
	const rawLine = !ready
		? null
		: walker
			? walker(run.craft, run.mode!.stand, sight?.point ?? null, run.look ?? 0, zoom)
			: aimOf(run.craft);
	const line = rawLine ? clipAim(rawLine, occluders) : null;
	const shot = stepGun(
		run.gun,
		trigger,
		ready,
		line,
		{ occluders, target: missileTarget(run, occluders) },
		STEP_MS,
		rules.gun ?? GUN
	);
	const worn = shot.hits
		? applyHit(run, { victim: { kind: 'intruder' }, hits: shot.hits, damage: DAMAGE.round }, rules)
		: null;
	const { meters, cue } = spendCharge(run, trigger, shot.shots.length, armed, rules);
	return {
		...step,
		run: { ...(worn?.run ?? run), gun: shot.gun, meters },
		gun: {
			shots: shot.shots,
			events: worn?.events ?? [],
			// It wears no shield (#3128).
			...(worn ? { landed: [{ at: worn.at, on: 'hull' as const }] } : {}),
			...(cue ? { cue } : {})
		}
	};
}

/**
 * The gun pod (#220), after the craft and the intruder have moved: the
 * trigger, read every step so a held one never banks up, fires in Guardian
 * or Battloid on its legs, or in Fighter folded (#547, down the nose), and the
 * rounds that land on the intruder wear its health down.
 */
export function fire(
	step: RunStep,
	input: RunInput,
	rules: RunRules,
	sight: Sight | null
): RunStep {
	const trigger = input.fire?.() ?? false;
	const { run } = step;
	const zoom = input.zoom?.();
	const spaceAim = spaceGunOf(rules);
	if (spaceAim) return fireInSpace(step, trigger, spaceAim, rules, sight, zoom);
	// Space with no gun (`?mousefire=off`): Guardian there holds its fire too (#905).
	if (rules.guardian?.space) return step;
	const aim = rules.guardian?.aim;
	if (!run.gun || !aim || !rules.guardian) return step;
	const fighterAim = rules.guardian.fighterAim;
	const armed = gunReady(run.mode, !!fighterAim) && flying(run.mission) && capsOf(run).gun;
	// With the meters (#442) it fires while it has charge.
	const ready = armed && charged(run, rules);
	// The foe its line passes through (#1032), nearest it can hit first (#2720); else, as before, the
	// foe nearest the gun's line it can see (#447: a wave has several; #971 S2), which
	// the round then misses unless the aim help (`?aimhelp=on`) finds it. Without waves, the lead.
	const occluders = occludersOf(rules);
	const rawLine = !ready
		? null
		: run.mode!.form === 'fighter'
			? fighterAim!(run.craft)
			: aim(run.craft, run.mode!.stand, sight?.point ?? null, run.look ?? 0, zoom);
	const line = rawLine ? clipAim(rawLine, occluders) : null;
	// The rate of fire upgrade (#1822): the pod's rate a fifth faster a level.
	const tuning = gunTuningOf(run, rules);
	const origin = line?.origin ?? run.craft.position;
	const direction = line?.direction ?? forwardOf(run.craft);
	// Through the run's broken windows (#2349): a round flies in one and out another.
	const windows = gunWindows(run, rules);
	// Judged by the gun's own rule, muzzle and glass too, so the pick and the round agree.
	const lands = (target: Vec3): boolean =>
		!!line && aimAt(line, { occluders, target, windows }, tuning).lands === 'target';
	const foe = run.lead
		? ((tuning.aimHelp ? null : pickCrossed(run, origin, direction, tuning, lands)) ??
			pickFoe(run, origin, direction, occluders))
		: null;
	const target = foe === null ? null : foesOf(run)[foe]!.position;
	// Each round carries its foe's id (#1540), never its slot: the slots shift
	// when a foe goes down, while rounds fired at it are still in the air.
	const tag = foe === null ? -1 : idOf(foesOf(run)[foe]!, foe);
	const shot = stepGun(
		run.gun,
		trigger,
		ready,
		line,
		{ occluders, target, tag, windows },
		STEP_MS,
		tuning
	);
	let hitRun = run;
	let events: readonly HitEvent[] = [];
	let hull: Vec3 | null = null;
	const landed: RoundsLanded[] = [];
	// Each round lands on the foe it was fired at (#971 S2), if it is still up;
	// one whose foe is gone flies on, and hits nothing it did not meet (#1540).
	const on = new Map<number, number>();
	// ...and turns it to where the last of them was fired from (#1486), which
	// also says where on it they struck (#2722).
	const lines = new Map<number, FiredLine>();
	shot.tags.forEach((id, k) => {
		if (id < 0) return;
		on.set(id, (on.get(id) ?? 0) + 1);
		lines.set(id, shot.lines[k]!);
	});
	for (const [id, n] of on) {
		const i = slotOf(allFoes(hitRun), id);
		const victim = i < 0 ? null : foesOf(hitRun)[i];
		if (!victim) continue;
		const fired = lines.get(id)!;
		// Where on it the rounds struck (#1394): its legs, or its body.
		const at = rules.mien ? struckBy(fired, victim, rules) : undefined;
		const struck = applyHit(
			hitRun,
			{
				victim: { kind: 'foe', id },
				hits: n,
				// The damage upgrade (#1822): a quarter more a round a level.
				damage: DAMAGE.round * (rules.economy ? damageScale(run.wallet, rules.economy) : 1),
				shooter: fired.from,
				by: youOf(run),
				...(at ? { at } : {})
			},
			rules
		);
		hitRun = struck.run;
		events = events.length ? [...events, ...struck.events] : struck.events;
		if (struck.hull) hull ??= struck.at;
		// A bare foe (`?foeshields=off`) says so only by its health's events. A wreck rings for nobody.
		if (leadAlive(victim))
			landed.push({ at: struck.at, on: struck.hull || struck.events.length ? 'hull' : 'shield' });
	}
	const { meters, cue } = spendCharge(run, trigger, shot.shots.length, armed, rules);
	return {
		...step,
		run: { ...hitRun, gun: shot.gun, meters },
		gun: {
			shots: shot.shots,
			...(shot.shots.length ? { from: origin } : {}),
			...(shot.shots.length && line?.muzzle ? { muzzle: line.muzzle } : {}),
			events,
			...(hull ? { hull: [hull] } : {}),
			...(landed.length ? { landed } : {}),
			...(cue ? { cue } : {})
		}
	};
}
