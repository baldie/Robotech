// The phone's touch controls must all be reachable (#1430): every one shown
// sits wholly inside the screen and clear of every other, so no thumb lands on
// two at once or on one half off the glass. Read from the real page by the
// phone's boot check and its visual shots; judged here, with no browser, so
// the rule is unit tested.

/**
 * The HUD's on-screen controls a thumb presses (index.html): the top plates,
 * the thumb column, the Use prompt, and the radar on foot (#1477: a finger on
 * it holds it enlarged). In a world, the chat button too (#3364).
 */
export const TOUCH_CONTROLS = [
	'#reset',
	'#menu',
	'.mp-chat-open',
	'#transform',
	'#battloid',
	'#fire',
	'#missile',
	'#hop',
	'#crouch',
	'#exit',
	'#drop',
	'#drive',
	'#gas',
	'#repair-radial',
	'#radar'
] as const;

export interface Box {
	id: string;
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export interface TouchLayout {
	viewport: { width: number; height: number };
	/** The controls shown now; hidden ones are left out. */
	controls: Box[];
}

/** Sub-pixel rounding at a fractional DPR is not a fault. */
const SLACK = 0.5;

/** Why the layout fails, one line a fault; empty when every control is in and apart. */
export function touchLayoutProblems(layout: TouchLayout): string[] {
	const { width, height } = layout.viewport;
	const problems: string[] = [];
	const px = (n: number) => `${Math.round(n)}`;
	for (const c of layout.controls) {
		if (c.left < -SLACK || c.top < -SLACK || c.right > width + SLACK || c.bottom > height + SLACK) {
			problems.push(
				`${c.id} is off the ${width}×${height} screen (${px(c.left)},${px(c.top)} to ${px(c.right)},${px(c.bottom)})`
			);
		}
	}
	for (let i = 0; i < layout.controls.length; i++) {
		for (let j = i + 1; j < layout.controls.length; j++) {
			const a = layout.controls[i]!;
			const b = layout.controls[j]!;
			const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
			const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
			if (w > SLACK && h > SLACK) problems.push(`${a.id} overlaps ${b.id} by ${px(w)}×${px(h)} px`);
		}
	}
	return problems;
}

/**
 * The controls shown on the page now, in CSS pixels. A string, not a
 * function: tools have no DOM types. Shown means rendered (not `hidden`, not
 * `display: none`, not `visibility: hidden`) with some size.
 */
export async function readTouchControls(page: {
	evaluate(expression: string): Promise<unknown>;
}): Promise<TouchLayout> {
	return (await page.evaluate(`(() => {
		const controls = [];
		for (const selector of ${JSON.stringify(TOUCH_CONTROLS)}) {
			const el = document.querySelector(selector);
			if (!el || el.closest('[hidden]')) continue;
			const style = getComputedStyle(el);
			if (style.display === 'none' || style.visibility !== 'visible') continue;
			const r = el.getBoundingClientRect();
			if (r.width < 1 || r.height < 1) continue;
			controls.push({ id: selector, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
		}
		return { viewport: { width: innerWidth, height: innerHeight }, controls };
	})()`)) as TouchLayout;
}
