import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { FILL_CALLS, undrawnUntil } from './undrawn.ts';

describe('undrawnUntil (#2593)', () => {
	/** A page whose GL context logs what reaches it. */
	const page = (frame: number) => {
		const calls: string[] = [];
		class WebGL2RenderingContext {}
		const gl = WebGL2RenderingContext.prototype as Record<string, (...args: number[]) => void>;
		for (const name of [...FILL_CALLS, 'linkProgram', 'texImage2D'])
			gl[name] = (...args) => void calls.push(`${name}(${args.join()})`);
		const global: Record<string, unknown> = { WebGL2RenderingContext };
		runInNewContext(undrawnUntil(frame), global);
		return { calls, gl, global };
	};

	it('fills no pixel before its frame, and draws that frame with the same arguments', () => {
		const { calls, gl, global } = page(20);
		for (const done of [undefined, 1, 18]) {
			global['__robotechFrames'] = done;
			for (const name of FILL_CALLS) gl[name]!(1);
		}
		expect(calls).toEqual([]);
		global['__robotechFrames'] = 19;
		gl['drawElements']!(4, 36, 5123, 0);
		expect(calls).toEqual(['drawElements(4,36,5123,0)']);
	});

	it('leaves compiles and uploads alone: what the scene waits on still gets ready', () => {
		const { calls, gl } = page(20);
		gl['linkProgram']!(1);
		gl['texImage2D']!(2);
		expect(calls).toEqual(['linkProgram(1)', 'texImage2D(2)']);
	});
});
