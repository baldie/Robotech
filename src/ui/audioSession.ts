/**
 * iOS (#116): Web Audio follows the ringer switch by default, so with the
 * phone on silent the engine (an AudioContext) is muted while the music (an
 * <audio> element) plays on. A 'playback' audio session (Audio Session API,
 * Safari 16.4+) makes it play like media. Other browsers have no
 * navigator.audioSession and are left alone; nothing here ever throws.
 *
 * Returns whether the session type was set.
 */
export function preferPlaybackSession(nav: unknown): boolean {
	try {
		const session = (nav as { audioSession?: { type: string } } | null | undefined)?.audioSession;
		if (!session || typeof session !== 'object') return false;
		session.type = 'playback';
		return true;
	} catch {
		return false;
	}
}
