/**
 * The high score's name entry (#1589): at a run's end, when the score makes
 * the shared board's top 100, the score and a name to put to it, Save or Skip.
 * Render only reads: it opens on the run over's score (core/run `RunOver`) and
 * never touches the run. Save posts to the relay (ui/settings/hiscores); the
 * dialog stays open while it does, and says so if the relay refuses the name
 * or can't be reached. A saved name is kept as the next run's pre-fill.
 *
 * Keyboard: the field has focus, Enter saves, Esc skips, Tab goes round the
 * field and both buttons (#1494). Touch: the field opens the phone's keyboard,
 * the buttons are full-size targets. Pad: up and down turn the letter under
 * the caret, left and right move it, X deletes, A saves, B skips (ui/hud/nameEdit).
 * The vulgarity filter (core/score/vulgar) refuses a name with its reason; it
 * never rewrites one.
 */
import { createPadMenu } from '../../core/input/menu';
import { NAME_MAX, nameRefusal, REFUSAL_TEXT } from '../../core/score/vulgar';
import { createMenuFocus, type FocusTarget } from '../settings/controller';
import { padEdit, prefillName, type NameEditAct } from './nameEdit';

/** What the entry shows: the run's score and what it is made of. */
export interface NameEntryView {
	readonly score: number;
	readonly kills: number;
	readonly ms: number;
}

/**
 * The name the title's join window saved (`NAME_STORAGE_KEY`, core/net/mp/worlds; copied here
 * because the boot chunk must not import multiplayer code, #1559; nameEntry.test pins them equal),
 * and where the last name entered is kept.
 */
const JOIN_NAME_KEY = 'robotech.name';
const LAST_NAME_KEY = 'robotech.hiscore.name';

