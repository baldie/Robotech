import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSource, startMusic as startSilent, type Track } from './music';
import type { Sfx } from './engineAudio';
import { musicDuck, SONG_VOICE } from '../core/audio/cassetteSong';
import { createHallucinationAudio } from './hallucinationAudio';
import mainSource from '../main.ts?raw';

/** Just enough of <audio> for startMusic: play() resolves or rejects as told. */
class FakeAudio extends EventTarget {
	static instances: FakeAudio[] = [];
	static allow = false;
	/** Set to fail play() the way a broken or missing file does. */
	static broken = false;
	/** Optional substring that makes only a matching src fail play(). */
	static brokenSrc: string | null = null;
	src = '';
	loop = false;
	muted = false;
	volume = 1;
	paused = true;
	plays = 0;
	currentTime = 0;
	constructor() {
		super();
		FakeAudio.instances.push(this);
	}
	canPlayType() {
		return 'probably';
	}
	play() {
		this.plays++;
		if (FakeAudio.broken || (FakeAudio.brokenSrc && this.src.includes(FakeAudio.brokenSrc))) {
			return Promise.reject(new DOMException('no source', 'NotSupportedError'));
		}
		// A muted element may autoplay with no gesture (#2052).
		if (!FakeAudio.allow && !this.muted) {
			return Promise.reject(new DOMException('no gesture', 'NotAllowedError'));
		}
		this.paused = false;
		return Promise.resolve();
	}
}

function fakeButton() {
	const button = new EventTarget() as EventTarget & { textContent: string; disabled: boolean };
	button.textContent = '';
	button.disabled = false;
	return button;
}

/** Sound effects nobody listens to, for the tests about the music alone. */
const quiet = { resume() {}, setMuted() {} };

const sound = () => fakeButton() as unknown as HTMLButtonElement;

