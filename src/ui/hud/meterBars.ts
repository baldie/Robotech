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
 *
 * The shield's row carries the hull too (#1823, David: "1 place to look",
 * "Hull then shield"): first solid ticks, one per hull hit left, then, after a
 * small gap, the shield's ticks solid in its blue, so more shield never
 * reads as more hull; a drained shield tick is a hollow outline (#2011: lit
 * outlines read as empty). Both drain from their right. With one hull hit left the
 * row takes `last` and its hull ticks flash red, beside the alarm (#1173).
 * The look is a ui guess (Taste.md). `?hullrow=off` leaves the hull out.
 */
import { litTicks, type Bar, type Bay, type MeterBars } from '../../core/meters/meters';

export type MeterKey = Exclude<keyof MeterBars, 'bay' | 'hull'>;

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
	// A bar of nothing (the Cyclone's shield, #2915) is not an empty one.
	const state = max === 0 ? 'ok' : lit <= 0 ? 'empty' : lit <= max * LOW_AT ? 'low' : 'ok';
	return { lit, max, state };
}

/** The DOM the bars write to (a fake one in the tests). */
type El = HTMLElement;
type Doc = Pick<Document, 'createElement'>;

interface Ticks {
	readonly ticks: El;
	spans: El[];
	lit: number;
	max: number;
}

interface Row extends Ticks {
	readonly row: El;
	readonly label: El;
	state: string;
}

/** The hull's part of the shield's row (#1823), and the row's words while it shows. */
const HULL_ROW = { label: 'Hull', name: 'Hull and shield' } as const;
/** ...with no shield behind it, the Cyclone's (#4335): the row's name says whose hull it is. */
const CYCLONE_HULL_NAME = 'Cyclone hull';

/** The Cyclone's tank on Earth (#2897): a row of its own, there only with a tank. */
const TANK_LABEL = 'Protoculture';
/** A tick part full shows in so many steps (#3436): what a droplet adds is seen. */
const PARTS = 4;
/** How long the tank's row shows it is empty to whoever gets on (ms): a ui guess. */
const REFUSED_MS = 450;

/**
 * `?hullrow=off` (#1823): the shield's row without the hull's ticks, as
 * before. `view`: it only changes what the HUD draws.
 */
