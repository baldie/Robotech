/**
 * Single player's server in a Web Worker (#2432, `?netpipe=worker`; Decision
 * 0019), and the page's client of it, which does not wait. Its own chunk: a
 * page on the loopback fetches neither this nor the Worker.
 */
import { createPortTransport, type Port } from '../core/net/port';
import { createPredictClient } from '../core/net/predictClient';
import type { RulesData } from '../core/net/rules';
import type { NetClient } from '../core/net/transport';
import type { RunRules } from '../core/run';

/** `dataOf`: what the page built `rules` from, for the Worker to build its own. */
export function openWorkerClient(dataOf: (rules: RunRules) => RulesData): NetClient {
	const worker = new Worker(new URL('../core/net/server.worker.ts', import.meta.url), {
		type: 'module',
		name: 'robotech-server'
	});
	return createPredictClient(createPortTransport(worker as unknown as Port), {
		rulesMessage: (rules) => ({ kind: 'world', world: dataOf(rules) })
	});
}

export function whenReady(_worker: Worker): Promise<void> {
	return Promise.resolve();
}