/** A recording to play: the game ships none for now (#2161). */
const TRACK: Track = { ogg: 'track.ogg', aac: 'track.m4a' };
const startMusic = (
	button: HTMLButtonElement,
	soundButton: HTMLButtonElement,
	options: Parameters<typeof startSilent>[2]
) => startSilent(button, soundButton, { track: TRACK, ...options });

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('startMusic', () => {
	let win: EventTarget;
	beforeEach(() => {
		FakeAudio.instances = [];
		FakeAudio.allow = false;
		FakeAudio.broken = false;
		FakeAudio.brokenSrc = null;
		win = new EventTarget();
		vi.stubGlobal('Audio', FakeAudio);
		vi.stubGlobal('window', win);
	});
	afterEach(() => vi.unstubAllGlobals());

	it('by default tries at once, then retries on the next click until it plays', async () => {
		const button = fakeButton();
		startMusic(button as unknown as HTMLButtonElement, sound(), { sfx: quiet });
		await settle();
		const audio = FakeAudio.instances[0]!;
		expect(audio.plays).toBe(1);
		expect(button.textContent).toBe('Play music');
		FakeAudio.allow = true;
		win.dispatchEvent(new Event('click'));
		await settle();
		expect(audio.plays).toBe(2);
		expect(button.textContent).toBe('Mute music');
		win.dispatchEvent(new Event('keydown'));
		expect(audio.plays).toBe(2);
	});

	it('without the launch press, a tap starts it too: a touch never sends a click (#244)', async () => {
		// The flight canvas cancels touchstart and the touch's pointerdown
		// (flightInput.ts), so a phone sends no click and no key. Its lift does
		// arrive, and touchend and a touch's pointerup are gestures.
		for (const lift of ['touchend', 'pointerup']) {
			FakeAudio.instances = [];
			FakeAudio.allow = false;
			const button = fakeButton();
			startMusic(button as unknown as HTMLButtonElement, sound(), { sfx: quiet });
			await settle();
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			win.dispatchEvent(new Event(lift));
			await settle();
			expect(audio.plays, lift).toBe(2);
			expect(button.textContent, lift).toBe('Mute music');
		}
	});

	it('on launch, waits for the launch press: no autoplay and no click listener before it', async () => {
		const button = fakeButton();
		startMusic(button as unknown as HTMLButtonElement, sound(), { onLaunch: true, sfx: quiet });
		win.dispatchEvent(new Event('click'));
		win.dispatchEvent(new Event('keydown'));
		await settle();
		expect(FakeAudio.instances[0]!.plays).toBe(0);
	});

	it('on launch, a press that was no gesture (a gamepad) leaves a resume on the next click or key', async () => {
		const button = fakeButton();
		const { play } = startMusic(button as unknown as HTMLButtonElement, sound(), {
			onLaunch: true,
			sfx: quiet
		});
		const audio = FakeAudio.instances[0]!;
		play();
		await settle();
		expect(audio.plays).toBe(1);
		expect(button.textContent).toBe('Play music');
		FakeAudio.allow = true;
		win.dispatchEvent(new Event('keydown'));
		await settle();
		expect(audio.plays).toBe(2);
		expect(button.textContent).toBe('Mute music');
		// One-shot: once it plays, later input leaves it alone.
		win.dispatchEvent(new Event('click'));
		await settle();
		expect(audio.plays).toBe(2);
	});
	it('starts the sound effects on the launch press; the Sound button mutes them, not the music', async () => {
		const button = fakeButton();
		const soundButton = fakeButton();
		const calls: string[] = [];
		const sfx = {
			resume: () => calls.push('resume'),
			setMuted: (muted: boolean) => calls.push(muted ? 'mute' : 'unmute')
		};
		const { play } = startMusic(
			button as unknown as HTMLButtonElement,
			soundButton as unknown as HTMLButtonElement,
			{ onLaunch: true, sfx }
		);
		expect(calls).toEqual(['unmute']);
		FakeAudio.allow = true;
		play();
		await settle();
		soundButton.dispatchEvent(new Event('click'));
		expect(soundButton.textContent).toBe('Unmute sound');
		expect(FakeAudio.instances[0]!.muted).toBe(false);
		expect(button.textContent).toBe('Mute music');
		soundButton.dispatchEvent(new Event('click'));
		expect(calls).toEqual(['unmute', 'resume', 'mute', 'unmute']);
	});

	it('the Music button mutes the music and leaves the sound effects alone', async () => {
		const button = fakeButton();
		const calls: string[] = [];
		const sfx = {
			resume: () => calls.push('resume'),
			setMuted: (muted: boolean) => calls.push(muted ? 'mute' : 'unmute')
		};
		const { play } = startMusic(button as unknown as HTMLButtonElement, sound(), {
			onLaunch: true,
			sfx
		});
		FakeAudio.allow = true;
		play();
		await settle();
		button.dispatchEvent(new Event('click'));
		expect(FakeAudio.instances[0]!.muted).toBe(true);
		expect(calls).toEqual(['unmute', 'resume']);
	});

	it('keeps both mutes and restores them on the next visit', async () => {
		const data = new Map<string, string>();
		const store = {
			getItem: (k: string) => data.get(k) ?? null,
			setItem: (k: string, v: string) => void data.set(k, v)
		};
		const button = fakeButton();
		const soundButton = fakeButton();
		const { play } = startMusic(
			button as unknown as HTMLButtonElement,
			soundButton as unknown as HTMLButtonElement,
			{ onLaunch: true, sfx: quiet, store }
		);
		FakeAudio.allow = true;
		play();
		await settle();
		button.dispatchEvent(new Event('click'));
		soundButton.dispatchEvent(new Event('click'));

		const calls: string[] = [];
		const again = fakeButton();
		const againSound = fakeButton();
		startMusic(again as unknown as HTMLButtonElement, againSound as unknown as HTMLButtonElement, {
			onLaunch: true,
			sfx: { resume() {}, setMuted: (m: boolean) => calls.push(m ? 'mute' : 'unmute') },
			store
		});
		expect(FakeAudio.instances.at(-1)!.muted).toBe(true);
		expect(again.textContent).toBe('Unmute music');
		expect(againSound.textContent).toBe('Unmute sound');
		expect(calls).toEqual(['mute']);
	});

	it('when the music file fails, the Music button gives up and the Sound button still works (#102 review)', async () => {
		const button = fakeButton();
		const soundButton = fakeButton();
		const calls: string[] = [];
		const sfx = {
			resume: () => calls.push('resume'),
			setMuted: (muted: boolean) => calls.push(muted ? 'mute' : 'unmute')
		};
		FakeAudio.broken = true;
		const { play } = startMusic(
			button as unknown as HTMLButtonElement,
			soundButton as unknown as HTMLButtonElement,
			{ onLaunch: true, sfx }
		);
		play();
		await settle();
		expect(button.disabled).toBe(true);
		soundButton.dispatchEvent(new Event('click'));
		expect(calls).toEqual(['unmute', 'resume', 'mute']);
		expect(soundButton.textContent).toBe('Unmute sound');
	});

	describe('restart (#181)', () => {
		/** A started run with the music some way in. */
		async function playing(sfx: Sfx = quiet) {
			const button = fakeButton();
			const music = startMusic(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx
			});
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			music.play();
			await settle();
			audio.currentTime = 42;
			return { button, music, audio };
		}

		it('plays the music from the beginning again, as a launch does', async () => {
			const { music, audio } = await playing();
			music.restart();
			expect(audio.currentTime).toBe(0);
			expect(audio.paused).toBe(false);
		});

		it('leaves a muted player muted, and does not touch the engine', async () => {
			const calls: string[] = [];
			const sfx = {
				resume: () => calls.push('resume'),
				setMuted: (muted: boolean) => calls.push(muted ? 'mute' : 'unmute')
			};
			const { button, music, audio } = await playing(sfx);
			button.dispatchEvent(new Event('click'));
			expect(audio.muted).toBe(true);
			calls.length = 0;
			music.restart();
			expect(audio.currentTime).toBe(0);
			expect(audio.muted).toBe(true);
			expect(button.textContent).toBe('Unmute music');
			// The engine's context, suspended in a hidden tab, is left to engineAudio.
			expect(calls).toEqual([]);
		});

		it('a double restart is one restart', async () => {
			const { music, audio } = await playing();
			const plays = audio.plays;
			music.restart();
			audio.currentTime = 0.2;
			music.restart();
			expect(audio.currentTime).toBe(0);
			expect(audio.plays).toBe(plays);
		});

		it('before the music could play, rewinds and leaves the start to the next gesture', async () => {
			const button = fakeButton();
			const music = startMusic(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			const audio = FakeAudio.instances[0]!;
			music.play();
			await settle();
			expect(button.textContent).toBe('Play music');
			music.restart();
			expect(audio.currentTime).toBe(0);
			expect(audio.plays).toBe(1);
			FakeAudio.allow = true;
			win.dispatchEvent(new Event('keydown'));
			await settle();
			expect(audio.paused).toBe(false);
			expect(audio.currentTime).toBe(0);
		});

		it('a restart while play() is still pending still starts from the beginning', async () => {
			const button = fakeButton();
			const music = startMusic(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			music.play();
			audio.currentTime = 3;
			music.restart();
			await settle();
			expect(audio.currentTime).toBe(0);
			expect(audio.paused).toBe(false);
		});

		it('does nothing when the music file failed', async () => {
			const button = fakeButton();
			FakeAudio.broken = true;
			const music = startMusic(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			music.play();
			await settle();
			const plays = FakeAudio.instances[0]!.plays;
			expect(() => music.restart()).not.toThrow();
			expect(FakeAudio.instances[0]!.plays).toBe(plays);
			expect(button.textContent).toBe('Music unavailable');
		});
	});

	describe('duck (#569)', () => {
		it("dips under Minmei's song, eased, and comes back", () => {
			const music = startMusic(fakeButton() as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			music.play();
			music.duck(0.2);
			expect(audio.volume).toBeCloseTo(0.95);
			for (let i = 0; i < 40; i++) music.duck(0.2);
			expect(audio.volume).toBe(0.2);
			for (let i = 0; i < 40; i++) music.duck(1);
			expect(audio.volume).toBe(1);
		});

		it('does not dip while the Sound mute silences the song', () => {
			const soundButton = fakeButton();
			const music = startMusic(
				fakeButton() as unknown as HTMLButtonElement,
				soundButton as unknown as HTMLButtonElement,
				{ onLaunch: true, sfx: quiet }
			);
			FakeAudio.allow = true;
			music.play();
			soundButton.dispatchEvent(new Event('click'));
			for (let i = 0; i < 40; i++) music.duck(0.2);
			expect(FakeAudio.instances[0]!.volume).toBe(1);
		});

		describe("under Minmei's song and the hallucination's both (#3713)", () => {
			const under = 1 - SONG_VOICE.duck;
			/** A page's frames: the spell's song from its real player, Minmei's at `cassette`. */
			function page() {
				const soundButton = fakeButton();
				const music = startMusic(
					fakeButton() as unknown as HTMLButtonElement,
					soundButton as unknown as HTMLButtonElement,
					{ onLaunch: true, sfx: quiet }
				);
				const audio = FakeAudio.instances[0]!;
				const spell = createHallucinationAudio({
					element: () => Object.assign(new FakeAudio(), { preload: '', pause() {} })
				});
				spell.setOverride('blob:spell');
				FakeAudio.allow = true;
				music.play();
				const frames = (n: number, trapped: boolean, cassette = 0) => {
					for (let i = 0; i < n; i++) {
						const heard = spell.frame({
							state: trapped
								? {
										phase: 'trapped',
										elapsedMs: 0,
										depth: 0,
										recoveryMs: 0,
										visual: 0,
										impairment: 0
									}
								: undefined,
							frameMs: 1000 / 60,
							paused: false,
							ended: false,
							muted: music.isMuted()
						});
						music.duck(musicDuck(cassette), musicDuck(heard));
					}
				};
				return { audio, frames, soundButton };
			}

			it('stays down for as long as either is heard, and comes back after', () => {
				const { audio, frames } = page();
				// No cassette, or a silent one, does not lift it from under the spell's song.
				frames(600, true);
				expect(audio.volume).toBeCloseTo(under);
				frames(1, true);
				expect(audio.volume).toBeCloseTo(under);
				// The spell over, Minmei's song keeps it down.
				frames(300, false, SONG_VOICE.level);
				expect(audio.volume).toBeCloseTo(under);
				frames(300, false);
				expect(audio.volume).toBe(1);
			});

			it("dips under the spell's song with Sound muted: that one is Music's", () => {
				const { audio, frames, soundButton } = page();
				soundButton.dispatchEvent(new Event('click'));
				frames(100, true);
				expect(audio.volume).toBeCloseTo(under);
				frames(300, false, SONG_VOICE.level);
				expect(audio.volume).toBe(1);
			});

			it('is asked once a frame by the page: two calls would undo each other', () => {
				expect(mainSource.match(/soundtrack\.duck\(/g)).toHaveLength(1);
			});
		});
	});

	describe('silence for silent screens such as Earth credits (#3791)', () => {
		it('stops playback immediately and stays silent across per-frame duck(1) calls, even with Sound muted', async () => {
			const soundButton = fakeButton();
			const music = startMusic(
				fakeButton() as unknown as HTMLButtonElement,
				soundButton as unknown as HTMLButtonElement,
				{ onLaunch: true, sfx: quiet }
			);
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			music.play();
			await settle();
			expect(audio.paused).toBe(false);
			expect(audio.volume).toBe(1);

			// Silence on Earth Finish -> credits, then cassetteFrame calls duck(1) every frame.
			music.silence();
			expect(audio.paused).toBe(true);
			expect(audio.volume).toBe(0);
			for (let i = 0; i < 30; i++) music.duck(1);
			expect(audio.paused).toBe(true);
			expect(audio.volume).toBe(0);

			// Also works when Sound is muted (which makes duck() ignore 0) and ignores late overrides/clicks.
			music.restart();
			await settle();
			expect(audio.paused).toBe(false);
			expect(audio.volume).toBe(1);
			soundButton.dispatchEvent(new Event('click'));
			music.silence();
			expect(audio.paused).toBe(true);
			expect(audio.volume).toBe(0);
			music.setOverride('blob:player-theme');
			win.dispatchEvent(new Event('click'));
			await settle();
			expect(audio.paused).toBe(true);
			expect(audio.volume).toBe(0);
		});
	});
	describe('the sound effects unlock on a gesture even when muted music autoplays (#2052)', () => {
		/** True only while a real click, key or tap is being dispatched. */
		let gesture = false;
		function press(type: string) {
			gesture = true;
			win.dispatchEvent(new Event(type));
			gesture = false;
		}
		/** An AudioContext that only starts running when resumed inside a gesture. */
		function gestureSfx() {
			const state = { resumes: 0, running: false };
			const sfx: Sfx = {
				resume() {
					state.resumes++;
					if (gesture) state.running = true;
				},
				setMuted() {}
			};
			return { sfx, state };
		}
		function mutedStore() {
			const data = new Map([['robotech.mute', JSON.stringify({ music: true, sound: false })]]);
			return {
				getItem: (k: string) => data.get(k) ?? null,
				setItem: (k: string, v: string) => void data.set(k, v)
			};
		}

		it('after Reload to apply (no launch press), the first key starts the sound effects', async () => {
			const { sfx, state } = gestureSfx();
			startMusic(fakeButton() as unknown as HTMLButtonElement, sound(), {
				onLaunch: false,
				sfx,
				store: mutedStore()
			});
			await settle();
			// The muted music autoplayed outside a gesture; the context did not start.
			expect(FakeAudio.instances[0]!.paused).toBe(false);
			expect(state.running).toBe(false);
			press('keydown');
			await settle();
			expect(state.running).toBe(true);
		});

		it('after a gamepad launch, the first click or tap starts the sound effects', async () => {
			for (const type of ['click', 'pointerup', 'touchend']) {
				const { sfx, state } = gestureSfx();
				const { play } = startMusic(fakeButton() as unknown as HTMLButtonElement, sound(), {
					onLaunch: true,
					sfx,
					store: mutedStore()
				});
				play(); // the pad's launch press: no gesture
				await settle();
				expect(state.running, type).toBe(false);
				press(type);
				await settle();
				expect(state.running, type).toBe(true);
			}
		});
	});

	it('with no track (#2161) the slot is silent: nothing plays, the mute still toggles and is kept', async () => {
		const button = fakeButton();
		const saved: string[] = [];
		const store = {
			getItem: () => null,
			setItem: (_key: string, value: string) => void saved.push(value)
		};
		let resumed = 0;
		const { play } = startSilent(button as unknown as HTMLButtonElement, sound(), {
			onLaunch: true,
			sfx: { resume: () => resumed++, setMuted() {} },
			store
		});
		play();
		await settle();
		expect(FakeAudio.instances.every((a) => a.plays === 0 && a.src === '')).toBe(true);
		expect(resumed).toBe(1);
		expect(button.textContent).toBe('Mute music');
		button.dispatchEvent(new Event('click'));
		expect(button.textContent).toBe('Unmute music');
		expect(saved).toHaveLength(1);
	});

	describe('player-supplied local music override (#3581)', () => {
		it('fills an empty slot immediately after launch, plays once, ducks, mutes and clears back to silent', async () => {
			const button = fakeButton();
			const music = startSilent(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			music.play();
			await settle();
			expect(audio.src).toBe('');

			music.setOverride('blob:my-start-song');
			await settle();
			expect(audio.src).toBe('blob:my-start-song');
			expect(audio.loop).toBe(false);
			expect(audio.paused).toBe(false);

			// Ducks and mutes as the game soundtrack does.
			for (let i = 0; i < 40; i++) music.duck(0.2);
			expect(audio.volume).toBe(0.2);
			button.dispatchEvent(new Event('click'));
			expect(audio.muted).toBe(true);

			// One press back to game music clears the empty slot cleanly.
			music.setOverride(null);
			expect(audio.src).toBe('');
			expect(audio.paused).toBe(true);
			expect(button.disabled).toBe(false);
		});

		it('takes the file off an empty slot without pointing it at the page', () => {
			const calls: string[] = [];
			const el = {
				src: 'blob:mine',
				removeAttribute: (name: string) => void calls.push(`remove ${name}`),
				load: () => void calls.push('load')
			};
			clearSource(el);
			expect(calls).toEqual(['remove src', 'load']);
			expect(el.src).toBe('blob:mine');
		});

		it('keeps a good custom song when a pause cuts its play short', async () => {
			const button = fakeButton();
			const music = startMusic(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			music.play();
			await settle();
			vi.spyOn(audio, 'play').mockRejectedValueOnce(new DOMException('paused', 'AbortError'));
			let broken = 0;
			music.setOverride('blob:slow-to-load', { onBroken: () => broken++ });
			await settle();
			expect(broken).toBe(0);
			expect(audio.src).toBe('blob:slow-to-load');
			expect(button.disabled).toBe(false);
		});

		it('falls back to the game track when a custom file cannot play, without disabling Mute music', async () => {
			const button = fakeButton();
			const music = startMusic(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			music.play();
			await settle();
			expect(audio.src).toBe('track.ogg');

			let brokenCalls = 0;
			FakeAudio.brokenSrc = 'corrupt-song';
			music.setOverride('blob:corrupt-song', { onBroken: () => brokenCalls++ });
			await settle();
			// Immediately reverts to the game's track and notifies the caller.
			expect(brokenCalls).toBe(1);
			expect(audio.src).toBe('track.ogg');
			expect(audio.paused).toBe(false);
			expect(button.disabled).toBe(false);
			expect(button.textContent).toBe('Mute music');
		});

		it('switches live between a custom song and the game track with no reload', async () => {
			const button = fakeButton();
			const music = startMusic(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			music.play();
			await settle();
			expect(audio.src).toBe('track.ogg');

			music.setOverride('blob:player-theme');
			await settle();
			expect(audio.src).toBe('blob:player-theme');
			expect(audio.paused).toBe(false);

			music.setOverride(null);
			await settle();
			expect(audio.src).toBe('track.ogg');
			expect(audio.paused).toBe(false);
		});

		it('stays muted across tracks, and pressing Music in a silence only mutes', async () => {
			const button = fakeButton();
			const music = startSilent(button as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet
			});
			FakeAudio.allow = true;
			music.play();
			music.setOverride('blob:one');
			await settle();
			button.dispatchEvent(new Event('click'));
			music.request('blob:two', { battle: true });
			await settle();
			expect(FakeAudio.instances.every((a) => a.muted)).toBe(true);

			for (const a of FakeAudio.instances) a.dispatchEvent(new Event('ended'));
			button.dispatchEvent(new Event('click'));
			await settle();
			expect(button.textContent).toBe('Mute music');
			expect(FakeAudio.instances.every((a) => a.paused && !a.muted)).toBe(true);
		});
	});

	describe('fades (#4101)', () => {
		const sounding = () =>
			FakeAudio.instances.filter((a) => !a.paused).map((a) => [a.src, a.volume] as const);
		async function playing(url: string, context?: () => AudioContext | null) {
			const music = startSilent(fakeButton() as unknown as HTMLButtonElement, sound(), {
				onLaunch: true,
				sfx: quiet,
				...(context ? { context } : {})
			});
			FakeAudio.allow = true;
			music.play();
			music.setOverride(url);
			await settle();
			return music;
		}
		const run = (music: ReturnType<typeof startSilent>, ms: number) => {
			for (let t = 0; t < ms; t += 20) music.frame(20);
		};

		it('crossfades two elements over 5 s, both under the duck', async () => {
			const music = await playing('blob:calm');
			expect(music.request('blob:battle', { battle: true })).toBe(true);
			run(music, 2500);
			await settle();
			const half = Math.SQRT1_2;
			expect(sounding().map(([src]) => src)).toEqual(['blob:calm', 'blob:battle']);
			for (const [, volume] of sounding()) expect(volume).toBeCloseTo(half);
			for (let i = 0; i < 40; i++) music.duck(0.5);
			for (const [, volume] of sounding()) expect(volume).toBeCloseTo(half / 2);
			run(music, 2540);
			expect(sounding()).toEqual([['blob:battle', 0.5]]);
		});

		it('is stepped once a frame by the page', () => {
			expect(mainSource.match(/soundtrack\.frame\(/g)).toHaveLength(1);
		});

		it('fades out over 5 s outside battle, and starts nothing', async () => {
			const music = await playing('blob:calm');
			expect(music.request('blob:stealth')).toBe(false);
			run(music, 4900);
			expect(sounding().map(([src]) => src)).toEqual(['blob:calm']);
			run(music, 60_000);
			await settle();
			expect(sounding()).toEqual([]);
		});

		describe('MIA (#4287)', () => {
			it('mid-crossfade fades both out over 5 s; no event, file or duck brings any back', async () => {
				const music = await playing('blob:calm');
				music.request('blob:battle', { battle: true });
				run(music, 2500);
				await settle();
				for (let i = 0; i < 40; i++) music.duck(0.5);
				let last = sounding();
				expect(last).toHaveLength(2);
				music.mia(true);
				expect(music.request('blob:other', { battle: true })).toBe(false);
				music.setOverride('blob:mine');
				for (let t = 0; t < 4900; t += 100) {
					music.mia(true);
					music.duck(1);
					run(music, 100);
					for (const [src, volume] of sounding())
						expect(volume).toBeLessThan(last.find(([s]) => s === src)![1]);
					last = sounding();
				}
				expect(last.length).toBeGreaterThan(0);
				run(music, 60_000);
				music.request('blob:other', { battle: true });
				await settle();
				expect(sounding()).toEqual([]);
			});

			it('a retry plays at once, even mid-fade, and events work again', async () => {
				const music = await playing('blob:calm');
				music.mia(true);
				run(music, 1000);
				music.restart();
				await settle();
				expect(sounding()).toEqual([['blob:calm', 1]]);
				expect(music.request('blob:battle', { battle: true })).toBe(true);
				expect(sounding().map(([src]) => src)).toEqual(['blob:calm', 'blob:battle']);
			});
		});

		it('a restart mid-fade plays at once, at full volume and alone', async () => {
			const music = await playing('blob:calm');
			music.request('blob:battle', { battle: true });
			run(music, 1000);
			music.setOverride('blob:start');
			music.restart();
			await settle();
			expect(sounding()).toEqual([['blob:start', 1]]);
		});

		it('a battle file that will not play leaves the old one fading, and says so', async () => {
			const music = await playing('blob:calm');
			const broken = vi.fn();
			FakeAudio.brokenSrc = 'corrupt';
			music.request('blob:corrupt', { battle: true, onBroken: broken });
			await settle();
			expect(broken).toHaveBeenCalledOnce();
			expect(sounding().map(([src]) => src)).toEqual(['blob:calm']);
		});

		it('a tab hidden mid-crossfade is left with one track', async () => {
			const doc = Object.assign(new EventTarget(), { hidden: false });
			vi.stubGlobal('document', doc);
			const music = await playing('blob:calm');
			music.request('blob:battle', { battle: true });
			run(music, 1000);
			await settle();
			doc.hidden = true;
			doc.dispatchEvent(new Event('visibilitychange'));
			expect(sounding()).toEqual([['blob:battle', 1]]);
		});

		describe('where the volume is fixed (iOS)', () => {
			beforeEach(() => {
				vi.stubGlobal(
					'Audio',
					class extends FakeAudio {
						constructor() {
							super();
							Object.defineProperty(this, 'volume', { get: () => 1, set() {} });
						}
					}
				);
			});

			it('fades through a gain', async () => {
				const gains: { gain: { value: number }; connect(): void }[] = [];
				const ctx = {
					state: 'running',
					destination: {},
					createGain() {
						const gain = { gain: { value: 1 }, connect() {} };
						gains.push(gain);
						return gain;
					},
					createMediaElementSource: () => ({ connect() {} })
				} as unknown as AudioContext;
				const music = await playing('blob:calm', () => ctx);
				music.request('blob:battle', { battle: true });
				run(music, 2500);
				await settle();
				expect(sounding()).toHaveLength(2);
				for (const { gain } of gains) expect(gain.value).toBeCloseTo(Math.SQRT1_2);
			});

			it('cuts rather than play two songs at full volume when there is no context', async () => {
				const music = await playing('blob:calm');
				music.request('blob:battle', { battle: true });
				await settle();
				expect(sounding()).toEqual([['blob:battle', 1]]);
			});
		});
	});
});
