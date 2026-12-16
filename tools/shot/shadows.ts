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
import { resolve } from 'node:path';
import { launchChromium } from '../release/chromium.ts';
import { capture, shotDeadlineMs } from '../visual/capture.ts';
import { serveDir } from '../visual/serve.ts';
import { shotQuery } from './args.ts';
import { SCENARIOS } from './scenarios.ts';
import { SHADOW_MOMENTS, shadowReport, type Finding } from './shadowMoments.ts';

const picked = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const moments = picked.length ? picked : SHADOW_MOMENTS;
for (const name of moments)
	if (!SCENARIOS[name]) {
		console.error(`shadows: no moment "${name}" (npm run shot -- --list)`);
		process.exit(2);
	}

const served = await serveDir(resolve(import.meta.dirname, '../../dist'));
const browser = await launchChromium();
const found: Record<string, Finding[]> = {};
const broken: string[] = [];
try {
	for (const name of moments) {
		const s = SCENARIOS[name]!;
		const query = shotQuery(s.query, '', s.camera);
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
			{ probe: 'globalThis.__robotechShadowAudit?.() ?? null' }
		);
		if (!Array.isArray(shot.probed)) broken.push(`${name}: the page has no shadow audit`);
		else found[name] = shot.probed as Finding[];
		console.log(`shadows ${name}: ${Array.isArray(shot.probed) ? shot.probed.length : '?'} uncast`);
	}
} finally {
	await browser.close();
	await served.close();
}
const report = shadowReport(found);
for (const line of [...broken, ...report]) console.error(line);
if (broken.length || report.length) process.exit(1);
console.log(`shadows: every standing thing casts or says why not, over ${moments.length} moments`);
