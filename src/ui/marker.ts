/**
 * The selection marker (#4495): one thing is always selected while the player is on
 * a keyboard or a gamepad, on the title and in the windows over it. It is the page's
 * focus, drawn as an arrow and a bright edge (`body[data-marker]`, ui/intro.css); the
 * mouse or a finger puts it out, and the next key or pad press brings it back where
 * it was. The lobby (./mp/lobby) has the same one over its own rows.
 *
 * Screens lie on each other as layers, and only the top one takes presses. One
 * poller reads the pads for them all, so the A that closes a window is not also a
 * press on the one behind it.
 */
import { createPadMenu } from '../core/input/menu';
import { createPadEdits } from './hud/nameEdit';
import type { NameHold } from './hud/nameHold';

export type Way = 'up' | 'down' | 'left' | 'right';
export interface Spot {
	readonly row: number;
	readonly col: number;
}

/** From `at` one step `way` over rows of so many things each; null where there is nothing at all. */
export function stepSpot(rows: readonly number[], at: Spot | null, way: Way): Spot | null {
	if (!rows.some((n) => n > 0)) return null;
	if (!at) return { row: rows.findIndex((n) => n > 0), col: 0 };
	const here = rows[at.row] ?? 0;
	if (way === 'left' || way === 'right') {
		if (!here) return stepSpot(rows, null, way);
		return { row: at.row, col: (at.col + (way === 'right' ? 1 : -1) + here) % here };
	}
	let row = at.row;
	do row = (row + (way === 'down' ? 1 : -1) + rows.length) % rows.length;
	while (!rows[row]);
	return { row, col: Math.min(at.col, rows[row]! - 1) };
}

export interface MarkerLayer {
	/** The title, or a dialog over it. */
	readonly scope: HTMLElement;
	/** What can be selected now, row by row. With nothing, every press but `back` is swallowed. */
	rows(): readonly (readonly HTMLElement[])[];
	/** B and Esc. Without one, Start presses what is selected, as A does. */
	readonly back?: (() => void) | undefined;
	/** Enter in its text field. */
	enter?(): void;
	/** A name field in it that a pad's A takes hold of. */
	readonly name?: NameHold;
	/** Called when arrow or pad navigation moves selection to `to` in `way` from `from`. */
	moved?(to: HTMLElement, way: Way, from: HTMLElement | null): void;
}

export interface Marker {
	/** A screen over the others, `first` selected in it. Returns its close: the one under it is as it was. */
	open(layer: MarkerLayer, first?: HTMLElement): () => void;
	/** Once a frame, whatever is open, so a button held is not a fresh press later. */
	poll(pads: readonly (Gamepad | null)[]): void;
	/** Makes a change to what there is to select: the marker stays on its thing, or goes to the nearest left. */
	keep(change: () => void): void;
}

const WAYS: Readonly<Record<string, Way>> = {
	ArrowUp: 'up',
	ArrowDown: 'down',
	ArrowLeft: 'left',
	ArrowRight: 'right'
};

interface Open {
	readonly layer: MarkerLayer;
	/** What is selected in it, whether or not it has the focus now. */
	at: HTMLElement | null;
}

