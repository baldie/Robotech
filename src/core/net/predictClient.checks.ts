/**
 * Single player's golden scripts through the client that does not wait (#2432):
 * shared by its test (a few scripts, a short prefix) and its sweep (all of them).
 */
import { expect } from 'vitest';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { handsOf, rulesOf, SCRIPTS, type Script } from '../golden.checks';
import * as foot from '../onfoot';
import type { Heard } from '../players/events';
import type { Run, RunRules } from '../run';
import { cityRulesData, spaceRulesData } from './rules';
import type { ServerMessage } from './messages';
import { createPortTransport, servePort, type Port, type PortEvent } from './port';
import { createPredictClient } from './predictClient';
import { createLocalServer, type LocalServer } from './server';
import { createLoopback, createNetClient, type NetClient, type Transport } from './transport';

/** Both ends of a channel that copies, as a Worker's does, and delivers only when told. */
export function channel() {
	type Hear = (event: PortEvent) => void;
	const ends = [new Set<Hear>(), new Set<Hear>()];
	type Mail = { to: Set<Hear>; data: unknown; age: number }[];
	const mails: Mail[] = [[], []];
	const port = (mine: Set<Hear>, far: Set<Hear>, mail: Mail): Port => ({
		postMessage: (message) => void mail.push({ to: far, data: structuredClone(message), age: 0 }),
		addEventListener: (_, listener) => void mine.add(listener),
		removeEventListener: (_, listener) => void mine.delete(listener)
	});
	const [asked, answered] = mails as [Mail, Mail];
	const hand = (mail: Mail, late: number) => {
		while (mail.length && mail[0]!.age >= late) {
			const m = mail.shift()!;
			for (const hear of [...m.to]) hear({ data: m.data });
		}
	};
	return {
		page: port(ends[0]!, ends[1]!, asked),
		worker: port(ends[1]!, ends[0]!, answered),
		/** One step goes by: what was asked arrives, and the answers posted `late` steps ago. */
		deliver(late = 0) {
			for (const m of answered) m.age++;
			hand(asked, 0);
			hand(answered, late);
		}
	};
}

const data = (script: Script) =>
	script.world === 'space'
		? spaceRulesData('')
		: cityRulesData('?cityseed=4242', { seed: 4242, lowPower: false, arrival: !script.visit });

export interface Played {
	readonly server: LocalServer;
	readonly client: NetClient;
	readonly heard: readonly Heard[];
	readonly run: Run;
}

function through(
	script: Script,
	ticks: number,
	server: LocalServer,
	client: NetClient,
	rules: RunRules,
	after: (tick: number) => void
): Played {
	let run = client.start(script.start, rules);
	const device = handsOf(script, () => run);
	const heard: Heard[] = [];
	for (let t = 1; t <= ticks; t++) {
		device.beat(t);
		const step = client.step(run, device.input, rules);
		run = step.run;
		heard.push(step);
		after(t);
	}
	return { server, client, heard, run };
}

/** Over the page's own loopback: with the client that waits, or the one that does not. */
export function overLoopback(script: Script, ticks: number, waits: boolean): Played {
	const server = createLocalServer();
	const pipe: Transport = createLoopback(server);
	const client = waits
		? createNetClient(pipe)
		: createPredictClient(pipe, { rulesMessage: (rules) => ({ kind: 'rules', rules }) });
	return through(script, ticks, server, client, rulesOf(script), () => {});
}

/** Across a Worker's channel, its replies `late` steps behind (0: before the next step). */
export function overWorker(script: Script, ticks: number, late = 0): Played {
	const built = rulesOf(script);
	const server = createLocalServer({
		guardian: { core: { stepGuardian }, view: { gunAim }, foot },
		city: () => built
	});
	const { page, worker, deliver } = channel();
	servePort(worker, server);
	const client = createPredictClient(createPortTransport(page), {
		rulesMessage: () => ({ kind: 'world', world: data(script) })
	});
	return through(script, ticks, server, client, rulesOf(script), () => deliver(late));
}

/** A transport the test answers for. */
export function byHand() {
	const listeners = new Set<(m: ServerMessage) => void>();
	const server = createLocalServer();
	const replies: ServerMessage[] = [];
	const transport: Transport = {
		send(message) {
			const reply = server.receive(message);
			if (reply) replies.push(structuredClone(reply));
		},
		onMessage(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		close: () => listeners.clear()
	};
	return {
		transport,
		server,
		replies,
		/** Delivers what waits, as `change` has it. */
		deliver(change: (m: ServerMessage) => ServerMessage = (m) => m) {
			for (const m of replies.splice(0)) for (const l of listeners) l(change(m));
		}
	};
}

/** A script played by the client that waits and by the one that does not: the same views, the same things heard. */
export function sameAsWaiting(name: string) {
	const script = SCRIPTS.find((s) => s.name === name)!;
	const waits = overLoopback(script, 60, true);
	const goes = overLoopback(script, 60, false);
	expect(goes.heard).toHaveLength(60);
	goes.heard.forEach((h, t) => expect(h, `step ${t}`).toEqual(waits.heard[t]));
	expect(goes.client.drift?.corrections).toBe(0);
	expect(goes.client.drift?.snaps).toBeGreaterThanOrEqual(60);
}
