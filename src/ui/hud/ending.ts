import type { InputDevice } from '../../core/input/intent';
import { endingVisual } from '../../core/mission/sequencer';
import { replayPrompt } from './replay';

/**
 * Beat 7's ending: the doors are a flash, then a cut to black, then the
 * instant-replay prompt. Overlays only: the canvas keeps rendering underneath,
 * which the release boot check depends on.
 */
export function createEnding(parent: HTMLElement) {
	const flash = document.createElement('div');
	flash.id = 'door-flash';
	const black = document.createElement('div');
	black.id = 'cut';
	const prompt = document.createElement('p');
	prompt.id = 'replay';
	prompt.setAttribute('role', 'status');
	for (const element of [flash, black]) element.setAttribute('aria-hidden', 'true');
	parent.append(flash, black, prompt);
	let opacities = '';
	let shownEnded = false;
	return {
		/**
		 * `msSinceEnd` is null while the run is still going. `doors`: the ending
		 * waits for them (#200). `arrives`: the black holds for the city instead
		 * of offering the replay, and `cover` is the black over the arrival as it
		 * lifts (#215). `failed`: the city could not load, and the prompt says so (#904).
		 */
		update(
			msSinceEnd: number | null,
			device: InputDevice = 'mouse',
			doors = false,
			{
				arrives = false,
				cover = 0,
				failed = false
			}: { arrives?: boolean; cover?: number; failed?: boolean } = {}
		) {
			const ended = msSinceEnd !== null;
			const visual = ended
				? endingVisual(msSinceEnd, doors, arrives)
				: { flash: 0, black: cover, prompt: false };
			const next = visual.flash.toFixed(3) + ' ' + visual.black.toFixed(3);
			if (next !== opacities) {
				opacities = next;
				flash.style.opacity = visual.flash.toFixed(3);
				black.style.opacity = visual.black.toFixed(3);
			}
			if (ended !== shownEnded) {
				shownEnded = ended;
				document.body.classList.toggle('ended', ended);
			}
			const text = visual.prompt ? replayPrompt(device, failed) : '';
			if (prompt.textContent !== text) prompt.textContent = text;
		}
	};
}
