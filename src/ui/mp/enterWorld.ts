/** Into a joined world (#2876). A stub: what main.ts does today, with nothing over it. */
import type { JoinCover } from './joinCover';

export const LOST_WORLD = 'Lost the connection to that world.';

export interface JoinSteps<L, C> {
	load(): Promise<L>;
	build(loaded: L): C;
	ready(): Promise<unknown>;
	enter(loaded: L, city: C): Promise<void>;
	drawn(): Promise<unknown>;
	reload(): void;
}

export async function enterBehind<L, C>(
	_joined: {
		readonly client: { keepAlive(): void };
		readonly link: { readonly open: boolean; onClose(listener: () => void): void };
	},
	_cover: JoinCover,
	steps: JoinSteps<L, C>
): Promise<void> {
	const loaded = await steps.load();
	await steps.enter(loaded, steps.build(loaded));
}
