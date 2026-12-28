/**
 * The Royal Command Battloids (#3432, ./royal) in the run: what there is for one to
 * notice, what a blow takes off it, and what its missiles meet. `core/run` steps them
 * among the Scouts; its gun's discs fly with the Shock Troopers' (./trooperStep).
 */
import { box } from '../collision/proxy';
import { inArmour } from '../drive/armour';
import { heightAt } from '../onfoot/pilot';
import { STEP_MS } from '../loop';
import { length, scale, sub, type Vec3 } from '../math';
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
import { ROYAL, stepRoyal, type RoyalStep } from './royal';
import { launched, stepSwarm, SWARM, type SwarmMissile } from './royalSwarm';
import type { Scout, ScoutQuarry, ScoutWorld } from './scout';

/** Where the player's guns were fired from this step, each a shot it may see or hear; a mine and a thrown cell are none. */
function shotsOf({ run, blaster, armour }: RunStep): Vec3[] {
	const out: Vec3[] = [];
	if (blaster?.shot) out.push(blaster.shot.from);
	if (armour?.shot) out.push(armour.shot.from);
	if (armour?.launched && run.foot) out.push(run.foot.position);
	return out;
}

/** The Cyclone's missiles in the air. */
function inboundOf({ drive, aloft }: Run): Vec3[] {
	const all = [...(drive?.armour?.missiles.slots ?? []), ...(aloft?.missiles.slots ?? [])];
	return all.flatMap((m) => (m.live ? [m.position] : []));
}

/** Which way the player faces (radians): the way they ride, or look. */
const facingOf = ({ drive, foot }: Run): number | undefined =>
	drive && !inArmour(drive) ? drive.heading : foot?.yaw;

/** `quarry`, and which way they face, for one that sees them. */
function faced(quarry: ScoutQuarry | null, run: Run): ScoutQuarry | null {
	const facing = facingOf(run);
	return quarry && facing !== undefined ? { ...quarry, facing } : quarry;
}

/** One a step on, among `others`. */
export const stepOne = (
	s: Scout,
	quarry: ScoutQuarry | null,
	world: ScoutWorld,
	step: RunStep,
	pulses: readonly Pulse[],
	others: readonly Scout[],
	fallen?: (building: number) => boolean,
	rumbles: readonly Rumble[] = [],
	shelter?: Shelter
): RoyalStep =>
	stepRoyal(s, faced(quarry, step.run), world, STEP_MS, {
		pulses,
		shots: shotsOf(step),
		salvo: !!step.armour?.salvo,
		inbound: inboundOf(step.run),
		others,
		parked: [...(step.run.cars ?? []), ...(step.run.drive ? [step.run.drive] : [])],
		rumbles,
		...(fallen ? { fallen } : {}),
		...(shelter ? { shelter } : {})
	});

/** How much of `hit` gets through to `s`: none on its shields, more where it is soft. */
export function takes(s: Scout, hit: Pick<Hit, 'at' | 'shooter' | 'source'>): number {
	const own = s.royal;
	if (!own) return 1;
	const { x, y, z } = s.position;
	const from = hit.shooter ?? hit.source ?? hit.at;
	const [dx, dz] = from ? [from.x - x, from.z - z] : [0, 0];
	const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
	/** How far round from straight ahead; nothing for what is right under it. */
	const round =
		Math.hypot(dx, dz) < ROYAL.size.z
			? null
			: Math.abs(Math.atan2(dx * cos - dz * sin, dx * sin + dz * cos));
	const { soft, guard, plate, land } = ROYAL;
	const up = own.act?.kind === 'guard' && own.act.ms >= guard.reactMs;
	if (up && round !== null && round < guard.arc) return 0;
	let most = 1;
	if (own.act?.kind === 'pods') most = Math.max(most, soft.pods);
	if (round !== null && round > Math.PI - guard.arc) most = Math.max(most, soft.behind);
	const { phase, ms } = own;
	if (phase === 'lands' || phase === 'lifts' || (phase === 'ground' && ms < land.kneesMs))
		most = Math.max(most, soft.lands);
	if (hit.at && own.lean < 0.3) {
		const [ax, az] = [hit.at.x - x, hit.at.z - z];
		const high = hit.at.y - y;
		const chest =
			ax * sin + az * cos > 0 &&
			Math.abs(ax * cos - az * sin) <= plate.side &&
			high >= plate.from &&
			high <= plate.to;
		if (chest) most = Math.max(most, soft.plate);
	}
	return most;
}

/**
 * `run` with every missile in the air a step on, and those `went` let go off: what each
 * met, the player hurt by one that met them, and what the houses take.
 */
export function swarming(
	run: Run,
	went: readonly RoyalStep[],
	quarry: ScoutQuarry,
	rules: RunRules
): {
	readonly run: Run;
	readonly landed: readonly DiscLanded[];
	readonly harm: readonly InvidHit[];
} {
	const fresh = went.flatMap(({ launches, scout }) =>
		launches ? [launched(launches, scout.id)] : []
	);
	const kit = rules.foot;
	if (!kit || (!run.swarm?.length && !fresh.length)) return { run, landed: [], harm: [] };
	const landed: DiscLanded[] = [];
	const harm: InvidHit[] = [];
	const from: Vec3[] = [];
	let left: readonly SwarmMissile[] = [];
	if (run.swarm?.length) {
		const world = streetWorld(run, rules);
		const broken = run.broken?.length ? new Set(run.broken) : null;
		const { x, y, z } = quarry.position;
		const walks = quarry.afoot && !run.drive;
		const half = (walks ? 0.35 : 0.55) + SWARM.radius;
		const tall = walks ? heightAt(run.foot?.crouch ?? 0, kit.tuning) : 2;
		const body = box({ x, y: y + tall / 2, z }, { x: half, y: tall / 2 + 0.15, z: half });
		const seen = new Map(
			(run.scouts ?? []).flatMap((s) =>
				s.royal && s.health.left > 0 && s.alert.state === 'spotted' && s.alert.sees
					? [[s.id, { x, y: y + 1, z }] as const]
					: []
			)
		);
		left = stepSwarm(
			run.swarm,
			(by) => seen.get(by) ?? null,
			(a, b, m) => {
				const way = sub(b, a);
				const far = length(way);
				if (far < 1e-6) return null;
				const { windows = null } = rules;
				const met = kit.code.traceBeam(a, scale(way, 1 / far), far, world, windows, broken, [body]);
				if (met.lands === 'none') return null;
				const hit = met.body !== undefined;
				landed.push({
					at: met.at,
					...(met.pane ? { pane: met.pane } : {}),
					...(hit ? { hit: true as const } : {})
				});
				if (hit) from.push(m.from);
				else harm.push({ who: 'royalCommand', at: met.at, damage: ROYAL.harm.missile });
				return met.at;
			},
			STEP_MS
		).swarm;
		// All that meet them in one step are one blow.
		if (from[0] && !run.death.mia)
			run = applyHit(
				run,
				{ victim: { kind: 'pilot' }, damage: 1, source: from[0], invid: 'royalCommand' },
				rules
			).run;
	}
	return { run: { ...run, swarm: [...left, ...fresh] }, landed, harm };
}

/** What `RunRules.scouts.royals` brings with it, where there are any. */
export const ROYAL_CODE = { stepOne, takes, swarming } as const;
