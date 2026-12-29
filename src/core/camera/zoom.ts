/** The mouse wheel's camera zoom (#3396). Stubs: the wheel moves nothing yet. */

export const CAMERA_ZOOM = { default: 1, min: 0.5, max: 1.5, step: 0.1 } as const;

export interface CameraZoom {
	/** Third-person distance scale relative to each mode's default (`min`..`max`). */
	readonly scale: number;
	/** True when scrolled all the way in to first person. */
	readonly firstPerson: boolean;
}
export interface CameraZoomState extends CameraZoom {
	readonly pos: number;
}

export function defaultCameraZoom(): CameraZoomState {
	return { pos: CAMERA_ZOOM.default, scale: CAMERA_ZOOM.default, firstPerson: false };
}
export function stepCameraZoom(state: CameraZoomState, _notches: number): CameraZoomState {
	return state;
}
export function isDefaultCameraZoom(_zoom: CameraZoom | null | undefined): boolean {
	return true;
}
