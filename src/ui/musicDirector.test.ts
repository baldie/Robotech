// The director through City waves and the real player on fake <audio> (#4101).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicMomentId } from '../core/audio/customMusic';
import { MUSIC_MIX } from '../core/audio/musicMix';
import type { MusicMomentContext } from '../core/audio/musicMoment';
import { startMusic } from './music';
import { createMusicDirector } from './musicDirector';

class FakeAudio extends EventTarget {
	static all: FakeAudio[] = [];
	src = '';
	volume = 1;
	muted = false;
	loop = false;
	currentTime = 0;
	paused = true;
	constructor() {
		super();
		FakeAudio.all.push(this);
	}
	canPlayType() {
		return 'probably';
	}
	play() {
		this.paused = false;
		return Promise.resolve();
	}
}

const heard = () => FakeAudio.all.filter((a) => !a.paused).map((a) => a.src);
const endTracks = () => {
	for (const a of FakeAudio.all) if (!a.paused) a.dispatchEvent(new Event('ended'));
};
const button = () =>
	Object.assign(new EventTarget(), {
		textContent: '',
		disabled: false
	}) as unknown as HTMLButtonElement;

type Phase = 'fighting' | 'quiet';

/** A City page: the wave's phase is all the moment machine reads there. */
function page(urls: Partial<Record<MusicMomentId, string>>) {
	const soundtrack = startMusic(button(), button(), {
		onLaunch: true,
		sfx: { resume() {}, setMuted() {} }
	});
	const director = createMusicDirector(soundtrack, {
		urlFor: (id) => urls[id] ?? null,
		reportUnplayable() {}
	});
	director.filesChanged();
	soundtrack.play();
	let clock = 0;
	let phase: Phase = 'quiet';
	let mia: object | null = null;
	const step = (cleared: number | null = null) => {
		clock += 20;
		director.step({
			biome: 'city',
			rules: { waves: null },
			run: { clock, death: { mia }, waves: { phase } },
			step: { waves: { cleared, breach: null } },
			stepMs: 20
		} as unknown as MusicMomentContext);
		soundtrack.frame(20);
	};
	const wait = (ms: number) => {
		for (let t = 0; t < ms; t += 20) step();
	};
	return {
		urls,
		director,
		soundtrack,
		wait,
		fight() {
			phase = 'fighting';
			step();
		},
		/** The player goes down, or (false) a new run begins, as main.ts resets it. */
		down(is: boolean) {
			mia = is ? {} : null;
			if (is) return step();
			clock = 0;
			phase = 'quiet';
			director.reset();
			soundtrack.restart();
		},
		clear() {
			phase = 'quiet';
			step(1);
		}
	};
}
const FADE = MUSIC_MIX.fadeMs + 40;
const FILES = { start: 'blob:start', cityIntruders: 'blob:battle', waveComplete: 'blob:clear' };

describe('music through a run (#4101)', () => {
	beforeEach(() => {
		FakeAudio.all = [];
		vi.stubGlobal('Audio', FakeAudio);
		vi.stubGlobal('window', new EventTarget());
	});
	afterEach(() => vi.unstubAllGlobals());

	it('battle entry crossfades, battle exit fades to silence, and the next wave plays', () => {
		const p = page({ ...FILES });
		p.wait(1000);
		expect(heard()).toEqual(['blob:start']);
		p.fight();
		expect(heard()).toEqual(['blob:start', 'blob:battle']);
		p.wait(FADE);
		expect(heard()).toEqual(['blob:battle']);
		p.clear();
		expect(heard()).toEqual(['blob:battle']);
		p.wait(FADE);
		expect(heard()).toEqual([]);
		p.wait(60_000);
		expect(heard()).toEqual([]);
		p.fight();
		expect(heard()).toEqual(['blob:battle']);
	});

	it('a wave in the quiet interval starts nothing, then or later; the clear after it does', () => {
		const p = page({ ...FILES });
		p.wait(100);
		endTracks();
		p.wait(MUSIC_MIX.quietMs / 2);
		p.fight();
		p.wait(60_000);
		expect(heard()).toEqual([]);
		p.clear();
		expect(heard()).toEqual(['blob:clear']);
		endTracks();
		p.wait(60_000);
		expect(heard()).toEqual([]);
	});

	it('battle music that runs out in the fight is not repeated', () => {
		const p = page({ ...FILES });
		p.fight();
		p.wait(FADE);
		endTracks();
		p.wait(5 * 60_000);
		expect(heard()).toEqual([]);
	});

	it('a one-shot with no file changes nothing', () => {
		const p = page({ start: 'blob:start' });
		p.wait(100);
		endTracks();
		p.wait(60_000);
		p.fight();
		p.wait(100);
		expect(heard()).toEqual(['blob:start']);
	});

	it("picking another moment's song leaves the silence alone; this moment's plays at once", () => {
		const p = page({ ...FILES });
		p.fight();
		p.wait(100);
		p.clear();
		p.wait(60_000);
		p.urls.earthDanger = 'blob:danger';
		p.director.filesChanged();
		expect(heard()).toEqual([]);
		p.urls.start = 'blob:mine';
		p.director.filesChanged();
		expect(heard()).toEqual(['blob:mine']);
	});

	it('MIA mid-crossfade fades both out and stays silent; the retry has its music back (#4287)', () => {
		const p = page({ ...FILES });
		p.wait(1000);
		p.fight();
		p.wait(1000);
		p.down(true);
		expect(heard()).toEqual(['blob:start', 'blob:battle']);
		p.wait(FADE);
		expect(heard()).toEqual([]);
		p.clear();
		p.urls.start = 'blob:mine';
		p.director.filesChanged();
		p.wait(60_000);
		expect(heard()).toEqual([]);
		p.down(false);
		expect(heard()).toEqual(['blob:mine']);
		p.wait(1000);
		p.fight();
		expect(heard()).toEqual(['blob:mine', 'blob:battle']);
	});

	it('a restart plays from the top at once, quiet interval or not', () => {
		const p = page({ ...FILES });
		p.wait(100);
		endTracks();
		p.director.reset();
		p.soundtrack.restart();
		expect(heard()).toEqual(['blob:start']);
	});
});
