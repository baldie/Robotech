import { describe, expect, it } from 'vitest';
import { buildInfo } from './builds';
import { newNames, OLD_NAMES } from './newNames';

describe("David's names in quoted text (#3479)", () => {
	it.each([
		['The Veritech lands on roofs', 'The jet fighter lands on roofs'],
		['Veritechs cast shadows', 'Jet fighters cast shadows'],
		['Every Veritech fighter in the same bands', 'Every jet fighter in the same bands'],
		['Ride the Veritech Cyclone', 'Ride the Cyclone'],
		["Put Minmei's song back on the disc", "Put the idol's song back on the disc"],
		["Minmei's disc shines", "Idol's disc shines"],
		["The Minmei's disc fix", "The idol's disc fix"],
		['Lynn Minmay on the radio', 'Idol on the radio'],
		['Pods stare at Minmei dolls', 'Pods stare at idol dolls'],
		['The Miss Macross board, MISS MACROSS', 'The Miss Idol board, MISS IDOL'],
		['Inside the SDF-1', 'Inside Star Defense Fortress 1 (SDF-1)'],
		["The SDF1's hull", "Star Defense Fortress 1's hull"],
		["Macross City's props, MACROSS CITY", "City Section 2's props, CITY SECTION 2"],
		['Protoculture and Battloid keep their names', 'Protoculture and Battloid keep their names']
	])('%s', (was, now) => {
		expect(newNames(was)).toBe(now);
		expect(now).not.toMatch(OLD_NAMES);
		expect(newNames(now)).toBe(now);
	});

	it('renames the titles and subjects the build panel lists', () => {
		const commit = (subject: string, body: string) => ({
			commit: 'abc1234',
			time: '2026-12-27T00:00:00Z',
			subject,
			body
		});
		const info = buildInfo(
			[
				commit('Merge pull request #9 from baldie/issue-8', 'The Veritech on the SDF-1 (#8)'),
				commit("Fix Minmei's disc", '')
			],
			2
		);
		expect(info.builds[0]!.prs[0]).toEqual({
			number: 9,
			title: 'The jet fighter on Star Defense Fortress 1 (SDF-1) (#8)',
			issues: [8]
		});
		expect(info.builds[1]!.subject).toBe("Fix the idol's disc");
	});
});
