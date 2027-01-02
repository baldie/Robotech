/**
 * The title's multiplayer servers (#2213, #4495): the list under Multiplayer, the
 * City or Earth choice for a new one, and the join window. index.html has the label,
 * the spinner and "Start a new server" in the first paint; this fills them in once
 * the title is up. Loaded dynamically, so the boot chunk does not grow.
 *
 * A new server, and a world still in its lobby (#4494), are gone into at once: the
 * name and colour are set there (./lobby). The window is for a game that is on.
 */
import './mp.css';
import {
	createMpClient,
	loadSessionToken,
	saveSessionToken,
	type MpClient
} from '../../core/net/mp/client';
import { SEAT_COLOURS } from '../../core/net/mp/colour';
import type { RoomDown, RoomUp, WorldBiome } from '../../core/net/mp/messages';
import { socketLink, type SocketLike, type SocketLink } from '../../core/net/mp/socketLink';
import { isRoomDown } from '../../core/net/mp/wire';
import {
	colourNotice,
	fetchWorlds,
	loadOwnSeat,
	loadSavedName,
	medianPing,
	nextRow,
	pickWorldParam,
	refusalNotice,
	saveName,
	saveOwnSeat,
	worldsRowView,
	type WorldInfo,
	type WorldsRow
} from '../../core/net/mp/worlds';
import { createNameHold } from '../hud/nameHold';
import type { Marker } from '../marker';
import { LOST_WORLD } from './enterWorld';

export interface JoinedWorld {
	readonly client: MpClient;
	readonly link: SocketLink<RoomUp, RoomDown>;
	readonly seed: number | null;
	/** As the title listed it; null for a new one (#4494). */
	readonly world: WorldInfo | null;
	readonly notice: string | null;
}

export interface TitleJoinOptions {
	readonly serverUrl: string;
	readonly introRoot: HTMLElement;
	/** What is selected, on the title and in its windows (#4495). */
	readonly marker: Marker;
	readonly onJoin: (joined: JoinedWorld) => void;
	/** A join is on its way (true, on the click itself), or came to nothing (false): #2876. */
	readonly onJoining?: (on: boolean) => void;
	readonly onPlaySinglePlayer: () => void;
	readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
	/** Optional `?world=<id>` override (defaults to `location.search`, #2214). */
	readonly initialWorld?: string | null;
	/** Lists the shared worlds (#2434) in place of the relay's (`?mpworld=off`). */
	readonly shared?: boolean;
	/** Of those, the ones the waves come in (#3030), not the quiet ones (`?mpcoop=off`). */
	readonly waves?: boolean;
}

export interface TitleJoinHandle {
	destroy(): void;
}

const REFRESH_MS = 3000;
/**
 * The longest the first `GET /worlds` waits for an idle moment (#2258): a busy title
 * render loop can leave none, and the list would then never be asked for at all.
 */
const FIRST_POLL_MAX_MS = 1500;
const WAKING_NOTICE_MS = 2000;
const PING_SAMPLES = 3;
const PING_TIMEOUT_MS = 2000;

/** Measures median RTT over three ping/pong round trips on a lightweight socket (§5, #2214). */
function measureSocketPing(serverUrl: string): Promise<number | null> {
	return new Promise((resolve) => {
		let done = false;
		const samples: number[] = [];
		let sentAt = 0;
		let ws: WebSocket;
		const finish = (ms: number | null) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			try {
				ws?.close();
			} catch {
				// Ignore close errors.
			}
			resolve(ms);
		};
		const timer = setTimeout(() => finish(medianPing(samples)), PING_TIMEOUT_MS);
		try {
			ws = new WebSocket(serverUrl);
		} catch {
			finish(null);
			return;
		}
		const sendNext = () => {
			if (done || ws.readyState !== WebSocket.OPEN) return;
			sentAt = performance.now();
			ws.send(JSON.stringify({ kind: 'ping', t: sentAt }));
		};
		ws.addEventListener('open', sendNext);
		ws.addEventListener('message', (ev) => {
			if (done) return;
			let msg: unknown;
			try {
				msg = JSON.parse(String(ev.data));
			} catch {
				return;
			}
			if (isRoomDown(msg) && msg.kind === 'pong') {
				samples.push(Math.max(0, performance.now() - sentAt));
				if (samples.length >= PING_SAMPLES) finish(medianPing(samples));
				else sendNext();
			}
		});
		ws.addEventListener('error', () => finish(medianPing(samples)));
		ws.addEventListener('close', () => finish(medianPing(samples)));
	});
}

