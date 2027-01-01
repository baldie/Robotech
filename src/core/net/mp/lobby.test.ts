/**
 * The lobby's rules (#4494; multiplayer spec section 6.4), written first: who is
 * the host, who may press Start and when, and whom the first wave waits for.
 */
import { describe, expect, it } from 'vitest';
import {
	begins,
	LOBBY_TIMES,
	lobbyInfo,
	mayStart,
	newLobby,
	pressStart,
	stepLobby,
	type Lobby,
	type LobbySeat
} from './lobby';

const S = 60;
const seat = (id: number, over: Partial<LobbySeat> = {}): LobbySeat => ({
	id,
	here: true,
	activeAt: 0,
	loaded: true,
	...over
});
/** A lobby these have been in since tick 0. */
const since = (seats: readonly LobbySeat[], lobby: Lobby = newLobby()) =>
	stepLobby(lobby, seats, 0);

describe('who is the host (#4494)', () => {
	it('is whoever came first, and stays so as others come', () => {
		const one = since([seat(1)]);
		expect(one.host).toBe(1);
		expect(stepLobby(one, [seat(1), seat(2)], 10).host).toBe(1);
	});

	it('passes to whoever has waited longest once they have left', () => {
		const three = since([seat(1), seat(2), seat(3)]);
		expect(stepLobby(three, [seat(2), seat(3)], 10).host).toBe(2);
	});

	it('is kept for one whose connection dropped, as their seat is', () => {
		const two = since([seat(1), seat(2)]);
		expect(stepLobby(two, [seat(1, { here: false }), seat(2)], 10).host).toBe(1);
	});

	it('passes over one whose connection is gone to somebody who is there', () => {
		const three = since([seat(1), seat(2), seat(3)]);
		expect(stepLobby(three, [seat(2, { here: false }), seat(3)], 10).host).toBe(3);
	});
});

describe('who may press Start (#4494)', () => {
	it('with two or more, the host and nobody else', () => {
		const seats = [seat(1), seat(2), seat(3)];
		expect(mayStart(since(seats), seats, 5)).toEqual([1]);
	});

	it('nobody alone, until they have been for a minute', () => {
		const seats = [seat(1)];
		const lobby = since(seats);
		expect(LOBBY_TIMES.alone).toBe(60 * S);
		expect(mayStart(lobby, seats, 60 * S - 1)).toEqual([]);
		expect(mayStart(lobby, seats, 60 * S)).toEqual([1]);
	});

	it('the minute alone begins again when the last friend leaves', () => {
		const both = [seat(1), seat(2)];
		const left = stepLobby(since(both), [seat(1)], 50 * S);
		expect(mayStart(left, [seat(1)], 109 * S)).toEqual([]);
		expect(mayStart(left, [seat(1)], 110 * S)).toEqual([1]);
	});

	it('everybody once the host has done nothing for two minutes, and the host alone when they stir', () => {
		const seats = [seat(1), seat(2, { activeAt: 110 * S })];
		const lobby = since(seats);
		expect(LOBBY_TIMES.hostIdle).toBe(120 * S);
		expect(mayStart(lobby, seats, 120 * S - 1)).toEqual([1]);
		expect(mayStart(lobby, seats, 120 * S)).toEqual([1, 2]);
		const back = [seat(1, { activeAt: 121 * S }), seat(2)];
		expect(mayStart(lobby, back, 122 * S)).toEqual([1]);
	});

	it('two minutes with others waiting: a host long alone is given them from the first arrival', () => {
		const lobby = stepLobby(since([seat(1)]), [seat(1), seat(2)], 200 * S);
		const seats = [seat(1), seat(2, { activeAt: 200 * S })];
		expect(mayStart(lobby, seats, 201 * S)).toEqual([1]);
		expect(mayStart(lobby, seats, 320 * S)).toEqual([1, 2]);
	});

	it('not one whose connection is gone, who counts as nobody there', () => {
		const seats = [seat(1), seat(2, { here: false })];
		expect(mayStart(since(seats), seats, 5)).toEqual([]);
		expect(mayStart(since(seats), seats, 60 * S)).toEqual([1]);
	});
});

describe('Start (#4494)', () => {
	it('from somebody who may not press it changes nothing', () => {
		const seats = [seat(1), seat(2)];
		const lobby = since(seats);
		expect(pressStart(lobby, 1, seats, 5).starting).not.toBeNull();
		expect(pressStart(lobby, 2, seats, 5)).toBe(lobby);
	});

	it('begins at once when everybody has the level loaded', () => {
		const seats = [seat(1), seat(2)];
		const lobby = since(seats);
		expect(begins(lobby, seats, 5)).toBe(false);
		expect(begins(pressStart(lobby, 1, seats, 5), seats, 5)).toBe(true);
	});

	it('waits for those still loading, at most twenty seconds', () => {
		const seats = [seat(1), seat(2, { loaded: false })];
		const pressed = pressStart(since(seats), 1, seats, 100);
		expect(LOBBY_TIMES.loadWait).toBe(20 * S);
		expect(lobbyInfo(pressed, seats, 100)).toMatchObject({ waits: [2], start: [] });
		expect(begins(pressed, seats, 99 + 20 * S)).toBe(false);
		expect(begins(pressed, seats, 100 + 20 * S)).toBe(true);
		expect(begins(pressed, [seat(1), seat(2)], 101)).toBe(true);
	});

	it('waits for nobody who came after it, or who has gone', () => {
		const seats = [seat(1), seat(2, { loaded: false })];
		const pressed = pressStart(since(seats), 1, seats, 100);
		const late = seat(3, { loaded: false });
		expect(begins(pressed, [seat(1), seat(2), late], 101)).toBe(true);
		expect(begins(pressed, [seat(1), seat(2, { here: false, loaded: false })], 101)).toBe(true);
		expect(begins(pressed, [seat(1)], 101)).toBe(true);
	});

	it('is off when everybody has gone: whoever comes next finds a lobby', () => {
		const seats = [seat(1), seat(2, { loaded: false })];
		const pressed = pressStart(since(seats), 1, seats, 100);
		expect(pressed.starting).not.toBeNull();
		expect(begins(pressed, [seat(1, { here: false })], 100 + 20 * S)).toBe(false);
		expect(stepLobby(pressed, [], 101).starting).toBeNull();
	});
});

describe('what everybody is told (#4494)', () => {
	it('the host, who has loaded and who may start; the same until one of them changes', () => {
		const seats = [seat(1), seat(2, { loaded: false })];
		const lobby = since(seats);
		const said = { host: 1, loaded: [1], start: [1] };
		expect(lobbyInfo(lobby, seats, 5)).toEqual(said);
		expect(lobbyInfo(stepLobby(lobby, seats, 600), seats, 600)).toEqual(said);
	});

	it('after a game the host is still the host', () => {
		const seats = [seat(1), seat(2), seat(3)];
		expect(stepLobby(newLobby(2), seats, 0).host).toBe(2);
		expect(stepLobby(newLobby(9), seats, 0).host).toBe(1);
	});
});
