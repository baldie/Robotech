/**
 * The capture and test probes' hands on the run (#835, the no-amends slice).
 *
 * Headless captures and checks reach into the run to stage a moment: full
 * hits on the shield (`?shieldprobe=1`), the craft lined up on the space
 * intruder (`__robotechRamCourse`), every foe held by the song
 * (`__robotechTransfix`), a killing shot (`__robotechKill`). They used to
 * write the run from main.ts (an `amend`); now each is an act (core/net/acts)
 * whose rule lives here, so the server makes the same change.
 *
 * Test-only acts: a hosted server should refuse `PROBE_ACTS` from a stranger.
 */
import { CASSETTE, transfix } from '../cassette/cassette';
import { strikeShield } from '../collision/shield';
import { hullMax, hullStruck } from '../death/death';
import { bodyAt, capsOf } from '../playerMode';
import type { Lead } from '../guide/lead';
import { rotateVector, scale, sub, type Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import { applyHit, deathTuningOf, type Run, type RunRules } from '../run';

/** `hits` full hits on the player's shield, from dead ahead (#796's card). */
export function shieldProbe(run: Run, rules: RunRules, hits: number): Run {
	const tuning = rules.shield;
	if (!tuning) return run;
	let shield = run.shield;
	for (let i = 0; i < hits; i++)
		shield = strikeShield(
			shield,
			{
				strength: 1,
				direction: rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 }),
				damage: 1
			},
			run.clock,
			tuning
		).shield;
	return { ...run, shield };
}

/** The craft `back` metres short of the space intruder, nose on it (#903); `run` itself with none in view. */
export function ramCourse(run: Run, back: number): Run {
	const foe = run.mission.intruder;
	if (!foe?.visible || run.lead) return run;
	const to = sub(foe.position, run.craft.position);
	const n = Math.hypot(to.x, to.y, to.z) || 1;
	const dir = { x: to.x / n, y: to.y / n, z: to.z / n };
	const craft = {
		...run.craft,
		position: sub(foe.position, scale(dir, back)),
		orientation: lookRotation(dir)
	};
	return { ...run, craft, craftBefore: craft };
}

/**
 * Every foe held by Minmei's song (#761): where it stands, or, given `ahead`
 * (m), lined up that far before the machine.
 */
export function transfixAll(run: Run, ahead: number | null): Run {
	const { position: p, orientation: q } = run.craft;
	const fwd = rotateVector(q, { x: 0, y: 0, z: 1 });
	const side = rotateVector(q, { x: 1, y: 0, z: 0 });
	let k = 0;
	const hold = (foe: Lead) => {
		const off = (k++ - 1) * 30;
		const at =
			ahead === null
				? foe.position
				: {
						x: p.x + fwd.x * ahead + side.x * off,
						y: p.y + fwd.y * ahead - 10,
						z: p.z + fwd.z * ahead + side.z * off
					};
		return transfix({ ...foe, transfix: null, position: at, before: at }, at, () => 0, CASSETTE);
	};
	return {
		...run,
		lead: run.lead && hold(run.lead),
		waves: run.waves && { ...run.waves, escorts: run.waves.escorts.map(hold) }
	};
}

/** An intruder's killing shot from `from` (an offset off the body, m) (#771); `run` itself without death or once MIA. */
export function killShot(run: Run, rules: RunRules, from: Vec3): Run {
	if (!rules.death || run.death.mia) return run;
	const body = bodyAt(run);
	const at = { x: body.x + from.x, y: body.y + from.y, z: body.z + from.z };
	if (capsOf(run).damage === 'one-hit')
		return applyHit(run, { victim: { kind: 'pilot' }, damage: 1, through: true, source: at }, rules)
			.run;
	let dead = run.death;
	for (let i = 0, plated = deathTuningOf(run, rules)!; i < hullMax(run.death, plated); i++)
		dead = hullStruck(dead, run.clock + i * 1e4, body, plated, at);
	return { ...run, death: dead.mia ? { ...dead, mia: { ...dead.mia, atMs: run.clock } } : dead };
}