/** `shown`: the marker is up from the start, before the first press says what is in use. */
export function createMarker(page: Document, shown: boolean): Marker {
	const layers: Open[] = [];
	/** Tab was the last thing pressed: the browser is taking the focus round, by way of nothing. */
	let tabbing = false;
	const menu = createPadMenu();
	const edits = createPadEdits();

	const items = (o: Open) => o.layer.rows().flat();
	/** The layer that takes presses: none while a dialog that is not one of these is open. */
	const top = (): Open | null => {
		const o = layers.at(-1);
		const dialog = page.querySelector('dialog[open]');
		return o && (!dialog || dialog === o.layer.scope) ? o : null;
	};
	const draw = () => {
		if (shown && layers.length) page.body.dataset['marker'] = 'on';
		else delete page.body.dataset['marker'];
	};
	const show = (on: boolean) => {
		shown = on;
		draw();
	};
	const focus = (o: Open, to: HTMLElement | null) => {
		o.at = to;
		to?.focus();
	};
	const inside = (o: Open) => {
		const active = page.activeElement;
		return !!active && o.layer.scope.contains(active);
	};
	/** Puts the focus on what is selected, if it had gone elsewhere. */
	const settle = (o: Open) => {
		if (inside(o)) return;
		const all = items(o);
		// Tab went past the end, onto the page behind: round to the first.
		const past = page.activeElement && page.activeElement !== page.body;
		focus(o, !past && o.at && all.includes(o.at) ? o.at : (all[0] ?? null));
	};
	const move = (o: Open, way: Way) => {
		const from = o.at;
		const rows = o.layer.rows();
		const row = rows.findIndex((r) => r.includes(o.at!));
		const to = stepSpot(
			rows.map((r) => r.length),
			row < 0 ? null : { row, col: rows[row]!.indexOf(o.at!) },
			way
		);
		if (to) {
			const el = rows[to.row]![to.col]!;
			focus(o, el);
			o.layer.moved?.(el, way, from);
		}
	};
	const close = (o: Open) => {
		const i = layers.indexOf(o);
		if (i < 0) return;
		o.layer.name?.hold(false);
		layers.splice(i, 1);
		draw();
		const under = layers.at(-1);
		if (under && i === layers.length) focus(under, under.at);
	};

	page.addEventListener('focusin', (event) => {
		const o = layers.at(-1);
		const at = event.target as HTMLElement;
		if (o && items(o).includes(at)) o.at = at;
	});
	// eslint-disable-next-line robotech/input-through-presses -- the title's own keys, before any run exists
	page.addEventListener(
		'keydown',
		(event) => {
			const o = top();
			if (!o || event.ctrlKey || event.metaKey || event.altKey) return;
			show(true);
			tabbing = event.key === 'Tab';
			o.layer.name?.hold(false);
			const typing = (event.target as HTMLElement).tagName.toLowerCase() === 'input';
			const way = WAYS[event.key];
			if (event.key === 'Escape' && o.layer.back) {
				event.preventDefault();
				event.stopPropagation();
				o.layer.back();
			} else if (!items(o).length) {
				if (way || ['Enter', ' ', 'Tab'].includes(event.key)) event.preventDefault();
			} else if (way) {
				if (typing && (way === 'left' || way === 'right')) return;
				event.preventDefault();
				settle(o);
				move(o, way);
			} else if (typing) {
				if (event.key === 'Enter' && !event.repeat) o.layer.enter?.();
			} else if (event.key === 'Enter' || event.key === ' ') {
				// The browser presses the button that has the focus. Held, it would press the next screen's too.
				if (event.repeat) event.preventDefault();
				else if (!inside(o)) {
					event.preventDefault();
					settle(o);
					o.at?.click();
				}
			}
		},
		true
	);
	const pointer = () => {
		if (!layers.length) return;
		tabbing = false;
		layers.at(-1)!.layer.name?.hold(false);
		show(false);
	};
	page.addEventListener('pointerdown', pointer, true);
	page.addEventListener(
		'pointermove',
		(event) => {
			// Something moving under a mouse at rest sends one too.
			if (event.pointerType === 'mouse' && (event.movementX || event.movementY)) pointer();
		},
		true
	);

	return {
		open(layer, first) {
			const o: Open = { layer, at: first ?? null };
			layers.push(o);
			draw();
			focus(o, first ?? items(o)[0] ?? null);
			return () => close(o);
		},
		poll(pads) {
			const presses = [...menu.poll(pads), ...edits.poll(pads)];
			const o = top();
			if (!o) return;
			if (presses.length) {
				show(true);
				tabbing = false;
			}
			// What a button's removal or a click on nothing left without a selection.
			if (shown && !(tabbing && page.activeElement === page.body)) settle(o);
			const { name, back } = o.layer;
			for (const press of presses) {
				// A press that opened or closed a screen is the last one this screen takes.
				if (top() !== o) return;
				if (name?.on) name.press(press);
				else if (press === 'back') back?.();
				else if (press === 'confirm' || (press === 'menu' && !back)) {
					settle(o);
					if (name && o.at === name.input) name.hold(true);
					else if (items(o).includes(o.at!)) o.at!.click();
				} else if (press !== 'menu' && press !== 'delete') move(o, press);
			}
		},
		keep(change) {
			const was = layers.map((o) => ({ o, all: items(o), had: page.activeElement === o.at }));
			change();
			for (const { o, all, had } of was) {
				const now = new Set(items(o));
				if (!o.at || !layers.includes(o)) continue;
				const i = all.indexOf(o.at);
				const near = all
					.map((e, j) => ({ e, far: Math.abs(j - i) - (j > i ? 0.5 : 0) }))
					.filter(({ e }) => now.has(e))
					.sort((a, b) => a.far - b.far)[0]?.e;
				o.at = near ?? [...now][0] ?? null;
				if (had && page.activeElement !== o.at) o.at?.focus();
			}
		}
	};
}
