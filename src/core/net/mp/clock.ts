/**
 * A clock that moves only when told (#1556, spec section 11): the harness's
 * time. No real time anywhere in a multiplayer test, so a 10,000-tick lossy
 * session runs in the edit loop and runs the same every time.
 */
export interface ManualClock {
	/** Milliseconds since the clock began. */
	readonly now: number;
	/** Runs `fn` when the clock reaches `time` (at once on the next advance, if it is past). */
	at(time: number, fn: () => void): void;
	/**
	 * Moves the clock on `ms`, running each timer due on the way at its own
	 * time, earliest first (ties in the order they were set), including timers
	 * those timers set inside the window.
	 */
	advance(ms: number): void;
}

export function createManualClock(): ManualClock {
	let now = 0;
	let seq = 0;
	const timers: { time: number; seq: number; fn: () => void }[] = [];
	return {
		get now() {
			return now;
		},
		at(time, fn) {
			timers.push({ time: Math.max(time, now), seq: seq++, fn });
		},
		advance(ms) {
			const target = now + ms;
			for (;;) {
				let next = -1;
				for (let i = 0; i < timers.length; i++) {
					const t = timers[i]!;
					if (t.time > target) continue;
					const best = next < 0 ? null : timers[next]!;
					if (!best || t.time < best.time || (t.time === best.time && t.seq < best.seq)) next = i;
				}
				if (next < 0) break;
				const [timer] = timers.splice(next, 1);
				now = timer!.time;
				timer!.fn();
			}
			now = target;
		}
	};
}
