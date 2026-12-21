/**
 * The roster in the pause menu (multiplayer phase 3, slice 3, #2241; spec
 * section 7.3): everyone in the world, a row each with their colour dot and
 * name, and a Mute button that toggles to Unmute. Your own row has no button.
 * Mute is local: the page's client keeps it (core/net/mp/client `mute`), and
 * nobody else is told. Everything is set as text.
 */
import type { MpClient } from '../../core/net/mp/client';
import type { RosterEntry, SeatId } from '../../core/net/mp/messages';

interface Row {
	readonly li: HTMLLIElement;
	readonly dot: HTMLSpanElement;
	readonly name: HTMLSpanElement;
	button: HTMLButtonElement | null;
}

/** Each list's rows by seat, so a redraw keeps the buttons (and the focus on one). */
const rowsOf = new WeakMap<HTMLElement, Map<SeatId, Row>>();

function makeRow(): Row {
	const li = document.createElement('li');
	li.className = 'mp-roster-row';
	const dot = document.createElement('span');
	dot.className = 'mp-roster-dot';
	dot.setAttribute('aria-hidden', 'true');
	const name = document.createElement('span');
	name.className = 'mp-roster-name';
	li.append(dot, name);
	return { li, dot, name, button: null };
}

/**
 * Draws `entries` into `list` (a `ul`): this page's seat `you` named as you,
 * every other with a Mute or Unmute button that calls `toggle` with its seat.
 * Rows are kept by seat across draws.
 */
export function drawRoster(
	list: HTMLElement,
	entries: readonly RosterEntry[],
	you: SeatId | null,
	muted: ReadonlySet<SeatId>,
	toggle: (id: SeatId) => void
): void {
	let rows = rowsOf.get(list);
	if (!rows) rowsOf.set(list, (rows = new Map()));
	const order: HTMLLIElement[] = [];
	for (const entry of entries) {
		let row = rows.get(entry.id);
		if (!row) rows.set(entry.id, (row = makeRow()));
		const mine = entry.id === you;
		const shown = mine ? `${entry.name} (you)` : entry.name;
		if (row.name.textContent !== shown) row.name.textContent = shown;
		row.dot.style.background = entry.colour;
		if (mine) {
			row.button?.remove();
			row.button = null;
		} else {
			if (!row.button) {
				const button = document.createElement('button');
				button.type = 'button';
				button.className = 'mp-roster-mute';
				const id = entry.id;
				button.addEventListener('click', () => toggle(id));
				row.li.append(button);
				row.button = button;
			}
			const word = muted.has(entry.id) ? 'Unmute' : 'Mute';
			if (row.button.textContent !== word) row.button.textContent = word;
			row.button.setAttribute('aria-label', `${word} ${entry.name}`);
		}
		order.push(row.li);
	}
	for (const id of [...rows.keys()]) if (!entries.some((e) => e.id === id)) rows.delete(id);
	const same =
		list.children.length === order.length && order.every((li, i) => list.children[i] === li);
	if (!same) list.replaceChildren(...order);
}

/** What the roster reads of the page's client. */
export type RosterClient = Pick<MpClient, 'roster' | 'you' | 'muted' | 'mute'>;

export interface RosterPanel {
	/** Once a frame: draws again only when the roster, the seat or the mutes changed. */
	redraw(): void;
	dispose(): void;
}

/**
 * The roster's section in the pause menu (`#mp-roster`, index.html), shown
 * while in a world with `mpchat` on, drawn from `client`.
 */
export function mountRoster(section: HTMLElement, client: RosterClient): RosterPanel {
	const list = section.querySelector<HTMLElement>('#mp-roster-list');
	section.hidden = false;
	let seen: { roster: unknown; you: SeatId | null; muted: string } | null = null;
	const draw = () => {
		if (!list) return;
		const muted = [...client.muted].join(',');
		if (seen && seen.roster === client.roster && seen.you === client.you && seen.muted === muted)
			return;
		seen = { roster: client.roster, you: client.you, muted };
		drawRoster(list, client.roster, client.you, client.muted, (id) => {
			client.mute(id, !client.muted.has(id));
			draw();
		});
	};
	draw();
	return {
		redraw: draw,
		dispose() {
			section.hidden = true;
			list?.replaceChildren();
		}
	};
}
