/**
 * Earth's post-run scores screen (#3411): shown after the credits roll (on
 * Finish) or after the death / Run over stamp (when dying on Earth or ending
 * an endless run).
 *
 * Shows:
 * - this run's score, wave, kills and time;
 * - inline name entry if the score makes Earth's top 100 (Save or Skip,
 *   keyboard / touch / gamepad, reusing the vulgarity filter and pad letter editor);
 * - Earth's top-10 board from the relay;
 * - "Try again" (#3844) and "Return to Title" (#4507), always reachable so the player is never stuck even when
 *   the relay cannot be reached or the board is off.
 *
 * Render only reads: it never touches `Run`.
 */
import { createPadMenu } from '../../core/input/menu';
import type { RunOver } from '../../core/run';
import { makesBoard, projectedRank, type BoardView } from '../../core/score/board';
import { NAME_MAX, nameRefusal, REFUSAL_TEXT } from '../../core/score/vulgar';
import { createMenuFocus, type FocusTarget } from '../settings/controller';
import {
	boardRows,
	fetchBoard,
	mineIds,
	pageStore,
	postScore,
	recordBestSpeed,
	rememberMine,
	type Fetch,
	type PostAnswer
} from '../settings/hiscores';
import { padEdit, prefillName, type NameEditAct } from './nameEdit';
import { scoreText, timeText } from './nameEntry';

const JOIN_NAME_KEY = 'robotech.name';
const LAST_NAME_KEY = 'robotech.hiscore.name';
const FETCH_TIMEOUT_MS = 2_000;

const PAD_LEFT = 14;
const PAD_RIGHT = 15;
const PAD_DELETE = 2;
const STICK_X = 0;

