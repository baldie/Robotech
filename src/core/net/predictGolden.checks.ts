/**
 * Single player's golden scripts through the prediction co-op plays on (#2432):
 * each played by a predictor (./predict) and a server of its own, everything
 * between them copied and the answers late. Shared by a test (a few scripts, a
 * short prefix) and `predict.sweep.test.ts` (all of them).
 */
import { handsOf, rulesOf, type Script } from '../golden.checks';
import { SOLO } from '../players/id';
import { createWorld } from '../players/world';
import { stepReads, type Run } from '../run';
import { sampleInput } from './input';
import { createPredictor, type Drift } from './predict';
import { createLocalServer } from './server';
import { startRun } from './start';
import { viewOf } from './view';

export interface Predicted {
	/** The run as the page draws it: its last step is a prediction. */
	readonly run: Run;
	/** The run as the server has it. */
	readonly truth: Run;
	readonly drift: Drift;
}

/** `script`'s rules as a shared world has them: no mission text, which is single player's (#4103). */
const rulesFor = (script: Script) => ({ ...rulesOf(script), nudge: false });

/** `script` for `ticks`, each answer heard `late` steps after the next one (0: before the next step). */
export function predicted(script: Script, ticks: number, late = 0): Predicted {
	const server = createLocalServer();
	server.receive({ kind: 'rules', rules: rulesFor(script) });
	const rules = rulesFor(script);
	const client = createPredictor();
	const world = createWorld(startRun(rules, script.start));
	const seq = client.begin(viewOf(world, SOLO, rules), rules);
	const answers = [structuredClone(server.receive({ kind: 'start', start: script.start }))!];
	const device = handsOf(script, () => client.run);
	for (let t = 1; t <= ticks; t++) {
		while (answers.length > late) {
			const said = answers.shift()!;
			if (said.kind === 'view') client.take({ through: { seq }, view: said.view });
			else client.take({ through: { tick: said.tick }, view: said.step.run });
		}
		client.settle();
		device.beat(t);
		const input = sampleInput(device.input, t, stepReads(client.run, rules));
		client.step(input, rules);
		answers.push(structuredClone(server.receive({ kind: 'input', input: structuredClone(input) })));
	}
	return { run: client.run, truth: server.run!, drift: client.drift };
}
