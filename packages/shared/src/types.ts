// Shared types between web and api. Expanded in subsequent phases.

export interface ApiResponse<T> {
	success: boolean;
	data?: T;
	error?: string;
}

export interface HealthResponse {
	ok: boolean;
	service: string;
	version: string;
}
