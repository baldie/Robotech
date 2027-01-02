/**
 * The title screen's Top scores button and side panel (#4496): opens beside the
 * title on desktop (and slides over on an upright phone) without changing screens,
 * sharing the in-game High scores rows (ui/settings/hiscores) and the title's
 * selection marker (ui/marker). Cycles every 6 s through non-empty boards starting
 * on City Section 2 until the player picks a tab; pauses while the mouse or the
 * selection marker is on the panel or when reduced motion is requested.
 */
import type { BoardList, BoardView } from '../core/score/board';
import type { IntroOverlay, IntroPanel } from './intro';
import type { Way } from './marker';
import {
	BOARD_TABS,
	BOARDS,
	EMPTY_BOARD,
	SCORE_STATUS,
	fetchBoard,
	formatDeviceBest,
	mineIds,
	pageStore,
	renderBoardRows,
	type Fetch,
	type MineStore
} from './settings/hiscores';

/** How long each board stays up before cycling to the next non-empty one (#4496). */
export const TITLE_SCORES_CYCLE_MS = 6_000;
/** Shown when the relay cannot be reached (#4496). */
export const TITLE_SCORES_DOWN = "Scores can't be reached right now";
/** Media query matching upright phones / narrow layouts where the panel slides over the title. */
export const TITLE_SCORES_OVERLAY_QUERY =
	'(max-width: 959px) and (min-height: 501px), (max-width: 559px)';

type BoardState =
	| { readonly kind: 'loading' }
	| { readonly kind: 'ready'; readonly view: BoardView }
	| { readonly kind: 'down' }
	| { readonly kind: 'off' };

export interface TitleScoresOptions {
	readonly introRoot: HTMLElement;
	readonly overlay: Pick<IntroOverlay, 'marker' | 'attachPanel'>;
	readonly urls: Readonly<Record<BoardList, string | null>>;
	readonly fetch: Fetch;
	readonly cycleMs?: number;
	readonly timeoutMs?: number;
	readonly reducedMotion?: () => boolean;
	readonly coversTitle?: () => boolean;
	readonly store?: MineStore | null;
}

export interface TitleScoresHandle {
	readonly isOpen: boolean;
	open(): void;
	close(restoreFocus?: boolean): void;
	destroy(): void;
}

const defaultReducedMotion = (): boolean =>
	globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const defaultCoversTitle = (): boolean =>
	globalThis.matchMedia?.(TITLE_SCORES_OVERLAY_QUERY).matches ?? false;

