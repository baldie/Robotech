/**
 * The run's meters as small tick bars (#442): missiles, shield and the
 * gun pod's charge, in the instruments' panel at the bottom left, in the Cel
 * cockpit style (Decisions/0011). Clear of the thumb column on a phone: the
 * panel already keeps its width off it (style.css #instruments). Never takes
 * a touch.
 *
 * Labelled rows of square LED blocks, like the speed readout's segments
 * (David's verdict on #461: C). Drawn by style.css and theme.css.
 *
 * Each tick is a span, lit or not; a bar at or under a third reads low (amber),
 * an empty one ghosts. The missiles' row carries what the bay holds as
 * `data-bay` (#445): a dumbfire's ticks light phosphor, as a salvo's, and one
 * outline rings them all, since the dumbfire is the whole bay and goes as one
 * shot (David on #504: "the 3 of them circled to indicate they are spent as
 * 1"). The row's label names the load, Swm or Hvy (#1298); no word says
 * why: the player learns the swap by doing it. Written only
 * when a bar's lit count or max changes, so a steady frame touches no DOM.
 */
import { litTicks, type Bar, type Bay, type MeterBars } from '../../core/meters/meters';

export type MeterKey = Exclude<keyof MeterBars, 'bay'>;

/** Each bar: its key, its short label on screen and its name for a screen reader. */
export const METER_ROWS: readonly {
	readonly key: MeterKey;
	readonly label: string;
	readonly name: string;
}[] = [
	{ key: 'missiles', label: 'Swm', name: 'Swarm Missiles' },
	{ key: 'shield', label: 'Shld', name: 'Shield' },
	{ key: 'gun', label: 'Gun', name: 'Gun pod' }
];

/**
 * The missiles' row as each bay load reads (#1298, David: "Swarm Missiles",
 * "Heavy Rocket"): its short label and its name for a screen reader. The
 * salvo's is METER_ROWS' own.
 */
export const BAY_ROW: Readonly<Record<Bay, { readonly label: string; readonly name: string }>> = {
	salvo: { label: 'Swm', name: 'Swarm Missiles' },
	dumbfire: { label: 'Hvy', name: 'Heavy Rocket' }
};

/** A bar at or under this fraction of its max reads low. */
export const LOW_AT = 1 / 3;

/** How one bar draws: ticks lit of its max, and whether it is low or empty. */
export function barState(bar: Bar): { lit: number; max: number; state: 'ok' | 'low' | 'empty' } {
	const max = Math.max(0, Math.round(bar.max));
	const lit = litTicks(bar);
	const state = lit <= 0 ? 'empty' : lit <= max * LOW_AT ? 'low' : 'ok';
	return { lit, max, state };
}

/** The DOM the bars write to (a fake one in the tests). */
type El = HTMLElement;
type Doc = Pick<Document, 'createElement'>;

interface Row {
	readonly row: El;
	readonly label: El;
	readonly ticks: El;
	spans: El[];
	lit: number;
	max: number;
	state: string;
}

/**
 * Builds the bars into `root` (index.html #meters, at the top of the
 * instruments' panel), hidden until the first `update` with bars, and returns
 * their per-frame writer.
 */
export function createMeterBars(
	doc: Doc,
	root: El,
	{ now = () => performance.now() }: { now?: () => number } = {}
) {
	root.className = 'meters';
	root.hidden = true;
	const rows = new Map<MeterKey, Row>();
	/** Until then (ms on `now`), no bar grows a tick (#488, `holdGrowth`). */
	let heldUntil = -Infinity;
	for (const { key, label, name: spoken } of METER_ROWS) {
		const row = doc.createElement('div');
		row.className = 'meter';
		row.dataset['meter'] = key;
		row.setAttribute('role', 'meter');
		row.setAttribute('aria-label', spoken);
		row.setAttribute('aria-valuemin', '0');
		const name = doc.createElement('span');
		name.className = 'label';
		name.textContent = label;
		name.setAttribute('aria-hidden', 'true');
		const ticks = doc.createElement('span');
		ticks.className = 'ticks';
		ticks.setAttribute('aria-hidden', 'true');
		row.append(name, ticks);
		root.append(row);
		rows.set(key, { row, label: name, ticks, spans: [], lit: -1, max: -1, state: '' });
	}

	function draw(r: Row, bar: Bar, held: boolean) {
		const grown = barState(bar);
		// Held, a bar keeps the ticks it has: the new one waits for the pickup word to land.
		const max = held && r.max >= 0 ? Math.min(grown.max, r.max) : grown.max;
		const lit = Math.min(grown.lit, max);
		const state = max === grown.max ? grown.state : barState({ level: lit, max }).state;
		if (max !== r.max) {
			r.spans = Array.from({ length: max }, () => {
				const tick = doc.createElement('i');
				tick.className = 'tick';
				return tick;
			});
			r.ticks.replaceChildren(...r.spans);
			r.max = max;
			r.lit = -1;
			r.row.setAttribute('aria-valuemax', String(max));
		}
		if (lit !== r.lit) {
			r.spans.forEach((tick, i) => {
				const cls = i < lit ? 'tick on' : 'tick';
				if (tick.className !== cls) tick.className = cls;
			});
			r.lit = lit;
			r.row.setAttribute('aria-valuenow', String(lit));
		}
		if (state !== r.state) {
			r.row.className = state === 'ok' ? 'meter' : `meter ${state}`;
			r.state = state;
		}
	}

	return {
		/** The bars this frame, or null to hide them (meters off, the run over). */
		update(bars: MeterBars | null) {
			const hide = bars === null;
			if (root.hidden !== hide) root.hidden = hide;
			if (!bars) return;
			const held = now() < heldUntil;
			for (const { key } of METER_ROWS) draw(rows.get(key)!, bars[key], held);
			const bay = rows.get('missiles')!;
			if (bay.row.dataset['bay'] !== bars.bay) {
				bay.row.dataset['bay'] = bars.bay;
				const { label, name } = BAY_ROW[bars.bay];
				bay.label.textContent = label;
				bay.row.setAttribute('aria-label', name);
			}
		},
		/**
		 * For `ms`, no bar grows past the ticks it shows: protoculture's new tick
		 * appears when the pickup word lands in the bars (#488), not before it.
		 */
		holdGrowth(ms: number) {
			heldUntil = now() + ms;
		}
	};
}

/** Stub (#1823): `?hullrow=off`, a `view` switch. Filled in by the next commit. */
export function pickHullRow(_search: string): boolean {
	return false;
}
