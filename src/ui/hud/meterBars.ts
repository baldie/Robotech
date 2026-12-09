/**
 * The run's meters as small tick bars (#442): fuel, missiles, shield and the
 * gun pod's charge, in the instruments' panel at the bottom left, in the Cel
 * cockpit style (Decisions/0011). Clear of the thumb column on a phone: the
 * panel already keeps its width off it (style.css #instruments). Never takes
 * a touch.
 *
 * The look is a `taste:ui` card (#461): `?meterlook=` (Options > Experimental > Meter
 * look) picks between labelled rows (what ships), upright columns and LED
 * blocks, all on this one DOM and drawn by theme.css.
 *
 * Each tick is a span, lit or not; a bar at or under a third reads low (amber),
 * an empty one ghosts. Written only when a bar's lit count or max changes, so
 * a steady frame touches no DOM.
 */
import { litTicks, type Bar, type MeterBars } from '../../core/meters/meters';

export type MeterKey = keyof MeterBars;

/** Each bar: its key, its short label on screen and its name for a screen reader. */
export const METER_ROWS: readonly {
	readonly key: MeterKey;
	readonly label: string;
	readonly name: string;
}[] = [
	{ key: 'fuel', label: 'Fuel', name: 'Fuel' },
	{ key: 'missiles', label: 'Msl', name: 'Missiles' },
	{ key: 'shield', label: 'Shld', name: 'Shield' },
	{ key: 'gun', label: 'Gun', name: 'Gun pod' }
];

/** The bars' look for card #461: rows (ships), columns or blocks. */
export type MeterLook = 'rows' | 'columns' | 'blocks';

export function pickMeterLook(search: string): MeterLook {
	const raw = new URLSearchParams(search).get('meterlook')?.trim().toLowerCase();
	return raw === 'columns' || raw === 'blocks' ? raw : 'rows';
}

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
export function createMeterBars(doc: Doc, root: El, look: MeterLook = 'rows') {
	root.className = 'meters';
	root.dataset['look'] = look;
	root.hidden = true;
	const rows = new Map<MeterKey, Row>();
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
		rows.set(key, { row, ticks, spans: [], lit: -1, max: -1, state: '' });
	}

	function draw(r: Row, bar: Bar) {
		const { lit, max, state } = barState(bar);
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
			for (const { key } of METER_ROWS) draw(rows.get(key)!, bars[key]);
		}
	};
}