export function mountTitleJoin(options: TitleJoinOptions): TitleJoinHandle {
	const store = options.storage !== undefined ? options.storage : globalThis.localStorage;
	const { marker } = options;
	const part = <E extends HTMLElement>(selector: string) =>
		options.introRoot.querySelector<E>(selector)!;
	const row = part('.mp-row');
	const label = part('.mp-row-label');
	const spinner = part('.mp-spinner');
	const list = part('.mp-row-list');
	const startBtn = part<HTMLButtonElement>('#mp-new');
	/** Why going straight into a lobby came to nothing (#4494). */
	const rowStatus = part('.mp-row-status');

	// Join dialog (<dialog id="mp-join">)
	const dialog = document.createElement('dialog');
	dialog.id = 'mp-join';
	dialog.setAttribute('aria-labelledby', 'mp-join-title');

	const titleEl = document.createElement('h2');
	titleEl.id = 'mp-join-title';
	titleEl.className = 'mp-join-title';

	const nameField = document.createElement('div');
	nameField.className = 'mp-join-field name-field';
	const nameLabelRow = document.createElement('div');
	nameLabelRow.className = 'mp-join-label-row';
	const nameLabel = document.createElement('label');
	nameLabel.htmlFor = 'mp-join-name';
	nameLabel.textContent = 'Name';
	const nameCount = document.createElement('span');
	nameLabelRow.append(nameLabel, nameCount);
	const nameInput = document.createElement('input');
	nameInput.id = 'mp-join-name';
	nameInput.className = 'mp-join-input';
	nameInput.type = 'text';
	nameInput.maxLength = 16;
	nameInput.setAttribute('autocomplete', 'nickname');
	nameInput.placeholder = 'Pilot';
	const nameHint = document.createElement('p');
	nameHint.className = 'mp-join-hint';
	nameField.append(nameLabelRow, nameInput, nameHint);

	const colourField = document.createElement('div');
	colourField.className = 'mp-join-field';
	const colourLabel = document.createElement('span');
	colourLabel.className = 'mp-join-label-row';
	colourLabel.textContent = 'Colour';
	const coloursBox = document.createElement('div');
	coloursBox.className = 'mp-colours';
	coloursBox.setAttribute('role', 'group');
	coloursBox.setAttribute('aria-label', 'Colour');
	colourField.append(colourLabel, coloursBox);

	const statusEl = document.createElement('p');
	statusEl.className = 'mp-join-status';
	statusEl.setAttribute('role', 'status');
	statusEl.setAttribute('aria-live', 'polite');

	const actions = document.createElement('div');
	actions.className = 'mp-join-actions';
	const backBtn = document.createElement('button');
	backBtn.type = 'button';
	backBtn.textContent = 'Back';
	const retryBtn = document.createElement('button');
	retryBtn.type = 'button';
	retryBtn.textContent = 'Retry';
	retryBtn.hidden = true;
	const spBtn = document.createElement('button');
	spBtn.type = 'button';
	spBtn.textContent = 'Play single player';
	spBtn.hidden = true;
	const reloadBtn = document.createElement('button');
	reloadBtn.type = 'button';
	reloadBtn.textContent = 'Reload';
	reloadBtn.hidden = true;
	const joinBtn = document.createElement('button');
	joinBtn.type = 'button';
	joinBtn.className = 'primary';
	joinBtn.textContent = 'Join';
	actions.append(backBtn, retryBtn, spBtn, reloadBtn, joinBtn);

	dialog.append(titleEl, nameField, colourField, statusEl, actions);
	document.body.append(dialog);

	let destroyed = false;
	let timer: ReturnType<typeof setTimeout> | null = null;
	let activeWorld: WorldInfo | null = null;
	/** Takes the window, or the wait for a server, off the marker's screens. */
	let closeLayer: () => void = () => {};
	let pickedColour: string | null = null;
	let joining = false;
	let pendingLink: SocketLink<RoomUp, RoomDown> | null = null;
	let pendingClient: MpClient | null = null;
	let listed: WorldsRow = { state: { kind: 'waking' }, missed: 0 };
	let cachedPingMs: number | null = null;
	let pingInFlight = false;
	let pendingInitialWorld: string | null =
		options.initialWorld !== undefined
			? options.initialWorld
			: pickWorldParam(globalThis.location?.search ?? '');

	const updateNameCount = () => {
		nameCount.textContent = `${nameInput.value.length}/16`;
	};
	nameInput.addEventListener('input', updateNameCount);

	const allTakenNote = document.createElement('p');
	allTakenNote.className = 'mp-join-status';
	allTakenNote.textContent = 'A colour will be chosen for you';
	allTakenNote.hidden = true;
	const swatches = SEAT_COLOURS.map((c) => {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.className = 'mp-swatch';
		const top = document.createElement('span');
		top.className = 'mp-swatch-top';
		const dot = document.createElement('span');
		dot.className = 'mp-swatch-dot';
		dot.style.background = c.hex;
		dot.setAttribute('aria-hidden', 'true');
		const name = document.createElement('span');
		name.textContent = c.name;
		top.append(dot, name);
		const state = document.createElement('span');
		state.className = 'mp-swatch-state';
		btn.append(top, state);
		btn.addEventListener('click', () => {
			pickedColour = pickedColour === c.hex ? null : c.hex;
			if (activeWorld) renderSwatches(activeWorld);
		});
		return { hex: c.hex as string, btn, state };
	});
	coloursBox.append(allTakenNote, ...swatches.map((s) => s.btn));

	const renderSwatches = (world: WorldInfo) =>
		marker.keep(() => {
			const taken = new Set(world.taken.map((c) => c.toLowerCase()));
			if (pickedColour && taken.has(pickedColour.toLowerCase())) pickedColour = null;
			const allTaken = swatches.every(({ hex }) => taken.has(hex.toLowerCase()));
			allTakenNote.hidden = !allTaken;
			for (const { hex, btn, state } of swatches) {
				const isTaken = taken.has(hex.toLowerCase());
				const isYours = pickedColour === hex;
				btn.hidden = allTaken;
				btn.disabled = isTaken || joining;
				btn.setAttribute('aria-pressed', String(isYours));
				state.textContent = isTaken ? 'taken' : isYours ? 'yours' : 'free';
			}
		});

	const nameHold = createNameHold({
		input: nameInput,
		field: nameField,
		hint: nameHint,
		edited: updateNameCount
	});
	const pressable = (buttons: readonly HTMLButtonElement[]) =>
		buttons.filter((b) => !b.disabled && !b.hidden);
	const joinLayer = {
		scope: dialog,
		rows: () => [
			[nameInput],
			pressable(swatches.map((s) => s.btn)),
			pressable([backBtn, retryBtn, spBtn, reloadBtn, joinBtn])
		],
		back: () => closeDialog(),
		enter: () => attemptJoin(),
		name: nameHold
	};

	/** What the join window offers below its fields, each thing only when it is of use. */
	const offer = (ways: {
		join?: boolean;
		retry?: boolean | undefined;
		singlePlayer?: boolean | undefined;
		reload?: boolean | undefined;
	}) =>
		marker.keep(() => {
			joinBtn.disabled = !ways.join;
			retryBtn.hidden = !ways.retry;
			spBtn.hidden = !ways.singlePlayer;
			reloadBtn.hidden = !ways.reload;
		});

	const setFailure = (
		message: string,
		opts: { retry?: boolean; singlePlayer?: boolean; reload?: boolean } = {}
	) => {
		statusEl.textContent = message;
		offer({ join: true, ...opts });
		joining = false;
		options.onJoining?.(false);
		if (activeWorld) renderSwatches(activeWorld);
	};

	const cancelPending = () => {
		pendingClient?.close();
		pendingLink?.close();
		pendingClient = null;
		pendingLink = null;
	};

	const closeDialog = () => {
		cancelPending();
		joining = false;
		options.onJoining?.(false);
		if (dialog.open) dialog.close();
		// Back on the server it was opened from, or the nearest one left.
		closeLayer();
	};

	const openDialog = (world: WorldInfo) => {
		activeWorld = world;
		titleEl.textContent = `MULTIPLAYER · ${world.biome} · wave ${world.wave} · ${world.playing}/${world.seats}`;
		nameInput.value = loadSavedName(store).slice(0, 16);
		updateNameCount();
		statusEl.textContent = '';
		offer({ join: true });
		joining = false;
		renderSwatches(world);
		if (!dialog.open) dialog.showModal();
		closeLayer = marker.open(joinLayer, joinBtn);
	};

	/** Says what becomes of a join: in its window, or on the row for one without. */
	type Failed = (
		message: string,
		ways: { retry?: boolean; singlePlayer?: boolean; reload?: boolean }
	) => void;

	/** Straight into a lobby (#4494), under the name of last time: a world listed in one, or a new one. */
	const enterLobby = (to: { world: WorldInfo } | { create: WorldBiome }) => {
		if (joining) return;
		joining = true;
		rowStatus.textContent = '';
		options.onJoining?.(true);
		const failed: Failed = (message) => {
			joining = false;
			rowStatus.textContent = message;
			closeLayer();
			options.onJoining?.(false);
		};
		// Nothing else can be pressed behind the cover while the server is asked; B and Esc take it back.
		closeLayer = marker.open({
			scope: row,
			rows: () => [],
			back: () => {
				cancelPending();
				failed('', {});
			}
		});
		connect(to, loadSavedName(store).trim() || 'Pilot', null, rowStatus, failed);
	};

	/** Where the new server is to be (#4495): the one thing it asks. */
	const askWhere = () => {
		if (joining || destroyed) return;
		const choice = document.createElement('dialog');
		choice.id = 'mp-choose';
		choice.setAttribute('aria-labelledby', 'mp-choose-title');
		const heading = document.createElement('h2');
		heading.id = 'mp-choose-title';
		heading.className = 'mp-join-title';
		heading.textContent = 'Start a new server';
		const close = () => {
			choice.close();
			closeLayer();
			choice.remove();
		};
		const button = (text: string, go: () => void) => {
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'mp-world-btn';
			btn.textContent = text;
			btn.addEventListener('click', () => {
				close();
				go();
			});
			return btn;
		};
		const places = worldsRowView(listed.state).biomes.map(({ label, create }) => {
			const btn = button(label, () => create && enterLobby({ create }));
			btn.disabled = create === null;
			return btn;
		});
		const all = [...places, button('Back', () => {})];
		choice.append(heading, ...all);
		choice.addEventListener('cancel', (e) => {
			e.preventDefault();
			close();
		});
		document.body.append(choice);
		choice.showModal();
		closeLayer = marker.open({
			scope: choice,
			rows: () => pressable(all).map((b) => [b]),
			back: close
		});
	};
	startBtn.addEventListener('click', askWhere);

	const attemptJoin = () => {
		if (!activeWorld || joining) return;
		joining = true;
		offer({});
		statusEl.textContent = 'Joining…';
		const rawName = nameInput.value.trim();
		saveName(store, rawName);
		const name = rawName || 'Pilot';
		const world = activeWorld;
		const wanted = pickedColour;
		renderSwatches(world);

		// Behind this window until the server answers, then over everything (#2876).
		options.onJoining?.(true);
		connect({ world }, name, wanted, statusEl, setFailure);
	};

	/** A seat asked for, and what came of it. */
	const connect = (
		to: { readonly world: WorldInfo } | { readonly create: WorldBiome },
		name: string,
		wanted: string | null,
		status: HTMLElement,
		failed: Failed
	) => {
		const world = 'world' in to ? to.world : null;
		cancelPending();
		let ws: WebSocket;
		try {
			ws = new WebSocket(options.serverUrl);
		} catch {
			// An address the browser will not open.
			failed("Can't reach the server.", { retry: true, singlePlayer: true });
			return;
		}
		let settled = false;
		const wakeTimer = setTimeout(() => {
			if (!settled) status.textContent = 'The server is waking up… (about a minute)';
		}, WAKING_NOTICE_MS);

		const link = socketLink<RoomUp, RoomDown>(ws as SocketLike, isRoomDown);
		pendingLink = link;

		const finishFail = (
			message: string,
			opts: { retry?: boolean; singlePlayer?: boolean; reload?: boolean }
		) => {
			if (settled) return;
			settled = true;
			clearTimeout(wakeTimer);
			cancelPending();
			failed(message, opts);
		};

		const savedToken = loadSessionToken(globalThis.sessionStorage);
		const client = createMpClient(link, {
			name,
			...('create' in to ? { create: to.create } : { world: to.world.id }),
			...(wanted ? { colour: wanted } : {}),
			...(savedToken ? { token: savedToken } : {}),
			welcomed(seed) {
				// Every welcome, not just the first: a page seated again after idling out has a new token (#3217).
				if (client.token) saveSessionToken(globalThis.sessionStorage, client.token);
				// And which seat it is for: a full world keeping it is open to this tab (#4429).
				if (client.you !== null && client.world !== null)
					saveOwnSeat(globalThis.sessionStorage, { world: client.world, seat: client.you });
				if (settled) return;
				// Another world than the link's (#4563): a dropped connection must not lead to that one.
				if (pickWorldParam(globalThis.location?.search ?? '') !== client.world) forgetInvite();
				settled = true;
				clearTimeout(wakeTimer);
				const me = client.roster.find((r) => r.id === client.you);
				const notice = me ? colourNotice(wanted, me.colour) : null;
				if (notice) status.textContent = notice;
				pendingClient = null;
				pendingLink = null;
				if (dialog.open) dialog.close();
				destroy();
				options.onJoin({ client, link, seed, world, notice });
			}
		});
		pendingClient = client;

		const checkRefused = setInterval(() => {
			if (settled) {
				clearInterval(checkRefused);
				return;
			}
			if (client.refused === 'full') {
				// Lock the world's row immediately on the title (#2214).
				const { state } = listed;
				if (state.kind === 'ready' && world) {
					const worlds = state.worlds.map((w) =>
						w.id === world.id ? { ...w, playing: w.seats, held: [] } : w
					);
					renderRow({ ...listed, state: { ...state, worlds } });
				}
			}
			if (client.refused) {
				clearInterval(checkRefused);
				const { message, ...ways } = refusalNotice(client.refused);
				finishFail(message, ways);
			}
		}, 100);

		link.onClose(() => {
			clearInterval(checkRefused);
			if (!settled) {
				finishFail("Can't reach the server.", { retry: true, singlePlayer: true });
			}
		});
	};

	backBtn.addEventListener('click', closeDialog);
	dialog.addEventListener('cancel', (e) => {
		e.preventDefault();
		closeDialog();
	});
	joinBtn.addEventListener('click', attemptJoin);
	retryBtn.addEventListener('click', attemptJoin);
	spBtn.addEventListener('click', () => {
		closeDialog();
		destroy();
		options.onPlaySinglePlayer();
	});
	reloadBtn.addEventListener('click', () => location.reload());

	/** The list's buttons by world, each kept while its world is: a finger or the marker on one stays on it. */
	const buttons = new Map<string, { btn: HTMLButtonElement; world: WorldInfo }>();
	const choose = (world: WorldInfo) => (world.lobby ? enterLobby({ world }) : openDialog(world));

	const renderRow = (next: WorldsRow) => {
		listed = next;
		const { state } = next;
		const view = worldsRowView(state, loadOwnSeat(globalThis.sessionStorage));
		if (label.textContent !== view.label) label.textContent = view.label;
		spinner.hidden = !view.looking;
		marker.keep(() => {
			startBtn.disabled = !view.canStart;
			for (const id of [...buttons.keys()])
				if (!view.buttons.some((b) => b.world.id === id)) buttons.delete(id);
			const order = view.buttons.map(({ world, label: text, full }) => {
				let entry = buttons.get(world.id);
				if (!entry) {
					const made = { btn: document.createElement('button'), world };
					made.btn.type = 'button';
					made.btn.className = 'mp-world-btn';
					made.btn.addEventListener('click', () => choose(made.world));
					buttons.set(world.id, (entry = made));
				}
				entry.world = world;
				if (entry.btn.textContent !== text) entry.btn.textContent = text;
				entry.btn.disabled = full;
				return entry.btn;
			});
			if (order.length !== list.children.length || order.some((b, i) => b !== list.children[i]))
				list.replaceChildren(...order);
		});
		// Auto-open `?world=<id>` once the list answers (#2214).
		if (pendingInitialWorld && state.kind === 'ready' && !dialog.open) {
			const targetId = pendingInitialWorld;
			pendingInitialWorld = null;
			const match = view.buttons.find((b) => b.world.id === targetId && !b.full);
			if (match) choose(match.world);
		}
		// Refresh open join window swatches if its world is still in the list
		if (dialog.open && activeWorld && state.kind === 'ready') {
			const updated = state.worlds.find((w) => w.id === activeWorld!.id);
			if (updated) {
				activeWorld = updated;
				titleEl.textContent = `MULTIPLAYER · ${updated.biome} · wave ${updated.wave} · ${updated.playing}/${updated.seats}`;
				if (!joining) renderSwatches(updated);
			}
		}
	};

	renderRow(listed);

	const refreshPing = () => {
		if (pingInFlight || destroyed) return;
		pingInFlight = true;
		void measureSocketPing(options.serverUrl).then((ms) => {
			pingInFlight = false;
			if (destroyed || ms === null) return;
			cachedPingMs = ms;
			const { state } = listed;
			if (state.kind === 'ready') renderRow({ ...listed, state: { ...state, pingMs: ms } });
		});
	};

	const poll = async () => {
		if (destroyed || options.introRoot.classList.contains('gone')) return;
		const res = await fetchWorlds(options.serverUrl, {
			now: () => performance.now(),
			shared: !!options.shared,
			waves: !!options.waves
		});
		if (destroyed || options.introRoot.classList.contains('gone')) return;
		if (res.ok && res.data.worlds.length && cachedPingMs === null) refreshPing();
		renderRow(nextRow(listed, res, cachedPingMs));
		timer = setTimeout(() => void poll(), REFRESH_MS);
	};

	// Fetch once the page is loaded and idle, never in front of a launch.
	if (typeof requestIdleCallback === 'function') {
		requestIdleCallback(() => void poll(), { timeout: FIRST_POLL_MAX_MS });
	} else {
		timer = setTimeout(() => void poll(), 0);
	}

	function destroy() {
		if (destroyed) return;
		destroyed = true;
		if (timer) clearTimeout(timer);
		cancelPending();
		closeLayer();
		startBtn.removeEventListener('click', askWhere);
		// As the page first had it, for the next time the title is up.
		list.replaceChildren();
		startBtn.disabled = true;
		spinner.hidden = false;
		dialog.remove();
	}

	return { destroy };
}

