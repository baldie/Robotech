/**
 * The missiles' lock (#221), read without a word: a diamond round the
 * intruder's marker. While the lock builds it is amber and closes in from
 * wide, turning as it comes; locked, it snaps tight and goes red. Nothing
 * shows with no lock building, or with the intruder off screen (its marker's
 * edge arrow says where to turn). The look is in src/ui/theme.css.
 */
import type { Lock } from '../../core/missile/missile';
import { placeMarker, type Projected } from './targetMarker';

/** The diamond's size, as a multiple of its locked size, at no lock and at a full one. */
export const LOCK_WIDE = 2.4;

/** How the diamond sits for `lock`: its scale and turn, or null for none. */
export function lockPose(
	lock: Lock | null
): { scale: number; turn: number; locked: boolean } | null {
	if (!lock || (!lock.locked && lock.progress <= 0)) return null;
	if (lock.locked) return { scale: 1, turn: 0, locked: true };
	const k = Math.min(1, Math.max(0, lock.progress));
	return { scale: LOCK_WIDE - (LOCK_WIDE - 1) * k, turn: 90 * (1 - k), locked: false };
}

export function createLockReticle(parent: HTMLElement) {
	const el = document.createElement('div');
	el.id = 'lock';
	el.setAttribute('aria-hidden', 'true');
	el.hidden = true;
	parent.append(el);
	let state = '';
	let said = '';
	return {
		update(target: Projected | null, lock: Lock | null) {
			const pose = lockPose(lock);
			const place =
				target && placeMarker(target, window.innerWidth / Math.max(1, window.innerHeight));
			if (!pose || !place || place.kind !== 'box') {
				if (!el.hidden) el.hidden = true;
				return;
			}
			if (el.hidden) el.hidden = false;
			const nextState = pose.locked ? 'locked' : 'seeking';
			if (state !== nextState) el.className = state = nextState;
			const next = `${(place.x * 100).toFixed(2)}|${(place.y * 100).toFixed(2)}|${pose.scale.toFixed(3)}|${pose.turn.toFixed(1)}`;
			if (next === said) return;
			said = next;
			el.style.left = `${place.x * 100}%`;
			el.style.top = `${place.y * 100}%`;
			el.style.setProperty('--lock-scale', pose.scale.toFixed(3));
			el.style.setProperty('--lock-turn', `${pose.turn.toFixed(1)}deg`);
		}
	};
}
