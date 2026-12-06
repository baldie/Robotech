import ogg from '../../assets/audio/music/Battle Stations.ogg?url';
import aac from '../../assets/audio/music/Battle Stations.m4a?url';

/**
 * With `onLaunch`, music waits for the intro's launch press instead of trying
 * to autoplay and starting on the first click or key: call the returned
 * function from inside that press, which is the user gesture browsers require.
 */
export function startMusic(button: HTMLButtonElement, { onLaunch = false } = {}): () => void {
	const music = new Audio();
	music.src = music.canPlayType('audio/ogg; codecs="vorbis"') ? ogg : aac;
	music.loop = true;
	const unlock = new AbortController();

	function play() {
		void music.play().then(
			() => {
				unlock.abort();
				button.textContent = music.muted ? 'Unmute music' : 'Mute music';
			},
			(error: unknown) => {
				if (error instanceof DOMException && error.name === 'NotAllowedError') {
					button.textContent = 'Play music';
				} else {
					unlock.abort();
					button.textContent = 'Music unavailable';
					button.disabled = true;
				}
			}
		);
	}
	function resume(event: Event) {
		if (event.target !== button) play();
	}
	if (!onLaunch) {
		window.addEventListener('click', resume, { signal: unlock.signal });
		window.addEventListener('keydown', resume, { signal: unlock.signal });
	}
	button.addEventListener('click', () => {
		if (music.paused) {
			play();
			return;
		}
		music.muted = !music.muted;
		button.textContent = music.muted ? 'Unmute music' : 'Mute music';
	});
	if (!onLaunch) play();
	return play;
}
