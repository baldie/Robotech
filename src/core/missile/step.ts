/**
 * The missiles' part of `stepRun` (#1811, moved out of core/run as it stood):
 * the press, the lock and the swarm each step (#221). `stepRun` calls
 * `launch` where it always has; the order list stays in core/run.
 */
import { STEP_MS } from '../loop';
import { allFoes, foeVictim, idOf, slotOf } from '../body/foes';
import { DAMAGE, type HitEvent } from '../combat/damage';
import { copyMissiles, stepMissiles, type MissileFoe } from './missile';
import { backblast as backblastOn, blastHits, blastKillsPilot, DUMBFIRE } from './dumbfire';
import { capsOf } from '../playerMode';
import { salvoLoaded, spendSalvo, type Bay } from '../meters/meters';
import { enemyMissiles, intercepted } from './intercept';
import type { Vec3 } from '../math';
import {
	type Run,
	type RunInput,
	type RunRules,
	type RunStep,
	applyHit,
	foesOf,
	lockFoe,
	missileReady,
	missileTarget,
	occludersOf,
	youOf
} from '../run';

/** Every foe up, by id (#1540): what a missile may home on or meet. */
export function missileFoes(run: Run): MissileFoe[] {
	const out: MissileFoe[] = [];
	foesOf(run).forEach((f, k) => {
		if (f) out.push({ id: idOf(f, k), at: f.position });
	});
	return out;
}

/**
 * The missiles (#221), after the craft and the intruder have moved: the lock
 * builds on the intruder off the nose, a press ripples a salvo out, and the
 * swarm flies. Only from the fighter, flown by the player: never on the
 * catapult's rails, the arrival's descent or the autopilot, never in
 * Guardian or Battloid or mid-transform, never once the run has ended.
 */
export function launch(step: RunStep, input: RunInput, rules: RunRules): RunStep {
	const press = input.missile?.() ?? false;
	if (!step.run.missiles || !rules.missiles) return step;
	// The run's own pool, copied on write (#1980): the run stepped from keeps its missiles.
	const missiles = copyMissiles(step.run.missiles);
	const run: Run = { ...step.run, missiles };
	const ready = missileReady(run);
	const occluders = occludersOf(rules);
	// The foe the lock holds, else the one off the nose it can see (#447: a wave
	// has several; #971 S2, #1540); without waves, the lead.
	const foe = run.lead ? lockFoe(run, occluders) : null;
	const target = run.lead
		? foe === null
			? null
			: foesOf(run)[foe]!.position
		: missileTarget(run, occluders);
	// Every foe up by id (#1540): each missile homes on its own, and bursts on what it meets.
	const foes = run.lead ? missileFoes(run) : undefined;
	const targetId = foe === null ? null : idOf(foesOf(run)[foe]!, foe);
	// Counted (#442): a press with no salvo left in the bay does nothing.
	const loaded = !run.meters || salvoLoaded(run.meters);
	// What the bay holds (#445): salvos, or a dumbfire.
	const load: Bay = run.meters?.bay ?? 'salvo';
	const incoming = enemyMissiles(run);
	const shot = stepMissiles(
		missiles,
		press && loaded,
		ready,
		run.craft,
		{ occluders, target, load, targetId, incoming, ...(foes ? { foes } : {}) },
		STEP_MS
	);
	let hitRun = run;
	let events: readonly HitEvent[] = [];
	const hull: Vec3[] = [];
	const add = (more: readonly HitEvent[]) => {
		events = events.length ? [...events, ...more] : more;
	};
	// Each foe hit turns to where the craft was as it fired (#1486).
	// A blast's flares its shield from the blast's side (#1978), `source`.
	const strike = (
		i: number,
		n: number,
		shooter: Vec3,
		damage: number = DAMAGE.missile,
		source?: Vec3
	) => {
		const struck = applyHit(
			hitRun,
			{
				victim: foeVictim(hitRun, i),
				hits: n,
				damage,
				shooter,
				by: youOf(run),
				...(source ? { source } : {})
			},
			rules
		);
		hitRun = struck.run;
		add(struck.events);
		if (struck.hull) hull.push(struck.at);
	};
	const wear = (n: number, damage: number = DAMAGE.missile) => {
		const struck = applyHit(hitRun, { victim: { kind: 'intruder' }, hits: n, damage }, rules);
		hitRun = struck.run;
		add(struck.events);
	};
	// A dumbfire's burst on the target is its blast's, below, not a swarm hit.
	const swarmHits = shot.hits - shot.bursts.filter((b) => b.dumb && b.onTarget).length;
	if (swarmHits && run.lead) {
		// Each on the foe it burst on (#1540), by id: never one in its old slot.
		const on = new Map<number, { n: number; from: Vec3 }>();
		for (const b of shot.bursts) {
			if (!b.onTarget || b.dumb || b.foe === undefined) continue;
			on.set(b.foe, { n: (on.get(b.foe)?.n ?? 0) + 1, from: b.from ?? run.craft.position });
		}
		for (const [id, { n, from }] of on) {
			const i = slotOf(allFoes(hitRun), id);
			if (i >= 0 && foesOf(hitRun)[i]) strike(i, n, from);
		}
	} else if (swarmHits) wear(swarmHits);
	// A dumbfire's blast (#445): its own damage on every foe inside its radius
	// it reaches (#971 S2: none behind a wall, a deck or a floor), on target or not.
	for (const b of shot.bursts) {
		if (!b.dumb) continue;
		if (run.lead)
			foesOf(hitRun).forEach((f, i) => {
				const n = f ? blastHits(b.at, f.position, DUMBFIRE, occluders) : 0;
				if (n) strike(i, n, b.from ?? run.craft.position, DAMAGE.dumbfire, b.at);
			});
		else {
			const n = blastHits(b.at, target, DUMBFIRE, occluders);
			if (n) wear(n, DAMAGE.dumbfire);
		}
	}
	// Out of missiles (#989): one rule for every input and form, since each
	// reaches here as the same one-shot press, read only while they may fire.
	const empty = press && ready && !loaded;
	if (!shot.launched && !shot.bursts.length && !shot.salvo && !empty) return { ...step, run };
	const meters = shot.salvo && run.meters ? spendSalvo(run.meters) : run.meters;
	const flown: RunStep = {
		...step,
		run: hitRun === run && meters === run.meters ? run : { ...hitRun, meters },
		missiles: {
			launched: shot.launched,
			salvo: shot.salvo,
			load,
			bursts: shot.bursts,
			events,
			...(hull.length ? { hull } : {}),
			...(empty ? { empty: true as const } : {})
		}
	};
	// Theirs that they met in the air (#4532).
	return intercepted(flown, incoming, shot.bursts);
}

