/** The Cyclone's saddle gun (#3270) in `stepRun`: when it fires, where it bears and what it lands on. The gun is ./saddleGun's. */
import type { Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import { hallucinationDisarms } from '../earth/hallucination';
import { scoutTargets, scoutUp } from '../earth/scout';
import { STEP_MS } from '../loop';
import { clamp, length, scale, sub, type Vec3 } from '../math';
import type { BlasterTuning } from '../onfoot/blaster';
import { canShootNow } from '../place/place';
import { applyHit, flying, type Run, type RunRules, type RunStep } from '../run';
import { inArmour } from './armour';
import { carsWorld, engineOn, type Drive } from './drive';
import type { SaddleTuning } from './saddleGun';

/** Whether the pilot has it to fire: riding the Cyclone, its engine running, where there are barricades at all. */
export function saddled(run: Run, rules: RunRules): boolean {
	const d = run.drive;
	return (
		!!d &&
		!!rules.drive?.tuning.classes[d.cls].saddle &&
		!!rules.street?.barricades?.() &&
		d.drivenBy === undefined &&
		!inArmour(d) &&
		engineOn(d) &&
		// Put away in the opening, as the hand blaster is (#2913).
		!run.opening &&
		!run.death.mia &&
		!hallucinationDisarms(run.hallucination) &&
		flying(run.mission) &&
		canShootNow(run.places)
	);
}

/** It lands no nearer a piece's end than this share of its length leaves it, from its middle. */
const WITHIN = 0.42;

/** Which way it fires from `hand`: at the nearest of `standing` ahead inside its arc, or else dead ahead and level. */
function bearing(d: Drive, hand: Vec3, standing: readonly Placement[], t: SaddleTuning): Vec3 {
	const nose = { x: Math.sin(d.heading), y: 0, z: Math.cos(d.heading) };
	const inArc: {
		readonly at: Vec3;
		readonly id: number;
		readonly ahead: number;
		readonly off: number;
	}[] = [];
	for (const p of standing) {
		const [w, h] = itemSize(p.item);
		// The spot along the piece most nearly dead ahead: one may lie either side of the middle.
		const [ax, az] = [Math.cos(p.yaw), -Math.sin(p.yaw)];
		const across = ax * nose.z - az * nose.x;
		const off = (p.x - hand.x) * nose.z - (p.z - hand.z) * nose.x;
		const most = w * p.scale * WITHIN;
		const u = Math.abs(across) < 1e-6 ? 0 : clamp(-off / across, -most, most);
		const at = { x: p.x + ax * u, y: p.y + (h * p.scale) / 2, z: p.z + az * u };
		const ahead = (at.x - hand.x) * nose.x + (at.z - hand.z) * nose.z;
		const wide = Math.abs(off + u * across);
		if (ahead <= 0 || ahead > t.gun.range || Math.atan2(wide, ahead) > t.arc) continue;
		// A piece's foot before what is piled on it.
		inArc.push({ at, id: p.barricade?.id ?? -1, ahead, off: wide + p.y * 0.1 });
	}
	if (!inArc.length) return nose;
	// The nearest barricade, and of that the piece most nearly dead ahead.
	const { id } = inArc.reduce((a, b) => (b.ahead < a.ahead ? b : a));
	const best = inArc.filter((p) => p.id === id).reduce((a, b) => (b.off < a.off ? b : a));
	const way = sub(best.at, hand);
	return scale(way, 1 / length(way));
}

/**
 * The saddle gun's part of `stepRun` (core/run `handShot`), once everybody
 * stands where this step leaves them. `press` is the hand blaster's. The bolt is
 * told as the hand blaster's is, and the street takes it as one.
 */
export function saddleFires(step: RunStep, press: boolean, rules: RunRules): RunStep {
	const { run } = step;
	const d = run.drive;
	const t = d && rules.drive?.tuning.classes[d.cls].saddle;
	const kit = rules.foot;
	if (!d || !t || !kit || (!press && !d.saddle)) return step;
	const ready = saddled(run, rules);
	if (!ready && !d.saddle) return step;
	const gun = t.gun as BlasterTuning;
	const was = d.saddle ?? kit.code.createBlaster(gun);
	const { blaster: saddle, fires, cue } = kit.code.stepBlaster(was, press, ready, STEP_MS, gun);
	let next: Run = saddle === d.saddle ? run : { ...run, drive: { ...d, saddle } };
	if (!fires && !cue) return next === run ? step : { ...step, run: next };
	if (!fires) return { ...step, run: next, blaster: cue ? { cue } : {} };
	const hand = { x: d.x, y: d.y + t.muzzle.up, z: d.z };
	const targets = scoutTargets((run.scouts ?? []).filter(scoutUp));
	const shot = kit.code.traceStraight(
		hand,
		bearing(d, hand, rules.street?.barricades?.() ?? [], t),
		t.muzzle.ahead,
		carsWorld(kit.world, rules.drive!.cars, run.cars, d.id),
		targets.boxes,
		gun,
		rules.windows ?? null,
		run.broken?.length ? new Set(run.broken) : null
	);
	const struck = shot.body === undefined ? undefined : targets.whose[shot.body];
	if (struck)
		next = applyHit(
			next,
			{ victim: { kind: 'scout', id: struck.id }, damage: gun.damage, shooter: hand, at: shot.to },
			rules
		).run;
	return { ...step, run: next, blaster: { shot, saddle: true, ...(cue ? { cue } : {}) } };
}