/**
 * Takes an invite link's `?world=` out of the address bar (#4563), which the
 * next title would open by itself. Every other word of the link stays.
 */
function forgetInvite(): void {
	const { location: at, history: past } = globalThis;
	if (!at || !pickWorldParam(at.search)) return;
	const url = new URL(at.href);
	url.searchParams.delete('world');
	past.replaceState(past.state, '', url);
}

/**
 * Leaves the active multiplayer world, or its lobby (#4494), and returns to the
 * title screen (#2213), and not by a link that leads straight back in (#4563).
 * The token stays in this tab: with the seat given up it gets nothing back but
 * who was missing in action, in the wave they were lost in (#3032).
 */
export function leaveWorld(client: MpClient | null, returnToTitle: () => void): void {
	forgetInvite();
	client?.close();
	returnToTitle();
}

/** Said on the title when a joined world's city could not load (#2512). */
const CITY_FAILED = "The city couldn't load. Reload to try again.";

export { enterBehind } from './enterWorld';
export { leaveNote, leaveWayBack, takeNote, takeWayBack } from './turnedAway';

/**
 * A join whose city could not load (#2512): the seat is given up and the socket
 * closed, then the title comes back saying why, and the worlds are offered again.
 * So does one whose server went first (#2876, ./enterWorld).
 */
export function abandonJoin(
	joined: { readonly client: { close(): void }; readonly link: { close(): void } },
	showTitle: (message: string) => void,
	offerWorlds: () => void,
	error?: unknown
): void {
	joined.client.close();
	joined.link.close();
	showTitle(error instanceof Error && error.message === LOST_WORLD ? LOST_WORLD : CITY_FAILED);
	offerWorlds();
}
