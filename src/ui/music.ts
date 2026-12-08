import ogg from '../../assets/audio/music/Battle Stations.ogg?url';
import aac from '../../assets/audio/music/Battle Stations.m4a?url';
import type { Sfx } from './engineAudio';

/**
 * With `onLaunch`, music waits for the intro's launch press instead of trying
 * to autoplay and starting on the first click, key or tap: call the returned
 * function from inside that press, which is the user gesture browsers require.
 * A gamepad press is not a gesture, so if that play is refused, music falls
 * back to starting on the next click, key or tap, as it does without `onLaunch`.
 *
 * `sfx` (the engine sound, #92) starts on the same gesture and follows the
 * same mute button.
 */
export interface Music {
	/** Start the music; call it from inside a user gesture (see above). */
	play(): void;
	/**
	 * A restart or replay (#181): the music starts over from the top, as on a
	 * launch. It only rewinds: mute stays as the player left it, the engine
	 * (and its hidden-tab suspend) is untouched, and music still waiting for a
	 * gesture still waits, so it starts from the top when it gets one.
	 */
	restart(): void;
}

export function startMusic(
	button: HTMLButtonElement,
	{ onLaunch = false, sfx }: { onLaunch?: boolean; sfx: Sfx }
): Music {
	const music = new Audio();
	music.src = music.canPlayType('audio/ogg; codecs="vorbis"') ? ogg : aac;
	music.loop = true;
	const unlock = new AbortController();
	let resuming = false;
	let musicBroken = false;
	let sfxMuted = false;
	function resumeOnInput() {
		if (resuming) return;
		resuming = true;
		// A tap too (#244): the flight canvas cancels a touch's pointerdown and
		// touchstart, so a phone with no launch press (`?intro=0`, `?biome=city`)
		// sends no click. Its lift still arrives, and is a gesture.
		for (const type of ['click', 'keydown', 'pointerup', 'touchend']) {
			window.addEventListener(type, resume, { signal: unlock.signal });
		}
	}

	function play() {
		sfx.resume();
		void music.play().then(
			() => {
				unlock.abort();
				button.textContent = music.muted ? 'Unmute sound' : 'Mute sound';
			},
			(error: unknown) => {
				if (error instanceof DOMException && error.name === 'NotAllowedError') {
					button.textContent = 'Play music';
					resumeOnInput();
				} else {
					unlock.abort();
					// The music is gone but the engine still plays: the button
					// stays its mute (#102 review).
					musicBroken = true;
					button.textContent = sfxMuted ? 'Unmute sound' : 'Mute sound';
				}
			}
		);
	}
	function resume(event: Event) {
		if (event.target !== button) play();
	}
	if (!onLaunch) resumeOnInput();
	button.addEventListener('click', () => {
		if (musicBroken) {
			sfxMuted = !sfxMuted;
			sfx.setMuted(sfxMuted);
			button.textContent = sfxMuted ? 'Unmute sound' : 'Mute sound';
			return;
		}
		if (music.paused) {
			play();
			return;
		}
		music.muted = !music.muted;
		sfx.setMuted(music.muted);
		button.textContent = music.muted ? 'Unmute sound' : 'Mute sound';
	});
	if (!onLaunch) play();
	function restart() {
		if (musicBroken) return;
		music.currentTime = 0;
	}
	return { play, restart };
}
