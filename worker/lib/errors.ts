export class AppError extends Error {
	readonly status: number;
	readonly expose: boolean;

	constructor(message: string, status: number, expose = true) {
		super(message);
		this.name = "AppError";
		this.status = status;
		this.expose = expose;
	}
}

export class ValidationAppError extends AppError {
	constructor(message: string) {
		super(message, 400);
		this.name = "ValidationAppError";
	}
}

/** The organization's subscription does not allow this action (inactive or plan limit reached). */
export class SubscriptionRequiredError extends AppError {
	constructor(message: string) {
		super(message, 402);
		this.name = "SubscriptionRequiredError";
	}
}

export class UnauthorizedError extends AppError {
	constructor(message = "Unauthorized") {
		super(message, 401);
		this.name = "UnauthorizedError";
	}
}

export class ForbiddenError extends AppError {
	constructor(message = "Forbidden") {
		super(message, 403);
		this.name = "ForbiddenError";
	}
}

export class ConflictError extends AppError {
	constructor(message: string) {
		super(message, 409);
		this.name = "ConflictError";
	}
}

export class NotFoundError extends AppError {
	constructor(message = "Not Found") {
		super(message, 404);
		this.name = "NotFoundError";
	}
}

export class TooManyRequestsError extends AppError {
	constructor(message = "Too many requests") {
		super(message, 429);
		this.name = "TooManyRequestsError";
	}
}

export class ServiceUnavailableError extends AppError {
	constructor(message: string) {
		super(message, 503);
		this.name = "ServiceUnavailableError";
	}
}
