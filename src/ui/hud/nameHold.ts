/**
 * A name field a gamepad can take hold of (#4494, #4495): A takes hold, up and
 * down then turn its letters as in the high-score entry (./nameEdit), X takes one
 * out, and A or B lets go. The lobby and the title's join window use it.
 */
import type { MenuIntent } from '../../core/input/menu';
import { padEdit, type NameEditAct } from './nameEdit';

export interface NameHoldOptions {
	readonly input: HTMLInputElement;
	/** What is marked `name-holding` while held (ui/intro.css). */
	readonly field: HTMLElement;
	readonly hint: HTMLElement;
	/** A letter changed. */
	edited?(): void;
	/** Let go. */
	done?(): void;
}

export interface NameHold {
	readonly input: HTMLInputElement;
	readonly on: boolean;
	hold(on: boolean): void;
	/** A pad's press while held. */
	press(act: MenuIntent | NameEditAct): void;
}

export function createNameHold({ input, field, hint, edited, done }: NameHoldOptions): NameHold {
	let on = false;
	const hold = (next: boolean) => {
		if (on === next) return;
		on = next;
		field.classList.toggle('name-holding', on);
		hint.textContent = on ? 'Up and down turn the letter, X takes one out, A is done' : '';
		if (on) input.setSelectionRange(input.value.length, input.value.length);
		else done?.();
	};
	return {
		input,
		get on() {
			return on;
		},
		hold,
		press(act) {
			if (act === 'confirm' || act === 'back') return hold(false);
			if (act === 'menu') return;
			const next = padEdit(
				{ text: input.value, caret: input.selectionStart ?? input.value.length },
				act
			);
			input.value = next.text;
			input.setSelectionRange(next.caret, next.caret + (next.caret < next.text.length ? 1 : 0));
			edited?.();
		}
	};
}
