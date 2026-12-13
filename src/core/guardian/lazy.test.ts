import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
/** Static (non-type) imports of a file, by specifier. */
const staticImports = (text: string) =>
	[...text.matchAll(/^import\s+(?!type\b)[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1]);

describe('Guardian loads only when it is on (#252 review)', () => {
	it('main.ts, the scene and the run import its movement, view and transform only lazily', () => {
		const heavy = [
			/guardian\/guardian$/,
			/guardian\/view$/,
			/render\/transform$/,
			/^\.\/transform$/
		];
		for (const file of ['../../main.ts', '../../render/scene.ts', '../run.ts']) {
			const found = staticImports(source(file)).filter((s) => heavy.some((h) => h.test(s!)));
			expect(found, file).toEqual([]);
		}
		expect(source('../../main.ts')).toContain("import('./core/guardian/guardian')");
		// And the city's rules hand the loaded step to the run (lost once in a merge), built
		// from data (#835 slice 4) with the loaded code, which hands its step on.
		expect(source('../../main.ts')).toContain(
			'city.rules(data, guardianCode, spaceRules, learnedKit)'
		);
		expect(source('../net/cityRules.ts')).toContain('step: code.core.stepGuardian,');
		// And space's (#905), built from data (#835 slice 3) with the same loaded code.
		expect(source('../../main.ts')).toContain('buildSpaceRules(spaceRulesSource, guardianCode)');
	});
});
