import { keyOf, padOf } from '../../core/input/bindings';
import type { InputDevice } from '../../core/input/intent';

/**
 * The death screen (#441), the plain version: the frozen scene dims, the MIA
 * stamp lands, then the prompt to go again. Nothing new is shown: no bars, no
 * stats (David). Its finished look is a `taste:ui` card; the look is in
 * ../theme.css, the layout in src/style.css.
 *
 * A tap or click on it retries, as R and the pad's A or Start do (main.ts).
 */

/** When the stamp lands, ms after the killing blow. */
export const STAMP_MS = 350;

export function miaPrompt(device: InputDevice): string {
	if (device === 'touch') return 'Tap to fly again';
	return device === 'gamepad'
		? `Press ${padOf('replay')} to fly again`
		: `Press ${keyOf('replay')} to fly again`;
}

export function createMia(parent: HTMLElement, onRetry: () => void) {
	const screen = document.createElement('div');
	screen.id = 'mia';
	const stamp = document.createElement('p');
	stamp.className = 'stamp';
	stamp.textContent = 'MIA';
	const prompt = document.createElement('p');
	prompt.className = 'prompt';
	prompt.setAttribute('role', 'status');
	screen.append(stamp, prompt);
	parent.append(screen);
	let state = '';
	let ready = false;
	screen.addEventListener('click', () => {
		if (ready) onRetry();
	});
	return {
		/**
		 * `ms` since the killing blow, null while the run goes on; `canRetry`
		 * once a press goes again.
		 */
		update(ms: number | null, device: InputDevice, canRetry: boolean) {
			ready = ms !== null && canRetry;
			const next =
				ms === null
					? ''
					: `${ms >= STAMP_MS ? 'stamped' : 'down'}|${ready ? miaPrompt(device) : ''}`;
			if (next === state) return;
			state = next;
			screen.classList.toggle('on', ms !== null);
			screen.classList.toggle('stamped', ms !== null && ms >= STAMP_MS);
			document.body.classList.toggle('mia', ms !== null);
			const text = ready ? miaPrompt(device) : '';
			if (prompt.textContent !== text) prompt.textContent = text;
		}
	};
}
