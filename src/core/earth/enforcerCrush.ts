/**
 * A killed Enforcer comes down on whatever is under it (#4461, Experimental): on the tick
 * its body hits the ground (./enforcerStep `crash`), once, by the one damage path.
 *
 * It falls the way it faced, which is at whoever it was fighting, so they choose where it
 * lands: on its own pack, or on them. A Scout or a Soldier dies, anything bigger is badly
 * hurt, and the street breaks what stands there (city/street `flattened`). A player is hurt
 * and put on the ground, thrown off the Cyclone, or has a hit off its armour or their car;
 * it never kills one who was whole. A roof over somebody takes it for them.
 *
 * The Invid are the world's, hurt in the step that moves it. So is the player of that step;
 * everybody else has theirs in their own (`FoeFire.fell`, players/world).
 *
 * Engine-free, on the fixed tick, nothing random. Taste call (taste:pacing): every number
 * is a guess, not yet seen by David.
 */
import type { Vec3 } from '../math';
import { SLIDE } from '../onfoot/pilot';
import { applyHit, type Run, type RunRules, type RunStep } from '../run';
import { LAYER } from '../world/layers';
import { ray } from '../world/occlusion';
import { CRUSH, into, outOf, under, type Fell } from './enforcerBody';
import { buried, scoutUp } from './scout';

/** `?enforcercrush=on` (#4461, Experimental): off, its fall shakes the ground and no more. A `sim` switch. */
export const pickCrush = (search: string): boolean =>
	new URLSearchParams(search).get('enforcercrush')?.trim().toLowerCase() === 'on';

const HARD = LAYER.BUILDING | LAYER.STRUCTURE;
/** Higher than any roof (m). */
const SKY = 120;

/** Whether nothing that would stop it stands over somebody `tall`, their soles at `p`. */
function open(p: Vec3, tall: number, rules: RunRules): boolean {
	const sight = rules.scouts?.world.sight;
	if (!sight) return true;
	const top = { ...p, y: p.y + tall };
	return !ray(sight.occluders, { ...p, y: p.y + SKY }, top, 'enemySight', {
		skip: (e) =>
			(e.layers & HARD) === 0 || (e.building !== undefined && !!rules.ruins?.fallen(e.building))
	});
}

/** `run` with every Invid under one of `fell` hurt. */
function onInvid(run: Run, fell: readonly Fell[], rules: RunRules): Run {
	for (const body of fell)
		for (const s of run.scouts ?? []) {
			if (!scoutUp(s) || buried(s) || s.flight?.sky) continue;
			if (!under(body, s.position, CRUSH.wide.invid) || !open(s.position, 2.5, rules)) continue;
			const small = !s.kind || s.kind === 'soldier';
			const damage = s.health.max * (small ? 1 : CRUSH.big);
			run = applyHit(run, { victim: { kind: 'scout', id: s.id }, damage }, rules).run;
		}
	return run;
}

/** `run` where nothing hurts its pilot for `ms` from now. */
function spared(run: Run, ms: number): Run {
	const { damage = 0, safeUntil = 0 } = run.pilotHurt ?? {};
	return {
		...run,
		pilotHurt: { ...run.pilotHurt, damage, safeUntil: Math.max(safeUntil, run.clock + ms) }
	};
}

/** `run` with its player hurt by `body`, if they are under it. */
function onPlayer(run: Run, body: Fell, rules: RunRules): Run {
	const { foot, drive, death } = run;
	if (!foot || death.mia) return run;
	const soles = drive ? { x: drive.x, y: drive.y, z: drive.z } : foot.position;
	if (!under(body, soles, CRUSH.wide.pilot) || !open(soles, 1.9, rules)) return run;
	// Out to the side they are nearer, from the middle of it.
	const { x, z } = into(body, soles);
	const side = x < 0 ? -1 : 1;
	const source = outOf(body, { x: -0.5 * side, y: 0, z });
	const hit = {
		victim: { kind: 'pilot' },
		damage: CRUSH.pilot,
		source,
		invid: 'enforcer',
		throws: true
	} as const;
	const next = applyHit(run, hit, rules).run;
	if (next === run || next.death.mia) return next;
	const hurt = next.pilotHurt !== run.pilotHurt;
	const hitRide =
		next.drive !== run.drive && (!next.drive || next.drive.health < (run.drive?.health ?? 0));
	if (!hurt && !hitRide) return run;
	const safe = spared(next, CRUSH.safeMs);
	if (drive || !safe.foot) return safe;
	// On the ground, as one thrown by a Shock Trooper lands (onfoot/tossed): on their back if they faced it.
	const out = outOf(
		{ position: { x: 0, y: 0, z: 0 }, heading: body.heading },
		{ x: side, y: 0, z: 0 }
	);
	const way = Math.atan2(out.x, out.z);
	const back = Math.cos(foot.facing - way) < 0;
	const speed = Math.sqrt(2 * SLIDE.brake * (CRUSH.shell + CRUSH.clear - Math.abs(x)));
	const { reaction: _, tumble: __, slide: ___, ...rest } = safe.foot;
	void [_, __, ___];
	return {
		...safe,
		foot: {
			...rest,
			vx: out.x * speed,
			vz: out.z * speed,
			facing: back ? way + Math.PI : way,
			tossed: { how: 'down', ms: 0, side: back ? 'back' : 'front' }
		}
	};
}

/** `step` with its own player hurt by what `fell`, and told so. */
function crushReach(step: RunStep, fell: readonly Fell[], rules: RunRules): RunStep {
	if (!fell.length || !rules.scouts?.crush) return step;
	const was = step.run;
	const run = fell.reduce((r, body) => onPlayer(r, body, rules), was);
	if (run === was) return step;
	const mia = !!run.death.mia;
	const off = !!was.drive && !run.drive && !mia;
	const hurt = !mia && (run.pilotHurt?.damage ?? 0) > (was.pilotHurt?.damage ?? 0);
	const bump = Math.max(step.drive?.step?.bump ?? 0, rules.drive?.tuning.thrown?.bike.bump ?? 0);
	return {
		...step,
		run,
		// Told as any way off the bike is (core/run `scouted`).
		...(off
			? {
					drive: {
						...step.drive,
						out: true,
						thrown: true,
						bike: true,
						step: { slide: 0, ...step.drive?.step, bump }
					}
				}
			: {}),
		...(mia || hurt
			? {
					death: {
						...step.death,
						hull: !!step.death?.hull,
						mia,
						...(hurt ? { pilot: true as const } : {})
					}
				}
			: {}),
		...(mia && run.noMachine && !was.drive ? { pilotDown: { blast: false } } : {})
	};
}

/** The step that moved the world with what its falling Enforcers did to the Invid and its own player. */
function crushes(step: RunStep, rules: RunRules): RunStep {
	const fell = step.scouts?.heavy?.fell;
	if (!fell || !rules.scouts?.crush) return step;
	return crushReach({ ...step, run: onInvid(step.run, fell, rules) }, fell, rules);
}

export const CRUSH_CODE = { crushes, crushReach } as const;
