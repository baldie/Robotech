/**
 * Scripted chat for captures (#2239, `?mpghosts=N&mpchatdemo=1`, debug only):
 * the scripted seats (core/net/mp/ghosts) have said a few lines, so a shot or
 * the a11y check sees a bubble, the log and, with `open`, the field, with no
 * server. Named and coloured as the scripted seats are.
 */
import type { ChatLine } from '../../core/net/mp/client';
import { ghostRemotes } from '../../core/net/mp/ghosts';
import { phraseText } from '../../core/net/mp/phrases';
import { mountChat, type ChatPanel } from './chat';

const LINES: readonly [number, string][] = [
	[1, 'Follow me, the doors are opening'],
	[2, 'On my way'],
	[0, 'Watch the rooftops'],
	[1, 'Pods on the left, two blocks out']
];

export interface DemoChat {
	readonly chat: readonly ChatLine[];
	readonly you: number;
	readonly slowed: number;
	/** The scripted seat typing (#2240): the first, in view in the captures, so a shot shows the dots. */
	readonly typers: ReadonlySet<number>;
	say(text: string): void;
	phrase(id: number): void;
	typing(on: boolean, nowMs: number): void;
}

/** The demo's lines: seat 0 is this page ("You"), the rest the scripted seats. */
export function demoChat(seats: number): DemoChat {
	const ghosts = ghostRemotes(Math.max(1, seats), { x: 0, y: 0, z: 0 }, 0);
	const who = (id: number) =>
		id === 0 ? { name: 'You', colour: '#f2f6f8' } : (ghosts.find((g) => g.id === id) ?? ghosts[0]!);
	let chat: ChatLine[] = LINES.filter(([id]) => id <= seats).map(([from, text], i) => ({
		seq: i + 1,
		from,
		name: who(from).name,
		colour: who(from).colour,
		text
	}));
	const say = (text: string) => {
		chat = [...chat, { seq: chat.length + 1, from: 0, ...who(0), text }].slice(-8);
	};
	return {
		get chat() {
			return chat;
		},
		you: 0,
		slowed: 0,
		typers: new Set([1]),
		say,
		phrase(id) {
			const words = phraseText(id);
			if (words) say(words);
		},
		typing() {}
	};
}

/** The real panel over the demo's lines; `open` opens the field at once. */
export function mountDemoChat(
	feed: DemoChat,
	root: HTMLElement,
	refocus: () => void,
	mode: 'log' | 'open',
	touch: () => boolean
): ChatPanel {
	const panel = mountChat({ root, client: feed, refocus, touch });
	if (mode === 'open') panel.show();
	return panel;
}
