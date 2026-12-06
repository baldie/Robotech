import { describe, expect, it } from 'vitest';
import { preferPlaybackSession } from './audioSession';

/*
 * #116: on iOS, Web Audio follows the ringer (silent) switch unless the page
 * asks for a 'playback' session (Audio Session API, Safari 16.4+). Everywhere
 * else there is no navigator.audioSession, and nothing may change or throw.
 */
describe('preferPlaybackSession', () => {
	it("sets the session type to 'playback' where the browser has one", () => {
		const nav = { audioSession: { type: 'auto' } };
		expect(preferPlaybackSession(nav)).toBe(true);
		expect(nav.audioSession.type).toBe('playback');
	});

	it('does nothing where there is no audioSession', () => {
		const nav = {};
		expect(preferPlaybackSession(nav)).toBe(false);
		expect(nav).toEqual({});
	});

	it('does nothing without a navigator at all', () => {
		expect(preferPlaybackSession(undefined)).toBe(false);
		expect(preferPlaybackSession(null)).toBe(false);
	});

	it('swallows a setter that throws, so the engine sound still starts', () => {
		const nav = {
			audioSession: {
				get type() {
					return 'auto';
				},
				set type(_: string) {
					throw new DOMException('not allowed', 'InvalidStateError');
				}
			}
		};
		expect(() => preferPlaybackSession(nav)).not.toThrow();
		expect(preferPlaybackSession(nav)).toBe(false);
	});

	it('swallows a getter on navigator that throws', () => {
		const nav = Object.defineProperty({}, 'audioSession', {
			get() {
				throw new Error('blocked');
			}
		});
		expect(preferPlaybackSession(nav)).toBe(false);
	});
});
