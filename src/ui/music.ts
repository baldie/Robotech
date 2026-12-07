import ogg from '../../assets/audio/music/Battle Stations.ogg?url';
import aac from '../../assets/audio/music/Battle Stations.m4a?url';
import type { Sfx } from './engineAudio';

/**
 * With `onLaunch`, music waits for the intro's launch press instead of trying
 * to autoplay and starting on the first click or key: call the returned
 * function from inside that press, which is the user gesture browsers require.
 * A gamepad press is not a gesture, so if that play is refused, music falls
 * back to starting on the next click or key, as it does without `onLaunch`.
 *
 * `sfx` (the engine sound, #92) starts on the same gesture and follows the
 * same mute button.
 */
export function startMusic(
	button: HTMLButtonElement,
	{ onLaunch = false, sfx }: { onLaunch?: boolean; sfx?: Sfx } = {}
): () => void {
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
		window.addEventListener('click', resume, { signal: unlock.signal });
		window.addEventListener('keydown', resume, { signal: unlock.signal });
	}

	function play() {
		sfx?.resume();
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
					if (sfx) {
						// The music is gone but the engine still plays: the button
						// stays its mute (#102 review).
						musicBroken = true;
						button.textContent = sfxMuted ? 'Unmute sound' : 'Mute sound';
					} else {
						button.textContent = 'Music unavailable';
						button.disabled = true;
					}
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
			sfx?.setMuted(sfxMuted);
			button.textContent = sfxMuted ? 'Unmute sound' : 'Mute sound';
			return;
		}
		if (music.paused) {
			play();
			return;
		}
		music.muted = !music.muted;
		sfx?.setMuted(music.muted);
		button.textContent = music.muted ? 'Unmute sound' : 'Mute sound';
	});
	if (!onLaunch) play();
	return play;
}
