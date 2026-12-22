/** The parts of a progress event the load bar reads. */
export interface ByteProgress {
	readonly lengthComputable: boolean;
	readonly loaded: number;
	readonly total: number;
}

/** The parts of a `public/assets/manifest.json` entry the load bar reads. */
export interface ManifestEntry {
	readonly id: string;
	readonly variant: string;
	readonly bytes: number;
}

/** What a model variant weighs on disk, or undefined when the manifest does not list it. */
export function expectedBytes(
	manifest: readonly ManifestEntry[],
	id: string,
	variant: string
): number | undefined {
	return manifest.find((entry) => entry.id === id && entry.variant === variant)?.bytes;
}

/** What a file is taken to weigh when nothing says. About one slice model today. */
const UNKNOWN_BYTES = 1_500_000;

/**
 * A file's share follows its bytes straight up to here, then bends toward
 * whole without reaching it, so a size estimate that is too small slows the
 * bar instead of stalling it or filling it early.
 */
const KNEE = 0.95;

function bend(fraction: number): number {
	if (fraction <= KNEE) return fraction;
	// A hyperbola, not an exponential: it stays short of 1 in floating point too.
	const room = 1 - KNEE;
	const over = fraction - KNEE;
	return KNEE + (room * over) / (over + room);
}

/** One request's latest bytes. */
interface Request {
	loaded: number;
	total: number;
}

/**
 * Load progress over a known list of models, 0..1, by bytes.
 *
 * Each model weighs its expected size (from the asset manifest), or
 * UNKNOWN_BYTES when that is not known. Feed it every request a model makes
 * (JSON, bin, textures) as its own events: Babylon's glTF loader sums them
 * itself, but its sum totals only the JSON until the bin opens and stays
 * silent until every open request has reported once (#71). A model's bytes
 * are measured against the larger of its expected size and the totals its
 * requests have declared so far. Without Content-Length (a compressed
 * response) there is no total and the expected size stands alone.
 *
 * A model is whole only once done() says it has loaded, so the bar reaches 1
 * only when every model has. Reported only when it moves forward.
 */
export function createLoadProgress(
	sizes: readonly (number | undefined)[],
	report: (fraction: number) => void
) {
	const weight = sizes.map((bytes) => (bytes && bytes > 0 ? bytes : UNKNOWN_BYTES));
	const sum = weight.reduce((a, b) => a + b, 0);
	const share = weight.map(() => 0);
	const requests = weight.map(() => new Map<unknown, Request>());
	let shown = 0;
	function set(i: number, fraction: number) {
		share[i] = Math.max(share[i]!, fraction);
		const next = share.reduce((acc, f, j) => acc + f * weight[j]!, 0) / sum;
		if (next <= shown) return;
		shown = next;
		report(next);
	}
	return {
		/** A progress event from one request (keyed by anything stable, such as its URL) of model i. */
		update(i: number, request: unknown, event: ByteProgress) {
			const seen = requests[i]!;
			const last = seen.get(request);
			seen.set(request, {
				loaded: Math.max(last?.loaded ?? 0, event.loaded),
				total: Math.max(last?.total ?? 0, event.lengthComputable ? event.total : 0)
			});
			let loaded = 0;
			let total = 0;
			for (const r of seen.values()) {
				loaded += r.loaded;
				total += r.total;
			}
			set(i, bend(loaded / Math.max(weight[i]!, total)));
		},
		/** Model i has loaded. */
		done(i: number) {
			set(i, 1);
		}
	};
}
