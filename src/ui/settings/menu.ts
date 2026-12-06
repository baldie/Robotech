import { controlRows, KEYS } from '../../core/input/bindings';
import { createPadMenu, stepFocus } from '../../core/input/menu';
import type { ControlPrefs } from '../../core/input/prefs';
import type { TouchScheme } from '../../core/input/touch';

/**
 * The settings menu (#128), the game's first menu (#99). Esc, a pad's Start or
 * the HUD's Menu button opens it, and the game pauses while it is open. It
 * holds the invert toggles, the one mute button (#105), the controls list and
 * the credits.
 *
 * A modal <dialog>: the page behind it is inert, Esc is its close request, and
 * focus is held inside by the browser and by the Tab wrap below. A pad moves
 * focus with the D-pad or stick, A presses, B or Start closes.
 */
export interface SettingsMenuOptions {
	prefs: ControlPrefs;
	/** A toggle changed: apply and store it. */
	onPrefs(prefs: ControlPrefs): void;
	/** The touch scheme in force, for the touch column. */
	scheme(): TouchScheme;
	/** False while the title and the launch play: no menu on load (#128). */
	canOpen(): boolean;
	onOpen(): void;
	onClose(): void;
}

/** One Esc may both release pointer lock and arrive as a keydown: take it once. */
const ONE_PRESS_MS = 250;

const ABOUT = {
	invertPitch: ['W noses down, S noses up', 'W noses up, S noses down'],
	invertWheel: ['Scroll up to open the throttle', 'Natural scrolling: swipe up to open']
} as const;

