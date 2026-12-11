import { formatMoney } from "../lib/money.ts";
import { optionalJsonBody } from "../middleware/optional-json-body.ts";
import {
	createPaymentRoute,
	generateRentRoute,
	listMyPaymentsRoute,
	listPaymentsRoute,
	paymentSummaryRoute,
	recordPaymentRoute,
	rejectPaymentRoute,
	submitPaymentRoute,
	voidPaymentRoute,
} from "../routes/payments.ts";
import { requireOrganizationMembership } from "../services/authorization-service.ts";
import {
	createPayment,
	generateRent,
	getPaymentsSummary,
	listMyPayments,
	listPayments,
	recordPayment,
	rejectPaymentSubmission,
	submitMyPayment,
	voidPayment,
} from "../services/payment-service.ts";
import { emitRealtime, type RealtimeEmit } from "../services/realtime-service.ts";
import type { PaymentResponse } from "../../shared/types/payments.ts";
import type { AppOpenApi } from "../types/app.ts";

function staffChannel(payment: PaymentResponse) {
	return { kind: "org", organizationId: payment.organizationId } as const;
}

function residentChannel(payment: PaymentResponse) {
	return { kind: "user", userId: payment.residentUserId } as const;
}

export function mountPaymentRoutes(app: AppOpenApi): void {
	app.use("/api/organizations/:organizationId/payments/:paymentId/reject", optionalJsonBody);

	app.openapi(listPaymentsRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const { overdue, ...query } = c.req.valid("query");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listPayments(c.env.DB, membership, { ...query, overdueOnly: overdue === "true" }), 200);
	});

	app.openapi(paymentSummaryRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await getPaymentsSummary(c.env.DB, membership), 200);
	});

	app.openapi(listMyPaymentsRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		return c.json(await listMyPayments(c.env.DB, membership), 200);
	});

	app.openapi(createPaymentRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const payment = await createPayment(c.env.DB, membership, body);
		await emitRealtime(c, [
			{
				channel: staffChannel(payment),
				type: "payment.created",
				entityId: payment.id,
				message: `Charge of ${formatMoney(payment.amountMinor, payment.currency)} created for ${payment.residentName}`,
			},
			{
				channel: residentChannel(payment),
				type: "payment.created",
				entityId: payment.id,
				message: `New charge: ${formatMoney(payment.amountMinor, payment.currency)}${payment.description ? ` (${payment.description})` : ""}`,
			},
		]);
		return c.json(payment, 201);
	});

	app.openapi(generateRentRoute, async (c) => {
		const { organizationId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const { response, recipientUserIds } = await generateRent(c.env.DB, membership, body);
		const emits: RealtimeEmit[] = recipientUserIds.map((userId) => ({
			channel: { kind: "user", userId },
			type: "payment.created",
			message: `Rent for ${response.period} is now due`,
		}));
		if (response.created > 0) {
			emits.push({
				channel: { kind: "org", organizationId },
				type: "payment.created",
				message: response.message,
			});
		}
		await emitRealtime(c, emits);
		return c.json(response, 200);
	});

	app.openapi(recordPaymentRoute, async (c) => {
		const { organizationId, paymentId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const payment = await recordPayment(c.env.DB, membership, paymentId, body);
		await emitRealtime(c, [
			{
				channel: staffChannel(payment),
				type: "payment.paid",
				entityId: payment.id,
				message: `${formatMoney(payment.amountMinor, payment.currency)} received from ${payment.residentName}`,
			},
			{
				channel: residentChannel(payment),
				type: "payment.paid",
				entityId: payment.id,
				message: `Payment of ${formatMoney(payment.amountMinor, payment.currency)} received. Thank you.`,
			},
		]);
		return c.json(payment, 200);
	});

	app.openapi(submitPaymentRoute, async (c) => {
		const { organizationId, paymentId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const payment = await submitMyPayment(c.env.DB, membership, paymentId, body);
		await emitRealtime(c, [
			{
				channel: staffChannel(payment),
				type: "payment.submitted",
				entityId: payment.id,
				message: `${payment.residentName} submitted ${formatMoney(payment.amountMinor, payment.currency)} for confirmation`,
			},
		]);
		return c.json(payment, 200);
	});

	app.openapi(rejectPaymentRoute, async (c) => {
		const { organizationId, paymentId } = c.req.valid("param");
		const body = c.req.valid("json") ?? {};
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const payment = await rejectPaymentSubmission(c.env.DB, membership, paymentId, body);
		await emitRealtime(c, [
			{
				channel: residentChannel(payment),
				type: "payment.rejected",
				entityId: payment.id,
				message: "A payment you submitted could not be verified. Please check the details.",
			},
			{ channel: staffChannel(payment), type: "payment.rejected", entityId: payment.id },
		]);
		return c.json(payment, 200);
	});

	app.openapi(voidPaymentRoute, async (c) => {
		const { organizationId, paymentId } = c.req.valid("param");
		const body = c.req.valid("json");
		const membership = await requireOrganizationMembership(c.env.DB, c.get("authUser"), organizationId);
		const payment = await voidPayment(c.env.DB, membership, paymentId, body);
		await emitRealtime(c, [
			{ channel: staffChannel(payment), type: "payment.void", entityId: payment.id },
			{
				channel: residentChannel(payment),
				type: "payment.void",
				entityId: payment.id,
				message: "A charge on your account was cancelled.",
			},
		]);
		return c.json(payment, 200);
	});
}
