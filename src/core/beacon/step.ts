/**
 * The targeting beacon's part of `stepRun` (#1811, moved out of core/run as
 * it stood): the Use on foot for the beacon (#927), the Destroid's strike
 * each step and the barrage's warning (#1618). `stepRun` calls these in the
 * order it always has; the order list stays in core/run.
 */
import { STEP_MS } from '../loop';
import { fromPress, stepHold, type Hold } from '../hold/hold';
import { cutFlight, cutOver, impactStand, strikePose, withCut } from './cutscene';
import { barrageView, pilotAt, warned } from './barrage';
import {
	beaconOffer,
	footfell as destroidFootfell,
	plant,
	plantSpot,
	shellHits,
	strikeOver,
	volley,
	volleyAim,
	roundsAim,
	strikeTargets,
	type Beacon,
	type BeaconOffer,
	type Strike,
	type StrikeCut
} from './beacon';
import { allFoes, foeSpots, foeVictim, idOf, slotOf } from '../body/foes';
import { bodyTarget, clear, exposure, inside, type Occluders } from '../world/occlusion';
import { DAMAGE, type HitEvent } from '../combat/damage';
import { carriedHere, forget } from '../hand/hand';
import type { Vec3 } from '../math';
import { SOLO } from '../players/id';
import {
	type Run,
	type RunRules,
	type RunStep,
	applyHit,
	facesSpot,
	foesOf,
	homeStands,
	lyingWorld
} from '../run';

/**
 * What the Use does about the targeting beacon now (#927): take it off its
 * shelf, plant it on the roof underfoot, or (carried off a roof) nothing, the
 * prompt saying it needs one. With the hand full, taking it swaps (#1254).
 */
export function beaconNow(run: Run, rules: RunRules): BeaconOffer {
	const b = rules.beacon;
	if (!b || !run.beacon || run.death.mia) return null;
	const offer = beaconOffer(run.beacon, b.site, run.foot?.position ?? null, b.roofs, b.tuning);
	// Facing its shelf (#1175); planting faces nothing, the roof is underfoot.
	if (offer === 'take' && !facesSpot(run, rules)(b.site.at)) return null;
	// With the hand full, taking it swaps (#1254).
	return offer;
}

/**
 * The beacon's short hold on a roof (#1868, core/hold `HOLDS.beacon`): the Use
 * pressed there with it in hand arms it (`pressed`), and the hold, timed from
 * that press, plants it on the first tick the input record's `held` is true
 * (`fromPress`: the press's share counted once, so 350 ms from the press). A
 * tap (let go early) or the offer gone disarms it; a hold begun anywhere else
 * plants nothing. `plants` is true on the tick the hold fills. The beacon is
 * the world's: in a teammate's hand, the press is theirs and stays (#2935).
 */
export function beaconHold(
	run: Run,
	signal: BeaconOffer,
	pressed: boolean,
	held: boolean,
	tapped: boolean
): { run: Run; plants: boolean } {
	const b = run.beacon;
	if (!b || b.heldBy !== undefined) return { run, plants: false };
	const armed = signal === 'plant' && !tapped && (pressed || !!b.pressed);
	const plants = armed && stepHold(fromPress(plantHold()), held, STEP_MS).done;
	const keep = armed && !plants;
	if (keep === !!b.pressed) return { run, plants };
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	const { pressed: _was, ...rest } = b;
	return { run: { ...run, beacon: keep ? { ...rest, pressed: true } : rest }, plants };
}

/**
 * `run` with the beacon its pilot bought, and has not planted, back on its
 * shelf (#1688): a death takes it, out of their hand or off the street. One in
 * a teammate's hand is theirs now, and stays. With its shop fallen it is spent (#2727).
 */
export function boughtGoesHome(run: Run, rules: RunRules): Run {
	const { beacon, wallet, hand } = run;
	if (!beacon || wallet?.beacon !== 'held') return run;
	if (!carriedHere(beacon) && beacon.phase !== 'dropped') return run;
	const unclaimed = { ...wallet };
	delete (unclaimed as { beacon?: unknown }).beacon;
	const stands = homeStands(run, rules, { kind: 'beacon' });
	return {
		...run,
		wallet: unclaimed,
		beacon: { ...beacon, phase: stands ? 'shelf' : 'spent' },
		...(hand ? { hand: forget(hand, 'beacon') } : {})
	};
}

/** The beacon's hold record (#1764, #1868): timed from the press, so nothing for core to keep. */
export const plantHold = (): Hold => ({ action: 'beacon', heldMs: 0 });

