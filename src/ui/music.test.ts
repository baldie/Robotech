import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startMusic } from './music';
import type { Sfx } from './engineAudio';

/** Just enough of <audio> for startMusic: play() resolves or rejects as told. */
class FakeAudio {
	static instances: FakeAudio[] = [];
	static allow = false;
	/** Set to fail play() the way a broken or missing file does. */
	static broken = false;
	src = '';
	loop = false;
	muted = false;
	paused = true;
	plays = 0;
	currentTime = 0;
	constructor() {
		FakeAudio.instances.push(this);
	}
	canPlayType() {
		return 'probably';
	}
	play() {
		this.plays++;
		if (FakeAudio.broken) return Promise.reject(new DOMException('no source', 'NotSupportedError'));
		if (!FakeAudio.allow) {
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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('startMusic', () => {
	let win: EventTarget;
	beforeEach(() => {
		FakeAudio.instances = [];
		FakeAudio.allow = false;
		FakeAudio.broken = false;
		win = new EventTarget();
		vi.stubGlobal('Audio', FakeAudio);
		vi.stubGlobal('window', win);
	});
	afterEach(() => vi.unstubAllGlobals());

	it('by default tries at once, then retries on the next click until it plays', async () => {
		const button = fakeButton();
		startMusic(button as unknown as HTMLButtonElement, { sfx: quiet });
		await settle();
		const audio = FakeAudio.instances[0]!;
		expect(audio.plays).toBe(1);
		expect(button.textContent).toBe('Play music');
		FakeAudio.allow = true;
		win.dispatchEvent(new Event('click'));
		await settle();
		expect(audio.plays).toBe(2);
		expect(button.textContent).toBe('Mute sound');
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
			startMusic(button as unknown as HTMLButtonElement, { sfx: quiet });
			await settle();
			const audio = FakeAudio.instances[0]!;
			FakeAudio.allow = true;
			win.dispatchEvent(new Event(lift));
			await settle();
			expect(audio.plays, lift).toBe(2);
			expect(button.textContent, lift).toBe('Mute sound');
		}
	});

	it('on launch, waits for the launch press: no autoplay and no click listener before it', async () => {
		const button = fakeButton();
		startMusic(button as unknown as HTMLButtonElement, { onLaunch: true, sfx: quiet });
		win.dispatchEvent(new Event('click'));
		win.dispatchEvent(new Event('keydown'));
		await settle();
		expect(FakeAudio.instances[0]!.plays).toBe(0);
	});

	it('on launch, a press that was no gesture (a gamepad) leaves a resume on the next click or key', async () => {
		const button = fakeButton();
		const { play } = startMusic(button as unknown as HTMLButtonElement, {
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
		expect(button.textContent).toBe('Mute sound');
		// One-shot: once it plays, later input leaves it alone.
		win.dispatchEvent(new Event('click'));
		await settle();
		expect(audio.plays).toBe(2);
	});
	it('starts and mutes the sound effects with the music: one gesture, one mute button', async () => {
		const button = fakeButton();
		const calls: string[] = [];
		const sfx = {
			resume: () => calls.push('resume'),
			setMuted: (muted: boolean) => calls.push(muted ? 'mute' : 'unmute')
		};
		const { play } = startMusic(button as unknown as HTMLButtonElement, { onLaunch: true, sfx });
		expect(calls).toEqual([]);
		FakeAudio.allow = true;
		play();
		await settle();
		expect(calls).toEqual(['resume']);
		button.dispatchEvent(new Event('click'));
		button.dispatchEvent(new Event('click'));
		expect(calls).toEqual(['resume', 'mute', 'unmute']);
	});

	it('keeps the button working for the sound effects when the music file fails (#102 review)', async () => {
		const button = fakeButton();
		const calls: string[] = [];
		const sfx = {
			resume: () => calls.push('resume'),
			setMuted: (muted: boolean) => calls.push(muted ? 'mute' : 'unmute')
		};
		FakeAudio.broken = true;
		const { play } = startMusic(button as unknown as HTMLButtonElement, { onLaunch: true, sfx });
		play();
		await settle();
		expect(button.disabled).toBe(false);
		expect(button.textContent).toBe('Mute sound');
		const plays = FakeAudio.instances[0]!.plays;
		button.dispatchEvent(new Event('click'));
		expect(calls).toEqual(['resume', 'mute']);
		expect(button.textContent).toBe('Unmute sound');
		button.dispatchEvent(new Event('click'));
		expect(calls).toEqual(['resume', 'mute', 'unmute']);
		expect(FakeAudio.instances[0]!.plays).toBe(plays);
	});

	describe('restart (#181)', () => {
		/** A started run with the music some way in. */
		async function playing(sfx: Sfx = quiet) {
			const button = fakeButton();
			const music = startMusic(button as unknown as HTMLButtonElement, { onLaunch: true, sfx });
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
			expect(button.textContent).toBe('Unmute sound');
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
			const music = startMusic(button as unknown as HTMLButtonElement, {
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
			const music = startMusic(button as unknown as HTMLButtonElement, {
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
			const music = startMusic(button as unknown as HTMLButtonElement, {
				onLaunch: true,
				sfx: quiet
			});
			music.play();
			await settle();
			const plays = FakeAudio.instances[0]!.plays;
			expect(() => music.restart()).not.toThrow();
			expect(FakeAudio.instances[0]!.plays).toBe(plays);
			expect(button.textContent).toBe('Mute sound');
		});
	});
});
