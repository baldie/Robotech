// The first-play budget's slow phone, the same phone on every machine (#3101).
//
// DevTools' CPU slowdown is a multiple of the machine it runs on, and CI's
// runners are not all one speed. About 8 s of the time to fly is the page's own
// main-thread work under that slowdown, so the same commit read 73.2 s on one
// runner and 70.6 s on the next. A later flight also let more of the files
// still arriving (shaders, the deck's paint) count before it.
//
// So the browser is timed on a fixed piece of work first, and the slowdown is
// 4x of one reference speed rather than 4x of whatever this machine is: a
// faster machine is slowed more, a slower one less.
import type { Page } from 'playwright';

/** The slowdown on a machine of the reference speed (#1432). */
export const CPU_SLOWDOWN = 4;

/**
 * What `timeCpu` reads, in ms, on a machine of the reference speed: the middle
 * of CI's runners. A plain 4x read 68.7 to 73.8 s over 12 CI runs, about 71.2 s
 * in the middle once the download race (#3101) is taken off; a machine reading
 * 7.6 ms read about 72.0 s, so the middle is a little faster. Lowering this
 * makes the simulated phone faster: never a way to pass.
 */
export const REFERENCE_MS = 7;

/**
 * How far from the reference a machine may be and still stand in for it. Past
 * this the reading is likelier wrong than the machine that odd, so the
 * correction stops here.
 */
export const MOST = 2;

/** The slowdown that makes a machine reading `ms` as slow as the reference at CPU_SLOWDOWN. */
export function slowdownFor(ms: number, reference = REFERENCE_MS): number {
	if (!Number.isFinite(ms) || ms <= 0) throw new Error(`The CPU timing read ${ms} ms`);
	return CPU_SLOWDOWN * Math.min(MOST, Math.max(1 / MOST, reference / ms));
}

/**
 * A fixed piece of work, timed: the middle of 101 rounds, after a warm-up. It
 * mixes what the load's main thread does: small objects, maps and strings, and
 * matrix arithmetic over typed arrays. A string, because tsx adds helpers to
 * functions that the page does not have.
 */
const WORK_SCRIPT = `(() => {
	const size = 16 * 4096;
	const a = new Float32Array(size).map((_, i) => (i % 97) / 97);
	const out = new Float32Array(size);
	let sink = 0;
	const round = () => {
		const seen = new Map();
		for (let i = 0; i < 30000; i++) {
			const key = 'part-' + ((i * 7919) % 5000);
			const had = seen.get(key);
			if (had) had.at.push(i);
			else seen.set(key, { id: i, at: [i] });
		}
		sink += JSON.stringify([...seen.values()]).length;
		for (let pass = 0; pass < 8; pass++)
			for (let m = 0; m < size; m += 16)
				for (let r = 0; r < 4; r++)
					for (let c = 0; c < 4; c++) {
						let sum = 0;
						for (let k = 0; k < 4; k++) sum += a[m + r * 4 + k] * a[m + k * 4 + c];
						out[m + r * 4 + c] = sum;
					}
		sink += out[size - 1];
	};
	for (let i = 0; i < 10; i++) round();
	const times = [];
	for (let i = 0; i < 101; i++) {
		const from = performance.now();
		round();
		times.push(performance.now() - from);
	}
	if (!Number.isFinite(sink)) throw new Error('The CPU timing did no work');
	return times.sort((x, y) => x - y)[50];
})()`;

/** How long the fixed work takes in this page, ms. Call it before any slowdown is set. */
export function timeCpu(page: Page): Promise<number> {
	return page.evaluate<number>(WORK_SCRIPT);
}
