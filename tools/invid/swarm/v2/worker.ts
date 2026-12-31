/** One worker of ./batch (#4051): plays what it is sent, one at a time, and goes when the batch does. */
import process from 'node:process';
import { checked, played, type Job, type Result } from './encounter';
import { Scenes } from './scene';
import { checkedTrial, type TrialJob, type TrialResult } from './trial.job';

export interface Settings {
	/** Every run on a town of its own, as v1 plays them. */
	readonly cold: boolean;
	readonly scenes: number;
	readonly audit: number;
}
export type ToWorker<J = Job | TrialJob> = { readonly settings: Settings } | { readonly job: J };
export type FromWorker<R = Result | TrialResult> =
	| { readonly ready: true }
	/** An audited run went another way on a town of its own: nothing the batch made can be believed. */
	| { readonly broken: string }
	| {
			readonly result: R;
			readonly ms: number;
			readonly rssMb: number;
			readonly scenes: Scenes['counts'];
	  };

let settings: Settings = { cold: true, scenes: 0, audit: 0 };
let scenes = new Scenes(0);

function answer(job: Job | TrialJob): FromWorker {
	const from = performance.now();
	let result: Result | TrialResult;
	try {
		if ('trial' in job) result = checkedTrial(job, settings.cold, settings.audit);
		else result = settings.cold ? played(job) : checked(job, scenes, settings.audit);
	} catch (e) {
		return { broken: (e as Error).message };
	}
	return {
		result,
		ms: performance.now() - from,
		rssMb: process.resourceUsage().maxRSS / 1024,
		scenes: scenes.counts
	};
}

const say = (m: FromWorker) => process.send!(m);
process.on('message', (m: ToWorker) => {
	if ('settings' in m) {
		settings = m.settings;
		scenes = new Scenes(settings.scenes);
		say({ ready: true });
	} else say(answer(m.job));
});
// The batch is over, or was killed: nobody is left to play for.
process.on('disconnect', () => process.exit(0));
