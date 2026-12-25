import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { pickChatDemo, pickMpChat } from './mpChat';

describe('multiplayer chat, standard (#2239, #3020)', () => {
	it('is on in a world with no word, and mpchat=off is the kill switch', () => {
		expect(pickMpChat('')).toBe(true);
		expect(pickMpChat('?mpworld=on')).toBe(true);
		expect(pickMpChat('?mpchat=on')).toBe(true);
		expect(pickMpChat('?mpchat=off')).toBe(false);
		expect(pickMpChat('?mpchat=OFF')).toBe(false);
	});

	it('is no longer in Experimental', () => {
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('mpchat');
	});
});

describe('the chat demo for captures (#2239, debug only)', () => {
	it('is off unless asked, shows the log with 1 or on, and opens the field with open', () => {
		expect(pickChatDemo('')).toBe(false);
		expect(pickChatDemo('?mpchat=on&mpjoin=on')).toBe(false);
		expect(pickChatDemo('?mpchatdemo=1')).toBe('log');
		expect(pickChatDemo('?mpchatdemo=on')).toBe('log');
		expect(pickChatDemo('?mpchatdemo=open')).toBe('open');
		expect(pickChatDemo('?mpchatdemo=nope')).toBe(false);
	});
});
