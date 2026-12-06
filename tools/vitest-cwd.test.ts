import { describe, expect, it } from 'vitest';
import { checkCanonicalCwd } from './vitest-cwd';

describe('checkCanonicalCwd', () => {
	it('passes when the cwd is already spelled as on disk', () => {
		expect(checkCanonicalCwd('C:\\repo', 'C:\\repo', {})).toEqual({ ok: true });
	});

	it('fails on a lowercase drive letter, naming both spellings, the facts and the fix', () => {
		const result = checkCanonicalCwd('c:\\repo', 'C:\\repo', { node: 'v24.0.0' });
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(result.message).toContain('c:\\repo');
		expect(result.message).toContain('C:\\repo');
		expect(result.message).toContain('node: v24.0.0');
		expect(result.message).toContain('npm test');
	});

	it('fails on any other segment spelled with a different case', () => {
		expect(checkCanonicalCwd('C:\\users\\david', 'C:\\Users\\David', {}).ok).toBe(false);
	});

	it('passes a junction, subst or mapped drive: a different path, not a different spelling (#111 review)', () => {
		const real = 'C:\\Users\\David\\Robotech';
		expect(checkCanonicalCwd('R:\\Robotech', real, {})).toEqual({ ok: true });
		expect(checkCanonicalCwd('C:\\tmp\\jbranch', real, {})).toEqual({ ok: true });
		expect(checkCanonicalCwd('Z:\\repo', '\\\\server\\share\\repo', {})).toEqual({ ok: true });
	});
});
