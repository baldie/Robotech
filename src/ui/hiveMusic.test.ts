// Battle's music and the Invid's song at their hive (#4520): the real director, soundtrack and
// hallucination player, as main.ts joins them, on fake <audio>.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { musicDuck } from '../core/audio/cassetteSong';
import type { MusicMomentId } from '../core/audio/customMusic';
import { HIVE_MUSIC } from '../core/audio/hiveMusic';
import { MUSIC_MIX } from '../core/audio/musicMix';
import type { MusicMomentContext } from '../core/audio/musicMoment';
import type { HallucinationState } from '../core/earth/hallucination';
import { createHallucinationAudio } from './hallucinationAudio';
import { startMusic } from './music';
import { createMusicDirector } from './musicDirector';

class FakeAudio extends EventTarget {
	static all: FakeAudio[] = [];
	src = '';
	volume = 1;
	muted = false;
	loop = false;
	preload = '';
	paused = true;
	ended = false;
	plays = 0;
	at = 0;
	/** Every place it was sent to. */
	seeks: number[] = [];
	constructor() {
		super();
		FakeAudio.all.push(this);
	}
	get currentTime() {
		return this.at;
	}
	set currentTime(s: number) {
		this.at = s;
		this.ended = false;
		this.seeks.push(s);
	}
	canPlayType() {
		return 'probably';
	}
	play() {
		this.plays++;
		this.paused = false;
		return Promise.resolve();
	}
	pause() {
		this.paused = true;
	}
	end() {
		this.paused = true;
		this.ended = true;
		this.dispatchEvent(new Event('ended'));
	}
}

const button = () =>
	Object.assign(new EventTarget(), {
		textContent: '',
		disabled: false
	}) as unknown as HTMLButtonElement;

const TICK = 20;
const LONG = HIVE_MUSIC.lingerMs + 100;
const FADE = MUSIC_MIX.fadeMs + 100;
const SONG = 'blob:song';
const BATTLE = 'blob:battle';

function page(urls: Partial<Record<MusicMomentId, string>> = { earthBattle: BATTLE }) {
	const soundtrack = startMusic(button(), button(), {
		onLaunch: true,
		sfx: { resume() {}, setMuted() {} }
	});
	const director = createMusicDirector(soundtrack, {
		urlFor: (id) => urls[id] ?? null,
		reportUnplayable() {}
	});
	const spell = createHallucinationAudio({
		element: () => new FakeAudio() as unknown as HTMLAudioElement
	});
	spell.setOverride(SONG);
	const song = FakeAudio.all.find((a) => a.src === SONG)!;
	song.seeks = [];
	director.filesChanged();
	soundtrack.play();
	const p = {
		song,
		battle: () => FakeAudio.all.find((a) => a.src === BATTLE && !a.paused)?.volume ?? 0,
		/** m out from the hive's middle. */
		off: 1000,
		fighting: true,
		/** How long the flowers have had them (ms); null while they do not. */
		spellMs: null as number | null,
		paused: false,
		ended: false,
		/** Whether the director still counts battle as on. */
		inBattle: () => director.hive().battle,
		/** The biggest step either's volume took in a tick, since last asked. */
		jump: 0,
		wait(ms: number) {
			for (let t = 0; t < ms; t += TICK) tick();
		}
	};
	let clock = 0;
	function tick() {
		const was = [song.volume, p.battle()];
		clock += TICK;
		if (p.spellMs !== null) p.spellMs += TICK;
		if (!song.paused) song.at += TICK / 1000;
		director.step({
			biome: 'earth',
			rules: { waves: null, invid: {}, hive: { at: { x: 0, z: 0 } } },
			run: {
				clock,
				death: { mia: null },
				waves: { phase: p.fighting ? 'fighting' : 'quiet' },
				foot: { position: { x: p.off, y: 0, z: 0 } }
			},
			step: p.fighting
				? { armour: { change: 'up' } }
				: { waves: { cleared: clock % 1000 === TICK ? 1 : null, breach: null } },
			stepMs: TICK
		} as unknown as MusicMomentContext);
		const state =
			p.spellMs === null
				? undefined
				: ({ phase: 'trapped', elapsedMs: p.spellMs } as unknown as HallucinationState);
		const heard = spell.frame({
			state,
			frameMs: TICK,
			paused: p.paused,
			ended: p.ended,
			muted: false,
			hive: { ...director.hive(), playing: soundtrack.playing() }
		});
		soundtrack.duck(1, Math.min(musicDuck(heard), spell.leaves()));
		soundtrack.frame(TICK);
		p.jump = Math.max(p.jump, Math.abs(song.volume - was[0]!), Math.abs(p.battle() - was[1]!));
	}
	p.wait(100);
	return p;
}

