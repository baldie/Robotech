import { createHash, webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
	DEV_FINGERPRINT,
	DEV_KEY,
	experimentsShown,
	isUnlocked,
	lockDevice,
	readDevLink,
	restartShown,
	sha256Hex,
	unlockFromLink
} from './devDevice';

/** The tests' own phrase, never David's; its fingerprint is worked out here and passed in. */
const PHRASE = 'tests-own-phrase';
const PRINT = createHash('sha256').update(PHRASE).digest('hex');

function memory(initial: Record<string, string> = {}) {
	const data = new Map(Object.entries(initial));
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}

const subtle = webcrypto.subtle as unknown as SubtleCrypto;

describe('the one-time unlock link (#1597)', () => {
	it('fingerprints with SHA-256 as hex', async () => {
		expect(await sha256Hex(PHRASE, subtle)).toBe(PRINT);
		expect(DEV_FINGERPRINT).toMatch(/^[0-9a-f]{64}$/);
	});

	it('unlocks the device on the right phrase', async () => {
		const store = memory();
		const now = await unlockFromLink(PHRASE, store, PRINT, subtle);
		expect(now).toBe(true);
		expect(store.data.get(DEV_KEY)).toBe('1');
		expect(isUnlocked(store)).toBe(true);
	});

	it('does nothing on a wrong phrase', async () => {
		const store = memory();
		expect(await unlockFromLink('not-it', store, PRINT, subtle)).toBe(false);
		expect(await unlockFromLink('', store, PRINT, subtle)).toBe(false);
		expect(store.data.has(DEV_KEY)).toBe(false);
		expect(isUnlocked(store)).toBe(false);
	});

	it('does nothing without Web Crypto (an http LAN address)', async () => {
		const store = memory();
		expect(await unlockFromLink(PHRASE, store, PRINT, null)).toBe(false);
		expect(isUnlocked(store)).toBe(false);
	});

	it('says an already unlocked device was not newly unlocked', async () => {
		const store = memory({ [DEV_KEY]: '1' });
		expect(await unlockFromLink(PHRASE, store, PRINT, subtle)).toBe(false);
		expect(isUnlocked(store)).toBe(true);
	});

	it('strips dev= from the link, right phrase or wrong, keeping every other word', () => {
		expect(readDevLink(`?dev=${PHRASE}`)).toEqual({ phrase: PHRASE, search: '' });
		expect(readDevLink('?battle=d&dev=wrong&at=chase')).toEqual({
			phrase: 'wrong',
			search: '?battle=d&at=chase'
		});
		expect(readDevLink('?dev=')).toEqual({ phrase: '', search: '' });
		expect(readDevLink('?battle=d')).toEqual({ phrase: null, search: '?battle=d' });
		expect(readDevLink('')).toEqual({ phrase: null, search: '' });
	});

	it('reads a missing, blocked or odd store as locked', () => {
		expect(isUnlocked(null)).toBe(false);
		expect(isUnlocked(memory({ [DEV_KEY]: 'yes' }))).toBe(false);
		const throws = {
			getItem: () => {
				throw new Error('SecurityError');
			}
		};
		expect(isUnlocked(throws)).toBe(false);
	});

	it('"Lock this device" relocks', () => {
		const store = memory({ [DEV_KEY]: '1' });
		lockDevice(store);
		expect(isUnlocked(store)).toBe(false);
		expect(store.data.has(DEV_KEY)).toBe(false);
	});
});

describe('what a locked device shows (#1597)', () => {
	it('hides the Experimental section when locked, shows it unlocked', () => {
		expect(experimentsShown(false, 5)).toBe(false);
		expect(experimentsShown(true, 5)).toBe(true);
		expect(experimentsShown(true, 0)).toBe(false);
	});

	it('hides Restart pass when locked, shows it unlocked in single player', () => {
		expect(restartShown({ unlocked: false, multiplayer: false, replayDue: false })).toBe(false);
		expect(restartShown({ unlocked: true, multiplayer: false, replayDue: false })).toBe(true);
	});

	it('shows Restart pass on a locked device only while the ending prompt asks for it', () => {
		expect(restartShown({ unlocked: false, multiplayer: false, replayDue: true })).toBe(true);
	});

	it('never shows Restart pass in multiplayer, unlocked device or not', () => {
		expect(restartShown({ unlocked: true, multiplayer: true, replayDue: false })).toBe(false);
		expect(restartShown({ unlocked: true, multiplayer: true, replayDue: true })).toBe(false);
		expect(restartShown({ unlocked: false, multiplayer: true, replayDue: true })).toBe(false);
	});
});