/** The Use on foot for the beacon (#927): taken into the hand, or planted on the roof underfoot (its hold full, #1868). */
export function useBeacon(step: RunStep, offer: BeaconOffer, rules: RunRules): RunStep {
	const { run } = step;
	const b = rules.beacon;
	const walker = run.foot;
	const pilot = walker?.position;
	if (!b || !run.beacon || !walker || !pilot) return step;
	if (offer === 'take')
		return {
			...step,
			run: { ...run, beacon: { ...run.beacon, phase: 'carried' } },
			beacon: { taken: true }
		};
	if (offer !== 'plant') return step;
	// The cutscene's hatch (#1030), far off and clear of every live foe (#1181);
	// else (or with none far enough) the walk-out's side street.
	const hatch = b.cut?.hatch(pilot, foeSpots(run)) ?? null;
	const post = hatch ? { from: hatch.at, post: hatch.at } : b.post(pilot);
	if (!post) return step;
	// Crouched, set down a step ahead on the same roof (#1255); blocked, at the feet.
	const spot = plantSpot(walker, b.roofs, lyingWorld(run, rules), b.tuning);
	const down = plant(run.beacon, pilot, b.roofs, run.clock, post, b.tuning, spot);
	// Whose strike it is (#2428); a player alone is not named, so their beacon is as it was.
	const plain =
		run.you && down !== run.beacon && down.planted
			? { ...down, planted: { ...down.planted, by: run.you } }
			: down;
	const cutIn = hatch && b.cut ? withCut(plain, hatch, b.cut.tuning) : plain;
	// The barrage's warning (#1618): never shorter than its `warnMs` from the plant.
	const planted = b.warn ? warned(cutIn, b.warn, b.tuning, b.cut?.tuning) : cutIn;
	return planted === run.beacon
		? step
		: { ...step, run: { ...run, beacon: planted }, beacon: { planted: true } };
}

/** The pilot is still down from setting the beacon on its roof (#1255): `plantCrouchMs` from the plant. */
export function planting(run: Run, rules: RunRules): boolean {
	const p = run.beacon?.planted;
	const t = rules.beacon?.tuning;
	return !!p && !!t && run.clock - p.clock < t.plantCrouchMs;
}

/**
 * `cut` with its impact shot's camera placed for the volley just fired
 * (#3076), clear of what stands in the city. Looked along both ways, as a ray
 * passes the box it starts in: an eye inside a building sees nothing.
 */
export function withStand(
	s: Strike,
	cut: StrikeCut,
	beacon: Vec3,
	occluders: Occluders | null
): StrikeCut {
	if (!occluders) return cut;
	const sees = (eye: Vec3, at: Vec3) =>
		clear(occluders, at, eye, 'lock') && clear(occluders, eye, at, 'lock');
	return { ...cut, stand: impactStand(s, beacon, sees, (at) => inside(occluders, at, 'lock')) };
}

export type BeaconRules = NonNullable<RunRules['beacon']>;

/**
 * The Destroid's strike, each step (#927): the marks on every foe within
 * reach of the planted beacon, its stride out (a footfall each `stride`),
 * the volley the step it fires, each round landing on the foes round it as
 * a dumbfire's blast does, and once it has walked back out of sight the
 * beacon spent for the run.
 */
