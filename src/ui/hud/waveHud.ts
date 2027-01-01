import { createPadMenu } from '../../core/input/menu';
import type { WavePhase } from '../../core/waves/waves';
import { createMenuFocus } from '../settings/controller';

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

/** What the wave HUD shows: null hides it (waves off, or the run not in the city). */
export interface WaveHudState {
	readonly count: number;
	readonly index: number;
	readonly phase: WavePhase;
	/** Endless (#1590): the counter, "Wave 7", in place of the pips. */
	readonly endless?: boolean;
}

/** Endless's wave counter (#1590): wave `index` (0 the first) counted from one. */
export function waveCounter(index: number): string {
	return `Wave ${index + 1}`;
}

export type VictoryChoiceId = 'finish' | 'endless' | 'next' | 'again';

export interface VictoryChoice {
	readonly id: VictoryChoiceId;
	readonly label: string;
}

/**
 * The Victory screen's choices (#1590, David's answer to #1554): go for a
 * high score in endless waves, or on to the next biome. With no next biome
 * yet (`nextBiome` null) that button is hidden, never shown dead. Flying the
 * run again stays, as it was before the choice.
 */
export function victoryChoices(nextBiome: string | null): VictoryChoice[] {
	return [
		{ id: 'endless', label: 'Go for high score (Endless wave)' },
		...(nextBiome ? [{ id: 'next' as const, label: 'Continue to next level' }] : []),
		{ id: 'again', label: 'Fly again' }
	];
}

/**
 * Earth's Victory screen choices (#3411): Earth is the end of the game, so
 * beating wave 8 (#4358) offers Finish (credits, scores, title) or Endless waves,
 * with no Continue to next level and no Fly again.
 */
export function earthVictoryChoices(): VictoryChoice[] {
	return [
		{ id: 'finish', label: 'Finish' },
		{ id: 'endless', label: 'Go for high score (Endless wave)' }
	];
}

/** What the victory screen shows (#447, #1590): its stamp, a line under it, and its buttons once a press goes. */
export interface VictoryView {
	readonly stamp: string;
	readonly detail: string;
	/** Null before a press goes: the stamp alone. */
	readonly choices: readonly VictoryChoice[] | null;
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
			const next = state
				? `${state.count}|${state.index}|${state.phase}|${state.endless ? 'e' : ''}`
				: '';
			if (next === said) return;
			said = next;
			strip.hidden = !state;
			if (!state) return;
			// Endless (#1590): the counter, its wave flashing as it breaks in.
			if (state.endless) {
				pips = [];
				let counter = strip.querySelector<HTMLElement>('.counter');
				if (!counter) {
					counter = document.createElement('span');
					counter.className = 'counter';
					strip.replaceChildren(counter);
				}
				const text = waveCounter(state.index);
				if (counter.textContent !== text) {
					counter.textContent = text;
					counter.classList.remove('flash');
					void counter.offsetWidth;
					counter.classList.add('flash');
				}
				counter.dataset['state'] = state.phase === 'rumble' ? 'coming' : state.phase;
				return;
			}
			if (pips.length !== state.count || strip.querySelector('.counter')) {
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

/**
 * The victory screen (#447): the stamp over the frozen scene, then (#1590)
 * the choice: endless waves, the next biome when there is one, or fly again.
 * The buttons are the menu's controls (UI design language), reached by Tab, a
 * tap, a click, or a pad's up and down and A. Also End run's screen in endless.
 */
export function createVictory(
	parent: HTMLElement,
	onChoose: (id: VictoryChoiceId) => void,
	onOpen?: () => void
) {
	const screen = document.createElement('div');
	screen.id = 'victory';
	const stamp = document.createElement('p');
	stamp.className = 'stamp';
	stamp.textContent = 'Victory';
	const detail = document.createElement('p');
	detail.className = 'prompt';
	detail.setAttribute('role', 'status');
	const choices = document.createElement('div');
	choices.className = 'choices';
	choices.setAttribute('role', 'group');
	choices.setAttribute('aria-label', 'What next');
	screen.append(stamp, detail, choices);
	parent.append(screen);
	let state = '';
	let buttons: HTMLButtonElement[] = [];
	const focus = createMenuFocus(
		() => buttons,
		() => document.activeElement
	);
	const pad = createPadMenu();
	return {
		update(view: VictoryView | null) {
			const next = view
				? `${view.stamp}|${view.detail}|${view.choices?.map((c) => c.id).join() ?? ''}`
				: '';
			if (next === state) return;
			state = next;
			screen.classList.toggle('on', !!view);
			document.body.classList.toggle('victory', !!view);
			if (!view) {
				buttons = [];
				choices.replaceChildren();
				return;
			}
			// On foot the canvas holds the pointer lock (#3757): release it so the buttons can be clicked.
			if (onOpen) onOpen();
			else if (document.pointerLockElement) document.exitPointerLock?.();
			stamp.textContent = view.stamp;
			if (detail.textContent !== view.detail) detail.textContent = view.detail;
			buttons = (view.choices ?? []).map((c) => {
				const b = document.createElement('button');
				b.type = 'button';
				b.dataset['choice'] = c.id;
				b.textContent = c.label;
				b.addEventListener('click', () => onChoose(c.id));
				return b;
			});
			choices.replaceChildren(...buttons);
			// The first choice takes focus, so Enter, Space or a pad's A picks it at once.
			focus.first();
		},
		/** Whether the choice is up: a pad's A is the screen's, not the replay's. */
		get choosing() {
			return buttons.length > 0;
		},
		/** Every frame, so a held button is never a fresh press. */
		pollPads(pads: readonly (Gamepad | null)[]) {
			const intents = pad.poll(pads);
			if (!buttons.length) return;
			for (const intent of intents) {
				if (intent === 'up' || intent === 'down') focus.move(intent);
				else if (intent === 'confirm') focus.activate();
			}
		}
	};
}
