/**
 * The on-screen Swarm Missiles button (#221, named #1298): a tap launches a salvo, as X does.
 * Like the Fire button (#220), it must never take focus: the game clears its
 * input when focus leaves the canvas. So pointerdown and mousedown are
 * cancelled, and a long press brings up no callout. While the pods reload it
 * is dimmed, and fills back up as they load (`--reload`, 0 empty to 1 loaded).
 */
import type { Bay } from '../../core/meters/meters';
import { MISSILE, type MissileState } from '../../core/missile/missile';

/** The button's word for each bay load (#1298, David's names). */
export const BAY_BUTTON: Readonly<Record<Bay, string>> = {
	salvo: 'Swarm Missiles',
	dumbfire: 'Heavy Rocket'
};

/**
 * How loaded the button shows, 0 just fired to 1 ready: the armour's own
 * missiles (`ridden`, null when not riding what folds into it) or the
 * Veritech's `pods`. Null: neither is here, and there is nothing to show.
 */
export function missilesLoaded(
	ridden: number | null,
	pods: Pick<MissileState, 'queued' | 'reloadMs'> | null | undefined,
	bayEmpty: boolean
): number | null {
	if (!pods) return null;
	if (ridden !== null) return ridden;
	// Empty from the press (the salvo rippling out) until it reloads.
	return pods.queued > 0 || bayEmpty ? 0 : 1 - pods.reloadMs / MISSILE.reloadMs;
}

export interface MissilePresses {
	pressMissile(): void;
}

export function bindMissileButton(button: HTMLElement, input: MissilePresses) {
	const cancel = (event: Event) => event.preventDefault();
	button.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		// Keep the press's release here, wherever the finger goes.
		button.setPointerCapture?.(event.pointerId);
		input.pressMissile();
	});
	const release = (event: Event) => {
		const id = (event as PointerEvent).pointerId;
		if (id !== undefined && button.hasPointerCapture?.(id)) button.releasePointerCapture?.(id);
	};
	button.addEventListener('pointerup', release);
	button.addEventListener('pointercancel', release);
	button.addEventListener('mousedown', cancel);
	button.addEventListener('contextmenu', cancel);
	// iOS keeps its callout, selection and magnifier unless the touchstart is cancelled (#324).
	button.addEventListener('touchstart', cancel, { passive: false });
	button.addEventListener('selectstart', cancel);
	button.addEventListener('dragstart', cancel);
	let loaded = -1;
	let pointer: number | null = null;
	button.addEventListener('gotpointercapture', (event) => {
		pointer = (event as PointerEvent).pointerId;
	});
	button.addEventListener('lostpointercapture', () => {
		pointer = null;
	});
	return {
		/** Shows or hides it; hidden mid-press, it lets the pointer go. */
		show(on: boolean) {
			if (button.hidden === !on) return;
			button.hidden = !on;
			if (!on && pointer !== null) {
				button.releasePointerCapture?.(pointer);
				pointer = null;
			}
		},
		/** Names it for what the bay holds (#1298): Swarm Missiles, or Heavy Rocket. */
		bay(kind: Bay) {
			this.name(BAY_BUTTON[kind]);
		},
		name(word: string) {
			if (button.textContent !== word) button.textContent = word;
		},
		/** How loaded the pods are, 0 just fired to 1 ready. */
		loaded(fraction: number) {
			const k = Math.round(Math.min(1, Math.max(0, fraction)) * 20) / 20;
			if (k === loaded) return;
			loaded = k;
			button.style?.setProperty('--reload', String(k));
			button.classList?.toggle('reloading', k < 1);
		}
	};
}
