// Real multi-finger touch for the phone checks (#1430). Playwright's
// touchscreen only taps; flying on a phone takes two fingers held and dragged
// (core/input/touch: the first steers, the second is the throttle lever), so
// this drives Chromium's own touch input through the DevTools protocol. The
// page sees the touchstart / pointerdown / pointermove a thumb sends.
import type { Page } from 'playwright';

export interface Point {
	x: number;
	y: number;
}

/** What Input.dispatchTouchEvent wants; kept narrow so a test can stand in for the CDP session. */
export interface TouchSender {
	send(
		method: 'Input.dispatchTouchEvent',
		params: { type: 'touchStart' | 'touchMove' | 'touchEnd'; touchPoints: TouchPoint[] }
	): Promise<unknown>;
}

interface TouchPoint {
	x: number;
	y: number;
	id: number;
	radiusX: number;
	radiusY: number;
	force: number;
}

/**
 * The fingers on the glass. Every event lists every finger still down, as
 * the protocol wants: a new finger's touchStart carries the others too, and a
 * lifted one is simply left out of the touchEnd.
 */
export class Fingers {
	private readonly down = new Map<number, Point>();
	private next = 1;

	constructor(private readonly cdp: TouchSender) {}

	static async on(page: Page): Promise<Fingers> {
		const cdp = await page.context().newCDPSession(page);
		return new Fingers(cdp as unknown as TouchSender);
	}

	private points(): TouchPoint[] {
		return [...this.down].map(([id, p]) => ({
			x: p.x,
			y: p.y,
			id,
			radiusX: 6,
			radiusY: 6,
			force: 1
		}));
	}

	/** Puts a finger down; returns its id. */
	async press(at: Point): Promise<number> {
		const id = this.next++;
		this.down.set(id, { ...at });
		await this.cdp.send('Input.dispatchTouchEvent', {
			type: 'touchStart',
			touchPoints: this.points()
		});
		return id;
	}

	/** Slides a finger to `to` in `steps` moves, so the page sees a drag rather than a jump. */
	async drag(id: number, to: Point, steps = 6): Promise<void> {
		const from = this.down.get(id);
		if (!from) throw new Error(`finger ${id} is not down`);
		for (let i = 1; i <= steps; i++) {
			this.down.set(id, {
				x: from.x + ((to.x - from.x) * i) / steps,
				y: from.y + ((to.y - from.y) * i) / steps
			});
			await this.cdp.send('Input.dispatchTouchEvent', {
				type: 'touchMove',
				touchPoints: this.points()
			});
		}
	}

	/** Lifts one finger, or every finger. */
	async lift(id?: number): Promise<void> {
		if (id === undefined) this.down.clear();
		else this.down.delete(id);
		await this.cdp.send('Input.dispatchTouchEvent', {
			type: 'touchEnd',
			touchPoints: this.points()
		});
	}

	get count(): number {
		return this.down.size;
	}
}
