import { performance } from 'node:perf_hooks';
import { decide } from '../../src/core/guide/regultLab.ts';
import policy from '../../src/core/guide/regultPolicy.json' with { type: 'json' };

const point = { x: 2, y: 13, z: 12 };
const alarm = [{ at: point }];
const lab = { policy, alarms: () => alarm };
const inputs = [
	{ state: 'unaware', at: null, sees: false },
	{ state: 'heard', at: point, sees: false },
	{ state: 'spotted', at: point, sees: true }
];
let last;
const times = [];
let checksum = 0;
for (let n = 0; n < 1010; n++) {
	const start = performance.now();
	for (let i = 0; i < 100; i++) {
		last = decide(lab, point, inputs[i % 3], i % 2 === 0, last, 16);
		checksum += last.mask;
	}
	if (n >= 10) times.push((performance.now() - start) / 100);
}
times.sort((a, b) => a - b);
console.log(
	JSON.stringify({ batch: 100, medianMsPerCall: times[499], p95MsPerCall: times[949], checksum })
);
