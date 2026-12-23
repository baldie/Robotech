/** Stub (#2432): the client that does not wait. */
import { SOLO, type PlayerId } from '../players/id';
import { createWorld } from '../players/world';
import type { RunRules } from '../run';
import type { ClientMessage, LocalSync } from './messages';
import { startRun } from './start';
import type { NetClient, Transport } from './transport';
import { viewOf } from './view';

export interface PredictClientOptions {
	readonly rulesMessage: (rules: RunRules) => ClientMessage | LocalSync;
	readonly me?: PlayerId;
}

export function createPredictClient(
	transport: Transport,
	options: PredictClientOptions
): NetClient {
	const me = options.me ?? SOLO;
	return {
		start: (start, rules) => viewOf(createWorld(startRun(rules, start), me), me, rules),
		step: (run) => ({ run, contact: null, hit: null }),
		act: (run) => run,
		clear() {},
		tick: 0,
		record: null,
		close: () => transport.close()
	};
}
