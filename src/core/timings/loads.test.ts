// How long he waited for a place (Mach's correction 6, #3864): from choosing it
// to the first frame the run plays in.
import { describe, expect, it } from 'vitest';
import { createLoadWatch, type LoadFrame } from './loads';
import type { Place } from './part';

const title: LoadFrame = {
	title: true,
	joining: false,
	loading: false,
	playable: false,
	paused: false
};
const loading: LoadFrame = { ...title, title: false, loading: true };
const playing: LoadFrame = { ...loading, loading: false, playable: true };
const joining: LoadFrame = { ...title, joining: true };

function setup(titled: boolean, hiddenBefore: (ms: number) => boolean = () => false) {
	const at: { place: Place } = { place: 'space' };
	const watch = createLoadWatch({ titled, place: () => at.place, hiddenBefore });
	return { watch, at };
}

describe('the wait for a place (Mach, #3864)', () => {
	it('is timed from the title being left, not from the page being opened', () => {
		const { watch } = setup(true);
		expect(watch.frame(title, 2000)).toBeNull();
		expect(watch.frame(title, 60_000)).toBeNull();
		expect(watch.frame(loading, 60_016)).toBeNull();
		expect(watch.frame(playing, 63_000)).toEqual({ from: 'title', place: 'space', ms: 3000 });
		expect(watch.frame(playing, 63_016)).toBeNull();
	});

	it('is timed from opening the page when that is the choice: a link, Start in, Continue', () => {
		const { watch, at } = setup(false);
		at.place = 'earth';
		expect(watch.frame(loading, 4000)).toBeNull();
		expect(watch.frame(playing, 7100.4)).toEqual({ from: 'page', place: 'earth', ms: 7100 });
	});

	it('is timed from the click on joining a world, and a join that fails is no wait', () => {
		const { watch, at } = setup(true);
		watch.frame(title, 1000);
		watch.frame(joining, 5000);
		// The title goes while the world is still coming in.
		watch.frame({ ...joining, title: false }, 9000);
		at.place = 'city';
		expect(watch.frame(playing, 12_000)).toEqual({ from: 'join', place: 'city', ms: 7000 });
		const failed = setup(true).watch;
		failed.frame(title, 1000);
		failed.frame(joining, 5000);
		expect(failed.frame(title, 20_000)).toBeNull();
		failed.frame(loading, 30_000);
		expect(failed.frame(playing, 31_000)).toMatchObject({ from: 'title', ms: 11_000 });
	});

	it('is timed again for a place played on into, each time, and not for a cover with nothing loading', () => {
		const { watch, at } = setup(false);
		watch.frame(playing, 1000);
		expect(watch.frame({ ...playing, playable: false }, 50_000)).toBeNull();
		expect(watch.frame(playing, 52_000)).toBeNull();
		watch.frame(loading, 60_000);
		at.place = 'city';
		expect(watch.frame(playing, 64_500)).toEqual({ from: 'play', place: 'city', ms: 4500 });
		watch.frame(loading, 90_000);
		expect(watch.frame(playing, 91_500)).toMatchObject({ from: 'play', ms: 1500 });
	});

	it('is unknown when the tab was hidden or the game paused in it, and the next is measured', () => {
		const { watch } = setup(false);
		watch.frame(loading, 1000);
		watch.away();
		expect(watch.frame(playing, 90_000)?.ms).toBe('unknown');
		watch.frame(loading, 100_000);
		watch.frame({ ...loading, paused: true }, 101_000);
		expect(watch.frame(playing, 140_000)?.ms).toBe('unknown');
		// Hidden between two waits: nothing to do with the next.
		watch.away();
		watch.frame(loading, 200_000);
		expect(watch.frame(playing, 201_000)?.ms).toBe(1000);
	});

	it('is unknown when it began before anything watched: the page hidden, or the recorder late', () => {
		const early = setup(false, (ms) => ms > 300).watch;
		expect(early.frame(playing, 9000)).toMatchObject({ from: 'page', ms: 'unknown' });
		const late = setup(true).watch;
		late.frame(loading, 9000);
		expect(late.frame(playing, 9500)).toMatchObject({ from: 'title', ms: 'unknown' });
		const lateJoin = setup(true).watch;
		lateJoin.frame(joining, 9000);
		expect(lateJoin.frame(playing, 9500)).toMatchObject({ from: 'join', ms: 'unknown' });
	});
});
