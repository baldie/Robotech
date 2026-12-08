import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('main.ts wiring (#180, #187)', () => {
	const main = readFileSync(new URL('../../main.ts', import.meta.url), 'utf-8');

	it("fires from the run's one handover predicate, beside tilt's recentre (#182)", () => {
		expect(main).toMatch(
			/if \(controlHandedOver\(run, step\.run\)\) \{[^}]*input\.recentre\(\);[^}]*\}/
		);
	});

	it("has no words at the handover: David's verdict on #187 was B, the HUD powers up alone", () => {
		expect(main).not.toMatch(/ui\/hud\/handover|handover\.(?:frame|reset|handedOver)/);
		expect(main).not.toMatch(/\?cue=/);
	});
});

describe('the HUD entrance in the stylesheet (#180)', () => {
	const intro = readFileSync(new URL('../intro.css', import.meta.url), 'utf-8');
	const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf-8');
	const keyframes = (name: string) =>
		new RegExp(String.raw`@keyframes ${name} \{([\s\S]*?)\n\}`).exec(theme)?.[1];

	it('holds the instruments back through the launch', () => {
		expect(intro).toMatch(/body\[data-intro='launch'\] #instruments[\s,{]/);
	});

	it('brings every instrument in at the handover with the power-up', () => {
		for (const hud of ['#sight', '#reticle', '#instruments', '#controls', 'nav', '#fps']) {
			const rule = new RegExp(
				String.raw`body\[data-intro='flight'\][^{]*${hud}[^{]*\{[^}]*animation: ui-power `
			);
			expect(intro, hud).toMatch(rule);
		}
	});

	it('keeps a waiting control out of reach: hidden, not just transparent, before it powers up', () => {
		// Fill-mode both holds the first keyframe through the delay, so Restart
		// and Menu cannot be clicked or tabbed to while they are still invisible.
		const first = /0% \{([^}]*)\}/.exec(keyframes('ui-power')!)![1]!;
		expect(first).toContain('opacity: 0');
		expect(first).toContain('visibility: hidden');
		expect(intro).toMatch(/:is\(nav, #fps\) \{\s*animation: ui-power 360ms \d+ms both;/);
	});

	it('powers up in held steps, never eased (Decisions/0011: on twos)', () => {
		for (const name of ['ui-power']) {
			const body = keyframes(name);
			expect(body, name).toBeDefined();
			const stops = body!.match(/%\s*\{/g)!.length;
			const stepped = body!.match(/animation-timing-function: steps\(1, end\)/g)?.length ?? 0;
			expect(stepped, name).toBe(stops - 1);
		}
	});

	it('has no callout: no cue switch, no words (#187)', () => {
		const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf-8');
		expect(html).not.toContain('id="handover"');
		expect(theme).not.toContain('#handover');
		expect(intro).not.toContain('data-cue');
	});
});
