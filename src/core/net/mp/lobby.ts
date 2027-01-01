/**
 * A world's lobby (#4494; multiplayer spec section 6.4): who its host is, who
 * may press Start, and whom the first wave waits for. Pure, stepped on the
 * room's tick (./room), which alone decides: a page only asks.
 *
 * The one who asked for the world is its host. If they leave, whoever has waited
 * longest is (the lowest seat: ids go up in join order). Somebody alone may
 * start after a minute. A host who does nothing for two minutes with others
 * waiting leaves Start to everybody, until they stir.
 */
import type { LobbyInfo, SeatId } from './messages';

/** How long things take in a lobby, in room ticks. */
export interface LobbyTimes {
	/** Alone this long, one player may start. */
	readonly alone: number;
	/** The host doing nothing this long with others waiting, anybody may. */
	readonly hostIdle: number;
	/** The most the first wave waits for those still loading. */
	readonly loadWait: number;
	/** Nobody at a page for this long, it is warned, and then its place is given up: a forgotten tab keeps no world. */
	readonly idleWarn: number;
	readonly idleKick: number;
}

const SECOND = 60;
export const LOBBY_TIMES: LobbyTimes = {
	alone: 60 * SECOND,
	hostIdle: 120 * SECOND,
	loadWait: 20 * SECOND,
	idleWarn: 570 * SECOND,
	idleKick: 600 * SECOND
};

/** What the lobby asks of a seat. */
export interface LobbySeat {
	readonly id: SeatId;
	/** Connected: one whose place is only kept for them starts nothing and is waited for by nobody. */
	readonly here: boolean;
	/** The tick somebody was last known to be at the page. */
	readonly activeAt: number;
	readonly loaded: boolean;
}

export interface Lobby {
	readonly host: SeatId | null;
	/** Since when there has been just one here, and since when more; null while it is not so. */
	readonly aloneAt: number | null;
	readonly othersAt: number | null;
	/** Start was pressed: the tick it goes at whoever is still loading, and whom it waits for till then. */
	readonly starting: { readonly by: number; readonly waits: readonly SeatId[] } | null;
}

/** A lobby nobody has been in yet; after a game, `host` is who it was (#4494). */
export function newLobby(host: SeatId | null = null): Lobby {
	return { host, aloneAt: null, othersAt: null, starting: null };
}

const hereOf = (seats: readonly LobbySeat[]) => seats.filter((s) => s.here);
const lowest = (seats: readonly LobbySeat[]) =>
	seats.length ? Math.min(...seats.map((s) => s.id)) : null;

/** The lobby at `tick`, with `seats` in it. */
export function stepLobby(lobby: Lobby, seats: readonly LobbySeat[], tick: number): Lobby {
	const here = hereOf(seats);
	return {
		host: seats.some((s) => s.id === lobby.host) ? lobby.host : (lowest(here) ?? lowest(seats)),
		aloneAt: here.length === 1 ? (lobby.aloneAt ?? tick) : null,
		othersAt: here.length > 1 ? (lobby.othersAt ?? tick) : null,
		starting: seats.length ? lobby.starting : null
	};
}

/** Those whose Start is taken at `tick`. */
export function mayStart(
	{ host, aloneAt, othersAt, starting }: Lobby,
	seats: readonly LobbySeat[],
	tick: number,
	times: LobbyTimes = LOBBY_TIMES
): readonly SeatId[] {
	if (starting) return [];
	const here = hereOf(seats).map((s) => s.id);
	if (aloneAt !== null) return tick - aloneAt >= times.alone ? here : [];
	if (othersAt === null) return [];
	const active = seats.find((s) => s.id === host)?.activeAt ?? 0;
	const idle = tick - Math.max(active, othersAt) >= times.hostIdle;
	return here.filter((id) => idle || id === host);
}

/** Start pressed by seat `by`: the same lobby if it is not theirs to press. */
export function pressStart(
	lobby: Lobby,
	by: SeatId,
	seats: readonly LobbySeat[],
	tick: number,
	times: LobbyTimes = LOBBY_TIMES
): Lobby {
	if (!mayStart(lobby, seats, tick, times).includes(by)) return lobby;
	const waits = hereOf(seats).map((s) => s.id);
	return { ...lobby, starting: { by: tick + times.loadWait, waits } };
}

/** Those Start still waits for: there when it was pressed, here now and loading. */
const loadingOf = ({ starting }: Lobby, seats: readonly LobbySeat[]) =>
	hereOf(seats)
		.filter((s) => !s.loaded && starting?.waits.includes(s.id))
		.map((s) => s.id);

/** Whether the game begins at `tick`: with nobody here it waits for somebody. */
export function begins(lobby: Lobby, seats: readonly LobbySeat[], tick: number): boolean {
	if (!lobby.starting || !hereOf(seats).length) return false;
	return tick >= lobby.starting.by || !loadingOf(lobby, seats).length;
}

/** What everybody in it is told. */
export function lobbyInfo(
	lobby: Lobby,
	seats: readonly LobbySeat[],
	tick: number,
	times: LobbyTimes = LOBBY_TIMES
): LobbyInfo {
	return {
		host: lobby.host,
		loaded: seats.filter((s) => s.loaded).map((s) => s.id),
		start: mayStart(lobby, seats, tick, times),
		...(lobby.starting && { waits: loadingOf(lobby, seats) })
	};
}
