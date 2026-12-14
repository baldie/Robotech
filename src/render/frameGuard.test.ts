import { describe, expect, it, vi } from 'vitest';
import { guardFrame } from './frameGuard';

describe('a guarded frame callback (#1380)', () => {
	it('runs every frame while it does not throw', () => {
		let n = 0;
		const frame = guardFrame('test', () => n++);
		frame();
		frame();
		expect(n).toBe(2);
	});

	it('on a throw logs once, lets go, and skips every later frame', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		let n = 0;
		const letGo = vi.fn();
		const frame = guardFrame(
			'Building 7',
			() => {
				n++;
				throw new TypeError('boom');
			},
			letGo
		);
		expect(() => frame()).not.toThrow();
		frame();
		frame();
		expect(n).toBe(1);
		expect(letGo).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalledTimes(1);
		expect(error.mock.calls[0]![0]).toContain('Building 7');
		error.mockRestore();
	});

	it('survives a let-go that throws too', () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const frame = guardFrame(
			'x',
			() => {
				throw new Error('a');
			},
			() => {
				throw new Error('b');
			}
		);
		expect(() => frame()).not.toThrow();
		expect(error).toHaveBeenCalledTimes(2);
		error.mockRestore();
	});
});
