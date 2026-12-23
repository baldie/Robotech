/**
 * The local server (#835): the one authoritative sim, stepping the run on the
 * fixed tick from the client's input records. What it keeps is a `World`
 * (core/players/world), in single player with one player; it runs in the
 * player's own browser; multiplayer will run the same module on Node.
 *
 * Slice 1 runs it on the page's thread (core/net/transport `createLoopback`).
 */
import {
	actSeat,
	clearSeat,
	createWorld,
	seatOf,
	SOLO,
	stepWorld,
	type World
} from '../players/world';
import type { Run, RunRules } from '../run';
import { startRun } from './start';
import { createLatches, handsOnly, latch, replayInput } from './input';
import type { buildCityRules } from './cityRules';
import { buildSpaceRules, type GuardianCode } from './rules';
import { ownHash } from './own';
import { viewOf } from './view';
import {
	PRESSES,
	type ClientMessage,
	type LocalSync,
	type Press,
	type ServerMessage,
	type TickMessage
} from './messages';

export interface LocalServer {
	/** One message in; the player's view out for a step, a start or an act (#2431), nothing for the rest. */
	receive(message: Extract<ClientMessage, { kind: 'input' }>): TickMessage;
	receive(message: ClientMessage | LocalSync): ServerMessage | null;
	/** The run as the server holds it, null until the first `start`. */
	readonly run: Run | null;
	/** The world it steps (#2427), null until the first `start`. */
	readonly world: World | null;
	readonly rules: RunRules | null;
	/** The presses latched that no step has read yet. */
	readonly latched: readonly Press[];
	/** Ticks stepped. */
	readonly tick: number;
}

export interface ServerOptions {
	/**
	 * Guardian's code, for rules built from `world` data whose run transforms
	 * (#905). Absent or null: the craft built from data is a fighter only.
	 */
	readonly guardian?: GuardianCode | null;
	/**
	 * The city's rules builder (core/net/cityRules, #835 slice 4), handed in so
	 * a server that never goes to the city (the page's loopback, whose rules
	 * the page syncs) never loads the city. Absent: `world` city data is refused.
	 */
	readonly city?: typeof buildCityRules;
	/**
	 * Send the foes' whole minds (core/net/view): the AI editor (`?aiedit`)
	 * reads them. Never set by a hosted server.
	 */
	readonly minds?: boolean;
	/** Send the exact hash of the player's record every this many ticks (#2432): the tests' desync check. */
	readonly hashEvery?: number;
}

export function createLocalServer(options: ServerOptions = {}): LocalServer {
	let world: World | null = null;
	/** The run `world` is to its one player (#2427), as last stepped. Never sent: `sent` is. */
	let run: Run | null = null;
	let rules: RunRules | null = null;
	let tick = 0;
	/** Each seat's own (#2429): the pipe says whose a message is, and this pipe has one. */
	const latches = createLatches();
	/** What its one player is sent of the world now (#2431, core/net/view). */
	const sent = () => viewOf(world!, SOLO, rules!, { minds: !!options.minds });
	function receive(message: Extract<ClientMessage, { kind: 'input' }>): TickMessage;
	function receive(message: ClientMessage | LocalSync): ServerMessage | null;
	function receive(message: ClientMessage | LocalSync): ServerMessage | null {
		switch (message.kind) {
			case 'rules':
				rules = message.rules;
				return null;
			case 'world':
				if (message.world.world === 'city') {
					if (!options.city) throw new Error('local server: no city rules builder');
					rules = options.city(message.world, options.guardian ?? null, {
						plan: message.plan
					});
				} else rules = buildSpaceRules(message.world, options.guardian ?? null);
				return null;
			case 'start':
				if (!rules) throw new Error('local server: a start before the rules');
				world = createWorld(startRun(rules, message.start));
				run = seatOf(world, SOLO);
				return { kind: 'view', view: sent() };
			case 'clear':
				latches.clear(SOLO);
				// ...and a press half held on the run (#2430): it is no tap and no hold after this.
				if (world?.players[SOLO]?.presses) {
					world = clearSeat(world, SOLO);
					run = seatOf(world, SOLO);
				}
				return null;
			case 'act':
				if (!world || !rules) throw new Error('local server: an act before the run and rules');
				world = actSeat(world, SOLO, message.act, rules);
				run = seatOf(world, SOLO);
				return { kind: 'view', view: sent() };
			case 'input': {
				if (!world || !rules) throw new Error('local server: input before the run and rules');
				const pending = latches.of(SOLO);
				latch(pending, message.input);
				// Only what hands make (#1977): a real stick never leaves these ranges.
				const hands = replayInput(pending, handsOnly(message.input));
				const out = stepWorld(world, { [SOLO]: hands }, rules);
				world = out.world;
				const step = out.steps[SOLO]!;
				run = step.run;
				tick++;
				const { held } = step;
				const hashed = !!options.hashEvery && tick % options.hashEvery === 0;
				return {
					kind: 'tick',
					tick: message.input.tick,
					step: { run: sent(), ...(held ? { held } : {}), events: out.events },
					...(hashed ? { hash: ownHash(run) } : {})
				};
			}
		}
	}
	return {
		receive,
		get run() {
			return run;
		},
		get world() {
			return world;
		},
		get rules() {
			return rules;
		},
		get latched() {
			return PRESSES.filter((p) => latches.of(SOLO).pending.has(p));
		},
		get tick() {
			return tick;
		}
	};
}
