import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../experiments';
import { pickChatDemo, pickMpChat } from './mpChat';

describe('the mpchat switch (#2239, spec section 10)', () => {
	it('is in Experimental as "Multiplayer: chat", off by default, and its row says it needs mpjoin', () => {
		const exp = EXPERIMENTS.find((e) => e.param === 'mpchat');
		expect(exp, 'an mpchat entry').toBeDefined();
		expect(exp?.label).toBe('Multiplayer: chat');
		expect(exp?.issue).toBe(2239);
		expect(exp?.options[0]).toEqual({ value: null, label: 'Off' });
		expect(exp?.options.some((o) => o.value === 'on')).toBe(true);
		const mpjoin = EXPERIMENTS.find((e) => e.param === 'mpjoin');
		expect(exp?.about).toContain(mpjoin!.label);
		// After mpjoin in the menu: the row it stacks on comes first.
		expect(EXPERIMENTS.indexOf(exp!)).toBeGreaterThan(EXPERIMENTS.indexOf(mpjoin!));
	});

	it('is on only with mpjoin on too: alone it does nothing', () => {
		expect(pickMpChat('')).toBe(false);
		expect(pickMpChat('?mpchat=on')).toBe(false);
		expect(pickMpChat('?mpjoin=on')).toBe(false);
		expect(pickMpChat('?mpjoin=on&mpchat=off')).toBe(false);
		expect(pickMpChat('?mpjoin=on&mpchat=on')).toBe(true);
		expect(pickMpChat('?mpchat=ON&mpjoin=on')).toBe(true);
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
