/**
 * The chat field, the log and the phone's chat button (multiplayer phase 3,
 * slice 1, #2239; spec section 7.3). Mounted only once a world is joined with
 * chat on (unless `?mpchat=off`), so single player never sees it and Enter there
 * is as it was.
 *
 * Enter (or the button) opens a one-line field at the bottom; while it is
 * open the page's hands are hushed (core/net/hush) and the keys are the
 * field's. Enter sends and closes, Escape closes, and on a pad any new press
 * closes it, so a pad can never be stuck in it. The log holds the last eight
 * lines over the field, dimmed when quiet. Everything is set as text.
 *
 * Slice 2 (#2240): while the field is open a row of the six quick phrases sits
 * over it (a tap sends one; on a keyboard each shows its number, and 1 to 6
 * on an empty field send), and the page tells the room it is typing from the
 * first keystroke until it sends, cancels or types nothing for 10 s.
 *
 * In the lobby (#4494) the same panel is `docked`: the field, the log and the
 * lobby's own phrases are always there, a part of its page, and "open" is the
 * field having the focus. A line sent leaves the player in it.
 */
import type { MpClient } from '../../core/net/mp/client';
import { CHAT_MAX } from '../../core/net/mp/chat';
import type { PhrasePlace } from '../../core/net/mp/phrases';
import { isTyping } from '../../core/net/mp/typing';
import { chatKey, drawLog, drawPhrases, logDim, padLeaves, phraseKey } from './chatField';
import './chat.css';

/** How long "Slow down" shows after a dropped line. */
const SLOW_MS = 2500;

export interface ChatPanel {
	/** True while the field is open: the page hushes the hands. */
	readonly open: boolean;
	/** Opens the field, as Enter or the button does. */
	show(): void;
	/** Once a frame: the log's lines, the dimming, "Slow down" and the button. */
	frame(nowMs: number): void;
	/** Every frame, open or not, with the pads the page polls: any new press closes the field. */
	pollPads(pads: readonly (Gamepad | null)[]): void;
	dispose(): void;
}

export interface ChatOptions {
	readonly root: HTMLElement;
	readonly client: Pick<MpClient, 'say' | 'chat' | 'slowed' | 'phrase' | 'typing'>;
	/** Hands the keys back to the game once the field closes (the canvas's focus). `reclaim` is false on focusout (#4585). */
	readonly refocus: (reclaim?: boolean) => void;
	/** Called as the field opens (e.g. to release on-foot pointer lock, #3757). */
	readonly onOpen?: () => void;
	/** Whose quick phrases it offers (#4494): the game's unless it says. */
	readonly place?: PhrasePlace;
	/** In the lobby's page (#4494): always there, in its place, with no button to open it. */
	readonly docked?: boolean;
	/** Whether the touch layout is up: the chat button shows. */
	readonly touch: () => boolean;
}

/** Each pad's buttons, pressed or not, in pad order. */
const buttonsOf = (pads: readonly (Gamepad | null)[]): (readonly boolean[])[] =>
	pads.map((p) => p?.buttons.map((b) => b.pressed) ?? []);

/** A key in a text field, a menu or a dialog belongs to it, never to chat. */
function busyTarget(target: EventTarget | null): boolean {
	if (!(target instanceof Element)) return false;
	return !!target.closest('input, textarea, select, button, [contenteditable], dialog[open]');
}

