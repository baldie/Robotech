/**
 * The chat field, the log and the phone's chat button (multiplayer phase 3,
 * slice 1, #2239; spec section 7.3). Mounted only once a world is joined with
 * `mpchat` on, so single player never sees it and Enter there is as it was.
 *
 * Enter (or the button) opens a one-line field at the bottom; while it is
 * open the page's hands are hushed (core/net/hush) and the keys are the
 * field's. Enter sends and closes, Escape closes, and on a pad any new press
 * closes it, so a pad can never be stuck in it. The log holds the last eight
 * lines over the field, dimmed when quiet. Everything is set as text.
 */
import type { MpClient } from '../../core/net/mp/client';
import { CHAT_MAX } from '../../core/net/mp/chat';
import { chatKey, drawLog, logDim, padLeaves } from './chatField';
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
	readonly client: Pick<MpClient, 'say' | 'chat' | 'slowed'>;
	/** Hands the keys back to the game once the field closes (the canvas's focus). */
	readonly refocus: () => void;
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
	const { root, client } = options;
	const doc = root.ownerDocument;

	const panel = doc.createElement('section');
	panel.className = 'mp-chat';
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
	form.hidden = true;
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
	field.placeholder = 'Enter to send, Esc to close';
	form.append(label, field);
	panel.append(log, slow, form);
	const button = doc.createElement('button');
	button.type = 'button';
	button.className = 'mp-chat-open';
	button.textContent = 'Chat';
	button.setAttribute('aria-label', 'Open chat');
	button.hidden = true;
	root.append(panel, button);

	let open = false;
	let drawn = -1;
	let lastLineMs: number | null = null;
	let slowSeen = client.slowed;
	let slowUntil = 0;
	/** The pads' buttons as last polled: a button held as the field opens is no way out. */
	let padsBefore: (readonly boolean[])[] = [];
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
		form.hidden = false;
		panel.classList.add('mp-chat-typing');
		field.value = '';
		field.focus({ preventScroll: true });
	};
	const hide = () => {
		if (!open) return;
		open = false;
		form.hidden = true;
		panel.classList.remove('mp-chat-typing');
		field.blur();
		options.refocus();
	};
	const send = () => {
		const text = field.value;
		if (text.trim() !== '') client.say(text);
		hide();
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
	doc.addEventListener('keydown', onKey, true);
	// eslint-disable-next-line robotech/input-through-presses -- the chat field's own keys, never the game's
	field.addEventListener('keydown', (event) => {
		// The keys are the field's while it is open: none reach the game.
		event.stopPropagation();
		const act = chatKey({ open, inWorld: true }, event.key);
		if (act === 'send') {
			event.preventDefault();
			send();
		} else if (act === 'cancel') {
			event.preventDefault();
			hide();
		} else if (event.key === 'Tab') {
			// Every key is the field's while open, Tab too: Esc is the way out, as from a dialog.
			event.preventDefault();
		}
	});
	for (const type of ['keyup', 'keypress'] as const)
		field.addEventListener(type, (event) => event.stopPropagation());
	form.addEventListener('submit', (event) => {
		event.preventDefault();
		send();
	});
	// Focus gone elsewhere (a tap on the scene, the pause menu): the field closes, nothing sent.
	field.addEventListener('blur', () => {
		if (open) hide();
	});
	button.addEventListener('click', () => (open ? hide() : show()));

	return {
		get open() {
			return open;
		},
		show,
		frame(nowMs) {
			if (nowMs - liftedAt >= 1000 || nowMs < liftedAt) {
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
			log.classList.toggle('mp-chat-dim', logDim(nowMs, lastLineMs, open));
			log.hidden = lines.length === 0;
			if (client.slowed !== slowSeen) {
				slowSeen = client.slowed;
				slowUntil = nowMs + SLOW_MS;
			}
			slow.hidden = nowMs >= slowUntil;
			button.hidden = !options.touch();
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