export function createSettingsMenu(options: SettingsMenuOptions) {
	const dialog = document.querySelector<HTMLDialogElement>('#settings')!;
	const opener = document.querySelector<HTMLButtonElement>('#menu')!;
	const resume = dialog.querySelector<HTMLButtonElement>('#resume')!;
	const table = dialog.querySelector<HTMLTableElement>('#controls-list')!;
	const toggles = {
		invertPitch: dialog.querySelector<HTMLButtonElement>('#invert-pitch')!,
		invertWheel: dialog.querySelector<HTMLButtonElement>('#invert-wheel')!
	};
	const prefs = { ...options.prefs };
	const pad = createPadMenu();
	let toggledAt = -Infinity;
	let locked = false;

	function render() {
		for (const key of ['invertPitch', 'invertWheel'] as const) {
			const button = toggles[key];
			button.setAttribute('aria-checked', String(prefs[key]));
			button.querySelector('b')!.textContent = prefs[key] ? 'On' : 'Off';
			const about = document.getElementById(button.getAttribute('aria-describedby')!);
			if (about) about.textContent = ABOUT[key][prefs[key] ? 1 : 0];
		}
		renderControls(table, controlRows(options.scheme(), prefs.invertPitch));
	}

	function focusables(): HTMLElement[] {
		return [...dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]')].filter(
			(element) => element.getClientRects().length > 0
		);
	}

	function show() {
		if (dialog.open || !options.canOpen()) return;
		toggledAt = performance.now();
		render();
		dialog.showModal();
		opener.setAttribute('aria-expanded', 'true');
		resume.focus();
		options.onOpen();
	}
	function hide() {
		if (!dialog.open) return;
		toggledAt = performance.now();
		dialog.close();
	}
	// Every way out (Resume, Esc, B, a close request) ends here.
	dialog.addEventListener('close', () => {
		opener.setAttribute('aria-expanded', 'false');
		options.onClose();
	});
	// Esc arrives as a close request: close through hide() so the guard holds.
	dialog.addEventListener('cancel', (event) => {
		event.preventDefault();
		hide();
	});

	for (const key of ['invertPitch', 'invertWheel'] as const) {
		toggles[key].addEventListener('click', () => {
			prefs[key] = !prefs[key];
			render();
			options.onPrefs({ ...prefs });
		});
	}
	opener.addEventListener('click', show);
	resume.addEventListener('click', hide);
	// A click on the backdrop (outside the panel) resumes, as Esc does.
	dialog.addEventListener('click', (event) => {
		if (event.target !== dialog) return;
		const box = dialog.getBoundingClientRect();
		const inside =
			event.clientX >= box.left &&
			event.clientX <= box.right &&
			event.clientY >= box.top &&
			event.clientY <= box.bottom;
		if (!inside) hide();
	});

	window.addEventListener(
		'keydown',
		(event) => {
			if (dialog.open) {
				if (event.code === 'Tab') trapTab(event);
				else if (event.code === 'ArrowDown' || event.code === 'ArrowUp') {
					event.preventDefault();
					move(event.code === 'ArrowDown' ? 'down' : 'up');
				}
				if (!(KEYS.menu as readonly string[]).includes(event.code)) return;
				// Esc closes; preventing the keydown stops the browser's own close request.
				event.preventDefault();
				if (!event.repeat && performance.now() - toggledAt > ONE_PRESS_MS) hide();
				return;
			}
			if (event.repeat || !(KEYS.menu as readonly string[]).includes(event.code)) return;
			if (performance.now() - toggledAt <= ONE_PRESS_MS) return;
			event.preventDefault();
			show();
		},
		true
	);
	// With the pointer locked, the browser eats the Esc that unlocks it: the
	// unlock is the press. The game does not lock the pointer today; this keeps
	// Esc opening the menu if it ever does.
	document.addEventListener('pointerlockchange', () => {
		const now = document.pointerLockElement !== null;
		if (locked && !now && !dialog.open && performance.now() - toggledAt > ONE_PRESS_MS) show();
		locked = now;
	});

	function trapTab(event: KeyboardEvent) {
		const list = focusables();
		if (list.length === 0) return;
		const first = list[0]!,
			last = list[list.length - 1]!;
		const at = document.activeElement;
		if (event.shiftKey && (at === first || !dialog.contains(at))) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && (at === last || !dialog.contains(at))) {
			event.preventDefault();
			first.focus();
		}
	}
	function move(intent: 'up' | 'down') {
		const list = focusables();
		const next = stepFocus(
			list.indexOf(document.activeElement as HTMLElement),
			list.length,
			intent
		);
		list[next]?.focus();
	}

	render();
	return {
		get open() {
			return dialog.open;
		},
		show,
		hide,
		/**
		 * Every frame, open or not, so a held button is never a fresh press.
		 * `mayOpen` is false where Start already means something (the replay).
		 */
		pollPads(pads: readonly (Gamepad | null)[], mayOpen: boolean) {
			const intents = pad.poll(pads);
			if (!dialog.open) {
				if (mayOpen && intents.includes('menu')) show();
				return;
			}
			for (const intent of intents) {
				if (intent === 'up' || intent === 'down') move(intent);
				else if (intent === 'confirm') (document.activeElement as HTMLElement | null)?.click();
				else if (intent === 'back') {
					hide();
					return;
				}
			}
		}
	};
}

function renderControls(table: HTMLTableElement, rows: ReturnType<typeof controlRows>) {
	const head = ['Action', 'Keys & mouse', 'Gamepad', 'Touch'];
	const cell = (tag: 'th' | 'td', text: string, label?: string) => {
		const element = document.createElement(tag);
		element.textContent = text;
		if (label) element.dataset['device'] = label;
		return element;
	};
	const thead = document.createElement('thead');
	const top = document.createElement('tr');
	for (const text of head) {
		const th = cell('th', text);
		th.scope = 'col';
		top.append(th);
	}
	thead.append(top);
	const tbody = document.createElement('tbody');
	for (const row of rows) {
		const tr = document.createElement('tr');
		const name = cell('th', row.action);
		name.scope = 'row';
		tr.append(
			name,
			cell('td', row.keys, head[1]),
			cell('td', row.pad, head[2]),
			cell('td', row.touch, head[3])
		);
		tbody.append(tr);
	}
	table.replaceChildren(thead, tbody);
}
