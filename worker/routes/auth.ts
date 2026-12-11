import { createRoute, z } from "@hono/zod-openapi";
import {
	PASSWORD_MAX_LENGTH,
	PASSWORD_MIN_LENGTH,
} from "../config/auth.ts";
import { applicationDetailsBodyShape } from "./resident-applications.ts";

const messageSchema = z
	.object({
		message: z.string(),
	})
	.openapi("MessageResponse");

const membershipSchema = z
	.object({
		organizationId: z.string().uuid(),
		organizationName: z.string(),
		organizationSlug: z.string(),
		role: z.enum(["owner", "admin", "staff", "resident"]),
		status: z.enum(["active", "suspended"]),
	})
	.openapi("MembershipSummary");

export const authUserSchema = z
	.object({
		id: z.string().uuid(),
		email: z.string().email(),
		fullName: z.string(),
		emailVerified: z.boolean(),
		status: z.enum(["active", "disabled"]),
		memberships: z.array(membershipSchema),
	})
	.openapi("AuthUser");

const passwordSchema = z
	.string()
	.min(PASSWORD_MIN_LENGTH)
	.max(PASSWORD_MAX_LENGTH);

export const registerBodySchema = z
	.object({
		fullName: z.string().trim().min(1).max(120),
		email: z.string().trim().email().max(254),
		password: passwordSchema,
		confirmPassword: passwordSchema,
		organizationId: z.string().uuid(),
		requestedPropertyId: z.string().uuid().optional().nullable(),
		...applicationDetailsBodyShape,
	})
	.superRefine((value, ctx) => {
		if (value.password !== value.confirmPassword) {
			ctx.addIssue({
				code: "custom",
				message: "Passwords do not match",
				path: ["confirmPassword"],
			});
		}
	})
	.openapi("RegisterRequest");

export const registerResponseSchema = z
	.object({
		message: z.string(),
		user: authUserSchema,
	})
	.openapi("RegisterResponse");

export const verifyEmailBodySchema = z
	.object({
		token: z.string().min(32).max(128),
	})
	.openapi("VerifyEmailRequest");

export const resendVerificationBodySchema = z
	.object({
		email: z.string().trim().email().max(254),
	})
	.openapi("ResendVerificationRequest");

export const loginBodySchema = z
	.object({
		email: z.string().trim().email().max(254),
		password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
	})
	.openapi("LoginRequest");

export const loginResponseSchema = z
	.object({
		message: z.string(),
		user: authUserSchema,
	})
	.openapi("LoginResponse");

export const changePasswordBodySchema = z
	.object({
		currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
		newPassword: passwordSchema,
		confirmPassword: passwordSchema,
	})
	.superRefine((value, ctx) => {
		if (value.newPassword !== value.confirmPassword) {
			ctx.addIssue({
				code: "custom",
				message: "Passwords do not match",
				path: ["confirmPassword"],
			});
		}
	})
	.openapi("ChangePasswordRequest");

export const forgotPasswordBodySchema = z
	.object({
		email: z.string().trim().email().max(254),
	})
	.openapi("ForgotPasswordRequest");

export const resetPasswordBodySchema = z
	.object({
		token: z.string().min(32).max(128),
		newPassword: passwordSchema,
		confirmPassword: passwordSchema,
	})
	.superRefine((value, ctx) => {
		if (value.newPassword !== value.confirmPassword) {
			ctx.addIssue({
				code: "custom",
				message: "Passwords do not match",
				path: ["confirmPassword"],
			});
		}
	})
	.openapi("ResetPasswordRequest");

const errorMessageSchema = z
	.object({
		message: z.string(),
	})
	.openapi("ErrorMessage");

const jsonError = (description: string, status: 400 | 401 | 403 | 409 | 429 | 503) => ({
	[status]: {
		description,
		content: {
			"application/json": {
				schema: errorMessageSchema,
			},
		},
	},
});

export const registerRoute = createRoute({
	method: "post",
	path: "/api/auth/register",
	tags: ["Authentication"],
	summary: "Register and apply as a resident",
	description:
		"Creates a global user, password credentials, and a pending resident application. Never assigns owner, admin, or staff.",
	request: {
		body: {
			required: true,
			content: {
				"application/json": {
					schema: registerBodySchema,
				},
			},
		},
	},
	responses: {
		201: {
			description: "Registration accepted",
			content: {
				"application/json": {
					schema: registerResponseSchema,
				},
			},
		},
		...jsonError("Validation failed", 400),
		...jsonError("Origin or CSRF rejected", 403),
		...jsonError("Registration conflict", 409),
		...jsonError("Rate limited", 429),
		...jsonError("Email provider unavailable", 503),
	},
});

