/** The parts of a progress event the load bar reads. */
export interface ByteProgress {
	readonly lengthComputable: boolean;
	readonly loaded: number;
	readonly total: number;
}

/**
 * Without Content-Length a file's share creeps toward whole as bytes arrive,
 * reaching half of it at this many bytes and never all of it until it loads.
 * About the size of one slice model today.
 */
const UNSIZED_HALF_BYTES = 1_500_000;

/**
 * Load progress over a known number of files, 0..1: each file is an equal
 * share, sized by its own bytes where the server says how many there are,
 * estimated from the bytes seen where it does not, and whole once it has
 * loaded. Reported only when it moves forward.
 */
export function createLoadProgress(files: number, report: (fraction: number) => void) {
	const share = new Array<number>(files).fill(0);
	let shown = 0;
	function set(i: number, fraction: number) {
		share[i] = Math.max(share[i]!, Math.min(1, fraction));
		const next = share.reduce((sum, f) => sum + f, 0) / files;
		if (next <= shown) return;
		shown = next;
		report(next);
	}
	return {
		update(i: number, event: ByteProgress) {
			const sized = event.lengthComputable && event.total > 0;
			// An estimate stays short of whole: only done() finishes a file.
			const estimate = (0.95 * event.loaded) / (event.loaded + UNSIZED_HALF_BYTES);
			set(i, sized ? event.loaded / event.total : estimate);
		},
		done(i: number) {
			set(i, 1);
		}
	};
}
