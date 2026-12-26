/**
 * Who the page hears as (#3193): the player, or, down in a shared world with
 * waves, the teammate they watch (#3032). The eye that hears and the body whose
 * walls dull it are one answer, so the mix is never split between two places.
 */
import type { Vec3 } from '../math';
import type { Pose } from '../net/mp/messages';
import type { Ear } from './intruder';

export interface Listener<E extends Ear | null = Ear> {
	/** The eye it is heard from. */
	readonly ear: E;
	/** Where the body is: the tunnel's echo is round it. */
	readonly at: Vec3;
	/** The pilot's soles, out of the machine; null in one, which is never indoors. */
	readonly soles: Vec3 | null;
}

/** The listener this frame: `watched` while `watchEye` draws it, else the player's `own`. */
export function listenerOf<E extends Ear | null>(
	watchEye: E | null,
	watched: { readonly pose: Pose } | null,
	own: Listener<E>
): Listener<E> {
	if (!watchEye || !watched) return own;
	const { pose } = watched;
	const at = { x: pose.x, y: pose.y, z: pose.z };
	return { ear: watchEye, at, soles: pose.body === 'pilot' ? at : null };
}
