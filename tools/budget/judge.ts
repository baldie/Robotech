// The first-play budget's arithmetic (#1432), kept apart from Playwright so it
// can be unit tested: which bytes count toward each moment, the largest assets
// on that path, and whether a run is over the committed budget, naming the
// assets that grew.

/** One finished request, on the page's own clock (ms since navigation start). */
export interface Fetch {
	/** Path on the site, e.g. `/bundle/index-AbCd1234.js` (query and host dropped). */
	path: string;
	/** Bytes on the wire: the encoded body plus response headers. */
	bytes: number;
	/** When the last byte arrived, ms since navigation start. */
	endMs: number;
}

/** The two moments the constitution's bar cares about. */
export interface Moments {
	/** The game drew its first frame (window.__robotechFrames >= 1). */
	firstFrameMs: number;
	/** The loading line is gone and the launch press is armed: the player can fly. */
	flyMs: number;
}

export interface AssetSize {
	/** Stable name: the content hash Vite adds is dropped, so a rebuild keeps the key. */
	name: string;
	bytes: number;
}

export interface Measurement {
	/** Bytes on the wire that arrived before the first frame. */
	firstFrameBytes: number;
	/** Bytes on the wire that arrived before the player can fly. */
	flyBytes: number;
	firstFrameMs: number;
	flyMs: number;
	/** Requests that finished before the player can fly. */
	flyRequests: number;
	/** Every asset on the path to flight, largest first. */
	assets: AssetSize[];
}

/** What `tools/budget/first-play.json` holds. */
export interface Budget {
	/** How the numbers were taken; a run on another profile is not comparable. */
	profile: string;
	firstFrameBytes: number;
	flyBytes: number;
	flyMs: number;
	/**
	 * Each first-play asset's size when the budget was set, so a run over budget
	 * can name what grew or arrived.
	 */
	assets: Record<string, number>;
}

/** The margin over today's numbers (#1432: "today's numbers plus 10%"). */
export const MARGIN = 0.1;

/**
 * Vite's build names a file `name-<8 char hash>.ext`; drop the hash so the same
 * asset keeps its key across builds. Only files under /bundle/ are hashed.
 */
export function stableName(path: string): string {
	if (!path.startsWith('/bundle/')) return path;
	return path.replace(/-[A-Za-z0-9_-]{8}(\.[A-Za-z0-9]+(?:\.map)?)$/, '$1');
}

/** Sums each moment's bytes and lists the assets on the path to flight. */
export function summarize(fetches: readonly Fetch[], moments: Moments): Measurement {
	const byName = new Map<string, number>();
	let firstFrameBytes = 0;
	let flyBytes = 0;
	let flyRequests = 0;
	for (const f of fetches) {
		if (f.endMs <= moments.firstFrameMs) firstFrameBytes += f.bytes;
		if (f.endMs > moments.flyMs) continue;
		flyBytes += f.bytes;
		flyRequests++;
		const name = stableName(f.path);
		byName.set(name, (byName.get(name) ?? 0) + f.bytes);
	}
	const assets = [...byName]
		.map(([name, bytes]) => ({ name, bytes }))
		.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name));
	return {
		firstFrameBytes,
		flyBytes,
		firstFrameMs: Math.round(moments.firstFrameMs),
		flyMs: Math.round(moments.flyMs),
		flyRequests,
		assets
	};
}

/** The run with the middle time to fly, whole: its bytes and assets go with its time (#3101). */
export function middleRun(runs: readonly Measurement[]): Measurement {
	const middle = [...runs].sort((a, b) => a.flyMs - b.flyMs)[Math.floor(runs.length / 2)];
	if (!middle) throw new Error('No run to judge');
	return middle;
}

/** A budget at today's numbers plus MARGIN. */
export function makeBudget(m: Measurement, profile: string, margin = MARGIN): Budget {
	const up = (n: number) => Math.ceil(n * (1 + margin));
	return {
		profile,
		firstFrameBytes: up(m.firstFrameBytes),
		flyBytes: up(m.flyBytes),
		flyMs: up(m.flyMs),
		assets: Object.fromEntries(m.assets.map((a) => [a.name, a.bytes]))
	};
}

export interface Growth {
	name: string;
	/** Size when the budget was set; 0 for an asset that was not on the path then. */
	before: number;
	now: number;
}

export interface Verdict {
	ok: boolean;
	/** One line per limit passed. */
	over: string[];
	/** Assets that grew or joined the path, largest growth first. */
	grew: Growth[];
}

/** Growth under this many bytes is noise (headers, a tweaked constant), not worth naming. */
export const GROWTH_FLOOR = 1024;

export function judge(m: Measurement, b: Budget): Verdict {
	const over: string[] = [];
	const check = (label: string, now: number, limit: number, fmt: (n: number) => string) => {
		if (now > limit) over.push(`${label} ${fmt(now)} is over the budget of ${fmt(limit)}`);
	};
	check('Bytes before the first frame:', m.firstFrameBytes, b.firstFrameBytes, mb);
	check('Bytes before the player can fly:', m.flyBytes, b.flyBytes, mb);
	check('Time to fly:', m.flyMs, b.flyMs, secs);
	const grew = m.assets
		.map((a) => ({ name: a.name, before: b.assets[a.name] ?? 0, now: a.bytes }))
		.filter((g) => g.now - g.before >= GROWTH_FLOOR)
		.sort((x, y) => y.now - y.before - (x.now - x.before) || x.name.localeCompare(y.name));
	return { ok: over.length === 0, over, grew };
}

export function mb(n: number): string {
	return `${(n / 1_000_000).toFixed(2)} MB`;
}

export function kb(n: number): string {
	return n >= 1_000_000 ? mb(n) : `${(n / 1000).toFixed(1)} kB`;
}

export function secs(ms: number): string {
	return `${(ms / 1000).toFixed(1)} s`;
}

/** The report a run prints: the moments, the largest assets, and the verdict if there is a budget. */
export function formatReport(m: Measurement, b: Budget | null, top = 12): string[] {
	const lines = [
		`First frame: ${secs(m.firstFrameMs)}, ${mb(m.firstFrameBytes)} on the wire` +
			(b ? ` (budget ${mb(b.firstFrameBytes)})` : ''),
		`Can fly:     ${secs(m.flyMs)}, ${mb(m.flyBytes)} in ${m.flyRequests} requests` +
			(b ? ` (budget ${secs(b.flyMs)}, ${mb(b.flyBytes)})` : ''),
		`Largest assets before the player can fly:`,
		...m.assets.slice(0, top).map((a) => `  ${kb(a.bytes).padStart(9)}  ${a.name}`)
	];
	if (!b) return lines;
	const v = judge(m, b);
	if (v.ok) {
		lines.push('Within the first-play budget.');
		return lines;
	}
	lines.push('', 'OVER THE FIRST-PLAY BUDGET (#1432):', ...v.over.map((o) => `  ${o}`));
	if (v.grew.length) {
		lines.push('What grew since the budget was set:');
		for (const g of v.grew.slice(0, top))
			lines.push(
				`  +${kb(g.now - g.before).padStart(8)}  ${g.name}` +
					(g.before ? ` (${kb(g.before)} -> ${kb(g.now)})` : ' (new on the path)')
			);
	} else lines.push('No single asset grew: the time went up (more CPU work, or more requests).');
	lines.push(
		'If the growth is worth it, take the new numbers with `npm run budget -- --update` and say why in the PR.'
	);
	return lines;
}
