// `npm run shadows` (#1650): every standing, opaque thing on screen casts a
// shadow, or says why not. Steps each moment below in the built game, as
// `npm run shot` does, then runs the page's shadow audit
// (src/render/shadowPolicy.ts `auditShadows`) and fails naming every mesh
// that neither casts nor carries a reason, with the view that made it. CI
// runs it beside the visual shots (ci.yml `shadows`, under the `visual`
// check), once Tower applies the workflow hunk in PR #1663's body.
//
//   npm run build && npm run shadows [-- <moment> …]
//
// Serves ./dist on a free port, so build first.
//
// The audit reads the scene, not the picture, so nothing is drawn and no
// screenshot is taken (#2593, tools/visual/undrawn.ts). A frame is mostly one
// thread of JavaScript, so AT_ONCE moments run side by side, each in its own
// browser with its own deadline.
import { resolve } from 'node:path';
import type { Browser } from 'playwright';
import { launchChromium } from '../release/chromium.ts';
import { capture, shotDeadlineMs } from '../visual/capture.ts';
import { serveDir } from '../visual/serve.ts';
import { shotQuery } from './args.ts';
import { SCENARIOS } from './scenarios.ts';
import { SHADOW_MOMENTS, shadowReport, type Finding } from './shadowMoments.ts';

/** Moments stepped side by side: CI's runner has four cores (#2593). */
const AT_ONCE = 2;

/**
 * How long a moment waits for the scene's loads. Undrawn frames go by too fast
 * to cover for a late one, so the wait is long and a scene still loading at its
 * end fails: the audit would pass by not seeing what had yet to arrive.
 */
const SETTLE_MS = 60_000;

/** The audit's findings, and how many meshes the city's scene holds: a sudden drop in the log is a hollow audit. */
const PROBE = `(async () => ({
	found: (await globalThis.__robotechShadowAudit?.()) ?? null,
	meshes: globalThis.__robotechShadows?.scene.meshes.length
}))()`;

const picked = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const moments = picked.length ? picked : SHADOW_MOMENTS;
for (const name of moments)
	if (!SCENARIOS[name]) {
		console.error(`shadows: no moment "${name}" (npm run shot -- --list)`);
		process.exit(2);
	}

const served = await serveDir(resolve(import.meta.dirname, '../../dist'));
const found: Record<string, Finding[]> = {};
const broken: string[] = [];

async function audit(browser: Browser, name: string): Promise<void> {
	const s = SCENARIOS[name]!;
	const query = shotQuery(s.query, '', s.camera);
	const from = Date.now();
	const shot = await capture(
		browser,
		served.url,
		{
			name,
			about: s.about,
			query,
			frame: s.frame,
			...(s.frameMs ? { frameMs: s.frameMs } : {}),
			...(s.steps ? { steps: s.steps } : {}),
			...(s.device ? { device: s.device } : {})
		},
		shotDeadlineMs(s),
		{ probe: PROBE, undrawn: true, settleMs: SETTLE_MS }
	).catch((cause: unknown) => {
		throw new Error(`shadows ${name}: the capture failed`, { cause });
	});
	const { found: list, meshes } = shot.probed as { found: Finding[] | null; meshes?: number };
	if (!list) broken.push(`${name}: the page has no shadow audit`);
	else found[name] = list;
	for (const what of shot.unsettled)
		broken.push(`${name}: ${what} still loading after ${SETTLE_MS / 1000} s, so not audited`);
	const seconds = Math.round((Date.now() - from) / 1000);
	console.log(
		`shadows ${name}: ${list?.length ?? '?'} uncast${meshes ? ` of ${meshes} meshes` : ''} (${seconds} s)`
	);
}

const queue = [...moments];
const browsers: Browser[] = [];
try {
	await Promise.all(
		Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
			const browser = await launchChromium();
			browsers.push(browser);
			for (let name = queue.shift(); name; name = queue.shift()) await audit(browser, name);
		})
	);
} finally {
	await Promise.all(browsers.map((browser) => browser.close()));
	await served.close();
}
const report = shadowReport(found);
for (const line of [...broken, ...report]) console.error(line);
if (broken.length || report.length) process.exit(1);
console.log(`shadows: every standing thing casts or says why not, over ${moments.length} moments`);
