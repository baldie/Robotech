// Stills of the Destroid strike's cutscene (#1030), one per shot, from the
// `cut` capture pose (core/beacon/pose `?beaconpose=cut&beaconcut=<shot>`),
// stepped on the visual check's fake clock. For a PR or a card, not CI:
//
//   npm run build && npx tsx tools/visual/cutStills.ts <out-dir> [shot …]
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launchChromium } from '../release/chromium.ts';
import { capture } from './capture.ts';
import { serveDir } from './serve.ts';

const [out = 'test-results/cut', ...asked] = process.argv.slice(2);
const shots = asked.length ? asked : ['hatch', 'lift', 'fire', 'cross', 'impact', 'down'];
await mkdir(out, { recursive: true });
const served = await serveDir('dist');
const browser = await launchChromium();
try {
	for (const shot of shots) {
		const query = `biome=city&cityseed=5&intro=0&at=chase&beacon=on&beaconpose=cut&beaconcut=${shot}`;
		const { png, errors } = await capture(browser, served.url, {
			name: shot,
			about: shot,
			query,
			frame: 30
		});
		await writeFile(join(out, `${shot}.png`), png);
		console.log(shot, errors.length ? errors.join(' | ') : 'ok');
	}
} finally {
	await browser.close();
	await served.close();
}
