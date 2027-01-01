/**
 * What the lobby's page says and where its marker goes (#4494), apart from the
 * page so it can be tested. It only words what the room said (core/net/mp/lobby).
 */
import type { LobbyInfo, RosterEntry, SeatId } from '../../core/net/mp/messages';

export interface LobbySight {
	readonly you: SeatId | null;
	readonly roster: readonly RosterEntry[];
	/** Null once the game has begun. */
	readonly lobby: LobbyInfo | null;
	/** This page has the level loaded. */
	readonly loaded: boolean;
}

export interface PlayerRow {
	readonly id: SeatId;
	readonly name: string;
	readonly colour: string;
	readonly host: boolean;
	readonly state: string;
}

/** Everybody in it, as the room has them. */
export function playerRows({ you, roster, lobby }: LobbySight): readonly PlayerRow[] {
	return roster.map(({ id, name, colour, held }) => ({
		id,
		name: id === you ? `${name} (you)` : name,
		colour,
		host: id === lobby?.host,
		// Once the game is on, whoever is left in the lobby is so because their level is not in.
		state: held ? 'Away' : !lobby || lobby.loaded.includes(id) ? 'Loaded' : 'Loading…'
	}));
}

const list = (names: readonly string[]) =>
	names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const othersHere = ({ you, roster }: LobbySight) => roster.some((r) => r.id !== you && !r.held);

/** The line over Start. */
export function lobbyLine(sight: LobbySight): string {
	const { you, roster, lobby, loaded } = sight;
	if (!lobby)
		return loaded
			? 'Starting'
			: 'The game has started. You join it as soon as the level has loaded';
	const named = (ids: readonly SeatId[]) =>
		list(roster.filter((r) => ids.includes(r.id)).map((r) => r.name));
	if (lobby.waits) {
		const waits = named(lobby.waits);
		return waits ? `Starting. Waiting for ${waits} to load` : 'Starting';
	}
	const mine = you !== null && lobby.start.includes(you);
	if (!othersHere(sight))
		return mine
			? 'Nobody else is here yet. Friends can still join after you start'
			: 'Waiting for somebody to join';
	const host = lobby.host === null ? 'the host' : named([lobby.host]);
	if (you === lobby.host) return 'Start when everybody is ready';
	return mine ? `${host} has not started. Anybody can now` : `Waiting for ${host} to start`;
}

/** What Start says; null where there is none to press. */
export function startLabel(sight: LobbySight): string | null {
	const { you, lobby } = sight;
	if (you === null || !lobby?.start.includes(you)) return null;
	return othersHere(sight) ? 'Start' : 'Start alone';
}

export type Way = 'up' | 'down' | 'left' | 'right';
export interface Spot {
	readonly row: number;
	readonly col: number;
}

/** From `at` one step `way` over rows of so many things each; null where there is nothing at all. */
export function stepSpot(rows: readonly number[], at: Spot | null, way: Way): Spot | null {
	if (!rows.some((n) => n > 0)) return null;
	if (!at) return { row: rows.findIndex((n) => n > 0), col: 0 };
	const here = rows[at.row] ?? 0;
	if (way === 'left' || way === 'right') {
		if (!here) return stepSpot(rows, null, way);
		return { row: at.row, col: (at.col + (way === 'right' ? 1 : -1) + here) % here };
	}
	let row = at.row;
	do row = (row + (way === 'down' ? 1 : -1) + rows.length) % rows.length;
	while (!rows[row]);
	return { row, col: Math.min(at.col, rows[row]! - 1) };
}
