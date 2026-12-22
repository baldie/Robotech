// The fuel meter is gone (#1135, David): no gauge, no fuel crates, no limit.
// Nothing the player reads may say "fuel" again, so no file under src/ui (the
// HUD, the menus, their styles) holds the word, outside the tests.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const UI = fileURLToPath(new URL('.', import.meta.url));

function files(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
		const path = join(dir, e.name);
		if (e.isDirectory()) return files(path);
		return /\.test\.ts$/.test(e.name) ? [] : [path];
	});
}

describe('no fuel in the UI (#1135)', () => {
	it('says "fuel" nowhere under src/ui', () => {
		const found = files(UI).filter((f) => /fuel/i.test(readFileSync(f, 'utf8')));
		expect(found.map((f) => f.slice(UI.length))).toEqual([]);
	});
});
