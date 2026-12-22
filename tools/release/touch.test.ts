import { describe, expect, it } from 'vitest';
import { Fingers, type TouchSender } from './touch.ts';

function recorder() {
	const sent: { type: string; ids: number[]; xs: number[] }[] = [];
	const cdp: TouchSender = {
		send: async (_method, params) => {
			sent.push({
				type: params.type,
				ids: params.touchPoints.map((p) => p.id),
				xs: params.touchPoints.map((p) => Math.round(p.x))
			});
		}
	};
	return { sent, fingers: new Fingers(cdp) };
}

describe('Fingers (#1430)', () => {
	it('lists every finger still down on each event, as the protocol wants', async () => {
		const { sent, fingers } = recorder();
		const steer = await fingers.press({ x: 100, y: 400 });
		const lever = await fingers.press({ x: 250, y: 600 });
		expect(sent.map((e) => e.ids)).toEqual([[steer], [steer, lever]]);
		await fingers.lift(steer);
		expect(sent.at(-1)).toEqual({ type: 'touchEnd', ids: [lever], xs: [250] });
		await fingers.lift();
		expect(sent.at(-1)).toEqual({ type: 'touchEnd', ids: [], xs: [] });
		expect(fingers.count).toBe(0);
	});

	it('drags in even steps and ends where it was sent', async () => {
		const { sent, fingers } = recorder();
		const id = await fingers.press({ x: 100, y: 400 });
		await fingers.drag(id, { x: 40, y: 400 }, 3);
		expect(sent.slice(1).map((e) => [e.type, e.xs[0]])).toEqual([
			['touchMove', 80],
			['touchMove', 60],
			['touchMove', 40]
		]);
	});

	it('refuses to drag a finger that is not down', async () => {
		const { fingers } = recorder();
		await expect(fingers.drag(7, { x: 0, y: 0 })).rejects.toThrow(/finger 7 is not down/);
	});
});