export function strike(
	step: RunStep,
	rules: BeaconRules,
	/** The run's rules (#1560): the foes' shields, mien and alert, so a shell hits as any weapon does. */
	runRules: RunRules,
	occluders: Occluders | null,
	/** The cutscene skipped (#1030): the volley fired if it has not, every round down now, the strike over. */
	skip = false
): RunStep {
	const { run } = step;
	const b = run.beacon;
	const s = b?.strike;
	if (!b || b.phase !== 'planted' || !s || !b.planted) return step;
	const t = rules.tuning;
	const ct = rules.cut?.tuning;
	const clock = run.clock;
	const beaconAt = b.planted.at;
	const was = skip ? null : strikePose(s, beaconAt, clock - STEP_MS, ct, t);
	const now = skip ? null : strikePose(s, beaconAt, clock, ct, t);
	const footfall =
		was && now && now.walking && destroidFootfell(was.walked, now.walked, t) ? now.at : undefined;
	const foes = foesOf(run);
	let rounds = s.rounds;
	let fired = false;
	// Its targets (#1282), marked until the volley leaves: the foes round the
	// beacon, else the nearest in its range; then the marks stay on those it was
	// fired at. Never the player's zone for want of a foe.
	const waiting = !rounds.length && !s.held;
	// The marks are foes' ids (#1540), never their slots: the slots shift as foes go down.
	const all = allFoes(run);
	const slots = waiting
		? strikeTargets(
				b,
				foes.map((f) => f?.position ?? null),
				s.post,
				t
			)
		: b.marked.map((id) => slotOf(all, id)).filter((i) => i >= 0 && foes[i]);
	let marked = slots.map((i) => idOf(foes[i]!, i));
	let aim = s.aim;
	let held = s.held;
	if (waiting) {
		// Where each stands (#1098): a walker's soles, on the street or a roof; a flyer's body.
		const targets = slots.map((i) => {
			const f = foes[i]!;
			const y = f.walker ? f.position.y - f.walker.stand : f.position.y;
			return { x: f.position.x, y, z: f.position.z };
		});
		const seed = Math.round(b.planted.clock) + b.planted.building * 7919;
		// It turns to face where its volley will land on its targets (#1282), never the
		// beacon; with none in sight it keeps the last it saw.
		aim = volleyAim(beaconAt, targets, seed, s.post.y, t) ?? aim;
		if ((clock >= s.fireAt || skip) && !targets.length) {
			// No Zentraedi in range (#1282): it holds fire and withdraws.
			held = true;
		} else if (clock >= s.fireAt || skip) {
			// The cut's rounds (#1030) hang longer in the air; they land where, and as hard, as ever.
			const vt = s.cut && ct ? cutFlight(t, ct) : t;
			rounds = volley(s.post, beaconAt, targets, clock, seed, s.post.y, vt);
			aim = roundsAim(rounds) ?? aim;
			fired = true;
		}
	}
	const launched = skip
		? []
		: rounds.filter((r) => r.launchAt <= clock && r.launchAt > clock - STEP_MS).map((r) => r.from);
	const landing = skip
		? rounds.slice(s.landed)
		: rounds.filter((r) => r.landAt <= clock && r.landAt > clock - STEP_MS);
	let hitRun = run;
	let events: HitEvent[] = [];
	for (const r of landing)
		foesOf(hitRun).forEach((f, i) => {
			// A wall or a deck between the burst and a foe shields it (#971 S2).
			const share = f && occluders ? exposure(occluders, r.to, bodyTarget(f.position, 4)) : 1;
			const n = f ? Math.round(shellHits(r.to, f.position, t) * share) : 0;
			if (!n) return;
			const struck = applyHit(
				hitRun,
				{
					victim: foeVictim(hitRun, i),
					hits: n,
					damage: DAMAGE.dumbfire,
					// Its shield flares toward the burst (#1978), never the craft.
					source: r.to,
					by: b.planted?.by ?? SOLO
				},
				runRules
			);
			hitRun = struck.run;
			events = [...events, ...struck.events];
		});
	const landed = s.landed + landing.length;
	const backAt =
		s.backAt ?? ((rounds.length && landed >= rounds.length) || held ? clock + t.holdMs : null);
	const next: Strike = {
		...s,
		rounds,
		landed,
		backAt,
		...(aim ? { aim } : {}),
		...(held ? { held } : {}),
		...(fired && !skip && s.cut
			? { cut: withStand({ ...s, rounds }, s.cut, beaconAt, occluders) }
			: {})
	};
	const over = skip || (s.cut ? cutOver(next, clock, ct, t) : strikeOver(next, clock, t));
	if (over) marked = [];
	const beacon: Beacon = { ...b, phase: over ? 'spent' : 'planted', strike: next, marked };
	const event: NonNullable<RunStep['beacon']> = {
		...step.beacon,
		...(footfall ? { footfall } : {}),
		...(fired ? { fired: true as const } : {}),
		...(launched.length ? { launched } : {}),
		...(landing.length ? { landed: landing.map((r) => r.to) } : {}),
		...(events.length ? { events } : {})
	};
	return {
		...step,
		run: { ...hitRun, beacon },
		...(Object.keys(event).length ? { beacon: event } : {})
	};
}

/**
 * The barrage's warning this step (#1618, core/beacon/barrage), with it on:
 * the red ring's zone after the strike's step, the siren's start the step
 * the beacon went down (`before` the step's start), and whether the pilot
 * is in the zone (#1727), wherever they are (`pilotAt`). Read off
 * the strike's own clock; nothing here changes the run.
 */
export function barraged(
	step: RunStep,
	before: Beacon | null | undefined,
	rules: BeaconRules
): RunStep {
	if (!rules.warn) return step;
	const { run } = step;
	const view = barrageView(
		before,
		run.beacon,
		run.clock,
		pilotAt(run),
		rules.roofs,
		rules.warn,
		rules.tuning,
		rules.cut?.tuning
	);
	return view ? { ...step, barrage: view } : step;
}
