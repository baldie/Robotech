// Self-registration for sounds (#3721, follows #1805 B):
// proves a made-up sound added from its own files only is picked up by both
// lazySfxFiles (the audio check's list) and sfx-loops (the encoding list),
// without editing either index file.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { assembleLazySfx, lazySfxFiles, type LazySfxModule } from '../../src/ui/lazySfxFiles';
import { writeOneShotFile } from './add';
import {
	assembleLoops,
	assembleOneShots,
	loadSfxEntries,
	SFX_ENTRIES_DIR,
	SFX_ENTRY_FILES,
	SFX_LOOPS,
	SFX_ONESHOTS
} from './sfx-loops';

describe('per-file sound registration (#3721)', () => {
	it('picks up a made-up sound from its own files only in both lazySfxFiles and sfx-loops', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'robotech-sound-reg-'));
		try {
			// 1. The made-up sound's own encoding file (same helper `npm run audio:add` writes).
			const sfxFile = writeOneShotFile(dir, 'made_up_ping', '2026-12-29');
			expect(sfxFile).not.toBeNull();
			const diskOneShots = assembleOneShots({
				...(await loadSfxEntries(SFX_ENTRIES_DIR)),
				...(await loadSfxEntries(dir))
			});
			expect(diskOneShots.find((s) => s.name === 'made_up_ping')).toEqual({
				name: 'made_up_ping',
				master: 'made_up_ping.wav'
			});

			// 2. The made-up sound's own `*Audio.ts` file exporting `lazySfx`.
			const audioFile = join(dir, 'madeUpPingAudio.ts');
			writeFileSync(
				audioFile,
				"export const lazySfx = { made_up_ping: { ogg: '/bundle/made_up_ping.ogg', aac: '/bundle/made_up_ping.m4a' } };\n"
			);
			const mod = (await import(pathToFileURL(audioFile).href)) as LazySfxModule;
			const mergedLazy = {
				...lazySfxFiles(),
				...assembleLazySfx({ './madeUpPingAudio.ts': mod })
			};
			expect(mergedLazy['made_up_ping.ogg']).toBe('/bundle/made_up_ping.ogg');
			expect(mergedLazy['made_up_ping.m4a']).toBe('/bundle/made_up_ping.m4a');
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('every tools/audio/sfx/*.sfx.ts imports sfxEntry, never sfx-loops, and has unique names', () => {
		expect(SFX_ENTRY_FILES.length).toBeGreaterThanOrEqual(29);
		for (const file of SFX_ENTRY_FILES) {
			const src = readFileSync(join(SFX_ENTRIES_DIR, file), 'utf8');
			expect(src, file).not.toMatch(/from '\.\.\/sfx-loops(\.ts)?'/);
		}
		const names = [...SFX_LOOPS, ...SFX_ONESHOTS].map((s) => s.name);
		expect(new Set(names).size).toBe(names.length);
	});

	it('refuses duplicate one-shots or loops across two files', () => {
		expect(() =>
			assembleOneShots({
				'a.sfx.ts': { default: { name: 'dup_shot', master: 'dup_shot.wav' } },
				'b.sfx.ts': { default: { name: 'dup_shot', master: 'dup_shot.wav' } }
			})
		).toThrow(/one-shot 'dup_shot' is in both a\.sfx\.ts and b\.sfx\.ts/);

		expect(() =>
			assembleLoops([], {
				'a.sfx.ts': {
					loops: [{ name: 'dup_loop', master: 'dup_loop.wav', make: (pcm) => pcm }]
				},
				'b.sfx.ts': {
					loops: [{ name: 'dup_loop', master: 'dup_loop.wav', make: (pcm) => pcm }]
				}
			})
		).toThrow(/loop 'dup_loop' is in both a\.sfx\.ts and b\.sfx\.ts/);
	});
});
