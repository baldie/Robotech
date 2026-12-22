/**
 * The boss's walk, drawn (#1395): the model is a single scan with no joints
 * (craft `queadluun`), so its gait is the whole body's, read off its record
 * (core/foes/bossMoves). Apart from bossMoves so the render's foe looks
 * (core/foes/pods) need none of the AI to read it.
 *
 * Engine-free. Taste call (pacing): the numbers are guesses, not yet seen by David.
 */
import type { BossMoves } from './bossMoves';

export const BOSS_GAIT = {
	/** M a stride: a footfall every this many metres. */
	stride: 7,
	/** M its body dips at each footfall, and rad it sways side to side. */
	bob: 0.6,
	sway: 0.05,
	/** Ms to stand up out of its flying pose, or lean back into it. */
	uprightMs: 900,
	/** Its body's centre over its soles, m: the scan's soles sit about 8.2 m under its middle. */
	stand: 8.4
};

export type BossGaitTuning = typeof BOSS_GAIT;

/** What the render reads of its gait: the dip and sway of its stride, how far it stands up. */
export function bossGait(boss: BossMoves | null | undefined, t: BossGaitTuning = BOSS_GAIT) {
	if (!boss || boss.upright <= 0) return null;
	const phase = (boss.stride / t.stride) * Math.PI;
	const walking = boss.feet === 'afoot' ? 1 : 0;
	return {
		upright: boss.upright,
		lift: -t.bob * Math.abs(Math.sin(phase)) * walking,
		roll: t.sway * Math.sin(phase) * walking
	};
}
