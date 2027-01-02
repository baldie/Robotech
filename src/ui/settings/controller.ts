import { KEYS } from '../../core/input/bindings';
import { createPadMenu, stepFocus } from '../../core/input/menu';

/**
 * The settings menu's behaviour (#128, #99), apart from its markup so it can be
 * tested without a browser: when it opens and closes, what Esc, a pad and a
 * close request do, and where focus goes. `menu.ts` binds it to the page.
 */

/** How the player asked for the menu. */
export type MenuVia = 'key' | 'pad' | 'button';

/** A second Esc within this long of a toggle is the same press: take it once. */
export const ONE_PRESS_MS = 250;

/**
 * Whether the menu may open now. Never on the title, the deck or the launch:
 * the first ten seconds stay as they were (#128). At the end of a run a pad's
 * Start is the replay, so only the keyboard and the button open it there.
 * Never while the high-score name entry is up, nor on the frame it closed (#3222).
 */
export function menuMayOpen(
	intro: string | undefined,
	ended: boolean,
	via: MenuVia,
	entry = false
): boolean {
	if (entry || (intro !== undefined && intro !== 'flight')) return false;
	return !(ended && via === 'pad');
}

/**
 * The name entry's hold on the menu (#3222). `up()` is true while the entry is
 * open and on the frame it closed; `frame` polls the entry first, then gives the
 * menu the real pads, so Start that closed the entry is nobody's press after it.
 */
export function createEntryGate(entry: {
	readonly open: boolean;
	pollPads(p: readonly (Gamepad | null)[]): void;
}) {
	let wasUp = false;
	return {
		up: () => entry.open || wasUp,
		frame(
			pads: readonly (Gamepad | null)[],
			menu: { pollPads(p: readonly (Gamepad | null)[]): void }
		) {
			wasUp = entry.open;
			entry.pollPads(pads);
			menu.pollPads(pads);
		}
	};
}

/** A <dialog> as far as the controller needs one. */
export interface DialogLike extends EventTarget {
	readonly open: boolean;
	showModal(): void;
	close(): void;
}

export interface MenuFocus {
	/** Focus the control the menu opens on. */
	first(): void;
	move(to: 'up' | 'down'): void;
	/** A pad's A: press the focused control. */
	activate(): void;
	trapTab(event: { shiftKey: boolean; preventDefault(): void }): void;
}

export interface MenuControllerOptions {
	dialog: DialogLike;
	/** Where keydowns arrive: window. */
	win: EventTarget;
	focus: MenuFocus;
	canOpen(via: MenuVia): boolean;
	onOpen(): void;
	/** Every way out (Resume, Esc, B, a close request) ends here. */
	onClose(): void;
	/**
	 * Called synchronously right after `dialog.close()` when resuming play
	 * (not End run, #4585), so browsers that require a direct user gesture for
	 * pointer lock still see the Resume click or Esc keydown.
	 */
	onResume?(): void;
	now?: () => number;
}

const isMenuKey = (code: string) => (KEYS.menu as readonly string[]).includes(code);
/** A text field has the keys (#2239): an `<input>` that takes text, or a `<textarea>`. */
const typingIn = (target: EventTarget | null) =>
	!!target &&
	typeof (target as { tagName?: unknown }).tagName === 'string' &&
	(target as Element).matches?.(
		'textarea, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button])'
	) === true;

export function createMenuController(options: MenuControllerOptions) {
	const { dialog, win, focus } = options;
	const now = options.now ?? (() => performance.now());
	const pad = createPadMenu();
	let toggledAt = -Infinity;
	/** Shut, its `close` event still to come. */
	let closing = false;
	const settled = () => now() - toggledAt > ONE_PRESS_MS;

	function show(via: MenuVia) {
		if (dialog.open || !options.canOpen(via)) return;
		toggledAt = now();
		dialog.showModal();
		options.onOpen();
		focus.first();
	}
	function hide(reason: 'resume' | 'end' = 'resume') {
		if (!dialog.open) return;
		toggledAt = now();
		closing = true;
		dialog.close();
		if (reason !== 'end') options.onResume?.();
	}
	dialog.addEventListener('close', () => {
		const viaHide = closing;
		closing = false;
		options.onClose();
		if (!viaHide) options.onResume?.();
	});
	// Esc while open is a close request too: answer it here, so the guard holds.
	// A child's `cancel` bubbles here too (a dismissed file picker in "Play your own music", #4233): not ours.
	dialog.addEventListener('cancel', (event) => {
		if (event.target !== dialog) return;
		event.preventDefault();
		if (settled()) hide();
	});

	// eslint-disable-next-line robotech/input-through-presses -- the settings dialog's focus keys, not the game
	win.addEventListener(
		'keydown',
		(raw) => {
			const event = raw as KeyboardEvent;
			if (dialog.open) {
				if (event.code === 'Tab') focus.trapTab(event);
				else if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
					event.preventDefault();
					focus.move(event.code === 'ArrowDown' ? 'down' : 'up');
				}
				if (!isMenuKey(event.code)) return;
				// Prevented, so the browser raises no close request of its own as well.
				event.preventDefault();
				if (!event.repeat && settled()) hide();
				return;
			}
			if (event.repeat || !isMenuKey(event.code) || !settled()) return;
			// Esc in a text field is the field's (the chat line, #2239): it closes that, not opens this.
			if (typingIn(event.target)) return;
			event.preventDefault();
			show('key');
		},
		true
	);

	return {
		get open() {
			return dialog.open;
		},
		/**
		 * Open, or shut so lately that `onClose` is still to come: the browser tells
		 * of a close after the frame that made it. A press that shut the menu is the
		 * menu's alone, so the game asks this and not `open` (#3029).
		 */
		get up() {
			return dialog.open || closing;
		},
		show,
		hide,
		/** Every frame, open or not, so a held button is never a fresh press. */
		pollPads(pads: readonly (Gamepad | null)[]) {
			const intents = pad.poll(pads);
			if (!dialog.open) {
				if (intents.includes('menu')) show('pad');
				return;
			}
			for (const intent of intents) {
				if (intent === 'up' || intent === 'down') focus.move(intent);
				else if (intent === 'confirm') focus.activate();
				else if (intent === 'back') {
					hide();
					return;
				}
			}
		}
	};
}

/** Something focus can land on: a button or a link. */
export interface FocusTarget {
	focus(): void;
	click(): void;
}

/** Focus moves over `list()`, the menu's visible, enabled controls in order. */
export function createMenuFocus(list: () => FocusTarget[], active: () => unknown): MenuFocus {
	const at = () => list().indexOf(active() as FocusTarget);
	return {
		first() {
			list()[0]?.focus();
		},
		move(to) {
			const items = list();
			items[stepFocus(at(), items.length, to)]?.focus();
		},
		activate() {
			const items = list();
			const index = at();
			// Focus outside the controls (a click on the panel moved it): A lands first.
			if (index < 0) items[0]?.focus();
			else items[index]!.click();
		},
		trapTab(event) {
			const items = list();
			if (items.length === 0) return;
			const index = at();
			if (event.shiftKey && index <= 0) {
				event.preventDefault();
				items[items.length - 1]!.focus();
			} else if (!event.shiftKey && (index === items.length - 1 || index < 0)) {
				event.preventDefault();
				items[0]!.focus();
			}
		}
	};
}
