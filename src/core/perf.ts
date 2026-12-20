/**
 * `?perf=` (#795, debug and the city bench only; #1993, on-device frame capture): `view`.
 * `on` installs the frame probe (render/perfProbe), `hold` also freezes the run
 * from its first frame, so a flying pose holds still and every frame draws the same picture.
 */
export function pickPerf(search: string): 'off' | 'on' | 'hold' {
	const raw = new URLSearchParams(search).get('perf')?.trim().toLowerCase();
	if (raw === 'hold') return 'hold';
	return raw === 'on' || raw === '1' || raw === 'true' ? 'on' : 'off';
}

/**
 * Frame capture (#1993, #2122): a permanent dev-only switch in the menu's Dev
 * section, on David's unlocked devices only (#1597, `devDevice.ts`). Stored
 * on the device and read as `?perf=on` at boot (`perfCaptureSearch`), so a
 * `perf=` word in the link still wins and `render/perfProbe` + `ui/perfCapture`
 * stay in their own lazy chunk.
 */

/** The device flag in localStorage: '1' while Frame capture is on. */
export const PERF_CAPTURE_KEY = 'robotech.perf';

type Reads = Pick<Storage, 'getItem'>;
type Writes = Pick<Storage, 'setItem' | 'removeItem'>;

/**
 * What this device boots with: the stored pick when unlocked, off when
 * locked, so a friend never keeps a pick they cannot see. A missing, blocked
 * or odd store reads as off.
 */
export function loadPerfCapture(store: Reads | null | undefined, unlocked: boolean): boolean {
	if (!unlocked) return false;
	try {
		return store?.getItem(PERF_CAPTURE_KEY) === '1';
	} catch {
		return false;
	}
}

/** Never throws: a store that refuses just forgets, and the change holds for this visit. */
export function savePerfCapture(store: Writes | null | undefined, on: boolean): void {
	try {
		if (on) store?.setItem(PERF_CAPTURE_KEY, '1');
		else store?.removeItem(PERF_CAPTURE_KEY);
	} catch {
		// Nothing to do.
	}
}

/** The link's own `perf=` word, which wins over the switch; null when none. */
export function perfCaptureLink(search: string): string | null {
	const said = new URLSearchParams(search).get('perf');
	return said === null ? null : `?perf=${said}`;
}

/** The query the game boots with: the link, plus `perf=on` when on and the link says no `perf=` of its own. */
export function perfCaptureSearch(search: string, on: boolean): string {
	if (!on || perfCaptureLink(search) !== null) return search;
	const params = new URLSearchParams(search);
	params.set('perf', 'on');
	return `?${params.toString()}`;
}

/** What the menu's Frame capture row shows. */
export interface PerfCaptureRow {
	/** aria-checked: the pick in force, the link's when it speaks. */
	checked: boolean;
	/** The link holds `perf=` for this visit: shown, not flippable. */
	locked: boolean;
	/** The next boot would differ: the reload button shows. */
	pending: boolean;
	about: string;
}

/** `search` is the link as typed; `booted` the pick at load (what is running), `stored` the pick now. */
export function perfCaptureRow(search: string, booted: boolean, stored: boolean): PerfCaptureRow {
	const link = perfCaptureLink(search);
	const words = [
		'Start capture in the pause menu, play, then pause and Stop: frame times, missed frames and hitches as JSON to paste into an issue',
		'#1993'
	];
	if (link) words.push(`set by the link (${link})`);
	else if (booted !== stored) words.push(`${stored ? 'on' : 'off'} after reload`);
	return {
		checked: link ? pickPerf(search) !== 'off' : stored,
		locked: link !== null,
		pending: link === null && booted !== stored,
		about: words.join(' · ')
	};
}
