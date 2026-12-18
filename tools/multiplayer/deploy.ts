/** Stub (#1586, test-first): the relay's deploy command. */
export interface RelayDeploy {
	readonly project: string;
	readonly service: string;
	readonly region: string;
	readonly maxInstances: number;
	readonly minInstances: number;
	readonly timeoutSeconds: number;
	readonly concurrency: number;
}

export const RELAY: RelayDeploy = {
	project: '',
	service: '',
	region: '',
	maxInstances: 0,
	minInstances: 0,
	timeoutSeconds: 0,
	concurrency: 0
};

export function deployCommand(_relay: RelayDeploy = RELAY): string[] {
	return [];
}

export function deployText(_relay: RelayDeploy = RELAY): string {
	return '';
}
