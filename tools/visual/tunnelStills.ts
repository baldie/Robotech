// Stills inside the road tunnel (#1085), from the `intunnel` and `tunnel`
// capture poses, stepped on the visual check's fake clock. For a PR, not CI:
//
//   npm run build && npx tsx tools/visual/tunnelStills.ts <out-dir> [pose …]
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launchChromium } from '../release/chromium.ts';
import { capture } from './capture.ts';
import { serveDir } from './serve.ts';

const [out = 'test-results/tunnel', ...asked] = process.argv.slice(2);
const poses = asked.length ? asked : ['intunnel', 'tunnel'];
await mkdir(out, { recursive: true });
const served = await serveDir('dist');
const browser = await launchChromium();
try {
	for (const at of poses) {
		const { png, errors } = await capture(browser, served.url, {
			name: at,
			about: at,
			query: `biome=city&cityseed=5&intro=0&at=${at}`,
			frame: 30
		});
		await writeFile(join(out, `${at}.png`), png);
		console.log(at, errors.length ? errors.join(' | ') : 'ok');
	}
} finally {
	await browser.close();
	await served.close();
}