export function pickHullRow(search: string): boolean {
	const raw = new URLSearchParams(search).get('hullrow')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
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
	// The hull's solid ticks, between the shield row's label and its own ticks (#1823).
	const hullTicks = doc.createElement('span');
	hullTicks.className = 'ticks hull';
	hullTicks.setAttribute('aria-hidden', 'true');
	hullTicks.hidden = true;
	/** Until then (ms on `now`), no bar grows a tick (#488, `holdGrowth`). */
	let heldUntil = -Infinity;
	function makeRow(key: string, label: string, spoken: string): Row {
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
		row.append(...(key === 'shield' ? [name, hullTicks, ticks] : [name, ticks]));
		root.append(row);
		return { row, label: name, ticks, spans: [], lit: -1, max: -1, state: '' };
	}
	for (const { key, label, name: spoken } of METER_ROWS) rows.set(key, makeRow(key, label, spoken));
	/** The tank's (#2897), made with the first tank. */
	let tankRow: Row | null = null;
	/** ...the canisters the pilot has on them beside it (#3436), each as full as it is. */
	let cans: El[] = [];
	let carried = '';
	let refusedUntil = -Infinity;
	const shieldRow = rows.get('shield')!;
	const hull: Ticks = { ticks: hullTicks, spans: [], lit: -1, max: -1 };
	let hullSaid = '';

	/** Lays `max` ticks into `t`, `lit` of them on; touches the DOM only on a change. */
	function lay(t: Ticks, lit: number, max: number): boolean {
		if (max !== t.max) {
			t.spans = Array.from({ length: max }, () => {
				const tick = doc.createElement('i');
				tick.className = 'tick';
				return tick;
			});
			t.ticks.replaceChildren(...t.spans);
			t.max = max;
			t.lit = -1;
		}
		if (lit === t.lit) return false;
		t.spans.forEach((tick, i) => {
			const cls = i < lit ? 'tick on' : 'tick';
			if (tick.className !== cls) tick.className = cls;
		});
		t.lit = lit;
		return true;
	}

	/** `el` lit as far up as `full`, 0 to 1; touches the DOM only on a change. */
	function partFull(el: El, full: number) {
		const part =
			full > 0 && full < 1 ? Math.max(1, Math.min(PARTS - 1, Math.round(full * PARTS))) : 0;
		const said = part ? String(part) : undefined;
		if (el.dataset['part'] === said) return;
		if (said) el.dataset['part'] = said;
		else delete el.dataset['part'];
	}

	/** The tank's last lit tick as full as it is, and what the pilot carries: `belt` canisters of `cans.length`. */
	function drawTank(r: Row, tank: Bar, belt: Bar | null) {
		const whole = Math.floor(tank.level + 1e-6);
		r.spans.forEach((tick, i) => partFull(tick, i === whole ? tank.level - whole : 1));
		if (!belt) return;
		if (cans.length !== belt.max) {
			const box = doc.createElement('span');
			box.className = 'cans';
			box.setAttribute('aria-hidden', 'true');
			cans = Array.from({ length: belt.max }, () => doc.createElement('i'));
			box.append(...cans);
			r.row.append(box);
		}
		cans.forEach((can, i) => {
			const full = belt.level - i;
			const cls = full > 1e-6 ? 'can on' : 'can';
			if (can.className !== cls) can.className = cls;
			partFull(can, full > 1 - 1e-6 ? 1 : full);
		});
		const said = `${r.lit} of ${r.max}, carrying ${+belt.level.toFixed(1)} of ${belt.max}`;
		if (said === carried) return;
		carried = said;
		r.row.setAttribute('aria-valuetext', said);
	}

	/** The hull's ticks in the shield's row, or none (`?death=off`, `?hullrow=off`). */
	function drawHull(bar: Bar | undefined, shield: Bar) {
		const r = shieldRow;
		const show = !!bar;
		if (hullTicks.hidden === show) hullTicks.hidden = !show;
		const lit = bar ? litTicks(bar) : 0;
		if (bar) lay(hull, lit, Math.max(0, Math.round(bar.max)));
		const last = show && lit === 1;
		const tag = show ? (last ? 'last' : 'hull') : '';
		if (r.row.dataset['hull'] !== tag) {
			if (tag) r.row.dataset['hull'] = tag;
			else delete r.row.dataset['hull'];
		}
		const bare = show && r.max === 0;
		const said = show ? `${lit}/${hull.max}:${litTicks(shield)}/${r.max}` : '';
		if (said === hullSaid) return;
		hullSaid = said;
		r.label.textContent = show ? HULL_ROW.label : 'Shld';
		r.row.setAttribute('aria-label', show ? (bare ? CYCLONE_HULL_NAME : HULL_ROW.name) : 'Shield');
		if (bare) r.row.setAttribute('aria-valuetext', `Hull ${lit} of ${hull.max}`);
		else if (show)
			r.row.setAttribute(
				'aria-valuetext',
				`Hull ${lit} of ${hull.max}, shield ${litTicks(shield)} of ${r.max}`
			);
		else r.row.removeAttribute('aria-valuetext');
	}

	function draw(r: Row, bar: Bar, held: boolean) {
		const grown = barState(bar);
		// Held, a bar keeps the ticks it has, both its max and its lit count: the new
		// ones wait for the pickup word to land. A supply raises only the level
		// (#1932), protoculture the max too (#488). It may still drain.
		const was = held && r.max >= 0;
		const max = was ? Math.min(grown.max, r.max) : grown.max;
		const lit = Math.min(grown.lit, max, was ? r.lit : Infinity);
		const state = max === grown.max ? grown.state : barState({ level: lit, max }).state;
		if (max !== r.max) r.row.setAttribute('aria-valuemax', String(max));
		if (lay(r, lit, max)) r.row.setAttribute('aria-valuenow', String(lit));
		if (state !== r.state) {
			r.row.className = state === 'ok' ? 'meter' : `meter ${state}`;
			r.state = state;
		}
	}

	return {
		/** The bars this frame, or null to hide them (meters off, the run over); Earth's tank (#2897) in their place, and the canisters the pilot carries (#3436) beside it. */
		update(bars: MeterBars | null, tank: Bar | null = null, belt: Bar | null = null) {
			const hide = bars === null && tank === null;
			if (root.hidden !== hide) root.hidden = hide;
			if (tank) {
				tankRow ??= makeRow('tank', TANK_LABEL, TANK_LABEL);
				draw(tankRow, tank, false);
				drawTank(tankRow, tank, belt);
				if (now() >= refusedUntil && tankRow.row.dataset['refused'])
					delete tankRow.row.dataset['refused'];
			}
			if (tankRow) for (const { row } of rows.values()) row.hidden = !bars;
			if (!bars) return;
			const held = now() < heldUntil;
			for (const { key } of METER_ROWS) {
				const r = rows.get(key)!;
				draw(r, bars[key], held);
				// A bar of nothing (the motorcycle's missiles and gun, #4335) shows no row; the
				// shield's carries the hull.
				const none = r.max === 0 && !(key === 'shield' && bars.hull);
				if (r.row.hidden !== none) r.row.hidden = none;
			}
			drawHull(bars.hull, bars.shield);
			const bay = rows.get('missiles')!;
			if (bay.row.dataset['bay'] !== bars.bay) {
				bay.row.dataset['bay'] = bars.bay;
				const { label, name } = BAY_ROW[bars.bay];
				bay.label.textContent = label;
				bay.row.setAttribute('aria-label', name);
			}
		},
		/** Someone got on with the tank empty (#2897, #4095): its row says so a moment. */
		refuse(why: 'empty') {
			if (!tankRow) return;
			tankRow.row.dataset['refused'] = why;
			refusedUntil = now() + REFUSED_MS;
		},
		/**
		 * For `ms`, no bar grows past the ticks it shows or lights more of them:
		 * protoculture's new tick (#488) and a supply's refill (#1932) appear when
		 * the pickup word lands in the bars, not before it.
		 */
		holdGrowth(ms: number) {
			heldUntil = now() + ms;
		}
	};
}
