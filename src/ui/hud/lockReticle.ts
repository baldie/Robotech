/**
 * The missiles' lock (#221), read without a word: a diamond round the
 * intruder's marker. While the lock builds it is amber and closes in from
 * wide, turning as it comes; locked, it snaps tight and goes orange. Nothing
 * shows with no lock building, or with the intruder off screen (its marker's
 * edge arrow says where to turn). Its centre is open so the intruder shows
 * through, and with range it thins and fades (lockFar). The look is in
 * src/ui/theme.css.
 */
import type { Lock } from '../../core/missile/missile';
import { placeMarker, type Projected } from './targetMarker';

/** The diamond's size, as a multiple of its locked size, at no lock and at a full one. */
export const LOCK_WIDE = 2.4;

/**
 * How far off the lock starts to give way, and where it is at its faintest,
 * metres. A far intruder is a few pixels: a full-strength diamond would hide
 * it (David, 2026-12-09), so with range the lock thins, shrinks and fades.
 */
export const LOCK_NEAR = 250;
export const LOCK_FAR = 1500;

/** How faint the lock is at `distance` metres: 0 close, 1 at LOCK_FAR and beyond. */
export function lockFar(distance: number | null): number {
	if (distance === null || !Number.isFinite(distance)) return 0;
	return Math.min(1, Math.max(0, (distance - LOCK_NEAR) / (LOCK_FAR - LOCK_NEAR)));
}

/** Opacity and size the lock is drawn at, from lockFar. */
export function lockDim(far: number): { opacity: number; size: number } {
	return { opacity: 1 - 0.5 * far, size: 1 - 0.3 * far };
}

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
	// The marker's brackets go orange while a lock holds (#2306); CSS reads this.
	let held = false;
	const setHeld = (next: boolean) => {
		if (next === held) return;
		held = next;
		if (next) document.body.dataset['lock'] = 'locked';
		else delete document.body.dataset['lock'];
	};
	return {
		/** `distance`: metres from the craft to the intruder, for the fade with range. `onMarker`: the lock is on the foe the target marker tracks, so its brackets may go orange (#2306). */
		update(
			target: Projected | null,
			lock: Lock | null,
			distance: number | null = null,
			onMarker = true
		) {
			const pose = lockPose(lock);
			const place =
				target && placeMarker(target, window.innerWidth / Math.max(1, window.innerHeight));
			if (!pose || !place || place.kind !== 'box') {
				if (!el.hidden) el.hidden = true;
				setHeld(false);
				return;
			}
			if (el.hidden) el.hidden = false;
			const nextState = pose.locked ? 'locked' : 'seeking';
			if (state !== nextState) el.className = state = nextState;
			setHeld(pose.locked && onMarker);
			const dim = lockDim(lockFar(distance));
			const scale = pose.scale * dim.size;
			const next = `${(place.x * 100).toFixed(2)}|${(place.y * 100).toFixed(2)}|${scale.toFixed(3)}|${pose.turn.toFixed(1)}|${dim.opacity.toFixed(2)}`;
			if (next === said) return;
			said = next;
			el.style.left = `${place.x * 100}%`;
			el.style.top = `${place.y * 100}%`;
			el.style.setProperty('--lock-scale', scale.toFixed(3));
			el.style.opacity = dim.opacity.toFixed(2);
			el.style.setProperty('--lock-turn', `${pose.turn.toFixed(1)}deg`);
		}
	};
}
