/**
 * Where city interiors, street doors, shutters, lift doors and pickups stream
 * this frame (#4566): round the teammate you watch while down in co-op, else
 * round your own pilot or Veritech.
 */
import { isFootPose } from '../../core/camera/lens';
import type { Form } from '../../core/guardian/mode';
import type { Vec3 } from '../../core/math';
import type { Pose } from '../../core/net/mp/messages';
import { heightAt, lookFrom, PILOT, type Pilot, type PilotTuning } from '../../core/onfoot/pilot';

/** Human-scale streaming anchor handed to `FootStage.frame`. */
export interface StreamPoint {
	readonly x: number;
	readonly y: number;
	readonly z: number;
	/** Eye height (m) for office floor visibility (`views.stand`). */
	readonly headY: number;
}

/** Whether city interiors stream at human scale (`footStage`) or machine scale (`around`). */
export type InteriorFocus =
	| ({ readonly kind: 'foot' } & StreamPoint)
	| {
			readonly kind: 'craft';
			readonly x: number;
			readonly y: number;
			readonly z: number;
			/** Grounded Guardian/Battloid on the street: pre-streams interiors when `all` is off. */
			readonly groundedWalker: boolean;
	  };

/**
 * Picks the interior streaming focus for this frame: the watched teammate when
 * spectating while down (`watched !== null`), else the local player.
 */
export function interiorFocusOf(
	watched: Pose | null,
	pilot: Pilot | null,
	craft: Vec3,
	mode: { readonly form: Form; readonly grounded: boolean } | null,
	tuning: PilotTuning = PILOT
): InteriorFocus {
	if (watched) {
		if (isFootPose(watched)) {
			const crouch = watched.stance === 'crouch' ? 1 : 0;
			return {
				kind: 'foot',
				x: watched.x,
				y: watched.y,
				z: watched.z,
				headY: watched.y + heightAt(crouch, tuning) - 0.12
			};
		}
		return {
			kind: 'craft',
			x: watched.x,
			y: watched.y,
			z: watched.z,
			groundedWalker: watched.form !== 'fighter' && !watched.air
		};
	}
	if (pilot) {
		return {
			kind: 'foot',
			x: pilot.position.x,
			y: pilot.position.y,
			z: pilot.position.z,
			headY: lookFrom(pilot, tuning).head.y
		};
	}
	return {
		kind: 'craft',
		x: craft.x,
		y: craft.y,
		z: craft.z,
		groundedWalker: !!mode && mode.form !== 'fighter' && mode.grounded
	};
}
