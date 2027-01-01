/**
 * The lobby's page (#4494), written first: the whole way from arriving to Start
 * with a keyboard alone, a gamepad alone and a finger alone, each against a real
 * room over simulated pipes, with a friend who only watches.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMpClient, type MpClient } from '../../core/net/mp/client';
import { createManualClock } from '../../core/net/mp/clock';
import { SEAT_COLOURS } from '../../core/net/mp/colour';
import { SMALL } from '../../core/net/mp/coop.checks';
import { createRoomHost } from '../../core/net/mp/host';
import type { RoomDown, RoomUp } from '../../core/net/mp/messages';
import { createRoom } from '../../core/net/mp/room';
import { createRoomWorld } from '../../core/net/mp/roomWorld';
import { createSimTransport } from '../../core/net/mp/sim';
import { El, FakeDoc, fakePad, key, tap, type PadButton } from './fakePage.checks';
import { openLobby, type LobbyPage } from './lobby';

const GREEN = SEAT_COLOURS[2].hex;
const RED = SEAT_COLOURS[0].hex;

let doc: FakeDoc;
let pages: LobbyPage[];
beforeEach(() => {
	doc = new FakeDoc();
	pages = [];
	vi.stubGlobal('document', doc);
	vi.stubGlobal('Element', El);
	vi.stubGlobal('Node', El);
	vi.stubGlobal('requestAnimationFrame', () => 0);
	vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => {
	for (const p of pages) p.close();
	vi.unstubAllGlobals();
});

function world() {
	const clock = createManualClock();
	const again = () => createRoomWorld({ rules: SMALL });
	const host = createRoomHost(createRoom({ seed: 1, world: again(), lobby: { again } }));
	const join = (name: string): MpClient => {
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, {});
		host.connect(pipe.server);
		const client = createMpClient(pipe.client, { name });
		joined.push(client);
		return client;
	};
	const joined: MpClient[] = [];
	let now = 0;
	/** Sixty of the room's ticks a second, and the page's frames beside them. */
	const run = (ms: number) => {
		for (let t = 0; t < ms; t += 1000 / 60) {
			// Each page says it is there once a second, whatever it shows (./enterWorld).
			if (Math.floor(now / 1000) !== Math.floor((now + 1000 / 60) / 1000))
				for (const c of joined) c.keepAlive();
			now += 1000 / 60;
			clock.advance(1000 / 60);
			host.tick();
			for (const p of pages) p.frame(now);
		}
		clock.advance(0);
	};
	return { join, run };
}

/** This page in the lobby as its host, and Lisa in it too with the level loaded. */
function open({ touch = false, friends = ['Lisa'], name = '' } = {}) {
	const w = world();
	const client = w.join(name || 'Pilot');
	w.run(50);
	const others = friends.map((n) => w.join(n));
	w.run(50);
	for (const o of others) o.loaded();
	const pad = fakePad();
	const kept = new Map<string, string>(name ? [['robotech.name', name]] : []);
	const leave = vi.fn();
	const page = openLobby({
		client,
		where: 'City · wave 1',
		said: 'Wave 3 · 12,034 · 12 down · 3:05',
		store: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) },
		chat: true,
		touch: () => touch,
		pads: pad.now,
		leave
	});
	pages.push(page);
	const inGame = vi.fn();
	void page.ready().then(inGame);
	w.run(100);
	const dialog = doc.body.children[0]!;
	const press = (b: PadButton) => {
		pad.held.add(b);
		w.run(40);
		pad.held.delete(b);
		w.run(40);
	};
	const me = () => others[0]!.roster.find((r) => r.id === client.you)!;
	return { ...w, client, friend: others[0]!, dialog, page, press, inGame, leave, kept, me };
}
const focused = () => doc.activeElement!;

