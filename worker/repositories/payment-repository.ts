export type PaymentKind = "booking" | "security_deposit" | "rent" | "other";
export type PaymentStatus = "pending" | "submitted" | "paid" | "void";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "card" | "online";

export type PaymentRow = {
	id: string;
	organization_id: string;
	resident_profile_id: string;
	property_id: string | null;
	stay_id: string | null;
	kind: PaymentKind;
	description: string | null;
	amount_minor: number;
	currency: string;
	due_date: string | null;
	period: string | null;
	status: PaymentStatus;
	method: PaymentMethod | null;
	reference: string | null;
	submitted_at: string | null;
	paid_at: string | null;
	review_note: string | null;
	void_reason: string | null;
	created_at: string;
	updated_at: string;
	resident_user_id: string;
	resident_name: string;
	resident_email: string;
	property_name: string | null;
	recorded_by_name: string | null;
};

const PAYMENT_SELECT = `SELECT
	p.id, p.organization_id, p.resident_profile_id, p.property_id, p.stay_id,
	p.kind, p.description, p.amount_minor, p.currency, p.due_date, p.period,
	p.status, p.method, p.reference, p.submitted_at, p.paid_at,
	p.review_note, p.void_reason, p.created_at, p.updated_at,
	rp.user_id AS resident_user_id,
	u.full_name AS resident_name,
	u.email AS resident_email,
	pr.name AS property_name,
	rb.full_name AS recorded_by_name
FROM payments p
INNER JOIN resident_profiles rp
	ON rp.organization_id = p.organization_id AND rp.id = p.resident_profile_id
INNER JOIN users u ON u.id = rp.user_id
LEFT JOIN properties pr ON pr.organization_id = p.organization_id AND pr.id = p.property_id
LEFT JOIN users rb ON rb.id = p.recorded_by_user_id`;

export type PaymentFilter = {
	status?: PaymentStatus;
	kind?: PaymentKind;
	residentProfileId?: string;
	propertyId?: string;
	/** Only pending charges whose due date is before this date (YYYY-MM-DD). */
	overdueBefore?: string;
	limit: number;
	offset: number;
};

export async function listPayments(
	db: D1Database,
	organizationId: string,
	filter: PaymentFilter,
): Promise<PaymentRow[]> {
	const result = await db
		.prepare(
			`${PAYMENT_SELECT}
			WHERE p.organization_id = ?1
				AND (?2 IS NULL OR p.status = ?2)
				AND (?3 IS NULL OR p.kind = ?3)
				AND (?4 IS NULL OR p.resident_profile_id = ?4)
				AND (?5 IS NULL OR p.property_id = ?5)
				AND (?6 IS NULL OR (p.status = 'pending' AND p.due_date IS NOT NULL AND p.due_date < ?6))
			ORDER BY
				CASE p.status WHEN 'submitted' THEN 0 WHEN 'pending' THEN 1 WHEN 'paid' THEN 2 ELSE 3 END,
				COALESCE(p.due_date, '9999-12-31') ASC,
				p.created_at DESC, p.id ASC
			LIMIT ?7 OFFSET ?8`,
		)
		.bind(
			organizationId,
			filter.status ?? null,
			filter.kind ?? null,
			filter.residentProfileId ?? null,
			filter.propertyId ?? null,
			filter.overdueBefore ?? null,
			filter.limit,
			filter.offset,
		)
		.all<PaymentRow>();
	return result.results;
}

export async function listPaymentsForUser(
	db: D1Database,
	organizationId: string,
	userId: string,
): Promise<PaymentRow[]> {
	const result = await db
		.prepare(
			`${PAYMENT_SELECT}
			WHERE p.organization_id = ? AND rp.user_id = ? AND p.status <> 'void'
			ORDER BY
				CASE p.status WHEN 'pending' THEN 0 WHEN 'submitted' THEN 1 ELSE 2 END,
				COALESCE(p.due_date, '9999-12-31') ASC,
				p.created_at DESC, p.id ASC`,
		)
		.bind(organizationId, userId)
		.all<PaymentRow>();
	return result.results;
}

