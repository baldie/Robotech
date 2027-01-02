/** What the lobby says, and where its marker goes (#4494), written first. */
import { describe, expect, it } from 'vitest';
import type { LobbyInfo, RosterEntry } from '../../core/net/mp/messages';
import { stepSpot } from '../marker';
import { lobbyLine, playerRows, startLabel, type LobbySight } from './lobbyView';

const RICK: RosterEntry = { id: 1, name: 'Rick', colour: '#d8322c' };
const LISA: RosterEntry = { id: 2, name: 'Lisa', colour: '#2f6fe0' };
const MAX: RosterEntry = { id: 4, name: 'Max', colour: '#3aa655' };
const info = (over: Partial<LobbyInfo> = {}): LobbyInfo => ({
	host: 1,
	loaded: [1, 2],
	start: [1],
	...over
});
const sight = (over: Partial<LobbySight> = {}): LobbySight => ({
	you: 1,
	roster: [RICK, LISA],
	lobby: info(),
	loaded: true,
	...over
});

describe('the list of players (#4494)', () => {
	it('says each one’s name and colour, which is you, who the host is, and who has loaded', () => {
		const roster = [RICK, { ...LISA, held: true }, MAX];
		expect(playerRows(sight({ you: 4, roster }))).toEqual([
			{ id: 1, name: 'Rick', colour: RICK.colour, host: true, state: 'Loaded' },
			{ id: 2, name: 'Lisa', colour: LISA.colour, host: false, state: 'Away' },
			{ id: 4, name: 'Max (you)', colour: MAX.colour, host: false, state: 'Loading…' }
		]);
	});
});

describe('Start and the line over it (#4494)', () => {
	const shown = (over: Partial<LobbySight>) => [startLabel(sight(over)), lobbyLine(sight(over))];

	it('the host of two or more has Start; everybody else waits for them by name', () => {
		expect(startLabel(sight())).toBe('Start');
		expect(shown({ you: 2 })).toEqual([null, 'Waiting for Rick to start']);
	});

	it('alone there is nobody to start with, until the room says Start alone may be', () => {
		const alone = { roster: [RICK] };
		expect(shown({ ...alone, lobby: info({ start: [] }) })).toEqual([
			null,
			'Waiting for somebody to join'
		]);
		expect(shown(alone)).toEqual([
			'Start alone',
			'Nobody else is here yet. Friends can still join after you start'
		]);
	});

	it('one whose connection is gone is nobody to start with', () => {
		const roster = [RICK, { ...LISA, held: true }];
		expect(startLabel(sight({ roster }))).toBe('Start alone');
	});

	it('a host who does nothing leaves Start to everybody', () => {
		const open = info({ start: [1, 2] });
		expect(shown({ you: 2, lobby: open })).toEqual([
			'Start',
			'Rick has not started. Anybody can now'
		]);
	});

	it('once pressed, says whom it waits for, and has no Start left', () => {
		const waits = (ids: number[]) => ({ lobby: info({ start: [], waits: ids }) });
		expect(shown(waits([2]))).toEqual([null, 'Starting. Waiting for Lisa to load']);
		expect(shown(waits([1, 2]))).toEqual([null, 'Starting. Waiting for Rick and Lisa to load']);
		expect(shown(waits([]))).toEqual([null, 'Starting']);
	});

	it('the game begun without them, one still loading is told they go in next', () => {
		expect(shown({ lobby: null, loaded: false })).toEqual([
			null,
			'The game has started. You join it as soon as the level has loaded'
		]);
	});
});

describe('where the marker goes (#4494)', () => {
	// A name, five colours, six phrases, no chat field, Start and Leave.
	const rows = [1, 5, 6, 0, 2];
	const from = (row: number, col: number) => ({ row, col });

	it('up and down change row, over an empty one and round the ends', () => {
		expect(stepSpot(rows, from(0, 0), 'down')).toEqual(from(1, 0));
		expect(stepSpot(rows, from(2, 5), 'down')).toEqual(from(4, 1));
		expect(stepSpot(rows, from(4, 0), 'up')).toEqual(from(2, 0));
		expect(stepSpot(rows, from(4, 1), 'down')).toEqual(from(0, 0));
		expect(stepSpot(rows, from(0, 0), 'up')).toEqual(from(4, 0));
	});

	it('left and right go along the row and round it', () => {
		expect(stepSpot(rows, from(1, 1), 'right')).toEqual(from(1, 2));
		expect(stepSpot(rows, from(1, 0), 'left')).toEqual(from(1, 4));
		expect(stepSpot(rows, from(2, 5), 'right')).toEqual(from(2, 0));
	});

	it('with nothing marked yet, the first press marks the first thing there is', () => {
		expect(stepSpot([0, 3], null, 'down')).toEqual(from(1, 0));
		expect(stepSpot([0, 0], from(0, 0), 'down')).toBeNull();
	});
});
