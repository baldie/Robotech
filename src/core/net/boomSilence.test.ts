/**
 * Silence before the boom (#2741, core/audio/boomSilence) on a page that does
 * not wait (#2774): a barrage's event is the server's and the run beside it the
 * page's own prediction, ticks apart, and the silence is still the first
 * round's. Over the Worker's late pipe, and in a shared world.
 */
import { describe, expect, it } from 'vitest';
import { bigOne } from '../audio/boomSilence';
import type { Heard } from '../players/events';
import { deathless, hands } from '../players/stepWorld.checks';
import type { ServerMessage } from './messages';
import { createSharedRoom } from './mp/sharedRoom.checks';
import { record } from './mp/script.checks';
import { createPredictClient } from './predictClient';
import { createLocalServer } from './server';
import { startRun, type RunStart } from './start';
import type { Transport } from './transport';

/** The Destroid about to fire: its first round is down about two seconds in. */
const STRIKE: RunStart = {
	from: 'chase',
	speed: 120,
	stages: [{ kind: 'beacon', pose: 'strike', fireIn: 1, shot: 'hatch' }]
};

/** Of the steps the page heard rounds land in, whether each was taken for a big one. */
const silences = (heard: readonly Heard[]) =>
	heard.filter((s) => s.beacon?.landed?.length).map((s) => bigOne(s));

/** The first of the barrage's, and none of the rest. */
function onlyTheFirst(heard: readonly Heard[]) {
	const all = silences(heard);
	expect(all.length).toBeGreaterThan(1);
	expect(all).toEqual(all.map((_, i) => i === 0));
}

/** The page's own server, its replies `late` steps behind (0: before the step returns). */
function played(late: number, ticks: number): Heard[] {
	const server = createLocalServer();
	const listeners = new Set<(m: ServerMessage) => void>();
	const mail: { readonly m: ServerMessage; readonly due: number }[] = [];
	let now = 0;
	const hand = () => {
		while (mail.length && mail[0]!.due <= now) {
			const { m } = mail.shift()!;
			for (const hear of listeners) hear(m);
		}
	};
	const pipe: Transport = {
		send(message) {
			const m = server.receive(message);
			if (m) mail.push({ m: structuredClone(m), due: now + late });
			hand();
		},
		onMessage(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		close: () => listeners.clear()
	};
	const client = createPredictClient(pipe, {
		rulesMessage: (rules) => ({ kind: 'rules', rules })
	});
	const heard: Heard[] = [];
	let run = client.start(STRIKE, deathless);
	for (; now < ticks; now++) {
		hand();
		const step = client.step(run, hands(), deathless);
		run = step.run;
		heard.push(step);
	}
	return heard;
}

describe("the silence is the barrage's first round's, however late the server (#2774)", () => {
	it.each([0, 10])('its replies %i steps late', (late) => {
		onlyTheFirst(played(late, 160 + late));
	});

	it('in a shared world, for everybody in it', () => {
		const h = createSharedRoom({
			script: (_, tick) => record(tick),
			rules: deathless,
			pipe: { delay: 150 },
			world: { start: (rules) => startRun(rules, STRIKE) }
		});
		h.run(215);
		for (const p of h.pages) onlyTheFirst(p.heard);
	});
});
