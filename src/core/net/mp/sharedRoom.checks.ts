/**
 * A hosted room that steps one world (#2434) and the pages in it, each the
 * page's real client (./sharedClient) on its own simulated pipe, JSON both
 * ways, all on one manual clock: what the shared world's tests play.
 */
import { expect } from 'vitest';
import type { Heard } from '../../players/events';
import type { Run, RunRules } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import type { InputRecord } from '../messages';
import { exact } from '../own';
import { OPEN_AIR } from '../predict.checks';
import type { Snapshot } from '../snapshots';
import { startRun } from '../start';
import type { View } from '../view';
import { createMpClient, type MpClient } from './client';
import { createManualClock } from './clock';
import { createRoomHost } from './host';
import type { RoomDown, RoomUp } from './messages';
import { createRoom, type RoomOptions } from './room';
import { PLAIN_SCREEN } from './roomSight';
import { createRoomWorld, type RoomWorldOptions } from './roomWorld';
import { createSharedClient, type SharedClient } from './sharedClient';
import { createSimTransport, type Link, type SimOptions } from './sim';

export const deck = (rules: RunRules): Run =>
	startRun(rules, { from: 'deck', speed: 120, stages: [] });

export interface SharedOptions {
	readonly players?: number;
	readonly pipe?: SimOptions;
	readonly rules?: RunRules;
	readonly world?: Partial<RoomWorldOptions>;
	readonly room?: RoomOptions;
	/** What page `i`'s hands do on its tick; null while it does not step. */
	readonly script: (player: number, tick: number) => InputRecord | null;
	/** A page that does not step still says it is there: false for one gone quite silent. */
	readonly alive?: boolean;
	/** Ticks the pages take over their cities, saying nothing. */
	readonly slow?: number;
	/** Pages that go into the world only after so many ticks of play, by page (#3037). */
	readonly late?: Readonly<Record<number, number>>;
	/** Pages whose connection is lost after so many ticks of play, by page: the room holds their seats (#3031). */
	readonly lost?: Readonly<Record<number, number>>;
	/** Hears every snapshot the room sends page `i`. */
	readonly sent?: (page: number, snap: Snapshot) => void;
}

export interface SharedPage {
	readonly mp: MpClient;
	readonly client: SharedClient;
	/** The run the page draws; null before it is in the world. */
	readonly run: View | null;
	readonly heard: readonly Heard[];
	/** Whole snapshots, and all of them, as they came off the wire. */
	readonly keyframes: number;
	readonly snaps: number;
	/** Snapshots that were not, to the last field, what the room had of this player at that tick. */
	readonly wrong: number;
}

const json = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** `link`, its messages JSON as a WebSocket's are. */
const asText = <O, I>(link: Link<O, I>): Link<O, I> => ({
	...link,
	send: (m) => link.send(json(m)),
	get open() {
		return link.open;
	}
});

export function createSharedRoom(options: SharedOptions) {
	const rules = options.rules ?? OPEN_AIR;
	const clock = createManualClock();
	const lossy = (options.pipe?.drop ?? 0) > 0 || !!options.pipe?.reorder;
	const inside = createRoomWorld({ rules, start: deck, lossy, ...options.world });
	const room = createRoom({ seed: 1, ...options.room, world: inside });
	const host = createRoomHost(room);
	const said = new Map<string, string>();
	const pages = Array.from({ length: options.players ?? 2 }, (_, i) => {
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, {
			...options.pipe,
			// Counted from when play begins, below.
			stalls: (options.pipe?.stalls ?? []).map((s) => ({ ...s, at: s.at + 1000 })),
			...(options.lost?.[i] ? { disconnectAt: 1000 + (options.lost[i] * 1000) / 60 } : {}),
			seed: 7919 + i * 104729
		});
		const count = { keyframes: 0, snaps: 0, wrong: 0 };
		const server = asText(pipe.server);
		host.connect({
			...server,
			send(m) {
				if (m.kind === 'world') {
					count.snaps++;
					options.sent?.(i, m.snap);
					if (m.snap.base === null) count.keyframes++;
					said.set(`${i} ${m.snap.tick}`, exact(json(inside.truth(mp.you!))));
				}
				server.send(m);
			}
		});
		const mp = createMpClient(asText(pipe.client), { name: `Pilot ${i + 1}` });
		return { mp, count, heard: [] as Heard[], run: null as View | null, tick: 0, at: i };
	});
	// Everybody is seated before anybody goes in.
	clock.advance(1000);
	for (let t = 0; t < (options.slow ?? 0); t++) host.tick();
	const enter = (p: (typeof pages)[number]) => {
		const client = createSharedClient(p.mp, {
			rules,
			screen: () => PLAIN_SCREEN,
			taken(tick, view) {
				if (said.get(`${p.at} ${tick}`) !== exact(view)) p.count.wrong++;
			}
		});
		expect(client, 'a client of the shared world').not.toBeNull();
		return client!;
	};
	const late = options.late ?? {};
	const clients: (SharedClient | null)[] = pages.map((p, i) => (late[i] ? null : enter(p)));
	let frame = 0;
	const step = () => {
		pages.forEach((p, i) => {
			if (frame === late[i]) clients[i] = enter(p);
			const client = clients[i];
			if (!client?.entries) {
				if (frame % 10 === 0) p.mp.keepAlive();
				return;
			}
			p.run ??= client.start({ from: 'deck', speed: 0, stages: [] }, rules);
			const record = options.script(i, p.tick);
			if (record) {
				const device = createLatch();
				latch(device, record);
				const out = client.step(p.run, replayInput(device, record), rules);
				p.run = out.run;
				p.heard.push(out);
			} else if (options.alive !== false && frame % 60 === 0) p.mp.keepAlive();
			p.tick++;
		});
		host.tick();
		frame++;
		clock.at(1000 + ((frame + 1) * 1000) / 60, step);
	};
	clock.at(1000 + 1000 / 60, step);
	return {
		room,
		inside,
		rules,
		clock,
		pages: pages.map((p, i): SharedPage => ({
			mp: p.mp,
			get client() {
				return clients[i]!;
			},
			get run() {
				return p.run;
			},
			heard: p.heard,
			get keyframes() {
				return p.count.keyframes;
			},
			get snaps() {
				return p.count.snaps;
			},
			get wrong() {
				return p.count.wrong;
			}
		})),
		/** Page `i` starts its run again (the pad, R). */
		again(i: number) {
			const p = pages[i]!;
			p.run = clients[i]!.start({ from: 'deck', speed: 0, stages: [] }, rules);
		},
		/** Page `i`'s menu opens: its stick lets go. */
		letGo(i: number) {
			const p = pages[i]!;
			p.run = clients[i]!.act(p.run!, { kind: 'suspend' }, rules);
		},
		run: (ticks: number) => clock.advance((ticks * 1000) / 60)
	};
}
