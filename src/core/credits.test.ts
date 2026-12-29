// Credits roll parsing (#3411): one source of truth (CREDITS.md / /credits.txt),
// fan-project notice kept (#2161), and any new credit appears automatically.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCredits } from './credits';

const REAL_CREDITS = readFileSync(resolve(process.cwd(), 'CREDITS.md'), 'utf8');

describe('parseCredits (#3411)', () => {
	it('keeps the fan-project notice (#2161) and extracts every major section and author from CREDITS.md', () => {
		const parsed = parseCredits(REAL_CREDITS);
		expect(parsed.notice).toContain('Robocross: City Adrift');
		expect(parsed.notice).toContain('unofficial, noncommercial fan game');
		expect(parsed.notice).toContain('contact@pocketsquire.com');

		const headings = parsed.sections.map((s) => s.title);
		expect(headings).toContain('3D models');
		expect(headings).toContain('Textures');
		expect(headings).toContain('Fonts');
		expect(headings).toContain('Audio');
		expect(headings).toContain('A note on the underlying designs');

		const flat = parsed.sections
			.flatMap((s) => s.entries.map((e) => `${e.role} ${e.credit}`))
			.join('\n');
		for (const author of [
			'cho3dman',
			'danyelon',
			'EricBlend',
			'DREAMTOYS',
			'jaimezegpi',
			'BrunoJavierLorenzaLE3',
			'ComunidadMacrossRT',
			'RGriffin65',
			'tipatat',
			'EH98',
			'LUX ART STUDIOS',
			'Solar System Scope',
			'David'
		])
			expect(flat, author).toContain(author);
		// Does not dump the 20-line MIT boilerplate verbatim into the roll.
		expect(flat).not.toContain('THE SOFTWARE IS PROVIDED "AS IS"');
	});

	it('picks up any newly added credit from the markdown without touching code', () => {
		const sample = [
			'# Credits',
			'',
			'Robocross: City Adrift is an unofficial, noncommercial fan game.',
			'',
			'## 3D models',
			'',
			'### Brand New Hover Tank (#9999)',
			'',
			'> This work is based on "Future Tank" (https://example.com/tank) by NewMaker99 licensed under CC-BY-4.0',
			'',
			'## Audio',
			'',
			'| Asset | Author | Licence | Source |',
			'|---|---|---|---|',
			'| Credits Theme | ComposerX | Owned by ComposerX | Original |'
		].join('\n');
		const parsed = parseCredits(sample);
		expect(parsed.notice).toContain('unofficial, noncommercial fan game');
		const models = parsed.sections.find((s) => s.title === '3D models')!;
		expect(models.entries.some((e) => e.credit.includes('NewMaker99'))).toBe(true);
		const audio = parsed.sections.find((s) => s.title === 'Audio')!;
		expect(
			audio.entries.some((e) => e.role.includes('Credits Theme') && e.credit.includes('ComposerX'))
		).toBe(true);
	});
});
