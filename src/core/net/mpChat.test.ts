import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { pickChatDemo, pickMpChat } from './mpChat';

describe('the mpchat switch (#2239, spec section 10)', () => {
	it('is in Experimental as "Multiplayer: chat", off by default', () => {
		const exp = EXPERIMENTS.find((e) => e.param === 'mpchat');
		expect(exp, 'an mpchat entry').toBeDefined();
		expect(exp?.label).toBe('Multiplayer: chat');
		expect(exp?.issue).toBe(2239);
		expect(exp?.options[0]).toEqual({ value: null, label: 'Off' });
		expect(exp?.options.some((o) => o.value === 'on')).toBe(true);
		// The world list it used to stack on ships for everyone now (#2258): no switch to name.
		expect(exp?.about).not.toMatch(/Needs Multiplayer/i);
	});

	it('is on with mpchat=on alone, now the world list is on for everyone (#2258)', () => {
		expect(pickMpChat('')).toBe(false);
		expect(pickMpChat('?mpchat=off')).toBe(false);
		expect(pickMpChat('?mpchat=on')).toBe(true);
		expect(pickMpChat('?mpchat=ON')).toBe(true);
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
