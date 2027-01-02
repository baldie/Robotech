/**
 * Multiplayer phase 2, slice 1 (#2213): the title's world row and join window,
 * on every title since #2258 (card #2254 A). Loaded dynamically once the title
 * is up, so the boot chunk does not grow; the row stays hidden until the relay
 * answers, so a slow or unreachable relay never shows on the first screen.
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
	pickWorldParam,
	refusalNotice,
	rowStateFrom,
	saveName,
	saveOwnSeat,
	worldsRowView,
	type WorldInfo,
	type WorldsRowState
} from '../../core/net/mp/worlds';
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
 * render loop can leave none, and the row would then never ask at all.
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
	const row = document.createElement('div');
	row.className = 'mp-row';
	row.hidden = true;

	const heading = document.createElement('p');
	heading.className = 'mp-row-heading';
	heading.setAttribute('role', 'status');
	heading.setAttribute('aria-live', 'polite');

	const list = document.createElement('div');
	list.className = 'mp-row-list';

	/** Why going straight into a lobby came to nothing (#4494). */
	const rowStatus = document.createElement('p');
	rowStatus.className = 'mp-join-status';
	rowStatus.setAttribute('role', 'status');

	row.append(heading, list, rowStatus);
	options.introRoot.append(row);

	// Join dialog (<dialog id="mp-join">)
	const dialog = document.createElement('dialog');
	dialog.id = 'mp-join';
	dialog.setAttribute('aria-labelledby', 'mp-join-title');

	const titleEl = document.createElement('h2');
	titleEl.id = 'mp-join-title';
	titleEl.className = 'mp-join-title';

	const nameField = document.createElement('div');
	nameField.className = 'mp-join-field';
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
	nameField.append(nameLabelRow, nameInput);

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
	let openerBtn: HTMLButtonElement | null = null;
	let pickedColour: string | null = null;
	let joining = false;
	let pendingLink: SocketLink<RoomUp, RoomDown> | null = null;
	let pendingClient: MpClient | null = null;
	let lastReadyState: Extract<WorldsRowState, { kind: 'ready' }> | null = null;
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

	const renderSwatches = (world: WorldInfo) => {
		coloursBox.replaceChildren();
		const taken = new Set(world.taken.map((c) => c.toLowerCase()));
		if (pickedColour && taken.has(pickedColour.toLowerCase())) pickedColour = null;
		const allTaken = SEAT_COLOURS.every((c) => taken.has(c.hex.toLowerCase()));
		if (allTaken) {
			const note = document.createElement('p');
			note.className = 'mp-join-status';
			note.textContent = 'A colour will be chosen for you';
			coloursBox.append(note);
			return;
		}
		for (const c of SEAT_COLOURS) {
			const isTaken = taken.has(c.hex.toLowerCase());
			const isYours = !isTaken && pickedColour?.toLowerCase() === c.hex.toLowerCase();
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'mp-swatch';
			btn.disabled = isTaken || joining;
			btn.setAttribute('aria-pressed', String(isYours));
			const top = document.createElement('span');
			top.className = 'mp-swatch-top';
			const dot = document.createElement('span');
			dot.className = 'mp-swatch-dot';
			dot.style.background = c.hex;
			dot.setAttribute('aria-hidden', 'true');
			const label = document.createElement('span');
			label.textContent = c.name;
			top.append(dot, label);
			const state = document.createElement('span');
			state.className = 'mp-swatch-state';
			state.textContent = isTaken ? 'taken' : isYours ? 'yours' : 'free';
			btn.append(top, state);
			btn.addEventListener('click', () => {
				if (isTaken || joining) return;
				pickedColour = isYours ? null : c.hex;
				if (activeWorld) renderSwatches(activeWorld);
			});
			coloursBox.append(btn);
		}
	};

	const setFailure = (
		message: string,
		opts: { retry?: boolean; singlePlayer?: boolean; reload?: boolean } = {}
	) => {
		statusEl.textContent = message;
		retryBtn.hidden = !opts.retry;
		spBtn.hidden = !opts.singlePlayer;
		reloadBtn.hidden = !opts.reload;
		joinBtn.disabled = false;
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
		openerBtn?.focus();
	};

	const openDialog = (world: WorldInfo, opener: HTMLButtonElement) => {
		activeWorld = world;
		openerBtn = opener;
		titleEl.textContent = `MULTIPLAYER · ${world.biome} · wave ${world.wave} · ${world.playing}/${world.seats}`;
		nameInput.value = loadSavedName(store).slice(0, 16);
		updateNameCount();
		statusEl.textContent = '';
		retryBtn.hidden = true;
		spBtn.hidden = true;
		reloadBtn.hidden = true;
		joinBtn.disabled = false;
		joining = false;
		renderSwatches(world);
		if (!dialog.open) dialog.showModal();
		joinBtn.focus();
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
		connect(to, loadSavedName(store).trim() || 'Pilot', null, rowStatus, (message) => {
			joining = false;
			rowStatus.textContent = message;
			options.onJoining?.(false);
		});
	};

	const attemptJoin = () => {
		if (!activeWorld || joining) return;
		joining = true;
		joinBtn.disabled = true;
		retryBtn.hidden = true;
		spBtn.hidden = true;
		reloadBtn.hidden = true;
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
				if (lastReadyState && world) {
					const lockedWorlds = lastReadyState.worlds.map((w) =>
						w.id === world.id ? { ...w, playing: w.seats, held: [] } : w
					);
					renderRow({ ...lastReadyState, worlds: lockedWorlds });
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

	/** The row's buttons as last drawn, by what each is for. */
	const buttons = new Map<string, HTMLButtonElement>();
	const choose = (world: WorldInfo, btn: HTMLButtonElement) =>
		world.lobby ? enterLobby({ world }) : openDialog(world, btn);

	const renderRow = (state: WorldsRowState) => {
		if (state.kind === 'ready') lastReadyState = state;
		const view = worldsRowView(state, loadOwnSeat(globalThis.sessionStorage));
		row.hidden = view.hidden;
		heading.textContent = view.heading;
		// Read again every few seconds: whoever is on a button by keyboard stays on it.
		const focused = [...buttons].find(([, btn]) => btn === document.activeElement)?.[0];
		buttons.clear();
		list.replaceChildren();
		const buttonsById = new Map<string, HTMLButtonElement>();
		for (const b of view.buttons) {
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'mp-world-btn';
			btn.textContent = b.label;
			btn.disabled = b.full;
			btn.addEventListener('click', () => choose(b.world, btn));
			list.append(btn);
			buttonsById.set(b.world.id, btn);
			buttons.set(b.world.id, btn);
		}
		for (const { label, create } of view.offers ?? []) {
			const btn = document.createElement('button');
			btn.type = 'button';
			btn.className = 'mp-world-btn';
			btn.textContent = label;
			btn.disabled = create === null;
			if (create) btn.addEventListener('click', () => enterLobby({ create }));
			list.append(btn);
			buttons.set(`new ${label}`, btn);
		}
		if (focused !== undefined) (buttons.get(focused) ?? [...buttons.values()][0])?.focus();
		// Auto-open `?world=<id>` once the list answers (#2214).
		if (pendingInitialWorld && state.kind === 'ready' && !dialog.open) {
			const targetId = pendingInitialWorld;
			pendingInitialWorld = null;
			const match = view.buttons.find((b) => b.world.id === targetId && !b.full);
			const btn = buttonsById.get(targetId);
			if (match && btn) choose(match.world, btn);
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

	renderRow({ kind: 'waking' });

	const refreshPing = () => {
		if (pingInFlight || destroyed) return;
		pingInFlight = true;
		void measureSocketPing(options.serverUrl).then((ms) => {
			pingInFlight = false;
			if (destroyed || ms === null) return;
			cachedPingMs = ms;
			if (lastReadyState) renderRow({ ...lastReadyState, pingMs: ms });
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
		const state = rowStateFrom(res, cachedPingMs);
		if (state.kind === 'ready' && cachedPingMs === null) refreshPing();
		renderRow(state);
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
		row.remove();
		dialog.remove();
	}

	return { destroy };
}

/**
 * Leaves the active multiplayer world and returns to the title screen (#2213).
 * The token stays in this tab: with the seat given up it gets nothing back but
 * who was missing in action, in the wave they were lost in (#3032).
 */
export function leaveWorld(client: MpClient | null, returnToTitle: () => void): void {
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