describe('the song at the hive (#4520)', () => {
	beforeEach(() => {
		FakeAudio.all = [];
		vi.stubGlobal('Audio', FakeAudio);
		vi.stubGlobal('window', new EventTarget());
	});
	afterEach(() => vi.unstubAllGlobals());

	it.each([
		['outside', 75, 75],
		['inside', 10, 10],
		['in through the way in, halfway through the count', 75, 10]
	])('takes over from battle in five seconds for who stays %s', async (_, first, then) => {
		const p = page();
		p.off = first;
		p.wait(HIVE_MUSIC.lingerMs / 2);
		p.off = then;
		p.wait(HIVE_MUSIC.lingerMs / 2 - 200);
		expect([p.song.plays, p.battle()]).toEqual([0, 1]);
		p.jump = 0;
		p.wait(200 + MUSIC_MIX.fadeMs / 2);
		await Promise.resolve();
		// Halfway: both, at equal power.
		expect(p.song.volume).toBeCloseTo(Math.SQRT1_2, 1);
		expect(p.battle()).toBeCloseTo(Math.SQRT1_2, 1);
		p.off = 75;
		p.wait(MUSIC_MIX.fadeMs / 2 + 100);
		expect(p.song.volume).toBe(1);
		expect(p.battle()).toBeCloseTo(0);
		expect(p.song.plays).toBe(1);
		expect(p.jump).toBeLessThan(0.02);
	});

	it('leaves battle as it is for a quick pass, and comes back to it from the hive', () => {
		const p = page();
		p.off = 50;
		p.wait(8000);
		p.off = 1000;
		p.wait(60_000);
		expect([p.song.plays, p.battle()]).toEqual([0, 1]);
		p.off = 50;
		p.wait(LONG + FADE);
		p.jump = 0;
		p.off = 1000;
		p.wait(HIVE_MUSIC.leaveMs + FADE);
		expect(p.song.paused).toBe(true);
		expect(p.battle()).toBeCloseTo(1);
		expect(p.jump).toBeLessThan(0.02);
	});

	it('goes on from where it was as a flower there takes hold, and as it lets go', () => {
		const p = page();
		p.off = 50;
		p.wait(LONG + 2000);
		p.song.seeks = [];
		p.jump = 0;
		p.spellMs = 0;
		p.wait(20_000);
		p.spellMs = null;
		p.wait(5000);
		expect(p.song.seeks).toEqual([]);
		expect(p.song.plays).toBe(1);
		expect(p.song.volume).toBe(1);
		expect(p.jump).toBeLessThan(0.02);
	});

	it('keeps a spell’s own song on past it, where the count ran out under the spell', () => {
		const p = page();
		p.off = 50;
		p.wait(HIVE_MUSIC.lingerMs - 2000);
		p.spellMs = 0;
		p.wait(3000);
		expect(p.song.plays).toBe(1);
		p.song.seeks = [];
		p.jump = 0;
		p.spellMs = null;
		p.wait(10_000);
		expect(p.song.seeks).toEqual([]);
		expect(p.song.plays).toBe(1);
		expect(p.song.volume).toBe(1);
		expect(p.battle()).toBeCloseTo(0);
		expect(p.jump).toBeLessThan(0.06);
	});

	it('is brought back at the spell’s own place when it runs out first', () => {
		const p = page();
		p.off = 50;
		p.wait(LONG + FADE);
		p.spellMs = 0;
		p.wait(30_000);
		p.song.end();
		p.wait(1000);
		expect(p.song.paused).toBe(false);
		expect(p.song.at).toBeCloseTo(31, 0);
		expect(p.battle()).toBeCloseTo(0);
	});

	it('plays once: silence after it till they leave, then battle again', () => {
		const p = page();
		p.off = 50;
		p.wait(LONG + FADE);
		p.song.end();
		p.wait(60_000);
		expect(p.song.plays).toBe(1);
		expect(p.battle()).toBeCloseTo(0);
		p.off = 1000;
		p.wait(HIVE_MUSIC.leaveMs + FADE);
		expect(p.battle()).toBeCloseTo(1);
	});

	it('fades to silence with the battle, whose own music does not come up again', () => {
		const p = page();
		p.off = 50;
		p.wait(LONG + FADE);
		p.fighting = false;
		let loudest = 0;
		for (let t = 0; t < 2 * FADE; t += 100) {
			p.wait(100);
			loudest = Math.max(loudest, p.battle());
		}
		expect(loudest).toBeLessThan(0.01);
		expect(p.song.paused).toBe(true);
	});

	it('keeps battle silent under the Victory stamp 1.6 s after the last wave (#4549)', () => {
		const p = page();
		p.off = 50;
		p.wait(LONG + FADE);
		p.fighting = false;
		while (p.inBattle()) p.wait(TICK);
		let loudest = 0;
		const sample = (ms: number) => {
			for (let t = 0; t < ms; t += TICK) {
				p.wait(TICK);
				loudest = Math.max(loudest, p.battle());
			}
		};
		sample(1600);
		p.ended = true;
		sample(2 * FADE);
		expect(loudest).toBeLessThan(0.01);
		expect(p.song.paused).toBe(true);
		// Choosing Keep going after the fade lets the next wave's battle music play at full volume.
		p.off = 1000;
		p.ended = false;
		p.wait(MUSIC_MIX.quietMs);
		p.fighting = true;
		p.wait(FADE);
		expect(p.battle()).toBeCloseTo(1);
	});

	it('keeps battle silent on End run while fighting at the hive (#4549)', () => {
		const p = page();
		p.off = 50;
		p.wait(LONG + FADE);
		p.ended = true;
		let loudest = 0;
		for (let t = 0; t < 1000; t += TICK) {
			p.wait(TICK);
			loudest = Math.max(loudest, p.battle());
		}
		expect(loudest).toBeLessThan(0.01);
		expect(p.song.paused).toBe(true);
	});

	it('never starts out of silence, nor without battle', () => {
		const p = page({});
		p.off = 50;
		p.wait(LONG + FADE);
		expect(p.song.plays).toBe(0);
		const calm = page({ earthCalm: 'blob:calm' });
		calm.fighting = false;
		calm.off = 50;
		calm.wait(LONG + FADE);
		expect(calm.song.plays).toBe(0);
	});

	it('goes on from where it was after the pause menu', async () => {
		const p = page();
		p.off = 50;
		p.wait(LONG + FADE);
		// The browser has answered its play().
		await Promise.resolve();
		p.song.seeks = [];
		p.paused = true;
		p.wait(100);
		expect(p.song.paused).toBe(true);
		p.paused = false;
		p.wait(100);
		expect(p.song.paused).toBe(false);
		expect(p.song.seeks).toEqual([]);
	});
});
