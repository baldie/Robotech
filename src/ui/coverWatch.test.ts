import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STUCK_S, watchCover } from './coverWatch';

/** A page that has the note once it is written, and what else each test puts on it. */
function fakePage(covered: string | undefined) {
	const button = {
		listeners: [] as (() => void)[],
		addEventListener(_: string, l: () => void) {
			this.listeners.push(l);
		}
	};
	const on: Record<string, unknown> = {};
	const note = { querySelector: () => button, remove: () => delete on['#cover-stuck'] };
	const page = {
		hidden: false,
		body: {
			dataset: { covered } as Record<string, string | undefined>,
			insertAdjacentHTML(_: string, html: string) {
				page.said = html;
				on['#cover-stuck'] = note;
			}
		},
		said: '',
		querySelector: (selector: string) => on[selector] ?? null
	};
	return { page, on, button };
}

describe('never an endless LOADING (#3304)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());
	const wait = (s: number) => vi.advanceTimersByTime(s * 1000);
	const watch = (page: unknown, files = () => 0, reload = () => {}) =>
		watchCover(page as never, files, reload);

	it('says so, with a Reload, once nothing new has come in for that long', () => {
		for (const why of ['boot', 'card', 'joining', 'loading', 'leaving']) {
			const { page, on, button } = fakePage(why);
			const reload = vi.fn();
			const stop = watch(page, undefined, reload);
			wait(STUCK_S - 1);
			expect(on['#cover-stuck'], `${why}: too soon`).toBeUndefined();
			wait(2);
			expect(on['#cover-stuck'], why).toBeDefined();
			expect(page.said).toContain('Reload');
			button.listeners.forEach((l) => l());
			expect(reload).toHaveBeenCalledTimes(1);
			stop();
		}
	});

	it('waits out a slow load: every file, and every new cover, starts it over', () => {
		const { page, on } = fakePage('boot');
		let files = 0;
		watch(page, () => files);
		for (let k = 0; k < 5; k++) {
			wait(STUCK_S - 5);
			files++;
		}
		page.body.dataset['covered'] = 'card';
		wait(STUCK_S - 5);
		expect(on['#cover-stuck']).toBeUndefined();
	});

	it('says nothing of a title waiting for its press, a window open over it, a hidden tab, or the world', () => {
		const title = fakePage('title');
		title.on['#intro.ready'] = {};
		const joining = fakePage('joining');
		joining.on['dialog[open]'] = {};
		const hidden = fakePage('card');
		hidden.page.hidden = true;
		const world = fakePage(undefined);
		const all = [title, joining, hidden, world];
		for (const { page } of all) watch(page);
		wait(STUCK_S * 5);
		for (const { on } of all) expect(on['#cover-stuck']).toBeUndefined();
	});

	it('takes it back once the world shows', () => {
		const { page, on } = fakePage('card');
		watch(page);
		wait(STUCK_S + 2);
		expect(on['#cover-stuck']).toBeDefined();
		page.body.dataset['covered'] = undefined;
		wait(1);
		expect(on['#cover-stuck']).toBeUndefined();
	});
});
