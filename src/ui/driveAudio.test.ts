import { describe, expect, it } from 'vitest';
import { DRIVE_CLIP_NAMES, IDLE_CLIP_NAMES } from '../core/audio/drive';
import loops from '../../assets/audio/sfx/loops.json';
import { driveUrls } from './driveAudio';

describe('the car sounds shipped (#810)', () => {
	it('finds both codecs of every clip and idle loop', () => {
		const urls = driveUrls();
		expect(Object.keys(urls).sort()).toEqual([...DRIVE_CLIP_NAMES, ...IDLE_CLIP_NAMES].sort());
		for (const u of Object.values(urls)) {
			expect(u.ogg).toMatch(/\.ogg/);
			expect(u.aac).toMatch(/\.m4a/);
		}
	});

	it('knows where each idle loop sits', () => {
		for (const name of IDLE_CLIP_NAMES) {
			const at = (loops as Record<string, { start: number; end: number }>)[name]!;
			expect(at.end).toBeGreaterThan(at.start + 1);
		}
	});
});
