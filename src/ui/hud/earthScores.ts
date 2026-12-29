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
 * - "Return to title", always reachable so the player is never stuck even when
 *   the relay cannot be reached or the board is off.
 *
 * Render only reads: it never touches `Run`.
 */
import { createPadMenu } from '../../core/input/menu';
import type { RunOver } from '../../core/run';
import { makesBoard, type BoardView } from '../../core/score/board';
import { NAME_MAX, nameRefusal, REFUSAL_TEXT } from '../../core/score/vulgar';
import { createMenuFocus, type FocusTarget } from '../settings/controller';
import {
	boardRows,
	fetchBoard,
	mineIds,
	pageStore,
	postScore,
	rememberMine,
	type Fetch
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
	/** Fastest runs board URL on the relay, or null when `?scores=off` (#3750). */
	readonly speedScoresUrl?: string | null;
	readonly fetch: Fetch;
	readonly buildLabel: () => string;
	readonly onTitle: () => void;
}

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

	// Inline name entry (shown when the score makes Earth's board).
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

	// Earth's top-10 board.
	const boardBox = document.createElement('section');
	boardBox.className = 'scores-board';
	boardBox.setAttribute('aria-labelledby', 'earth-board-title');
	const boardTitle = document.createElement('h3');
	boardTitle.id = 'earth-board-title';
	boardTitle.textContent = 'Earth High Scores';
	const boardStatus = document.createElement('p');
	boardStatus.className = 'scores-status';
	boardStatus.setAttribute('role', 'status');
	const boardList = document.createElement('ol');
	boardList.className = 'scores-list';
	boardList.hidden = true;
	boardBox.append(boardTitle, boardStatus, boardList);

	// Always-available exit to the title screen.
	const footer = document.createElement('div');
	footer.className = 'choices scores-footer';
	const titleBtn = document.createElement('button');
	titleBtn.type = 'button';
	titleBtn.textContent = 'Return to title';
	titleBtn.dataset['choice'] = 'title';
	footer.append(titleBtn);

	card.append(stamp, scoreEl, detailEl, entryBox, boardBox, footer);
	screen.append(card);
	parent.append(screen);

	const targets = (): FocusTarget[] => {
		if (screen.hidden) return [];
		return entryBox.hidden ? [titleBtn] : [field, saveBtn, skipBtn, titleBtn];
	};
	const focus = createMenuFocus(targets, () => document.activeElement);
	const pad = createPadMenu();
	const held = new Set<string>();
	/** The keys that went down on this screen, by code. */
	const pressed = new Set<string>();

	let activeOver: RunOver | null = null;
	let saving = false;
	let askId = 0;

	function sayBoard(text: string) {
		boardStatus.textContent = text;
		boardStatus.hidden = false;
		boardList.replaceChildren();
		boardList.hidden = true;
	}

	function renderBoard(view: BoardView) {
		const rows = boardRows(view, mineIds(pageStore()));
		if (!rows.length) return sayBoard('No scores yet.');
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

	function hideEntry() {
		saving = false;
		saveBtn.removeAttribute('aria-disabled');
		entryBox.hidden = true;
		why.textContent = '';
	}

	function showEntry() {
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
		hideEntry();
		screen.hidden = true;
		document.body.classList.remove('earth-scores');
		delete document.body.dataset['earthScores'];
	}

	function goTitle() {
		close();
		options.onTitle();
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
		if (!options.scoresUrl) {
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
		const answer = await postScore(
			options.scoresUrl,
			{
				name,
				kills: over.kills,
				scouts: over.scouts,
				worth: over.worth,
				ms: over.ms,
				wave: over.wave,
				build: options.buildLabel().slice(0, 40)
			},
			options.fetch
		);
		if (mine !== askId || !saving) return;
		saving = false;
		saveBtn.removeAttribute('aria-disabled');
		if (!answer) {
			why.textContent = "Couldn't reach the board. Save to try again, or Skip";
			field.focus();
			return;
		}
		if ('throttled' in answer) {
			why.textContent = 'One score at a time. Try again in a moment';
			field.focus();
			return;
		}
		if ('refused' in answer) {
			const r = answer.refused;
			why.textContent =
				r === 'empty' || r === 'long' || r === 'vulgar'
					? REFUSAL_TEXT[r]
					: 'The board refused this run';
			field.focus();
			return;
		}
		rememberMine(pageStore(), answer.id);
		hideEntry();
		renderBoard(answer.view);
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
		else if (event.key === 'Escape' && !entryBox.hidden) {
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
		show(over: RunOver, _opts?: { readonly speedrun?: boolean }) {
			const mine = ++askId;
			activeOver = over;
			pressed.clear();
			hideEntry();
			stamp.textContent = over.why === 'won' ? 'Mission Complete' : 'Run Over';
			scoreEl.textContent = scoreText(over.score);
			detailEl.textContent = `Wave ${over.wave} · ${over.kills} down · ${timeText(over.ms)}`;
			screen.hidden = false;
			document.body.classList.add('earth-scores');
			document.body.dataset['earthScores'] = 'loading';
			if (!options.scoresUrl) {
				sayBoard('The board is off (?scores=off)');
				if (over.score > 0) showEntry();
				else {
					document.body.dataset['earthScores'] = 'board';
					titleBtn.focus({ preventScroll: true });
				}
				return;
			}
			sayBoard('Loading Earth high scores…');
			titleBtn.focus({ preventScroll: true });
			void fetchBoard(options.scoresUrl, options.fetch, FETCH_TIMEOUT_MS).then((view) => {
				if (mine !== askId || screen.hidden) return;
				if (!view) {
					sayBoard("The board can't be reached right now.");
					document.body.dataset['earthScores'] = 'offline';
					titleBtn.focus({ preventScroll: true });
					return;
				}
				renderBoard(view);
				if (over.score > 0 && makesBoard(over.score, view)) showEntry();
				else {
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
