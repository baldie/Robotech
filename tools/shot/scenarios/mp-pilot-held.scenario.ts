import { SHOT_CITY, type Scenario } from './common.ts';

export const order = 910;

/** Another player's pilot 17 m to the right of yours (`mpghosts=1`, debug), with what yours holds in the hand. */
const holding = (what: string, pose: string): Scenario => ({
	about: `Another player's pilot holding ${what} (#3037)`,
	query: `${SHOT_CITY}&at=chase&death=off&${pose}&shotpilot=-711.5:0.25:48.5:270&mpghosts=1&mpghostpark=on`,
	frameMs: 48,
	frame: 34,
	camera: '-711.5:1:65.5,3,-35,-8'
});

export default {
	'mp-pilot-kit': holding('the repair kit', 'repairpose=1'),
	'mp-pilot-disc': holding("Minmei's disc", 'repairpose=tape'),
	'mp-pilot-beacon': holding('the targeting beacon', 'beaconpose=carry')
} satisfies Record<string, Scenario>;