/**
 * A dumbfire caught the player in its blast (#445, David: "can hurt you if you
 * fire it too close"). On the machine it drains the shield by how near it
 * burst, and point blank (`throughRadius`) or with the shield already down it
 * reaches the hull too; on foot, inside `footRadius`, the pilot is killed.
 * The shield takes it whenever there is one; the hull and the pilot only with
 * death on (#441), as the intruder's own fire.
 */
export function backblast(step: RunStep, rules: RunRules): RunStep {
	const blasts = step.missiles?.bursts.filter((b) => b.dumb) ?? [];
	if (!blasts.length) return step;
	let { run, hit } = step;
	const tuning = rules.death;
	// A wall, a deck or a floor between the burst and you shields you (#971 S2).
	const occluders = occludersOf(rules);
	for (const { at } of blasts) {
		// The mode's `damage` row (#971 S5): on foot one hit, in the machine the shield then the hull.
		const pilot = capsOf(run).damage === 'one-hit' ? run.foot : null;
		if (pilot) {
			if (tuning && blastKillsPilot(at, pilot.position, DUMBFIRE, occluders))
				run = applyHit(run, { victim: { kind: 'pilot' }, damage: 1 }, rules).run;
			continue;
		}
		const blow = backblastOn(at, run.craft.position, DUMBFIRE, occluders);
		if (!blow) continue;
		const struck = applyHit(
			run,
			{
				victim: { kind: 'machine' },
				damage: blow.damage,
				flare: { strength: Math.min(1, 0.5 + blow.damage / 4), direction: blow.from },
				through: blow.through
			},
			rules
		);
		run = struck.run;
		if (struck.shield) hit = struck.shield;
	}
	if (hit === step.hit && run === step.run) return step;
	const hull = run.death.hits > step.run.death.hits;
	const mia = !!run.death.mia && !step.run.death.mia;
	const was = step.death;
	return {
		...step,
		run,
		hit,
		...(hull || mia || was ? { death: { hull: hull || !!was?.hull, mia: mia || !!was?.mia } } : {})
	};
}