describe('the whole way through with one way in (#4494)', () => {
	it('a keyboard alone: a name, a colour, a phrase, a line of chat, Start', async () => {
		const p = open();
		const type = (text: string) => [...text].forEach((c) => key(doc, c));
		/** Arrows until the marker is on what says `text`. */
		const reach = (way: string, text: string) => {
			for (let i = 0; i < 12 && !focused().said.includes(text); i++) key(doc, way);
			expect(focused().said).toContain(text);
		};
		for (let i = 0; i < 8 && focused().id !== 'mp-lobby-name'; i++) key(doc, 'ArrowUp');
		expect(focused().id).toBe('mp-lobby-name');
		type('Rick');
		p.run(1000);
		expect(p.me().name).toBe('Rick');
		key(doc, 'ArrowDown');
		reach('ArrowRight', 'green');
		key(doc, 'Enter');
		p.run(100);
		expect(p.me().colour).toBe(GREEN);
		key(doc, 'ArrowDown');
		reach('ArrowRight', "Let's go!");
		key(doc, 'Enter');
		p.run(2000);
		key(doc, 'ArrowDown');
		expect(focused().id).toBe('mp-chat-field');
		type('hi');
		key(doc, 'Enter');
		p.run(2000);
		// An empty field: a number is a phrase.
		key(doc, '3');
		p.run(100);
		expect(p.friend.chat.map((l) => l.text)).toEqual(["Let's go!", 'hi', 'Hang on']);
		key(doc, 'ArrowDown');
		reach('ArrowLeft', 'Start');
		key(doc, 'Enter');
		p.run(200);
		await Promise.resolve();
		expect(p.friend.lobby).toBeNull();
		expect(p.inGame).toHaveBeenCalled();
	});

	it('a gamepad alone: letters turned for a name, a colour, a phrase, Start', async () => {
		const p = open({ name: 'AB' });
		for (let i = 0; i < 8 && focused().id !== 'mp-lobby-name'; i++) p.press('up');
		expect(focused().id).toBe('mp-lobby-name');
		// A takes hold of the name: up and down turn its letters till A lets go.
		p.press('A');
		p.press('left');
		p.press('up');
		expect(focused().value).toBe('AC');
		p.press('A');
		p.run(1000);
		expect(p.me().name).toBe('AC');
		p.press('down');
		for (let i = 0; i < 6 && !focused().said.includes('green'); i++) p.press('right');
		p.press('A');
		expect(p.me().colour).toBe(GREEN);
		p.press('down');
		for (let i = 0; i < 7 && !focused().said.includes('Hi everyone'); i++) p.press('right');
		p.press('A');
		expect(p.friend.chat.map((l) => l.text)).toEqual(['Hi everyone']);
		// Past the field it cannot type in, to Start.
		p.press('down');
		for (let i = 0; i < 3 && focused().said !== 'Start'; i++) p.press('left');
		p.press('A');
		p.run(200);
		await Promise.resolve();
		expect(p.friend.lobby).toBeNull();
		expect(p.inGame).toHaveBeenCalled();
	});

	it('touch alone: the phone’s own keyboard for the name, taps for the rest', async () => {
		const p = open({ touch: true });
		const name = p.dialog.querySelector('#mp-lobby-name');
		expect(name).not.toBeNull();
		tap(name!);
		for (const c of 'Max') key(doc, c);
		tap(p.dialog.button('green')!);
		p.run(1000);
		expect(p.me()).toMatchObject({ name: 'Max', colour: GREEN });
		tap(p.dialog.button('One more coming')!);
		p.run(100);
		expect(p.friend.chat.map((l) => l.text)).toEqual(['One more coming']);
		tap(p.dialog.button('Start')!);
		p.run(200);
		await Promise.resolve();
		expect(p.friend.lobby).toBeNull();
		expect(p.inGame).toHaveBeenCalled();
	});

	it('switching partway: the marker shows for keys and pad, and goes for a finger', () => {
		const p = open();
		const marked = () => p.dialog.dataset['marker'];
		key(doc, 'ArrowDown');
		expect(marked()).toBe('on');
		tap(p.dialog);
		expect(marked()).toBeUndefined();
		p.press('down');
		expect(marked()).toBe('on');
	});
});

describe('what the lobby shows (#4494)', () => {
	it('where it is, everybody in it as they come and go, and the last game’s score', () => {
		const p = open();
		expect(p.dialog.open).toBe(true);
		expect(p.dialog.said).toContain('City · wave 1');
		expect(p.dialog.said).toContain('Wave 3 · 12,034 · 12 down · 3:05');
		expect(p.dialog.said).toContain('Lisa');
		const max = p.join('Max');
		p.run(100);
		expect(p.dialog.said).toContain('Max');
		max.close();
		p.run(100);
		expect(p.dialog.said).not.toContain('Max');
	});

	it('a taken colour cannot be picked, and is free again once its player has changed', () => {
		const p = open();
		const blue = () => p.dialog.button('taken');
		expect(blue()?.getAttribute('aria-disabled')).toBe('true');
		tap(blue()!);
		p.run(100);
		expect(p.me().colour).toBe(RED);
		p.friend.me({ colour: GREEN });
		p.run(100);
		expect(blue()?.said).toContain('green');
	});

	it('Start is there for the host alone; a guest reads whom they wait for', () => {
		const p = open({ friends: [] });
		expect(p.dialog.said).toContain('Waiting for somebody to join');
		expect(p.dialog.button('Start')).toBeNull();
		p.run(61_000);
		expect(p.dialog.button('Start alone')).not.toBeNull();
		p.join('Lisa');
		p.run(100);
		expect(p.dialog.button('Start alone')).toBeNull();
		expect(p.dialog.button('Start')).not.toBeNull();
	});

	it('typing in it counts as being there: the host’s Start stays theirs', () => {
		const p = open();
		for (let i = 0; i < 16; i++) {
			key(doc, 'ArrowRight');
			p.run(10_000);
		}
		expect(p.friend.lobby).toMatchObject({ start: [1] });
	});

	it('it shuts once the game is on and the level in, not before', async () => {
		const p = open();
		expect(p.page.open).toBe(true);
		p.client.start();
		p.run(200);
		await Promise.resolve();
		expect(p.inGame).toHaveBeenCalled();
		p.page.close();
		expect(p.page.open).toBe(false);
		expect(doc.body.children).not.toContain(p.dialog);
	});
});

describe('leaving the lobby (#4494)', () => {
	it('only Leave leaves: Esc and a pad’s B go to it and press nothing', () => {
		const p = open();
		key(doc, 'ArrowDown');
		key(doc, 'Escape');
		expect(focused().said).toBe('Leave');
		expect(p.leave).not.toHaveBeenCalled();
		p.press('up');
		p.press('B');
		expect(focused().said).toBe('Leave');
		expect(p.leave).not.toHaveBeenCalled();
		p.press('A');
		expect(p.leave).toHaveBeenCalledOnce();
	});
});
