import { EARTH, type Scenario } from './common.ts';

export const order = 1517;

const STAGES = ['light', 'medium', 'heavy', 'lastleg'] as const;
const FROM = {
	street: {
		about: 'from the street',
		query: `${EARTH}&scout=off&shotpilot=-184.2:0:1.9:90`,
		camera: 'building:19,26,~30,-4'
	},
	inside: { about: 'from inside', query: `${EARTH}&scout=off&shotpilot=-22.4:0.3:20:5` }
} as const;

/** `earth-ruin-<stage>-<street|inside>`, and `-phone`: one home of the Earth town at each step on its way down (#3418). */
export default Object.fromEntries(
	STAGES.flatMap((stage) =>
		(['street', 'inside'] as const).flatMap((from) =>
			([undefined, 'phone'] as const).map((device): [string, Scenario] => {
				const { about, query, ...camera } = FROM[from];
				return [
					`earth-ruin-${stage}-${from}${device ? `-${device}` : ''}`,
					{
						about: `A home of the Earth town ${about}, at its ${stage} damage stage (#3418)`,
						query: `${query}&shotruin=19:${stage}`,
						frameMs: 50,
						frame: 40,
						...camera,
						...(device ? { device } : {})
					}
				];
			})
		)
	)
) satisfies Record<string, Scenario>;
