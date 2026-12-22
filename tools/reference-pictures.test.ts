import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');

/** David's verdict on #2606 (#2610): the reference pictures stay out of the public repo. */
describe('Reference/ (#2610)', () => {
	it('tracks its README and .gitkeep files, never a picture', () => {
		const tracked = execFileSync('git', ['ls-files', 'Reference'], { cwd: ROOT, encoding: 'utf8' })
			.split('\n')
			.filter(Boolean);
		expect(tracked).toContain('Reference/README.md');
		expect(tracked.filter((f) => !/\/(README\.md|\.gitkeep)$/.test(f))).toEqual([]);
	});

	it('ignores a new picture in any category, of any type', () => {
		const pictures = [
			'Reference/new.png',
			'Reference/sdf-1/new.webp',
			'Reference/city-exteriors/new.JPG',
			'Reference/a-new-category/deeper/new.jpeg'
		];
		const ignored = execFileSync('git', ['check-ignore', '--no-index', ...pictures], {
			cwd: ROOT,
			encoding: 'utf8'
		});
		expect(ignored.split('\n').filter(Boolean)).toEqual(pictures);
	});
});
