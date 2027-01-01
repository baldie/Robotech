/**
 * A world's lobby (#4494; multiplayer spec section 6.4). A stub: the tests come first.
 */
import type { LobbyInfo, SeatId } from './messages';

/** How long things take in a lobby, in room ticks. */
export interface LobbyTimes {
	readonly alone: number;
	readonly hostIdle: number;
	readonly loadWait: number;
	readonly idleWarn: number;
	readonly idleKick: number;
}

export const LOBBY_TIMES: LobbyTimes = {
	alone: 0,
	hostIdle: 0,
	loadWait: 0,
	idleWarn: 0,
	idleKick: 0
};

/** What the lobby asks of a seat. */
export interface LobbySeat {
	readonly id: SeatId;
	readonly here: boolean;
	readonly activeAt: number;
	readonly loaded: boolean;
}

export interface Lobby {
	readonly host: SeatId | null;
	readonly aloneAt: number | null;
	readonly othersAt: number | null;
	readonly starting: { readonly by: number; readonly waits: readonly SeatId[] } | null;
}

export function newLobby(_host: SeatId | null = null): Lobby {
	return { host: null, aloneAt: null, othersAt: null, starting: null };
}

export function stepLobby(lobby: Lobby, _seats: readonly LobbySeat[], _tick: number): Lobby {
	return lobby;
}

export function mayStart(
	_lobby: Lobby,
	_seats: readonly LobbySeat[],
	_tick: number,
	_times: LobbyTimes = LOBBY_TIMES
): readonly SeatId[] {
	return [];
}

export function pressStart(
	lobby: Lobby,
	_by: SeatId,
	_seats: readonly LobbySeat[],
	_tick: number,
	_times: LobbyTimes = LOBBY_TIMES
): Lobby {
	return lobby;
}

export function begins(_lobby: Lobby, _seats: readonly LobbySeat[], _tick: number): boolean {
	return false;
}

export function lobbyInfo(
	_lobby: Lobby,
	_seats: readonly LobbySeat[],
	_tick: number,
	_times: LobbyTimes = LOBBY_TIMES
): LobbyInfo {
	return { host: null, loaded: [], start: [] };
}