function stored(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

export interface EarthScoresOptions {
	/** Earth's board URL on the relay, or null when `?scores=off`. */
	readonly scoresUrl: string | null;
	/** Fastest runs board URL on the relay (the eight-wave one, #4358), or null when `?scores=off` (#3750). */
	readonly speedScoresUrl?: string | null;
	readonly fetch: Fetch;
	readonly buildLabel: () => string;
	readonly onTitle: () => void;
}

type ShownBoard = 'earth' | 'speed';

export function createEarthScores(parent: HTMLElement, options: EarthScoresOptions) {
	const screen = document.createElement('div');
	screen.id = 'earth-scores';
	screen.setAttribute('role', 'dialog');
	screen.setAttribute('aria-modal', 'true');
	screen.setAttribute('aria-labelledby', 'earth-scores-stamp');
	screen.hidden = true;

	const card = document.createElement('div');
	card.className = 'earth-scores-card';

	const stamp = document.createElement('p');
	stamp.className = 'stamp';
	stamp.id = 'earth-scores-stamp';

	const scoreEl = document.createElement('p');
	scoreEl.className = 'score';

	const detailEl = document.createElement('p');
	detailEl.className = 'prompt';

	// Speedrun summary (#3750): shown for an eligible finished run (time, rank, personal best).
	const speedEl = document.createElement('p');
	speedEl.className = 'speed-summary';
	speedEl.hidden = true;

	// Inline name entry (shown once when the run makes either board).
	const entryBox = document.createElement('div');
	entryBox.className = 'scores-entry';
	entryBox.hidden = true;
	const label = document.createElement('label');
	label.htmlFor = 'earth-name-field';
	label.textContent = 'New high score — your name';
	const field = document.createElement('input');
	field.id = 'earth-name-field';
	field.type = 'text';
	field.maxLength = NAME_MAX;
	field.autocomplete = 'off';
	field.spellcheck = false;
	field.setAttribute('autocapitalize', 'characters');
	field.setAttribute('enterkeyhint', 'done');
	field.setAttribute('aria-describedby', 'earth-name-why');
	const why = document.createElement('p');
	why.className = 'why';
	why.id = 'earth-name-why';
	why.setAttribute('role', 'alert');
	const entryActions = document.createElement('div');
	entryActions.className = 'choices';
	const saveBtn = document.createElement('button');
	saveBtn.type = 'button';
	saveBtn.textContent = 'Save';
	saveBtn.dataset['choice'] = 'save';
	const skipBtn = document.createElement('button');
	skipBtn.type = 'button';
	skipBtn.textContent = 'Skip';
	skipBtn.dataset['choice'] = 'skip';
	entryActions.append(saveBtn, skipBtn);
	entryBox.append(label, field, why, entryActions);

	// Top-10 board: Earth High Scores, and beside it Fastest runs on an eligible finish (#3750).
	const boardBox = document.createElement('section');
	boardBox.className = 'scores-board';
	boardBox.setAttribute('aria-labelledby', 'earth-board-title');
	const boardTabs = document.createElement('div');
	boardTabs.className = 'scores-tabs';
	boardTabs.setAttribute('role', 'tablist');
	boardTabs.setAttribute('aria-label', 'Leaderboard');
	boardTabs.hidden = true;
	const speedTab = document.createElement('button');
	speedTab.type = 'button';
	speedTab.setAttribute('role', 'tab');
	speedTab.dataset['board'] = 'speed';
	speedTab.textContent = 'Fastest runs';
	const earthTab = document.createElement('button');
	earthTab.type = 'button';
	earthTab.setAttribute('role', 'tab');
	earthTab.dataset['board'] = 'earth';
	earthTab.textContent = 'Earth High Scores';
	boardTabs.append(speedTab, earthTab);
	const boardTitle = document.createElement('h3');
	boardTitle.id = 'earth-board-title';
	boardTitle.textContent = 'Earth High Scores';
	const boardStatus = document.createElement('p');
	boardStatus.className = 'scores-status';
	boardStatus.setAttribute('role', 'status');
	const boardList = document.createElement('ol');
	boardList.className = 'scores-list';
	boardList.hidden = true;
	boardBox.append(boardTabs, boardTitle, boardStatus, boardList);

	// Always-available exit to the title screen.
	const footer = document.createElement('div');
	footer.className = 'choices scores-footer';
	const titleBtn = document.createElement('button');
	titleBtn.type = 'button';
	titleBtn.textContent = 'Try again';
	titleBtn.dataset['choice'] = 'title';
	const returnBtn = document.createElement('button');
	returnBtn.type = 'button';
	returnBtn.textContent = 'Return to Title';
	returnBtn.dataset['choice'] = 'return';
	footer.append(titleBtn, returnBtn);

	card.append(stamp, scoreEl, detailEl, speedEl, entryBox, boardBox, footer);
	screen.append(card);
	parent.append(screen);

	const targets = (): FocusTarget[] => {
		if (screen.hidden) return [];
		const tabs: FocusTarget[] = boardTabs.hidden ? [] : [speedTab, earthTab];
		return entryBox.hidden
			? [...tabs, titleBtn, returnBtn]
			: [field, saveBtn, skipBtn, ...tabs, titleBtn, returnBtn];
	};
	const focus = createMenuFocus(targets, () => document.activeElement);
	const pad = createPadMenu();
	const held = new Set<string>();
	/** The keys that went down on this screen, by code. */
	const pressed = new Set<string>();

	let activeOver: RunOver | null = null;
	let isSpeedrun = false;
	let activeBoard: ShownBoard = 'earth';
	let earthView: BoardView | null = null;
	let speedView: BoardView | null = null;
	let speedRank: number | null = null;
	let makesEarth = false;
	let makesSpeed = false;
	let savedEarth = false;
	let savedSpeed = false;
	let bestInfo: { readonly best: number; readonly isNew: boolean } | null = null;
	let saving = false;
	let askId = 0;

	function sayBoard(text: string) {
		boardStatus.textContent = text;
		boardStatus.hidden = false;
		boardList.replaceChildren();
		boardList.hidden = true;
	}

	function renderBoard(view: BoardView, which: ShownBoard) {
		const rows = boardRows(view, mineIds(pageStore()), which);
		if (!rows.length)
			return sayBoard(which === 'speed' ? 'No fastest runs yet.' : 'No scores yet.');
		boardStatus.hidden = true;
		boardList.hidden = false;
		boardList.replaceChildren(
			...rows.map((row) => {
				const item = document.createElement('li');
				if (row.mine) item.className = 'mine';
				const name = document.createElement('span');
				name.className = 'hiscore-name';
				name.textContent = row.mine ? `${row.name} (you)` : row.name;
				const score = document.createElement('b');
				score.textContent = row.score;
				const detail = document.createElement('small');
				detail.textContent = row.detail;
				item.append(name, ' ', score, ' ', detail);
				return item;
			})
		);
	}

	function renderTabs() {
		speedTab.setAttribute('aria-selected', String(activeBoard === 'speed'));
		earthTab.setAttribute('aria-selected', String(activeBoard === 'earth'));
	}

	function renderActiveBoard() {
		renderTabs();
		const url = activeBoard === 'speed' ? (options.speedScoresUrl ?? null) : options.scoresUrl;
		if (!url) return sayBoard('The board is off (?scores=off)');
		const view = activeBoard === 'speed' ? speedView : earthView;
		if (!view) return sayBoard("The board can't be reached right now.");
		renderBoard(view, activeBoard);
	}

	function renderSpeedSummary() {
		if (!isSpeedrun || !activeOver) {
			speedEl.hidden = true;
			speedEl.textContent = '';
			return;
		}
		const parts = [`Time ${timeText(activeOver.ms)}`];
		if (speedRank !== null) parts.push(`#${speedRank} on Fastest runs`);
		else if (makesSpeed && speedView) parts.push('Makes Fastest runs');
		if (bestInfo) {
			parts.push(
				bestInfo.isNew ? 'New personal best!' : `Personal best ${timeText(bestInfo.best)}`
			);
		}
		speedEl.textContent = parts.join(' · ');
		speedEl.hidden = false;
	}

	function switchBoard(next: ShownBoard) {
		if (activeBoard === next) return;
		activeBoard = next;
		renderActiveBoard();
	}

	function hideEntry() {
		saving = false;
		saveBtn.removeAttribute('aria-disabled');
		entryBox.hidden = true;
		why.textContent = '';
	}

	function entryLabel(): string {
		if (makesSpeed && makesEarth) return 'New high score & fastest run — your name';
		if (makesSpeed) return 'Fastest run — your name';
		return 'New high score — your name';
	}

	function showEntry() {
		label.textContent = entryLabel();
		field.value = prefillName(stored(JOIN_NAME_KEY), stored(LAST_NAME_KEY));
		why.textContent = '';
		entryBox.hidden = false;
		document.body.dataset['earthScores'] = 'entry';
		field.focus({ preventScroll: true });
		field.select();
	}

	function close() {
		askId++;
		activeOver = null;
		isSpeedrun = false;
		earthView = null;
		speedView = null;
		speedRank = null;
		makesEarth = false;
		makesSpeed = false;
		savedEarth = false;
		savedSpeed = false;
		bestInfo = null;
		speedEl.hidden = true;
		boardTabs.hidden = true;
		boardTitle.hidden = false;
		hideEntry();
		screen.hidden = true;
		document.body.classList.remove('earth-scores');
		delete document.body.dataset['earthScores'];
	}

	function goTitle() {
		close();
		options.onTitle();
	}

	function postError(answer: PostAnswer | null): string | null {
		if (!answer) return "Couldn't reach the board. Save to try again, or Skip";
		if ('throttled' in answer) return 'One score at a time. Try again in a moment';
		if ('refused' in answer) {
			const r = answer.refused;
			return r === 'empty' || r === 'long' || r === 'vulgar'
				? REFUSAL_TEXT[r]
				: 'The board refused this run';
		}
		return null;
	}

	async function trySave() {
		if (saving || !activeOver) return;
		const name = field.value.normalize('NFKC').replace(/\s+/g, ' ').trim();
		const refusal = nameRefusal(name);
		if (refusal) {
			why.textContent = REFUSAL_TEXT[refusal];
			field.focus();
			return;
		}
		try {
			localStorage.setItem(LAST_NAME_KEY, name);
		} catch {
			// Private window: pre-fill skipped.
		}
		const wantEarth = makesEarth && !savedEarth && !!options.scoresUrl;
		const wantSpeed = isSpeedrun && makesSpeed && !savedSpeed && !!options.speedScoresUrl;
		if (!wantEarth && !wantSpeed) {
			hideEntry();
			document.body.dataset['earthScores'] = 'saved';
			titleBtn.focus({ preventScroll: true });
			return;
		}
		saving = true;
		saveBtn.setAttribute('aria-disabled', 'true');
		why.textContent = 'Saving…';
		const over = activeOver;
		const mine = askId;
		const payload = {
			name,
			kills: over.kills,
			scouts: over.scouts,
			worth: over.worth,
			ms: over.ms,
			wave: over.wave,
			build: options.buildLabel().slice(0, 40)
		};
		const [earthAns, speedAns] = await Promise.all([
			wantEarth
				? postScore(options.scoresUrl!, payload, options.fetch)
				: Promise.resolve(undefined),
			wantSpeed
				? postScore(options.speedScoresUrl!, payload, options.fetch)
				: Promise.resolve(undefined)
		]);
		if (mine !== askId || !saving) return;
		saving = false;
		saveBtn.removeAttribute('aria-disabled');

		let firstErr: string | null = null;
		if (earthAns !== undefined) {
			const err = postError(earthAns);
			if (err) firstErr ??= err;
			else if (earthAns && 'id' in earthAns) {
				savedEarth = true;
				earthView = earthAns.view;
				rememberMine(pageStore(), earthAns.id);
			}
		}
		if (speedAns !== undefined) {
			const err = postError(speedAns);
			if (err) firstErr ??= err;
			else if (speedAns && 'id' in speedAns) {
				savedSpeed = true;
				speedView = speedAns.view;
				speedRank = speedAns.rank;
				rememberMine(pageStore(), speedAns.id);
			}
		}
		renderSpeedSummary();
		renderActiveBoard();
		if (firstErr) {
			why.textContent = firstErr;
			field.focus();
			return;
		}
		hideEntry();
		document.body.dataset['earthScores'] = 'saved';
		titleBtn.focus({ preventScroll: true });
	}

	function skipEntry() {
		hideEntry();
		document.body.dataset['earthScores'] = 'board';
		titleBtn.focus({ preventScroll: true });
	}

	saveBtn.addEventListener('click', () => void trySave());
	skipBtn.addEventListener('click', skipEntry);
	titleBtn.addEventListener('click', goTitle);
	returnBtn.addEventListener('click', goTitle);
	speedTab.addEventListener('click', () => switchBoard('speed'));
	earthTab.addEventListener('click', () => switchBoard('earth'));
	field.addEventListener('input', () => {
		if (why.textContent && !saving) why.textContent = '';
	});

	// eslint-disable-next-line robotech/input-through-presses -- scores dialog keys stay inside the dialog
	screen.addEventListener('keydown', (event) => {
		event.stopPropagation();
		// A key held since before this screen (the one that skipped the credits, #3729) does
		// nothing on it, and Enter or Space held on it presses once.
		if (!event.repeat) pressed.add(event.code);
		const presses = event.key === 'Enter' || (event.key === ' ' && event.target !== field);
		if (event.repeat && (presses || !pressed.has(event.code))) {
			event.preventDefault();
			return;
		}
		if (event.code === 'Tab') focus.trapTab(event);
		else if (
			(event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
			!boardTabs.hidden &&
			(event.target === speedTab || event.target === earthTab)
		) {
			event.preventDefault();
			const next: ShownBoard = activeBoard === 'speed' ? 'earth' : 'speed';
			switchBoard(next);
			(next === 'speed' ? speedTab : earthTab).focus();
		} else if (event.key === 'Escape' && !entryBox.hidden) {
			event.preventDefault();
			skipEntry();
		} else if (event.key === 'Enter' && event.target === field) {
			event.preventDefault();
			void trySave();
		}
	});
	// eslint-disable-next-line robotech/input-through-presses -- scores dialog keys stay inside the dialog
	screen.addEventListener('keyup', (event) => {
		event.stopPropagation();
		// Space presses a button as it comes up: only one that went down here.
		if (!pressed.delete(event.code)) event.preventDefault();
	});
	// eslint-disable-next-line robotech/input-through-presses -- scores dialog keys stay inside the dialog
	screen.addEventListener('keypress', (event) => event.stopPropagation());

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
		show(over: RunOver, opts?: { readonly speedrun?: boolean }) {
			const mine = ++askId;
			activeOver = over;
			isSpeedrun = !!opts?.speedrun && over.why === 'won' && !over.endless;
			activeBoard = isSpeedrun ? 'speed' : 'earth';
			earthView = null;
			speedView = null;
			speedRank = null;
			makesEarth = false;
			makesSpeed = false;
			savedEarth = false;
			savedSpeed = false;
			bestInfo = isSpeedrun ? recordBestSpeed(pageStore(), over.ms) : null;
			pressed.clear();
			hideEntry();
			stamp.textContent = over.why === 'won' ? 'Mission Complete' : 'Run Over';
			scoreEl.textContent = scoreText(over.score);
			detailEl.textContent = `Wave ${over.wave} · ${over.kills} down · ${timeText(over.ms)}`;
			boardTabs.hidden = !isSpeedrun;
			boardTitle.hidden = isSpeedrun;
			renderTabs();
			renderSpeedSummary();
			screen.hidden = false;
			document.body.classList.add('earth-scores');
			document.body.dataset['earthScores'] = 'loading';

			const earthUrl = options.scoresUrl;
			const speedUrl = isSpeedrun ? (options.speedScoresUrl ?? null) : null;
			if (!earthUrl && !speedUrl) {
				sayBoard('The board is off (?scores=off)');
				makesEarth = over.score > 0;
				makesSpeed = isSpeedrun && over.ms > 0;
				if (makesEarth || makesSpeed) showEntry();
				else {
					document.body.dataset['earthScores'] = 'board';
					titleBtn.focus({ preventScroll: true });
				}
				return;
			}
			sayBoard(isSpeedrun ? 'Loading Fastest runs…' : 'Loading Earth high scores…');
			titleBtn.focus({ preventScroll: true });
			void Promise.all([
				earthUrl ? fetchBoard(earthUrl, options.fetch, FETCH_TIMEOUT_MS) : Promise.resolve(null),
				speedUrl ? fetchBoard(speedUrl, options.fetch, FETCH_TIMEOUT_MS) : Promise.resolve(null)
			]).then(([fetchedEarth, fetchedSpeed]) => {
				if (mine !== askId || screen.hidden) return;
				earthView = fetchedEarth;
				speedView = fetchedSpeed;
				// Not knowing a board, the page may try (makesBoard, #4244): a late or failed
				// answer must not hide the name entry, as on the city's offer (#2088).
				makesEarth = !!earthUrl && over.score > 0 && makesBoard(over.score, fetchedEarth, 'earth');
				makesSpeed = isSpeedrun && !!speedUrl && makesBoard(over.ms, fetchedSpeed, 'speed8');
				speedRank = isSpeedrun && fetchedSpeed ? projectedRank(over.ms, fetchedSpeed) : null;
				renderSpeedSummary();
				renderActiveBoard();
				if (makesEarth || makesSpeed) {
					showEntry();
				} else if (!fetchedEarth && !fetchedSpeed) {
					document.body.dataset['earthScores'] = 'offline';
					titleBtn.focus({ preventScroll: true });
				} else {
					document.body.dataset['earthScores'] = 'board';
					titleBtn.focus({ preventScroll: true });
				}
			});
		},
		close,
		get open() {
			return !screen.hidden;
		},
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
			const onField = !entryBox.hidden && document.activeElement === field;
			for (const act of fresh) {
				if (!entryBox.hidden) {
					if (!onField) field.focus();
					edit(act);
				}
			}
			for (const intent of intents) {
				if (intent === 'up' || intent === 'down') {
					if (onField) edit(intent);
					else focus.move(intent);
				} else if (intent === 'confirm') {
					if (onField) void trySave();
					else focus.activate();
				} else if ((intent === 'back' || intent === 'menu') && !entryBox.hidden) {
					skipEntry();
				}
			}
		}
	};
}
