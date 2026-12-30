// `npm run timings:cost [-- --phone] [--reps 3] [--seconds 12]` (#3864): what
// recording David's sessions costs the game it times. It flies the trend's
// seeded route (route.ts) with the recorder off and on, turn about, and prints
// each flight's real frame times: the difference should sit inside the spread
// of one arm. `npm run build` first. It records and sends nothing (`?timings=dry`).
import { resolve } from 'node:path';
import { isPart } from '../../src/core/timings/part.ts';
import { launchChromium } from '../release/chromium.ts';
import { serveDir } from '../visual/serve.ts';
import { DEFAULT_ROUTE, flyRoute } from './route.ts';

const arg = (name: string, fallback: number) => {
	const i = process.argv.indexOf(`--${name}`);
	return i >= 0 ? Number(process.argv[i + 1]) : fallback;
};
const phone = process.argv.includes('--phone');
const reps = arg('reps', 3);
const seconds = arg('seconds', 12);
const at = (xs: readonly number[], q: number) =>
	[...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))]!;

const served = await serveDir(resolve('dist'));
const browser = await launchChromium();
const arms = { off: [] as number[][], dry: [] as number[][] };
try {
	for (let n = 0; n < reps; n++)
		for (const timings of n % 2 ? (['dry', 'off'] as const) : (['off', 'dry'] as const)) {
			const flown = await flyRoute(browser, served.url, {
				...DEFAULT_ROUTE,
				seconds,
				// Small, so the software renderer's own time does not bury the recorder's.
				viewport: { width: 480, height: 270 },
				phone,
				timings
			});
			if (isPart(flown.session) !== (timings === 'dry'))
				throw new Error(`the recorder was not ${timings}: ${JSON.stringify(flown.session)}`);
			arms[timings].push(flown.frameMs);
			console.log(
				`${phone ? 'phone' : 'pc'} ${timings === 'dry' ? 'on ' : 'off'} ${flown.frameMs.length} frames: median ${at(flown.frameMs, 0.5).toFixed(1)} ms, p95 ${at(flown.frameMs, 0.95).toFixed(1)} ms`
			);
		}
} finally {
	await browser.close();
	await served.close();
}
for (const q of [0.5, 0.95]) {
	const of = (runs: number[][]) => runs.map((r) => at(r, q));
	const range = (xs: number[]) => `${Math.min(...xs).toFixed(1)} to ${Math.max(...xs).toFixed(1)}`;
	console.log(
		`${q === 0.5 ? 'median' : 'p95'}: off ${range(of(arms.off))} ms, on ${range(of(arms.dry))} ms`
	);
}
