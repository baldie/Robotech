export interface GasPresses {
	pressGas(down: boolean): void;
}

export function bindGasButton(_button: HTMLElement | null, _input: GasPresses) {
	return { show(_on: boolean) {} };
}
