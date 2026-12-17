/**
 * The missiles' part of `stepRun` (#1811, moved out of core/run as it stood):
 * the press, the lock and the swarm each step (#221). `stepRun` calls
 * `launch` where it always has; the order list stays in core/run.
 */
import { STEP_MS } from '../loop';
import { allFoes, idOf, slotOf } from '../body/foes';
import { DAMAGE, type HitEvent } from '../combat/damage';
import { stepMissiles, type MissileFoe } from './missile';
import { blastHits, DUMBFIRE } from './dumbfire';
import { salvoLoaded, spendSalvo, type Bay } from '../meters/meters';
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
	occludersOf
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
	const { run } = step;
	if (!run.missiles || !rules.missiles) return step;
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
	const shot = stepMissiles(
		run.missiles,
		press && loaded,
		ready,
		run.craft,
		{ occluders, target, load, targetId, ...(foes ? { foes } : {}) },
		STEP_MS
	);
	let hitRun = run;
	let events: readonly HitEvent[] = [];
	const hull: Vec3[] = [];
	const add = (more: readonly HitEvent[]) => {
		events = events.length ? [...events, ...more] : more;
	};
	// Each foe hit turns to where the craft was as it fired (#1486).
	const strike = (i: number, n: number, shooter: Vec3, damage: number = DAMAGE.missile) => {
		const struck = applyHit(
			hitRun,
			{ victim: { kind: 'foe', index: i }, hits: n, damage, shooter },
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
				if (n) strike(i, n, b.from ?? run.craft.position, DAMAGE.dumbfire);
			});
		else {
			const n = blastHits(b.at, target, DUMBFIRE, occluders);
			if (n) wear(n, DAMAGE.dumbfire);
		}
	}
	// Out of missiles (#989): one rule for every input and form, since each
	// reaches here as the same one-shot press, read only while they may fire.
	const empty = press && ready && !loaded;
	if (!shot.launched && !shot.bursts.length && !shot.salvo && !empty) return step;
	const meters = shot.salvo && run.meters ? spendSalvo(run.meters) : run.meters;
	return {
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
}
