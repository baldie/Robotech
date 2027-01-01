/**
 * One other player's climb out of their Veritech and in (#4084, ../climb), told
 * by the body their pose is in, as the canopy is (#3646): nothing of it crosses
 * the wire. Climbing in, the pilot's copy outlives their being on foot by the
 * climb. Render only reads.
 */
import { STEP_MS } from '../../core/loop';
import type { Pose, SeatBody } from '../../core/net/mp/messages';
import { createClimber, type Climbed, type Climbing } from '../climb';
import type { CraftCopy } from './remoteCraft';

/** How long (ms) a climb out waits for the pilot's model, which nobody sees until it is in. */
const LOAD_MS = 250;

/** The least a body's copy is here: which body, and how it is drawn. */
interface Drawn {
	readonly copy: CraftCopy;
	readonly body: SeatBody;
}

export interface RemoteClimber<H extends Drawn> {
	/** The pilot's copy still climbing in, their seat back in the Veritech; null for none. */
	readonly ghost: H | null;
	/**
	 * Their pose says the other body now, `was` drawn until this frame. Back the pilot's copy,
	 * if they were still climbing in; undefined for none. `ghost` is `was` if that is to be kept.
	 */
	turn(was: H, pose: Pose): H | undefined;
	/** This frame's, `held` the body their pose says, drawn `alpha` of it. The ghost is drawn here. */
	step(held: H, pose: Pose, alpha: number): Climbing | null;
	dispose(): void;
}

const machineOf = (pose: Pose): Climbed | null => {
	const m = pose.body === 'craft' ? pose : pose.car ? undefined : pose.parked;
	if (!m || pose.lost) return null;
	const { x, y, z, qx, qy, qz, qw, stand } = m;
	return { at: { x, y, z }, turn: { x: qx, y: qy, z: qz, w: qw }, stand };
};

export function createRemoteClimber<H extends Drawn>(): RemoteClimber<H> {
	const climber = createClimber();
	let ghost: H | null = null;
	/** Their last pose, and the last on foot. */
	let last: Pose | null = null;
	let onFoot: Pose | null = null;
	/** How long the climb out has waited for the model. */
	let waited = 0;
	const drop = () => {
		ghost?.copy.dispose();
		ghost = null;
	};
	return {
		get ghost() {
			return ghost;
		},
		turn(was, pose) {
			if (pose.lost || last?.lost) return undefined;
			if (pose.body === 'craft') {
				if (was.body !== 'pilot') return undefined;
				drop();
				ghost = was;
				climber.go('in');
				return undefined;
			}
			climber.go('out');
			waited = 0;
			const back = ghost ?? undefined;
			ghost = null;
			return back;
		},
		step(held, pose, alpha) {
			const passed = last ? Math.max(0, pose.tick - last.tick) * STEP_MS : 0;
			last = pose;
			// Held or stalled (#3049), nobody hangs in the air until their page is back.
			const machine = alpha < 1 ? null : machineOf(pose);
			const foot = pose.body === 'pilot';
			if (foot) onFoot = pose;
			const waits = foot && held.copy.ready?.() === false && waited < LOAD_MS;
			if (waits) waited += passed;
			const { x, y, z } = pose;
			const pilot = foot ? { at: { x, y, z }, facing: 2 * Math.atan2(pose.qy, pose.qw) } : null;
			const climb = climber.step(machine, pilot, waits ? 0 : passed);
			if (!foot && climb && onFoot) ghost?.copy.place?.(onFoot, climb);
			else drop();
			return climb;
		},
		dispose: drop
	};
}