export async function findPayment(
	db: D1Database,
	organizationId: string,
	paymentId: string,
): Promise<PaymentRow | null> {
	return db
		.prepare(`${PAYMENT_SELECT} WHERE p.organization_id = ? AND p.id = ?`)
		.bind(organizationId, paymentId)
		.first<PaymentRow>();
}

export type PaymentSummaryRow = {
	pending_count: number;
	pending_minor: number;
	submitted_count: number;
	submitted_minor: number;
	overdue_count: number;
	overdue_minor: number;
	collected_minor: number;
};

export async function getPaymentSummary(
	db: D1Database,
	organizationId: string,
	today: string,
	monthStart: string,
): Promise<PaymentSummaryRow> {
	const row = await db
		.prepare(
			`SELECT
				COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_count,
				COALESCE(SUM(CASE WHEN status = 'pending' THEN amount_minor ELSE 0 END), 0) AS pending_minor,
				COALESCE(SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END), 0) AS submitted_count,
				COALESCE(SUM(CASE WHEN status = 'submitted' THEN amount_minor ELSE 0 END), 0) AS submitted_minor,
				COALESCE(SUM(CASE WHEN status = 'pending' AND due_date IS NOT NULL AND due_date < ?2 THEN 1 ELSE 0 END), 0) AS overdue_count,
				COALESCE(SUM(CASE WHEN status = 'pending' AND due_date IS NOT NULL AND due_date < ?2 THEN amount_minor ELSE 0 END), 0) AS overdue_minor,
				COALESCE(SUM(CASE WHEN status = 'paid' AND paid_at >= ?3 THEN amount_minor ELSE 0 END), 0) AS collected_minor
			FROM payments
			WHERE organization_id = ?1`,
		)
		.bind(organizationId, today, monthStart)
		.first<PaymentSummaryRow>();
	return (
		row ?? {
			pending_count: 0,
			pending_minor: 0,
			submitted_count: 0,
			submitted_minor: 0,
			overdue_count: 0,
			overdue_minor: 0,
			collected_minor: 0,
		}
	);
}

