import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startMusic } from './music';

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
		const play = startMusic(button as unknown as HTMLButtonElement, { onLaunch: true, sfx: quiet });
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
		const play = startMusic(button as unknown as HTMLButtonElement, { onLaunch: true, sfx });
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
		const play = startMusic(button as unknown as HTMLButtonElement, { onLaunch: true, sfx });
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
});
