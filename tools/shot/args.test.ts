// `npm run shot`'s arguments and scenarios (#1315).
import { describe, expect, it } from 'vitest';
import { pickShotCam } from '../../src/core/camera/shotCam';
import { shotFoes } from '../../src/core/body/placeFoes';
import { pickShotRuin } from '../../src/core/city/ruinPose';
import { pickShotPilot } from '../../src/core/city/shotSpots';
import {
	CHECK_BUDGET_MS,
	CHECK_FRAMES,
	parseShotArgs,
	shotQuery,
	stripFrames,
	type ShotArgs
} from './args';
import { SCENARIOS } from './scenarios';
import { imageExtension, mediaPath, PROXY_REFUSED, rawUrl, withImageExtension } from './upload';
import { shotDeadlineMs } from '../visual/capture';

const ok = (argv: string[]): ShotArgs => {
	const a = parseShotArgs(argv);
	if (typeof a === 'string') throw new Error(a);
	return a;
};

describe('npm run shot (#1315)', () => {
	it('opens a scenario with its own camera, or the one asked, or the game eye', () => {
		const a = ok(['destroid-volley']);
		expect(a.name).toBe('destroid-volley');
		expect(a.query).toContain(`shotcam=${SCENARIOS['destroid-volley']!.camera}`);
		expect(a.frames).toBe(1);
		expect(a.hud).toBe(false);
		expect(ok(['destroid-volley', '--camera', 'foe:1,20,0,-10']).query).toContain(
			'shotcam=foe:1,20,0,-10'
		);
		expect(ok(['destroid-volley', '--camera', 'game']).query).not.toContain('shotcam');
		expect(ok(['spawn']).hud).toBe(true);
		expect(ok(['spawn', '--no-hud']).hud).toBe(false);
		expect(ok(['spawn']).motion).toBe(false);
		expect(ok(['spawn', '--motion']).motion).toBe(true);
	});

	it('takes a raw query, more words, a frame, a strip and the upload', () => {
		const a = ok([
			'?biome=city&at=street',
			'--query',
			'cityseed=9',
			'--at',
			'12',
			'--frames',
			'4',
			'--every',
			'2',
			'--upload',
			'--said',
			'foot,beacon'
		]);
		expect(a.name).toBe('custom');
		expect(a.query).toBe('biome=city&at=street&cityseed=9');
		expect(a.scenario.frame).toBe(12);
		expect(stripFrames(a.scenario.frame, a.frames, a.every)).toEqual([6, 8, 10]);
		expect(a.upload).toBe(true);
		expect(a.said).toEqual(['foot', 'beacon']);
	});

	it('says what is wrong', () => {
		expect(parseShotArgs([])).toMatch(/name a scenario/);
		expect(parseShotArgs(['nope'])).toMatch(/no scenario nope/);
		expect(parseShotArgs(['spawn', '--frames', '0'])).toMatch(/whole number/);
		expect(parseShotArgs(['spawn', '--bogus'])).toMatch(/unknown option/);
		expect(parseShotArgs(['spawn', 'deck'])).toMatch(/one scenario/);
		expect(parseShotArgs(['--list'])).toBe('list');
	});

	it('keeps strip frames at 1 or later, ascending', () => {
		expect(stripFrames(10, 1, 3)).toEqual([]);
		expect(stripFrames(10, 5, 3)).toEqual([1, 4, 7]);
	});

	it('joins words with the later winning, and keeps the camera readable', () => {
		expect(shotQuery('a=1&b=2', 'b=3', 'pilot,0,~0,-12')).toBe('a=1&b=3&shotcam=pilot,0,~0,-12');
		expect(shotQuery('a=1&shotcam=x', '', undefined)).toBe('a=1&shotcam=x');
		expect(shotQuery('a=1&shotcam=x', '', null)).toBe('a=1');
	});

	it("every scenario's words read as the game reads them", () => {
		for (const [name, s] of Object.entries(SCENARIOS)) {
			const q = `?${ok([name]).query}`;
			if (s.camera) expect(pickShotCam(q), name).not.toBeNull();
			const p = new URLSearchParams(q);
			if (p.has('shotfoes')) expect(shotFoes(q), name).toBeGreaterThan(0);
			if (p.has('shotruin')) expect(pickShotRuin(q), name).not.toBeNull();
			if (p.has('shotpilot')) expect(pickShotPilot(q), name).not.toBeNull();
			// Within the visual check's budget, stepped no faster than the core can catch up.
			expect(s.frameMs ?? 16, name).toBeLessThanOrEqual(250);
		}
	});

	it('times a 5-frame shot against the visual check deadline for one that long', () => {
		const a = ok(['--check']);
		expect(a.check).toBe(true);
		expect(a.name).toBe('spawn');
		expect(a.scenario.frame).toBe(CHECK_FRAMES);
		expect(CHECK_BUDGET_MS).toBe(shotDeadlineMs({ frame: CHECK_FRAMES }));
	});

	it("shoots David's unlocked device by default, a friend's with --locked (#1597)", () => {
		expect(ok(['spawn']).locked).toBe(false);
		expect(ok(['spawn', '--locked']).locked).toBe(true);
	});

	it('uploads to decision-media by day, falling back to git where the proxy refuses', () => {
		expect(mediaPath('a.png', new Date('2026-12-14T03:00:00Z'))).toBe('shots/2026-12-14/a.png');
		expect(rawUrl('shots/x.png', 'o/r')).toBe(
			'https://raw.githubusercontent.com/o/r/decision-media/shots/x.png'
		);
		expect(
			PROXY_REFUSED.test(
				'gh: Write access to this GitHub API path is not permitted through this proxy.'
			)
		).toBe(true);
	});
});

describe('upload extensions (#1724)', () => {
	const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
	const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);
	it('reads the type from the bytes', () => {
		expect(imageExtension(png)).toBe('.png');
		expect(imageExtension(jpg)).toBe('.jpg');
		expect(imageExtension(new TextEncoder().encode('hello'))).toBeNull();
	});
	it('adds a missing extension, keeps a matching one, fixes a wrong one', () => {
		expect(withImageExtension('card', png)).toBe('card.png');
		expect(withImageExtension('card.png', png)).toBe('card.png');
		expect(withImageExtension('card.jpeg', jpg)).toBe('card.jpeg');
		expect(withImageExtension('card.jpg', png)).toBe('card.png');
	});
	it('refuses a file that is not an image', () => {
		expect(() => withImageExtension('card', new TextEncoder().encode('x'))).toThrow(/not a/);
	});
});
