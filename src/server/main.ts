/**
 * `npm run mp:server` (#1799): the multiplayer server on its pinned port
 * (core/net/host `MP_SERVER_PORT`), for development and for phase 1b's two
 * machines. A host that names its own port (`PORT`, as Cloud Run does, #1586)
 * gets that one. `MP_ORIGINS` adds allowed origins, comma separated: a second
 * machine on the same network opening the game from this one's dev server.
 * No page joins it since the multiplayer tracer switch was deleted (#1880 A,
 * #1898); a later phase brings its own switch. Until then `pickMpHost`
 * (core/net/host) names the address: ws://localhost:4188 in development, the
 * Cloud Run relay in a production build (#2044), or a second machine's
 * `?mpserver=ws://<this machine's LAN address>:4188`.
 *
 * The high-score board (#1589, src/server/scores) is kept in `HISCORES_FILE`
 * when the host names one, and Earth's (#2906) and David's
 * sessions for Mach (#3864, src/server/timings) beside it, otherwise in memory until the process ends.
 */
import process from 'node:process';
import { MP_SERVER_PORT } from '../core/net/host';
import { startMpServer } from './host';
import { earthFile, fileStore, speed8File, speedFile } from './scores';
import { folderFiles, timingsFolder } from './timings';

const port = Number(process.env['PORT']) || MP_SERVER_PORT;
const origins = (process.env['MP_ORIGINS'] ?? '')
	.split(',')
	.map((o) => o.trim())
	.filter(Boolean);
const file = process.env['HISCORES_FILE']?.trim();
const server = await startMpServer({
	port,
	origins,
	...(file && {
		scores: fileStore(file),
		earthScores: fileStore(earthFile(file)),
		speedScores: fileStore(speedFile(file)),
		speed8Scores: fileStore(speed8File(file)),
		timings: folderFiles(timingsFolder(file))
	})
});
console.log(`Multiplayer server on ws://localhost:${server.port} (Ctrl+C stops it)`);
if (origins.length) console.log(`Also allowing: ${origins.join(', ')}`);
console.log(file ? `High scores kept in ${file}` : 'High scores kept in memory (no HISCORES_FILE)');
const stop = () => void server.close().then(() => process.exit(0));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