export const verifyEmailRoute = createRoute({
	method: "post",
	path: "/api/auth/verify-email",
	tags: ["Authentication"],
	summary: "Verify email address",
	request: {
		body: {
			required: true,
			content: {
				"application/json": {
					schema: verifyEmailBodySchema,
				},
			},
		},
	},
	responses: {
		200: {
			description: "Email verified",
			content: {
				"application/json": {
					schema: messageSchema,
				},
			},
		},
		...jsonError("Invalid token", 400),
		...jsonError("Origin rejected", 403),
		...jsonError("Rate limited", 429),
	},
});

export const resendVerificationRoute = createRoute({
	method: "post",
	path: "/api/auth/resend-verification",
	tags: ["Authentication"],
	summary: "Resend verification email",
	request: {
		body: {
			required: true,
			content: {
				"application/json": {
					schema: resendVerificationBodySchema,
				},
			},
		},
	},
	responses: {
		200: {
			description: "Generic acceptance",
			content: {
				"application/json": {
					schema: messageSchema,
				},
			},
		},
		...jsonError("Validation failed", 400),
		...jsonError("Origin rejected", 403),
		...jsonError("Rate limited", 429),
		...jsonError("Email provider unavailable", 503),
	},
});

export const loginRoute = createRoute({
	method: "post",
	path: "/api/auth/login",
	tags: ["Authentication"],
	summary: "Log in",
	description: "Creates a server-side session and sets secure cookies. Unverified users may log in; admin approval still requires verification.",
	request: {
		body: {
			required: true,
			content: {
				"application/json": {
					schema: loginBodySchema,
				},
			},
		},
	},
	responses: {
		200: {
			description: "Authenticated",
			content: {
				"application/json": {
					schema: loginResponseSchema,
				},
			},
		},
		...jsonError("Validation failed", 400),
		...jsonError("Invalid credentials", 401),
		...jsonError("Origin rejected", 403),
		...jsonError("Rate limited", 429),
	},
});

export const logoutRoute = createRoute({
	method: "post",
	path: "/api/auth/logout",
	tags: ["Authentication"],
	summary: "Log out",
	responses: {
		200: {
			description: "Session revoked",
			content: {
				"application/json": {
					schema: messageSchema,
				},
			},
		},
		...jsonError("Unauthorized", 401),
		...jsonError("Origin or CSRF rejected", 403),
	},
});

export const meRoute = createRoute({
	method: "get",
	path: "/api/auth/me",
	tags: ["Authentication"],
	summary: "Current user",
	responses: {
		200: {
			description: "Authenticated user and memberships from D1",
			content: {
				"application/json": {
					schema: authUserSchema,
				},
			},
		},
		...jsonError("Unauthorized", 401),
	},
});

export const changePasswordRoute = createRoute({
	method: "post",
	path: "/api/auth/change-password",
	tags: ["Authentication"],
	summary: "Change password",
	responses: {
		200: {
			description: "Password updated",
			content: {
				"application/json": {
					schema: messageSchema,
				},
			},
		},
		...jsonError("Validation failed", 400),
		...jsonError("Unauthorized", 401),
		...jsonError("Forbidden or CSRF/origin failure", 403),
	},
	request: {
		body: {
			required: true,
			content: {
				"application/json": {
					schema: changePasswordBodySchema,
				},
			},
		},
	},
});

export const forgotPasswordRoute = createRoute({
	method: "post",
	path: "/api/auth/forgot-password",
	tags: ["Authentication"],
	summary: "Request password reset",
	description: "Always returns a generic message to avoid account enumeration.",
	request: {
		body: {
			required: true,
			content: {
				"application/json": {
					schema: forgotPasswordBodySchema,
				},
			},
		},
	},
	responses: {
		200: {
			description: "Generic acceptance",
			content: {
				"application/json": {
					schema: messageSchema,
				},
			},
		},
		...jsonError("Validation failed", 400),
		...jsonError("Origin rejected", 403),
		...jsonError("Rate limited", 429),
		...jsonError("Email provider unavailable", 503),
	},
});

export const resetPasswordRoute = createRoute({
	method: "post",
	path: "/api/auth/reset-password",
	tags: ["Authentication"],
	summary: "Reset password with token",
	request: {
		body: {
			required: true,
			content: {
				"application/json": {
					schema: resetPasswordBodySchema,
				},
			},
		},
	},
	responses: {
		200: {
			description: "Password reset",
			content: {
				"application/json": {
					schema: messageSchema,
				},
			},
		},
		...jsonError("Invalid token or password", 400),
		...jsonError("Origin rejected", 403),
		...jsonError("Rate limited", 429),
	},
});