function stored(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

/** "12,034" */
export function scoreText(score: number): string {
	return Math.max(0, Math.floor(score)).toLocaleString('en-US');
}

/** "12 down · 3:05" */
export function runText(kills: number, ms: number): string {
	const s = Math.max(0, Math.floor(ms / 1000));
	return `${kills} down · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "12,034 points · 12 down · 3:05" (#4494) */
export function scoreLine(_view: NameEntryView): string {
	return '';
}

/** "3:05.4" (#3411): a run's time to the tenth, never rounded up to one it did not make. */
export function timeText(ms: number): string {
	// The clock is a sum of 60ths: a hair under a tenth is that tenth.
	const tenths = Math.max(0, Math.floor(ms / 100 + 1e-6));
	const s = Math.floor(tenths / 10);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${tenths % 10}`;
}

/** Pad buttons and axes the letter editor reads beyond the menu's (core/input/menu). */
const PAD_LEFT = 14;
const PAD_RIGHT = 15;
const PAD_DELETE = 2;
const STICK_X = 0;

export function createNameEntry(
	parent: HTMLElement,
	options: {
		/**
		 * A name passed the filter: post it. Resolves null once it is on the
		 * board (the dialog closes), or the words to show if it is not (it stays open).
		 */
		saved(name: string): Promise<string | null>;
		/** Closed without a name. */
		skipped(): void;
		/** Called as the dialog opens (e.g. to release on-foot pointer lock, #3757). */
		onOpen?(): void;
	}
) {
	const screen = document.createElement('div');
	screen.id = 'name-entry';
	screen.setAttribute('role', 'dialog');
	screen.setAttribute('aria-modal', 'true');
	screen.setAttribute('aria-labelledby', 'name-entry-stamp');
	screen.hidden = true;
	const stamp = document.createElement('p');
	stamp.className = 'stamp';
	stamp.id = 'name-entry-stamp';
	stamp.textContent = 'High score';
	const score = document.createElement('p');
	score.className = 'score';
	const detail = document.createElement('p');
	detail.className = 'prompt';
	const label = document.createElement('label');
	label.htmlFor = 'name-entry-field';
	label.textContent = 'Your name';
	const field = document.createElement('input');
	field.id = 'name-entry-field';
	field.type = 'text';
	field.maxLength = NAME_MAX;
	field.autocomplete = 'off';
	field.spellcheck = false;
	field.setAttribute('autocapitalize', 'characters');
	field.setAttribute('enterkeyhint', 'done');
	field.setAttribute('aria-describedby', 'name-entry-why');
	const why = document.createElement('p');
	why.className = 'why';
	why.id = 'name-entry-why';
	why.setAttribute('role', 'alert');
	const save = document.createElement('button');
	save.type = 'button';
	save.textContent = 'Save';
	save.dataset['choice'] = 'save';
	const skip = document.createElement('button');
	skip.type = 'button';
	skip.textContent = 'Skip';
	skip.dataset['choice'] = 'skip';
	const choices = document.createElement('div');
	choices.className = 'choices';
	choices.append(save, skip);
	screen.append(stamp, score, detail, label, field, why, choices);
	parent.append(screen);

	const targets = (): FocusTarget[] => (screen.hidden ? [] : [field, save, skip]);
	const focus = createMenuFocus(targets, () => document.activeElement);
	const pad = createPadMenu();
	const held = new Set<string>();
	/** A save on its way to the relay: Save waits, Skip still closes. */
	let saving = false;

	function close() {
		saving = false;
		save.removeAttribute('aria-disabled');
		screen.hidden = true;
		document.body.classList.remove('name-entry');
		delete document.body.dataset['nameEntry'];
		why.textContent = '';
	}
	function trySave() {
		if (saving) return;
		const name = field.value.normalize('NFKC').replace(/\s+/g, ' ').trim();
		const refusal = nameRefusal(name);
		if (refusal) {
			why.textContent = REFUSAL_TEXT[refusal];
			document.body.dataset['nameEntry'] = `refused:${refusal}`;
			field.focus();
			return;
		}
		try {
			localStorage.setItem(LAST_NAME_KEY, name);
		} catch {
			// No storage (a private window): the name is not pre-filled next time.
		}
		saving = true;
		save.setAttribute('aria-disabled', 'true');
		why.textContent = 'Saving…';
		document.body.dataset['nameEntry'] = 'saving';
		void options.saved(name).then((trouble) => {
			// Skipped while it was on its way: nothing more to say.
			if (!saving) return;
			if (trouble === null) {
				close();
				return;
			}
			saving = false;
			save.removeAttribute('aria-disabled');
			why.textContent = trouble;
			document.body.dataset['nameEntry'] = 'trouble';
			field.focus();
		});
	}
	function doSkip() {
		close();
		options.skipped();
	}
	save.addEventListener('click', trySave);
	skip.addEventListener('click', doSkip);
	field.addEventListener('input', () => {
		if (why.textContent && !saving) why.textContent = '';
	});
	// Typing a name never flies the craft, replays the run or opens the menu: the
	// dialog's keys stay in it.
	// eslint-disable-next-line robotech/input-through-presses -- the name entry's own keys, not the game
	screen.addEventListener('keydown', (event) => {
		event.stopPropagation();
		if (event.code === 'Tab') focus.trapTab(event);
		else if (event.key === 'Escape') {
			event.preventDefault();
			doSkip();
		} else if (event.key === 'Enter' && event.target === field) {
			event.preventDefault();
			trySave();
		}
	});
	for (const type of ['keyup', 'keypress'] as const)
		screen.addEventListener(type, (event) => event.stopPropagation());

	function edit(act: NameEditAct) {
		const next = padEdit(
			{ text: field.value, caret: field.selectionStart ?? field.value.length },
			act
		);
		field.value = next.text;
		field.setSelectionRange(next.caret, next.caret + (next.caret < next.text.length ? 1 : 0));
		if (why.textContent) why.textContent = '';
	}

	return {
		/** Opens on a run's score, the name pre-filled. */
		show(view: NameEntryView) {
			// On foot the canvas holds the pointer lock (#3757): release it so the field and buttons can be clicked.
			if (options.onOpen) options.onOpen();
			else if (document.pointerLockElement) document.exitPointerLock?.();
			score.textContent = scoreText(view.score);
			detail.textContent = runText(view.kills, view.ms);
			field.value = prefillName(stored(JOIN_NAME_KEY), stored(LAST_NAME_KEY));
			why.textContent = '';
			screen.hidden = false;
			document.body.classList.add('name-entry');
			document.body.dataset['nameEntry'] = 'open';
			field.focus({ preventScroll: true });
			field.select();
		},
		close,
		/** Whether it is up: the replay's presses are its, not the run's. */
		get open() {
			return !screen.hidden;
		},
		/** Every frame, so a held button is never a fresh press. */
		pollPads(pads: readonly (Gamepad | null)[]) {
			const intents = pad.poll(pads);
			const now = new Set<string>();
			for (const p of pads) {
				if (!p || p.connected === false || p.mapping !== 'standard') continue;
				const x = p.axes[STICK_X] ?? 0;
				const limit = (k: string) => (held.has(k) ? 0.3 : 0.6);
				if (p.buttons[PAD_LEFT]?.pressed || x <= -limit('left')) now.add('left');
				if (p.buttons[PAD_RIGHT]?.pressed || x >= limit('right')) now.add('right');
				if (p.buttons[PAD_DELETE]?.pressed) now.add('delete');
			}
			const fresh = [...now].filter((k) => !held.has(k)) as NameEditAct[];
			held.clear();
			for (const k of now) held.add(k);
			if (screen.hidden) return;
			const onField = document.activeElement === field;
			for (const act of fresh) {
				if (!onField) field.focus();
				edit(act);
			}
			for (const intent of intents) {
				if (intent === 'up' || intent === 'down') {
					if (document.activeElement === field) edit(intent);
					else focus.move(intent);
				} else if (intent === 'confirm') {
					if (document.activeElement === field) trySave();
					else focus.activate();
				} else if (intent === 'back' || intent === 'menu') doSkip();
			}
		}
	};
}
