/**
 * The lobby's page (#4494; multiplayer spec section 6.4): full screen over the
 * level as it loads. Who is in it, your name and colour, the chat the game has
 * (./chat, docked here, with the lobby's own phrases) and Start. It only shows
 * what the room said and asks it for things: the room decides (core/net/mp/lobby).
 *
 * All of it can be done with a keyboard, a gamepad or a finger alone. Keys and
 * pad move one marker over its rows: the arrows or the stick go about, Enter or
 * A presses. On the name a pad's A takes hold of it, and up and down then turn
 * its letters as in the high-score entry (ui/hud/nameEdit). Only Leave leaves:
 * Esc and B go to it. A finger or the mouse puts the marker out.
 */
import './mp.css';
import './lobby.css';
import { createPadMenu } from '../../core/input/menu';
import type { MpClient } from '../../core/net/mp/client';
import { SEAT_COLOURS } from '../../core/net/mp/colour';
import { NAME_MAX } from '../../core/net/mp/names';
import { loadSavedName, saveName } from '../../core/net/mp/worlds';
import { createPadEdits, padEdit, type NameEditAct } from '../hud/nameEdit';
import { mountChat, type ChatPanel } from './chat';
import { stepSpot, type Way } from '../marker';
import { lobbyLine, playerRows, startLabel } from './lobbyView';

/** What the lobby reads of the page's client, and asks of it. */
export type LobbyClient = Pick<
	MpClient,
	| 'you'
	| 'roster'
	| 'lobby'
	| 'idleWarning'
	| 'onLobby'
	| 'me'
	| 'loaded'
	| 'here'
	| 'start'
	| 'suspend'
	| 'say'
	| 'chat'
	| 'slowed'
	| 'phrase'
	| 'typing'
>;

export interface LobbyOptions {
	readonly client: LobbyClient;
	/** Where the world is: "City · wave 1". */
	readonly where: string;
	/** Of the game just lost, if they come from one. */
	readonly said?: string;
	readonly store: Pick<Storage, 'getItem' | 'setItem'> | null;
	/** False with `?mpchat=off`. */
	readonly chat: boolean;
	readonly touch: () => boolean;
	readonly pads: () => readonly (Gamepad | null)[];
	/** Leave was pressed. */
	readonly leave: () => void;
}

export interface LobbyPage {
	readonly open: boolean;
	/** The level is loaded: resolves once the game is on too, whichever comes last. */
	ready(): Promise<void>;
	/** One frame: what it shows, and the pads. Its own loop calls it. */
	frame(nowMs: number): void;
	close(): void;
}

/** A name goes up this long after the last letter typed. */
const NAME_PAUSE_MS = 400;
/** The room is told somebody is here at most this often. */
const HERE_MS = 5000;

const WAYS: Readonly<Record<string, Way>> = {
	ArrowUp: 'up',
	ArrowDown: 'down',
	ArrowLeft: 'left',
	ArrowRight: 'right'
};

