import { describe, expect, it } from 'vitest';
import { fighterKeyLabels, KEYS, type KeyAction } from './bindings';
import { keyYawRoll, pickFighterKeys } from './fighterKeys';

/** The keyboard with these codes held. */
const holding =
	(...codes: string[]) =>
	(action: KeyAction) =>
		Number(KEYS[action].some((code) => codes.includes(code)));

describe("the fighter's keys (#908)", () => {
	it('swaps unless ?fighterkeys=old says otherwise', () => {
		expect(pickFighterKeys('')).toBe(true);
		expect(pickFighterKeys('?fighterkeys=new')).toBe(true);
		expect(pickFighterKeys('?fighterkeys=old')).toBe(false);
		expect(pickFighterKeys('?fighterkeys=OLD')).toBe(false);
	});

	it('rolls on the arrows and yaws on A/D in Fighter', () => {
		expect(keyYawRoll(holding('ArrowRight'), true, true)).toEqual({ yaw: 0, roll: 1 });
		expect(keyYawRoll(holding('ArrowLeft'), true, true)).toEqual({ yaw: 0, roll: -1 });
		expect(keyYawRoll(holding('KeyD'), true, true)).toEqual({ yaw: 1, roll: 0 });
		expect(keyYawRoll(holding('KeyA'), true, true)).toEqual({ yaw: -1, roll: 0 });
		expect(keyYawRoll(holding('KeyA', 'ArrowRight'), true, true)).toEqual({ yaw: -1, roll: 1 });
	});

	it('keeps the old mapping under the kill switch', () => {
		expect(keyYawRoll(holding('ArrowRight'), true, false)).toEqual({ yaw: 1, roll: 0 });
		expect(keyYawRoll(holding('KeyA'), true, false)).toEqual({ yaw: 0, roll: -1 });
	});

	it('leaves the other forms on the table: arrows turn, A/D as before', () => {
		expect(keyYawRoll(holding('ArrowLeft'), false, true)).toEqual({ yaw: -1, roll: 0 });
		expect(keyYawRoll(holding('KeyD'), false, true)).toEqual({ yaw: 0, roll: 1 });
	});

	it('names the keys the way they act', () => {
		expect(fighterKeyLabels(true)).toEqual({ turn: 'A/D', roll: '←/→' });
		expect(fighterKeyLabels(false)).toEqual({ turn: '←/→', roll: 'A/D' });
		expect(fighterKeyLabels(true, ' / ')).toEqual({ turn: 'A / D', roll: '← / →' });
	});
});
