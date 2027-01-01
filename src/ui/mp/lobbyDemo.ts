/**
 * A lobby with nobody real in it (#4494, `?mplobbydemo=alone|three`, debug:
 * capture and a11y only): the page itself (./lobby) over scripted players, so a
 * shot or the a11y check sees it with no server. Name, colour and chat work.
 */
import { SEAT_COLOURS } from '../../core/net/mp/colour';
import type { LobbyInfo, RosterEntry } from '../../core/net/mp/messages';
import { phraseText } from '../../core/net/mp/phrases';
import { openLobby, type LobbyClient, type LobbyPage } from './lobby';

const SEATS: readonly RosterEntry[] = ['Rick', 'Lisa', 'Max'].map((name, i) => ({
	id: i + 1,
	name,
	colour: SEAT_COLOURS[i]!.hex
}));
const SAID: readonly [number, string][] = [
	[2, 'Hi everyone'],
	[3, 'One more coming'],
	[2, "I'm ready"]
];

export function openLobbyDemo(players: 'alone' | 'three', touch: () => boolean): LobbyPage {
	const alone = players === 'alone';
	let roster = alone ? SEATS.slice(0, 1) : SEATS;
	const lobby: LobbyInfo = { host: 1, loaded: alone ? [1] : [1, 2], start: alone ? [] : [1] };
	const line = (from: number, text: string, seq: number) => {
		const { name, colour } = roster.find((r) => r.id === from)!;
		return { seq, from, name, colour, text };
	};
	let chat = alone ? [] : SAID.map(([from, text], i) => line(from, text, i + 1));
	const say = (text: string) => {
		chat = [...chat, line(1, text, chat.length + 1)].slice(-8);
	};
	const client: LobbyClient = {
		you: 1,
		get roster() {
			return roster;
		},
		lobby,
		idleWarning: null,
		onLobby: () => () => {},
		me(look) {
			roster = roster.map((r) => (r.id === 1 ? { ...r, ...look } : r));
		},
		loaded() {},
		here() {},
		start() {},
		suspend() {},
		say,
		get chat() {
			return chat;
		},
		slowed: 0,
		phrase: (id) => say(phraseText(id) ?? ''),
		typing() {}
	};
	const page = openLobby({
		client,
		where: 'City · wave 1',
		store: { getItem: () => 'Rick', setItem() {} },
		chat: true,
		touch,
		pads: () => [],
		leave: () => page.close()
	});
	void page.ready();
	return page;
}