export function openLobby(options: LobbyOptions): LobbyPage {
	const { client, store } = options;
	const doc = document;
	const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = '') => {
		const e = doc.createElement(tag);
		e.className = className;
		if (text) e.textContent = text;
		return e;
	};
	const button = (className: string, text = '') => {
		const b = make('button', className, text);
		b.type = 'button';
		return b;
	};

	const dialog = make('dialog', 'mp-lobby');
	dialog.setAttribute('aria-labelledby', 'mp-lobby-title');
	const title = make('h2', 'mp-lobby-title', 'Lobby');
	title.id = 'mp-lobby-title';
	const where = make('p', 'mp-lobby-where', options.where);
	const last = make('p', 'mp-lobby-last', options.said ? `Last game: ${options.said}` : '');
	last.hidden = !options.said;
	const loading = make('p', 'mp-lobby-loading');
	loading.setAttribute('role', 'status');
	const head = make('header', 'mp-lobby-head');
	head.append(title, where, last, loading);

	const players = make('ul', 'mp-lobby-players');
	players.setAttribute('aria-label', 'Players');

	const nameField = make('div', 'mp-join-field mp-lobby-name');
	const nameLabel = make('label', 'mp-join-label-row', 'Your name');
	nameLabel.htmlFor = 'mp-lobby-name';
	const name = make('input', 'mp-join-input');
	name.id = 'mp-lobby-name';
	name.type = 'text';
	name.maxLength = NAME_MAX;
	name.setAttribute('autocomplete', 'nickname');
	name.placeholder = 'Pilot';
	name.enterKeyHint = 'done';
	name.value = [...loadSavedName(store)].slice(0, NAME_MAX).join('');
	const nameHint = make('p', 'mp-lobby-hint');
	nameField.append(nameLabel, name, nameHint);

	const colours = make('div', 'mp-colours');
	colours.setAttribute('role', 'group');
	colours.setAttribute('aria-label', 'Your colour');
	const swatches = SEAT_COLOURS.map((colour) => {
		const b = button('mp-swatch');
		const top = make('span', 'mp-swatch-top');
		const dot = make('span', 'mp-swatch-dot');
		dot.style.background = colour.hex;
		dot.setAttribute('aria-hidden', 'true');
		top.append(dot, make('span', '', colour.name));
		const state = make('span', 'mp-swatch-state');
		b.append(top, state);
		b.addEventListener('click', () => {
			if (b.getAttribute('aria-disabled') !== 'true') client.me({ colour: colour.hex });
		});
		colours.append(b);
		return { hex: colour.hex as string, button: b, state };
	});
	const you = make('section', 'mp-lobby-you');
	you.append(nameField, colours);

	const talk = make('section', 'mp-lobby-talk');
	const line = make('p', 'mp-lobby-line');
	line.setAttribute('role', 'status');
	const start = button('mp-lobby-start');
	start.hidden = true;
	const leave = button('mp-lobby-leave', 'Leave');
	const foot = make('footer', 'mp-lobby-foot');
	foot.append(line, start, leave);
	dialog.append(head, players, you, talk, foot);
	doc.body.append(dialog);

	let isOpen = true;
	let now = 0;
	let loaded = false;
	let hereAt = -Infinity;
	/** A name typed and not sent yet, and when to. */
	let nameDue: number | null = null;
	let nameSaid = name.value.trim();
	/** A pad has hold of the name: up and down turn its letters. */
	let holding = false;
	let drawn = '';

	const sendName = () => {
		nameDue = null;
		const text = name.value.trim();
		if (text === nameSaid) return;
		nameSaid = text;
		saveName(store, text);
		client.me({ name: text });
	};
	const here = () => {
		if (now - hereAt < HERE_MS) return;
		hereAt = now;
		client.here();
	};
	const marker = (on: boolean) => {
		if (on) dialog.dataset['marker'] = 'on';
		else delete dialog.dataset['marker'];
	};
	const hold = (on: boolean) => {
		if (holding === on) return;
		holding = on;
		nameField.classList.toggle('mp-lobby-holding', on);
		nameHint.textContent = on ? 'Up and down turn the letter, X takes one out, A is done' : '';
		if (on) name.setSelectionRange(name.value.length, name.value.length);
		else sendName();
	};

	/** What the marker can be on, row by row; `typed` with the chat's field, which a pad has no use for. */
	const rows = (typed: boolean): HTMLElement[][] => [
		[name],
		swatches.map((s) => s.button).filter((b) => b.getAttribute('aria-disabled') !== 'true'),
		[...talk.querySelectorAll<HTMLElement>('button')],
		typed ? [...talk.querySelectorAll<HTMLElement>('input')] : [],
		start.hidden ? [leave] : [start, leave]
	];
	const spotOf = (all: readonly HTMLElement[][]) => {
		const at = doc.activeElement;
		const row = all.findIndex((r) => r.some((e) => e === at));
		return row < 0 ? null : { row, col: all[row]!.findIndex((e) => e === at) };
	};
	const move = (way: Way, typed: boolean) => {
		const all = rows(typed);
		const to = stepSpot(
			all.map((r) => r.length),
			spotOf(all),
			way
		);
		if (to) all[to.row]![to.col]!.focus();
	};
	/** Somewhere that does nothing by itself: a phrase, or a colour with the chat off. */
	const rest = () =>
		(rows(false)[2]![0] ?? rows(false)[1]![0] ?? leave).focus({ preventScroll: true });

	const chat: ChatPanel | null = options.chat
		? mountChat({
				root: talk,
				client,
				refocus: rest,
				onOpen: () => {},
				touch: options.touch,
				place: 'lobby',
				docked: true
			})
		: null;

	dialog.addEventListener('cancel', (event) => event.preventDefault());
	// Before the chat's field takes its keys: the arrows and Esc are the page's own wherever they are pressed.
	// eslint-disable-next-line robotech/input-through-presses -- the lobby's own keys, before any game
	dialog.addEventListener(
		'keydown',
		(event) => {
			marker(true);
			here();
			hold(false);
			const target = event.target as HTMLElement;
			const typing = target.tagName.toLowerCase() === 'input';
			const way = WAYS[event.key];
			if (way && !(typing && (way === 'left' || way === 'right'))) {
				event.preventDefault();
				move(way, true);
			} else if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				leave.focus();
			} else if (event.key === 'Enter' && target === name) {
				event.preventDefault();
				sendName();
			}
		},
		true
	);
	// None of its keys reach the game behind it.
	for (const type of ['keydown', 'keyup', 'keypress'] as const)
		dialog.addEventListener(type, (event) => event.stopPropagation());
	dialog.addEventListener('pointerdown', () => {
		marker(false);
		hold(false);
		here();
	});
	name.addEventListener('input', () => {
		nameDue = now + NAME_PAUSE_MS;
		here();
	});
	name.addEventListener('focusout', () => {
		hold(false);
		sendName();
	});
	start.addEventListener('click', () => client.start());
	leave.addEventListener('click', () => options.leave());
	// A hidden page's place is kept longer once its connection drops, as in a game (#2216).
	const turned = () => {
		if (doc.hidden) client.suspend();
		else client.here();
	};
	doc.addEventListener('visibilitychange', turned);

	const pad = createPadMenu();
	const padEdits = createPadEdits();
	const edit = (act: NameEditAct) => {
		const next = padEdit(
			{ text: name.value, caret: name.selectionStart ?? name.value.length },
			act
		);
		name.value = next.text;
		name.setSelectionRange(next.caret, next.caret + (next.caret < next.text.length ? 1 : 0));
		nameDue = now + NAME_PAUSE_MS;
	};
	const pollPads = () => {
		const pads = options.pads();
		chat?.pollPads(pads);
		const edits = padEdits.poll(pads);
		const presses = [...pad.poll(pads), ...edits];
		if (!presses.length) return;
		marker(true);
		here();
		for (const press of presses) {
			if (holding) {
				if (press === 'confirm' || press === 'back') hold(false);
				else if (press !== 'menu') edit(press);
			} else if (press === 'confirm') {
				if (doc.activeElement === name) hold(true);
				else if (spotOf(rows(false))) (doc.activeElement as HTMLElement).click();
				else rest();
			} else if (press === 'back') leave.focus();
			else if (press === 'up' || press === 'down' || press === 'left' || press === 'right')
				move(press, false);
		}
	};

	const draw = () => {
		const sight = { you: client.you, roster: client.roster, lobby: client.lobby, loaded };
		const warned = client.idleWarning !== null;
		const label = startLabel(sight);
		const said = JSON.stringify([sight, warned, label]);
		if (said === drawn) return;
		drawn = said;
		loading.textContent = loaded ? 'Level loaded' : 'Loading the level…';
		players.replaceChildren(
			...playerRows(sight).map((row) => {
				const li = make('li', 'mp-lobby-player');
				const dot = make('span', 'mp-roster-dot');
				dot.style.background = row.colour;
				dot.setAttribute('aria-hidden', 'true');
				li.append(
					dot,
					make('span', 'mp-lobby-player-name', row.name),
					make('span', 'mp-lobby-player-host', row.host ? 'Host' : ''),
					make('span', 'mp-lobby-player-state', row.state)
				);
				return li;
			})
		);
		for (const { hex, button: b, state } of swatches) {
			const owner = client.roster.find((r) => r.colour === hex);
			const mine = !!owner && owner.id === client.you;
			state.textContent = mine ? 'yours' : owner ? 'taken' : 'free';
			b.setAttribute('aria-disabled', String(!!owner && !mine));
			b.setAttribute('aria-pressed', String(mine));
		}
		line.textContent = warned ? 'Still there? Press anything to keep your place' : lobbyLine(sight);
		const had = doc.activeElement === start;
		start.hidden = label === null;
		if (label) start.textContent = label;
		// What the marker was on is gone: to the nearest thing that is not.
		if (had && !label) leave.focus();
	};

	/** The level is in and the game on: whoever waits on that goes on. */
	let go: (() => void) | null = null;
	const settle = () => {
		if (loaded && client.lobby === null) go?.();
	};
	const offLobby = client.onLobby(settle);

	let asked = 0;
	const frame = (nowMs: number) => {
		if (!isOpen) return;
		now = nowMs;
		pollPads();
		if (!isOpen) return;
		if (nameDue !== null && now >= nameDue) sendName();
		chat?.frame(now);
		draw();
	};
	const loop = (nowMs: number) => {
		if (!isOpen) return;
		frame(nowMs);
		asked = requestAnimationFrame(loop);
	};

	// What is held as it opens is no press.
	pad.poll(options.pads());
	padEdits.poll(options.pads());
	chat?.frame(0);
	draw();
	dialog.showModal();
	rest();
	asked = requestAnimationFrame(loop);

	return {
		get open() {
			return isOpen;
		},
		ready() {
			loaded = true;
			client.loaded();
			return new Promise((resolve) => {
				go = resolve;
				settle();
			});
		},
		frame,
		close() {
			if (!isOpen) return;
			isOpen = false;
			cancelAnimationFrame(asked);
			offLobby();
			doc.removeEventListener('visibilitychange', turned);
			chat?.dispose();
			dialog.close();
			dialog.remove();
		}
	};
}
