import { toggle } from '../core/experimentEntry';

// `?perf=on` (core/perf pickPerf; render/perfProbe, render/frameCapture, ui/perfCapture): `view`.
// The on-device frame capture (#1993, Mach's playbook §5): Start and Stop in the pause menu,
// then p50/p95/p99 frame time, missed frames and hitches as JSON to copy. Its own chunk.
export const order = 200;

export default toggle({
	param: 'perf',
	on: 'on',
	label: 'Frame capture',
	about:
		'Start capture in the pause menu, play, then pause and Stop: frame times, missed frames and hitches as JSON to paste into an issue',
	issue: 1993
});
