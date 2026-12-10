/**
 * The lift's panel (#465): shown while the pilot stands at a lift's open
 * doors, a button for every floor and the roof, laid out as a lift's own
 * panel is, the street at the bottom and the roof at the top. One tap rides.
 * On a keyboard, with the mouse held for the look, the digits do it: a floor's
 * number, two digits for the tenth floor up (the second within TYPE_MS), and
 * 0 for the roof. The floor the pilot is on is marked and does nothing.
 *
 * Like the thumb column's buttons (#324) it never takes focus (the game
 * clears its input when focus leaves the canvas) and brings up no callout.
 */
import type { LiftPanel } from '../../render/city/footStage';

/** Milliseconds a first digit waits for a second, where a floor's number could go on. */
export const TYPE_MS = 650;
/** Rows at most: a phone on its side has room for this many, with the columns spread across. */
export const MAX_ROWS = 5;

/** The panel's grid: as few columns as keep it to MAX_ROWS rows, and never fewer than 2. */
export function panelColumns(n: number): number {
	return Math.max(2, Math.ceil(n / MAX_ROWS));
}

/**
 * The stops' indices in the order they are laid out, row by row from the top:
 * the street's row at the bottom, each row left to right from its lowest.
 */
export function panelOrder(n: number, cols: number): number[] {
	const rows: number[][] = [];
	for (let i = 0; i < n; i += cols)
		rows.push(Array.from({ length: Math.min(cols, n - i) }, (_, k) => i + k));
	return rows.reverse().flat();
}

/** What the digits typed so far say. */
export interface Typed {
	readonly text: string;
	/** When the last digit came, ms. */
	readonly at: number;
}

/**
 * A digit pressed at `now`, after `typed`: the stop to ride to now (or -1),
 * and what is still waiting for a second digit.
 */
export function typeDigit(
	labels: readonly string[],
	typed: Typed | null,
	digit: string,
	now: number
): { go: number; typed: Typed | null } {
	const roof = labels.indexOf('R');
	const text = (typed && now - typed.at <= TYPE_MS ? typed.text : '') + digit;
	if (text === '0') return { go: roof >= 0 ? roof : labels.length - 1, typed: null };
	const exact = labels.indexOf(text);
	const longer = labels.some((l) => l.length > text.length && l.startsWith(text));
	if (exact >= 0 && !longer) return { go: exact, typed: null };
	if (longer) return { go: -1, typed: { text, at: now } };
	// No floor by that number: start again from this digit alone.
	return text.length > 1 ? typeDigit(labels, null, digit, now) : { go: -1, typed: null };
}

/** A first digit left waiting past TYPE_MS: the floor it names on its own, or -1. */
export function settleTyped(labels: readonly string[], typed: Typed | null, now: number): number {
	if (!typed || now - typed.at <= TYPE_MS) return -1;
	return labels.indexOf(typed.text);
}

export interface LiftPanelView {
	/** Shows the panel, or hides it (null). Call every frame; it rebuilds only on a change. */
	show(panel: LiftPanel | null, now: number): void;
}

/** `choose` rides to a stop's index; true if a ride began. */
export function bindLiftPanel(
	root: HTMLElement,
	choose: (index: number) => boolean
): LiftPanelView {
	let shown: LiftPanel | null = null;
	let current: LiftPanel | null = null;
	let typed: Typed | null = null;
	const grid = root.ownerDocument.createElement('div');
	grid.className = 'lift-floors';
	root.replaceChildren(grid);
	const cancel = (event: Event) => event.preventDefault();
	for (const kind of ['mousedown', 'contextmenu', 'selectstart', 'dragstart'])
		root.addEventListener(kind, cancel);
	root.addEventListener('touchstart', cancel, { passive: false });
	root.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		const at = (event.target as HTMLElement | null)?.closest?.('button');
		const index = Number(at?.dataset['stop']);
		if (at && current && Number.isInteger(index) && index !== current.at) choose(index);
	});
	root.ownerDocument.defaultView?.addEventListener('keydown', (event) => {
		if (!current || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
		const m = /^(?:Digit|Numpad)(\d)$/.exec(event.code);
		if (!m) return;
		event.preventDefault();
		const r = typeDigit(current.labels, typed, m[1]!, event.timeStamp || performance.now());
		typed = r.typed;
		if (r.go >= 0 && r.go !== current.at) choose(r.go);
	});
	return {
		show(panel, now) {
			current = panel;
			if (!panel) typed = null;
			else if (typed) {
				const go = settleTyped(panel.labels, typed, now);
				if (now - typed.at > TYPE_MS) typed = null;
				if (go >= 0 && go !== panel.at) choose(go);
			}
			// The stage hands over the same offer until it changes.
			if (panel === shown) return;
			shown = panel;
			root.hidden = !panel;
			if (!panel) return;
			const cols = panelColumns(panel.labels.length);
			grid.style.setProperty('--lift-cols', String(cols));
			const doc = root.ownerDocument;
			grid.replaceChildren(
				...panelOrder(panel.labels.length, cols).map((i) => {
					const b = doc.createElement('button');
					b.type = 'button';
					b.tabIndex = -1;
					b.textContent = panel.labels[i]!;
					b.dataset['stop'] = String(i);
					const label = panel.labels[i] === 'R' ? 'Roof' : `Floor ${panel.labels[i]}`;
					b.setAttribute('aria-label', label);
					if (i === panel.at) b.setAttribute('aria-current', 'true');
					// Each row starts at the left: a short top row leaves its gap at the right.
					if (i % cols === 0) b.style.gridColumnStart = '1';
					return b;
				})
			);
		}
	};
}
