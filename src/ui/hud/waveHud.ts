import { keyOf, padOf } from '../../core/input/bindings';
import type { InputDevice } from '../../core/input/intent';
import type { WavePhase } from '../../core/waves/waves';

/**
 * The waves on the HUD (#447), the plain version, no words (#187): a pip a
 * wave, top centre. Cleared waves are filled, the one on now is lit, the boss's
 * is the larger diamond; while the ceiling rumbles the next one blinks, and a
 * pip flashes as its wave breaks in or is cleared. The victory stamp lands
 * over the frozen scene after the boss, as the MIA stamp does after a death,
 * and one press goes again. Its finished look is a `taste:ui` call; the look
 * is in ../theme.css, the layout in src/style.css.
 */

export type PipState = 'cleared' | 'on' | 'coming' | 'ahead';

/** Each wave's pip, given the wave on (or just cleared) and the phase. */
export function wavePips(count: number, index: number, phase: WavePhase): PipState[] {
	return Array.from({ length: count }, (_, i) => {
		if (i < index) return 'cleared';
		if (i === index) return phase === 'fighting' ? 'on' : 'cleared';
		if (i === index + 1 && phase === 'rumble') return 'coming';
		return 'ahead';
	});
}

export function victoryPrompt(device: InputDevice): string {
	if (device === 'touch') return 'Tap to fly again';
	return device === 'gamepad'
		? `Press ${padOf('replay')} to fly again`
		: `Press ${keyOf('replay')} to fly again`;
}

/** What the wave HUD shows: null hides it (waves off, or the run not in the city). */
export interface WaveHudState {
	readonly count: number;
	readonly index: number;
	readonly phase: WavePhase;
}

export function createWaveHud(parent: HTMLElement) {
	const strip = document.createElement('div');
	strip.id = 'waves';
	strip.hidden = true;
	strip.setAttribute('aria-hidden', 'true');
	parent.append(strip);
	let pips: HTMLElement[] = [];
	let said = '';
	return {
		update(state: WaveHudState | null) {
			const next = state ? `${state.count}|${state.index}|${state.phase}` : '';
			if (next === said) return;
			said = next;
			strip.hidden = !state;
			if (!state) return;
			if (pips.length !== state.count) {
				strip.replaceChildren();
				pips = Array.from({ length: state.count }, (_, i) => {
					const pip = document.createElement('span');
					pip.className = i === state.count - 1 ? 'pip boss' : 'pip';
					strip.append(pip);
					return pip;
				});
			}
			wavePips(state.count, state.index, state.phase).forEach((s, i) => {
				const pip = pips[i]!;
				if (pip.dataset['state'] === s) return;
				pip.dataset['state'] = s;
				// A pip that changes flashes once: its wave broke in, or was cleared.
				pip.classList.remove('flash');
				void pip.offsetWidth;
				if (s === 'on' || s === 'cleared') pip.classList.add('flash');
			});
		}
	};
}

export function createVictory(parent: HTMLElement, onAgain: () => void) {
	const screen = document.createElement('div');
	screen.id = 'victory';
	const stamp = document.createElement('p');
	stamp.className = 'stamp';
	stamp.textContent = 'Victory';
	const prompt = document.createElement('p');
	prompt.className = 'prompt';
	prompt.setAttribute('role', 'status');
	screen.append(stamp, prompt);
	parent.append(screen);
	let state = '';
	let ready = false;
	screen.addEventListener('click', () => {
		if (ready) onAgain();
	});
	return {
		/** `ms` since the stamp froze the world, null before; `canGo` once a press goes again. */
		update(ms: number | null, device: InputDevice, canGo: boolean) {
			ready = ms !== null && canGo;
			const next = ms === null ? '' : `on|${ready ? victoryPrompt(device) : ''}`;
			if (next === state) return;
			state = next;
			screen.classList.toggle('on', ms !== null);
			document.body.classList.toggle('victory', ms !== null);
			const text = ready ? victoryPrompt(device) : '';
			if (prompt.textContent !== text) prompt.textContent = text;
		}
	};
}

// The Victory choice (#1590): typed stubs, so the tests fail on their assertions first.
export type VictoryChoiceId = 'endless' | 'next' | 'again';
export interface VictoryChoice {
	readonly id: VictoryChoiceId;
	readonly label: string;
}
export function victoryChoices(_nextBiome: string | null): VictoryChoice[] {
	return [];
}
export function waveCounter(_index: number): string {
	return '';
}