export function mountTitleScores(options: TitleScoresOptions): TitleScoresHandle {
	const { introRoot, overlay, urls, fetch } = options;
	const doc = introRoot.ownerDocument;
	const toggleBtn = introRoot.querySelector<HTMLButtonElement>('#title-scores-btn')!;
	const cycleMs = options.cycleMs ?? TITLE_SCORES_CYCLE_MS;
	const reducedMotion = options.reducedMotion ?? defaultReducedMotion;
	const coversTitle = options.coversTitle ?? defaultCoversTitle;
	const store = () => (options.store !== undefined ? options.store : pageStore());

	const panel = doc.createElement('div');
	panel.id = 'title-scores';
	panel.setAttribute('role', 'region');
	panel.setAttribute('aria-labelledby', 'title-scores-heading');
	panel.hidden = true;

	const head = doc.createElement('div');
	head.className = 'title-scores-head';
	const heading = doc.createElement('h2');
	heading.id = 'title-scores-heading';
	heading.textContent = 'Top scores';
	const closeBtn = doc.createElement('button');
	closeBtn.id = 'title-scores-close';
	closeBtn.type = 'button';
	closeBtn.setAttribute('aria-label', 'Close top scores');
	closeBtn.textContent = 'Close';
	head.append(heading, closeBtn);

	const tablist = doc.createElement('div');
	tablist.className = 'title-scores-tabs';
	tablist.setAttribute('role', 'tablist');
	tablist.setAttribute('aria-label', 'Leaderboard');

	const tabs = BOARD_TABS.map(({ id, label }) => {
		const btn = doc.createElement('button');
		btn.type = 'button';
		btn.id = `title-tab-${id}`;
		btn.setAttribute('role', 'tab');
		btn.dataset['board'] = id;
		btn.setAttribute('aria-selected', String(id === 'city'));
		btn.setAttribute('aria-controls', 'title-scores-panel');
		btn.textContent = label;
		tablist.append(btn);
		return { id, btn };
	});

	const body = doc.createElement('div');
	body.id = 'title-scores-panel';
	body.setAttribute('role', 'tabpanel');
	body.setAttribute('aria-labelledby', 'title-tab-city');

	const bestEl = doc.createElement('p');
	bestEl.className = 'title-scores-best';
	bestEl.hidden = true;

	const loadingEl = doc.createElement('div');
	loadingEl.className = 'title-scores-loading';
	loadingEl.setAttribute('role', 'status');
	loadingEl.hidden = true;
	const spinner = doc.createElement('span');
	spinner.className = 'mp-spinner';
	const spinnerText = doc.createElement('span');
	spinnerText.textContent = 'Loading scores…';
	spinner.append(spinnerText);
	loadingEl.append(spinner);

	const statusEl = doc.createElement('p');
	statusEl.className = 'title-scores-status';
	statusEl.setAttribute('role', 'status');
	statusEl.hidden = true;

	const listEl = doc.createElement('ol');
	listEl.className = 'title-scores-list';
	listEl.hidden = true;

	body.append(bestEl, loadingEl, statusEl, listEl);
	panel.append(head, tablist, body);
	toggleBtn.after(panel);
	toggleBtn.setAttribute('aria-controls', 'title-scores');
	toggleBtn.setAttribute('aria-expanded', 'false');

	let isOpen = false;
	let active: BoardList = 'city';
	let picked = false;
	let mouseOnPanel = false;
	let session = 0;
	let cycleTimer: ReturnType<typeof setTimeout> | null = null;
	let destroyed = false;

	const boards: Record<BoardList, BoardState> = {
		city: { kind: 'loading' },
		earth: { kind: 'loading' },
		speed8: { kind: 'loading' },
		speed: { kind: 'loading' }
	};

	const tabButton = (id: BoardList): HTMLButtonElement => tabs.find((t) => t.id === id)!.btn;
	const tabButtons = tabs.map((t) => t.btn);
	const isTab = (el: HTMLElement | null): el is HTMLButtonElement =>
		!!el && tabButtons.includes(el as HTMLButtonElement);

	const clearTimer = () => {
		if (cycleTimer !== null) {
			clearTimeout(cycleTimer);
			cycleTimer = null;
		}
	};

	const markerOnPanel = (target: Node | null = doc.activeElement): boolean =>
		doc.body.dataset['marker'] === 'on' && !!target && panel.contains(target);

	const isPaused = (focusTarget: Node | null = doc.activeElement): boolean =>
		!isOpen ||
		destroyed ||
		picked ||
		mouseOnPanel ||
		markerOnPanel(focusTarget) ||
		reducedMotion() ||
		introRoot.classList.contains('gone') ||
		!!doc.querySelector('dialog[open]');

	const renderTabs = () => {
		for (const { id, btn } of tabs) btn.setAttribute('aria-selected', String(id === active));
		body.setAttribute('aria-labelledby', `title-tab-${active}`);
	};

	const renderBest = () => {
		const text = formatDeviceBest(active, store());
		if (text === null) {
			bestEl.hidden = true;
			bestEl.textContent = '';
			return;
		}
		bestEl.textContent = text;
		bestEl.hidden = false;
	};

	const renderBody = () => {
		renderBest();
		const state = boards[active];
		if (state.kind === 'loading') {
			loadingEl.hidden = false;
			statusEl.hidden = true;
			listEl.hidden = true;
			listEl.replaceChildren();
			return;
		}
		loadingEl.hidden = true;
		if (state.kind === 'off') {
			statusEl.textContent = SCORE_STATUS.off;
			statusEl.hidden = false;
			listEl.hidden = true;
			listEl.replaceChildren();
			return;
		}
		if (state.kind === 'down') {
			statusEl.textContent = TITLE_SCORES_DOWN;
			statusEl.hidden = false;
			listEl.hidden = true;
			listEl.replaceChildren();
			return;
		}
		const count = renderBoardRows(listEl, state.view, active, mineIds(store()));
		if (!count) {
			statusEl.textContent = EMPTY_BOARD[active];
			statusEl.hidden = false;
			listEl.hidden = true;
			return;
		}
		statusEl.hidden = true;
		listEl.hidden = false;
	};

	const nextNonEmpty = (): BoardList | null => {
		const start = BOARDS.indexOf(active);
		for (let step = 1; step < BOARDS.length; step++) {
			const candidate = BOARDS[(start + step) % BOARDS.length]!;
			const state = boards[candidate];
			if (state.kind === 'ready' && state.view.top.length > 0) return candidate;
		}
		return null;
	};

	const advance = () => {
		cycleTimer = null;
		if (isPaused()) return;
		const next = nextNonEmpty();
		if (next) {
			active = next;
			renderTabs();
			renderBody();
		}
		syncCycle();
	};

	const syncCycle = (focusTarget: Node | null = doc.activeElement) => {
		if (isPaused(focusTarget)) {
			clearTimer();
			return;
		}
		if (boards[active].kind === 'loading') return;
		if (cycleTimer === null) cycleTimer = setTimeout(advance, cycleMs);
	};

	const fetchOne = (id: BoardList, mySession: number) => {
		const url = urls[id];
		if (!url) {
			boards[id] = { kind: 'off' };
			return;
		}
		boards[id] = { kind: 'loading' };
		void fetchBoard(url, fetch, options.timeoutMs).then((view) => {
			if (mySession !== session || !isOpen || destroyed) return;
			boards[id] = view ? { kind: 'ready', view } : { kind: 'down' };
			if (active === id) renderBody();
			syncCycle();
		});
	};

	const pick = (id: BoardList) => {
		picked = true;
		clearTimer();
		active = id;
		renderTabs();
		if (boards[id].kind === 'down' && urls[id]) fetchOne(id, session);
		renderBody();
	};

	const openPanel = () => {
		if (destroyed || isOpen) return;
		session++;
		const mySession = session;
		isOpen = true;
		picked = false;
		active = 'city';
		mouseOnPanel = false;
		clearTimer();
		panel.hidden = false;
		introRoot.classList.add('scores-open');
		toggleBtn.setAttribute('aria-expanded', 'true');
		renderTabs();
		for (const id of BOARDS) fetchOne(id, mySession);
		renderBody();
		syncCycle();
		// When the panel covers or hides the toggle button, move a visible marker into the panel.
		const toggleHidden =
			typeof getComputedStyle === 'function' && getComputedStyle(toggleBtn).visibility === 'hidden';
		if ((coversTitle() || toggleHidden) && doc.body.dataset['marker'] === 'on')
			tabButton(active).focus();
	};

	const closePanel = (restoreFocus = true) => {
		if (!isOpen) return;
		const wasInside = !!doc.activeElement && panel.contains(doc.activeElement);
		session++;
		isOpen = false;
		mouseOnPanel = false;
		clearTimer();
		panel.hidden = true;
		introRoot.classList.remove('scores-open');
		toggleBtn.setAttribute('aria-expanded', 'false');
		if (restoreFocus && wasInside) toggleBtn.focus();
	};

	const onToggle = () => {
		if (isOpen) closePanel(true);
		else openPanel();
	};
	const onCloseClick = () => closePanel(true);
	const onPointerEnter = (event: PointerEvent) => {
		if (event.pointerType === 'touch') return;
		mouseOnPanel = true;
		syncCycle();
	};
	const onPointerLeave = (event: PointerEvent) => {
		if (event.pointerType === 'touch') return;
		mouseOnPanel = false;
		syncCycle();
	};
	const onFocusIn = (event: FocusEvent) => {
		syncCycle((event.target as Node | null) ?? doc.activeElement);
	};
	const onFocusOut = (event: FocusEvent) => {
		syncCycle((event.relatedTarget as Node | null) ?? null);
	};
	const onDocPointer = () => {
		if (isOpen) syncCycle();
	};

	toggleBtn.addEventListener('click', onToggle);
	closeBtn.addEventListener('click', onCloseClick);
	panel.addEventListener('pointerenter', onPointerEnter as EventListener);
	panel.addEventListener('pointerleave', onPointerLeave as EventListener);
	doc.addEventListener('focusin', onFocusIn as EventListener);
	panel.addEventListener('focusout', onFocusOut as EventListener);
	doc.addEventListener('pointerdown', onDocPointer);
	for (const { id, btn } of tabs) {
		btn.addEventListener('click', () => pick(id));
	}

	const introPanel: IntroPanel = {
		get open() {
			return isOpen;
		},
		get covers() {
			return isOpen && coversTitle();
		},
		rows: () => (isOpen ? [tabButtons, [closeBtn]] : []),
		close: (restoreFocus) => closePanel(restoreFocus),
		moved(to: HTMLElement, way: Way, from: HTMLElement | null) {
			if (!isOpen) return;
			// Pressing Right on the Top scores button enters the panel on the right without picking a tab.
			if (from === toggleBtn && way === 'right') {
				tabButton(active).focus();
				return;
			}
			// Moving vertically onto the tab row lands on the currently active tab without stopping the cycle.
			if ((way === 'up' || way === 'down') && isTab(to) && !isTab(from)) {
				const current = tabButton(active);
				if (to !== current) current.focus();
				return;
			}
			// Left and right across the tabs switch board and stop the cycle for good.
			if ((way === 'left' || way === 'right') && isTab(to) && isTab(from)) {
				const id = to.dataset['board'] as BoardList | undefined;
				if (id && BOARDS.includes(id)) pick(id);
			}
		}
	};
	const detach = overlay.attachPanel(introPanel);

	return {
		get isOpen() {
			return isOpen;
		},
		open: openPanel,
		close: closePanel,
		destroy() {
			if (destroyed) return;
			closePanel(false);
			destroyed = true;
			detach();
			toggleBtn.removeEventListener('click', onToggle);
			closeBtn.removeEventListener('click', onCloseClick);
			panel.removeEventListener('pointerenter', onPointerEnter as EventListener);
			panel.removeEventListener('pointerleave', onPointerLeave as EventListener);
			doc.removeEventListener('focusin', onFocusIn as EventListener);
			panel.removeEventListener('focusout', onFocusOut as EventListener);
			doc.removeEventListener('pointerdown', onDocPointer);
			panel.remove();
		}
	};
}
