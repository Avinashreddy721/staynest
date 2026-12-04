import type { HealthResponse } from "../../shared/types/health.ts";
import { ApiError, parseApiError } from "./api-errors.ts";
import { CSRF_HEADER_NAME, readCsrfToken } from "./csrf.ts";

export { ApiError, errorMessage, fieldErrorsOf } from "./api-errors.ts";

type Query = Record<string, string | number | boolean | null | undefined>;

type RequestOptions = {
	method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
	body?: unknown;
	query?: Query;
	signal?: AbortSignal;
};

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

let unauthorizedHandler: (() => void) | null = null;

/** AuthContext registers this so an expired session returns the user to a signed-out state. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
	unauthorizedHandler = handler;
}

export function buildUrl(path: string, query?: Query): string {
	if (!query) {
		return path;
	}
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(query)) {
		if (value !== undefined && value !== null && value !== "") {
			params.set(key, String(value));
		}
	}
	const search = params.toString();
	return search ? `${path}?${search}` : path;
}

async function readBody(response: Response): Promise<unknown> {
	const text = await response.text();
	if (!text) {
		return null;
	}
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return null;
	}
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
	const method = options.method ?? "GET";
	const headers = new Headers({ Accept: "application/json" });
	let body: string | undefined;

	if (options.body !== undefined) {
		headers.set("Content-Type", "application/json");
		body = JSON.stringify(options.body);
	}

	if (!SAFE_METHODS.has(method)) {
		const token = readCsrfToken();
		if (token) {
			headers.set(CSRF_HEADER_NAME, token);
		}
	}

	let response: Response;
	try {
		response = await fetch(buildUrl(path, options.query), {
			method,
			headers,
			body,
			credentials: "include",
			signal: options.signal,
		});
	} catch (error) {
		if (error instanceof DOMException && error.name === "AbortError") {
			throw error;
		}
		throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
	}

	const data = await readBody(response);

	if (!response.ok) {
		if (response.status === 401 && !path.startsWith("/api/auth/login")) {
			unauthorizedHandler?.();
		}
		throw parseApiError(response.status, data, response.statusText);
	}

	return data as T;
}

export const api = {
	get: <T>(path: string, query?: Query, signal?: AbortSignal) =>
		apiRequest<T>(path, { method: "GET", query, signal }),
	post: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: "POST", body }),
	patch: <T>(path: string, body?: unknown) => apiRequest<T>(path, { method: "PATCH", body }),
	delete: <T>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
};

export async function fetchHealth(): Promise<HealthResponse> {
	const response = await fetch("/api/health", { cache: "no-store" });

	if (!response.ok) {
		throw new Error(`Health check failed with status ${response.status}`);
	}

	const body: unknown = await response.json();

	if (!isHealthResponse(body)) {
		throw new Error("Health check returned an unexpected payload");
	}

	return body;
}

function isHealthResponse(value: unknown): value is HealthResponse {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const candidate = value as Partial<HealthResponse>;
	return candidate.status === "ok" && candidate.application === "StayNest";
}
