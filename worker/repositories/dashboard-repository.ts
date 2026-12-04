export type AdminDashboardCountsRow = {
	properties_total: number;
	properties_active: number;
	rooms_total: number;
	beds_total: number;
	beds_available: number;
	beds_occupied: number;
	beds_reserved: number;
	beds_out_of_service: number;
	residents_total: number;
	applications_pending: number;
	stays_active: number;
	stays_planned: number;
};

/** One round trip of tenant-scoped aggregate counts. */
export async function getAdminDashboardCounts(
	db: D1Database,
	organizationId: string,
): Promise<AdminDashboardCountsRow> {
	const row = await db
		.prepare(
			`SELECT
				(SELECT COUNT(*) FROM properties WHERE organization_id = ?1) AS properties_total,
				(SELECT COUNT(*) FROM properties WHERE organization_id = ?1 AND status = 'active') AS properties_active,
				(SELECT COUNT(*) FROM rooms WHERE organization_id = ?1) AS rooms_total,
				(SELECT COUNT(*) FROM beds WHERE organization_id = ?1) AS beds_total,
				(SELECT COUNT(*) FROM beds WHERE organization_id = ?1 AND status = 'available') AS beds_available,
				(SELECT COUNT(*) FROM beds WHERE organization_id = ?1 AND status = 'occupied') AS beds_occupied,
				(SELECT COUNT(*) FROM beds WHERE organization_id = ?1 AND status = 'reserved') AS beds_reserved,
				(SELECT COUNT(*) FROM beds WHERE organization_id = ?1 AND status = 'out_of_service') AS beds_out_of_service,
				(SELECT COUNT(*) FROM resident_profiles WHERE organization_id = ?1) AS residents_total,
				(SELECT COUNT(*) FROM resident_applications WHERE organization_id = ?1 AND status = 'pending') AS applications_pending,
				(SELECT COUNT(*) FROM stays WHERE organization_id = ?1 AND status = 'active') AS stays_active,
				(SELECT COUNT(*) FROM stays WHERE organization_id = ?1 AND status = 'planned') AS stays_planned`,
		)
		.bind(organizationId)
		.first<AdminDashboardCountsRow>();

	if (!row) {
		throw new Error("dashboard counts query returned no row");
	}
	return row;
}