export function mountChat(options: ChatOptions): ChatPanel {
	const { root, client, docked = false, place = 'game' } = options;
	const doc = root.ownerDocument;

	const panel = doc.createElement('section');
	panel.className = docked ? 'mp-chat mp-chat-docked' : 'mp-chat';
	panel.setAttribute('aria-label', 'Chat');
	const log = doc.createElement('div');
	log.className = 'mp-chat-log';
	log.setAttribute('role', 'log');
	log.setAttribute('aria-live', 'polite');
	log.setAttribute('aria-label', 'Chat log');
	const slow = doc.createElement('p');
	slow.className = 'mp-chat-slow';
	slow.setAttribute('role', 'status');
	slow.textContent = 'Slow down';
	slow.hidden = true;
	const form = doc.createElement('form');
	form.className = 'mp-chat-form';
	form.hidden = !docked;
	const label = doc.createElement('label');
	label.className = 'mp-chat-label';
	label.htmlFor = 'mp-chat-field';
	label.textContent = 'Say';
	const field = doc.createElement('input');
	field.id = 'mp-chat-field';
	field.type = 'text';
	field.maxLength = CHAT_MAX;
	field.autocomplete = 'off';
	field.spellcheck = false;
	field.enterKeyHint = 'send';
	field.placeholder = docked ? 'Say something' : 'Enter to send, Esc to close';
	form.append(label, field);
	// The quick phrases (#2240): over the field while it is open, wrapping on a narrow phone.
	const phrases = doc.createElement('div');
	phrases.className = 'mp-phrases';
	phrases.setAttribute('role', 'group');
	phrases.setAttribute('aria-label', 'Quick phrases');
	phrases.hidden = !docked;
	panel.append(log, slow, phrases, form);
	const button = doc.createElement('button');
	button.type = 'button';
	button.className = 'mp-chat-open';
	button.textContent = 'Chat';
	button.setAttribute('aria-label', 'Open chat');
	button.hidden = true;
	root.append(panel);
	// With the Menu plates (#3364, chat.css): on its own at the top left it lay over the radar.
	if (!docked) (root.querySelector('nav') ?? root).prepend(button);

	let open = false;
	let drawn = -1;
	let lastLineMs: number | null = null;
	let slowSeen = client.slowed;
	let slowUntil = 0;
	/** The pads' buttons as last polled: a button held as the field opens is no way out. */
	let padsBefore: (readonly boolean[])[] = [];
	/** The frame clock as last seen, and the last keystroke in the field on it (#2240): the dots. */
	let frameMs = 0;
	let lastKeyMs: number | null = null;
	/** Whether the phrase row shows number keys (a keyboard), as last drawn; null before. */
	let phraseKeys: boolean | null = null;
	/** When the block was last lifted clear of the instruments: a layout read, so once a second. */
	let liftedAt = -Infinity;
	/** Keeps the block above the flight instruments when they sit along the bottom. */
	const lift = () => {
		const under = doc.querySelector('#instruments');
		const view = doc.defaultView;
		if (!under || !view) return;
		const box = under.getBoundingClientRect();
		const low = box.height > 0 && box.top > view.innerHeight / 2;
		panel.style.bottom = low ? `${Math.round(view.innerHeight - box.top + 8)}px` : '';
	};

	const show = () => {
		if (open) return;
		open = true;
		lastKeyMs = null;
		// On foot the canvas holds the pointer lock (#3757): release it so phrases and the field can be clicked.
		if (options.onOpen) options.onOpen();
		else if (doc.pointerLockElement) doc.exitPointerLock?.();
		form.hidden = false;
		phrases.hidden = false;
		panel.classList.add('mp-chat-typing');
		field.value = '';
		field.focus({ preventScroll: true });
	};
	/** Docked, the field is left or taken by the focus alone. */
	const attend = (on: boolean) => {
		open = on;
		lastKeyMs = null;
		if (!on) client.typing(false, frameMs);
	};
	const hide = (reclaim = true) => {
		if (docked) {
			attend(false);
			return options.refocus(reclaim);
		}
		if (!open) return;
		open = false;
		lastKeyMs = null;
		client.typing(false, frameMs);
		form.hidden = true;
		phrases.hidden = true;
		panel.classList.remove('mp-chat-typing');
		field.blur();
		options.refocus(reclaim);
	};
	/** Quick phrase `id` (#2240): sent as a line is, and the field closes as after one. */
	const sendPhrase = (id: number) => {
		client.phrase(id);
		if (!docked) hide();
	};
	const send = () => {
		const text = field.value;
		if (text.trim() !== '') client.say(text);
		if (!docked) return hide();
		// Still in it, for the next line.
		field.value = '';
		lastKeyMs = null;
		client.typing(false, frameMs);
	};

	// Before the game's own listeners (canvas, the pause menu's): Enter opens chat in a world.
	const onKey = (event: KeyboardEvent) => {
		if (open || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
		if (busyTarget(event.target)) return;
		if (chatKey({ open, inWorld: true }, event.key) !== 'open') return;
		event.preventDefault();
		event.stopPropagation();
		show();
	};
	// eslint-disable-next-line robotech/input-through-presses -- the chat field's own keys, never the game's
	if (!docked) doc.addEventListener('keydown', onKey, true);
	// eslint-disable-next-line robotech/input-through-presses -- the chat field's own keys, never the game's
	field.addEventListener('keydown', (event) => {
		// The keys are the field's while it is open: none reach the game.
		event.stopPropagation();
		const act = chatKey({ open, inWorld: true }, event.key);
		// 1 to 6 on an empty field send a quick phrase (#2240); once typed in, digits are text.
		const quick =
			event.ctrlKey || event.altKey || event.metaKey
				? null
				: phraseKey(field.value, event.key, place);
		if (quick !== null) {
			event.preventDefault();
			sendPhrase(quick);
		} else if (act === 'send') {
			event.preventDefault();
			send();
		} else if (act === 'cancel') {
			event.preventDefault();
			hide();
		} else if (event.key === 'Tab' && !docked) {
			// Tab stays in the panel, as in a dialog: the field and the phrase row (#2240). Esc is the way out.
			event.preventDefault();
			cycle(field, event.shiftKey);
		}
	});
	// The first keystroke starts the dots (#2240); each one keeps them for another 10 s.
	field.addEventListener('input', () => {
		lastKeyMs = frameMs;
	});
	/** The panel's stops for Tab while open: the field, then the phrases. */
	const cycle = (from: Element, back: boolean) => {
		const stops: HTMLElement[] = [field, ...phrases.querySelectorAll<HTMLElement>('button')];
		const at = stops.indexOf(from as HTMLElement);
		stops[(at + (back ? -1 : 1) + stops.length) % stops.length]?.focus({ preventScroll: true });
	};
	// The row's keys are its own too: none reach the game. Esc closes; Enter and Space press the button.
	// eslint-disable-next-line robotech/input-through-presses -- the chat panel's own keys, never the game's
	phrases.addEventListener('keydown', (event) => {
		// The lobby's page has its own keys for getting about (#4494).
		if (docked) return;
		event.stopPropagation();
		if (event.key === 'Escape') {
			event.preventDefault();
			hide();
		} else if (event.key === 'Tab') {
			event.preventDefault();
			cycle(event.target as Element, event.shiftKey);
		}
	});
	for (const type of ['keyup', 'keypress'] as const)
		phrases.addEventListener(type, (event) => event.stopPropagation());
	// A tap on a phrase keeps the field's focus (so the field does not close under the finger).
	phrases.addEventListener('mousedown', (event) => event.preventDefault());
	for (const type of ['keyup', 'keypress'] as const)
		field.addEventListener(type, (event) => event.stopPropagation());
	form.addEventListener('submit', (event) => {
		event.preventDefault();
		send();
	});
	// Focus gone elsewhere (a tap on the scene, the pause menu): the field closes, nothing sent.
	// Within the panel (the field and its phrase row, #2240) it stays open.
	if (docked) {
		field.addEventListener('focusin', () => attend(true));
		field.addEventListener('focusout', () => attend(false));
	}
	panel.addEventListener('focusout', (event) => {
		if (docked) return;
		const next = event.relatedTarget;
		if (open && !(next instanceof Node && panel.contains(next))) hide(false);
	});
	button.addEventListener('click', () => (open ? hide() : show()));

	return {
		get open() {
			return open;
		},
		show,
		frame(nowMs) {
			frameMs = nowMs;
			// The dots (#2240): only their edges go up, paced under the room's cap.
			client.typing(isTyping(open, lastKeyMs, nowMs), nowMs);
			const keys = !options.touch();
			if (keys !== phraseKeys) {
				phraseKeys = keys;
				drawPhrases(phrases, sendPhrase, keys, place);
			}
			if (!docked && (nowMs - liftedAt >= 1000 || nowMs < liftedAt)) {
				liftedAt = nowMs;
				lift();
			}
			const lines = client.chat;
			const newest = lines.at(-1)?.seq ?? -1;
			if (newest !== drawn) {
				drawn = newest;
				lastLineMs = nowMs;
				drawLog(log, lines);
			}
			log.classList.toggle('mp-chat-dim', !docked && logDim(nowMs, lastLineMs, open));
			log.hidden = lines.length === 0;
			if (client.slowed !== slowSeen) {
				slowSeen = client.slowed;
				slowUntil = nowMs + SLOW_MS;
			}
			slow.hidden = nowMs >= slowUntil;
			button.hidden = docked || !options.touch();
		},
		pollPads(pads) {
			const now = buttonsOf(pads);
			if (open && now.some((buttons, i) => padLeaves(padsBefore[i] ?? null, buttons))) hide();
			padsBefore = now;
		},
		dispose() {
			doc.removeEventListener('keydown', onKey, true);
			panel.remove();
			button.remove();
		}
	};
}