export function insertPaymentStatement(
	db: D1Database,
	input: {
		id: string;
		organizationId: string;
		residentProfileId: string;
		propertyId: string | null;
		stayId: string | null;
		kind: PaymentKind;
		description: string | null;
		amountMinor: number;
		dueDate: string | null;
		period: string | null;
		createdByUserId: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT INTO payments (
				id, organization_id, resident_profile_id, property_id, stay_id, kind,
				description, amount_minor, due_date, period, created_by_user_id
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		)
		.bind(
			input.id,
			input.organizationId,
			input.residentProfileId,
			input.propertyId,
			input.stayId,
			input.kind,
			input.description,
			input.amountMinor,
			input.dueDate,
			input.period,
			input.createdByUserId,
		);
}

/** pending|submitted -> paid. Check `meta.changes > 0`. */
export function recordPaymentStatement(
	db: D1Database,
	input: {
		organizationId: string;
		paymentId: string;
		method: PaymentMethod;
		reference: string | null;
		paidAt: string;
		recordedByUserId: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE payments
			SET status = 'paid', method = ?3, reference = ?4, paid_at = ?5,
				recorded_by_user_id = ?6, review_note = NULL
			WHERE organization_id = ?1 AND id = ?2 AND status IN ('pending', 'submitted')`,
		)
		.bind(
			input.organizationId,
			input.paymentId,
			input.method,
			input.reference,
			input.paidAt,
			input.recordedByUserId,
		);
}

/** Resident claims they paid: pending -> submitted. Check `meta.changes > 0`. */
export function submitPaymentStatement(
	db: D1Database,
	input: {
		organizationId: string;
		paymentId: string;
		residentProfileId: string;
		method: PaymentMethod;
		reference: string | null;
		submittedAt: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE payments
			SET status = 'submitted', method = ?4, reference = ?5, submitted_at = ?6, review_note = NULL
			WHERE organization_id = ?1 AND id = ?2 AND resident_profile_id = ?3 AND status = 'pending'`,
		)
		.bind(
			input.organizationId,
			input.paymentId,
			input.residentProfileId,
			input.method,
			input.reference,
			input.submittedAt,
		);
}

/** Staff bounce a claimed payment: submitted -> pending. Check `meta.changes > 0`. */
export function rejectSubmissionStatement(
	db: D1Database,
	input: { organizationId: string; paymentId: string; note: string | null },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE payments
			SET status = 'pending', method = NULL, reference = NULL, submitted_at = NULL, review_note = ?3
			WHERE organization_id = ?1 AND id = ?2 AND status = 'submitted'`,
		)
		.bind(input.organizationId, input.paymentId, input.note);
}

/** Any non-void charge -> void. Check `meta.changes > 0`. */
export function voidPaymentStatement(
	db: D1Database,
	input: { organizationId: string; paymentId: string; reason: string },
): D1PreparedStatement {
	return db
		.prepare(
			`UPDATE payments
			SET status = 'void', void_reason = ?3
			WHERE organization_id = ?1 AND id = ?2 AND status <> 'void'`,
		)
		.bind(input.organizationId, input.paymentId, input.reason);
}

/**
 * Creates one pending rent charge for every active stay whose room has a
 * monthly rent, skipping residents who already have a live charge for the
 * period (the partial unique index makes the insert a no-op for those).
 */
export function generateRentStatement(
	db: D1Database,
	input: {
		organizationId: string;
		period: string;
		dueDate: string;
		propertyId: string | null;
		createdByUserId: string;
	},
): D1PreparedStatement {
	return db
		.prepare(
			`INSERT OR IGNORE INTO payments (
				id, organization_id, resident_profile_id, property_id, stay_id, kind,
				description, amount_minor, due_date, period, created_by_user_id
			)
			SELECT
				lower(
					hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' ||
					substr(hex(randomblob(2)), 2) || '-' ||
					substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' ||
					hex(randomblob(6))
				),
				s.organization_id, s.resident_profile_id, s.property_id, s.id, 'rent',
				'Rent for ' || ?2, r.monthly_rent_minor, ?3, ?2, ?5
			FROM stays s
			INNER JOIN rooms r ON r.organization_id = s.organization_id AND r.id = s.room_id
			WHERE s.organization_id = ?1
				AND s.status = 'active'
				AND r.monthly_rent_minor IS NOT NULL
				AND (?4 IS NULL OR s.property_id = ?4)`,
		)
		.bind(
			input.organizationId,
			input.period,
			input.dueDate,
			input.propertyId,
			input.createdByUserId,
		);
}

export type RoomPricingRow = {
	monthly_rent_minor: number | null;
	security_deposit_minor: number | null;
};

export async function findRoomPricing(
	db: D1Database,
	organizationId: string,
	roomId: string,
): Promise<RoomPricingRow | null> {
	return db
		.prepare(
			`SELECT monthly_rent_minor, security_deposit_minor
			FROM rooms WHERE organization_id = ? AND id = ?`,
		)
		.bind(organizationId, roomId)
		.first<RoomPricingRow>();
}

export async function countActiveStays(
	db: D1Database,
	organizationId: string,
	propertyId: string | null,
): Promise<number> {
	const row = await db
		.prepare(
			`SELECT COUNT(*) AS count FROM stays
			WHERE organization_id = ?1 AND status = 'active' AND (?2 IS NULL OR property_id = ?2)`,
		)
		.bind(organizationId, propertyId)
		.first<{ count: number }>();
	return row?.count ?? 0;
}

/** Resident user ids that received a rent charge for the period at or after `since`. */
export async function listRentRecipients(
	db: D1Database,
	organizationId: string,
	period: string,
	since: string,
): Promise<string[]> {
	const result = await db
		.prepare(
			`SELECT DISTINCT rp.user_id
			FROM payments p
			INNER JOIN resident_profiles rp
				ON rp.organization_id = p.organization_id AND rp.id = p.resident_profile_id
			WHERE p.organization_id = ? AND p.kind = 'rent' AND p.period = ? AND p.created_at >= ?`,
		)
		.bind(organizationId, period, since)
		.all<{ user_id: string }>();
	return result.results.map((row) => row.user_id);
}
