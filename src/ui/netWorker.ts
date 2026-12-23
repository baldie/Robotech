/**
 * Single player's server in a Web Worker (#2432, `?netpipe=worker`; Decision
 * 0019), and the page's client of it, which does not wait. Its own chunk: a
 * page on the loopback fetches neither this nor the Worker.
 */
import { createPortTransport, type Port } from '../core/net/port';
import { createPredictClient } from '../core/net/predictClient';
import type { NetClient } from '../core/net/transport';
import { createWorldMessages, type BuiltFrom } from '../core/net/worldMessage';
import type { RunRules } from '../core/run';

/**
 * `builtFrom`: what the page built `rules` from, for the Worker to build its own.
 * Rejects when the Worker will not load, for the page to stay on the loopback.
 */
export async function openWorkerClient(
	builtFrom: (rules: RunRules) => BuiltFrom
): Promise<NetClient> {
	const worker = new Worker(new URL('../core/net/server.worker.ts', import.meta.url), {
		type: 'module',
		name: 'robotech-server'
	});
	await whenReady(worker);
	// One that throws later is a crash like the page's own (src/ui/crash/catcher).
	worker.addEventListener('error', (e) =>
		reportError(e.error ?? new Error(`The background server: ${e.message}`))
	);
	const worldMessage = createWorldMessages();
	return createPredictClient(createPortTransport(worker as unknown as Port), {
		rulesMessage: (rules) => worldMessage(builtFrom(rules))
	});
}

/** Once `worker` has loaded and said so (core/net/server.worker); rejects if it fails first. */
export function whenReady(worker: Worker): Promise<void> {
	return new Promise((ready, fail) => {
		worker.addEventListener(
			'error',
			(e) => fail(new Error(`The background server did not load: ${e.message ?? ''}`)),
			{ once: true }
		);
		worker.addEventListener('message', () => ready(), { once: true });
	});
}
