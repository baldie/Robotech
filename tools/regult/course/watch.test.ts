import { it, expect } from 'vitest';
import { watch, type Sample } from './watch';

// A 1.5-second peek and return. Change one thing at a time.
function replay(change: (ms: number) => Partial<Sample>) {
	const check = watch();
	for (let ms = 0; ms <= 15000; ms += 50) {
		const sees = ms % 1500 < 800;
		const result = check({
			ms,
			x: 2 * Math.cos((ms * 2 * Math.PI) / 1500),
			z: 0,
			sees,
			winding: sees,
			fired: false,
			retreat: false,
			seeking: !sees,
			...change(ms)
		});
		if (result) return result;
	}
}
it('detects empty peeks, pacing without sight, and a frozen search', () => {
	expect(replay(() => ({}))).toMatchObject({ reason: 'empty peeks', toMs: 10000 });
	expect(replay(() => ({ sees: false, winding: false, seeking: true }))?.reason).toBe('shuttle');
	expect(replay(() => ({ x: 0, sees: false, winding: false, seeking: true }))?.reason).toBe(
		'stationary search'
	);
});
it('allows bursts, deliberate holds, retreats, progress, and brief reversals', () => {
	expect(replay((ms) => ({ fired: ms % 1500 === 500 }))).toBeUndefined();
	expect(replay(() => ({ x: 0, seeking: false }))).toBeUndefined();
	expect(replay(() => ({ retreat: true }))).toBeUndefined();
	expect(replay((ms) => ({ z: ms / 500 }))).toBeUndefined();
	expect(replay((ms) => ({ retreat: ms === 7500 }))).toBeUndefined();
});
