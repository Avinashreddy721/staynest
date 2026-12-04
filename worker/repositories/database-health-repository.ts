const requiredTables = [
	"organizations",
	"users",
	"organization_memberships",
	"properties",
	"rooms",
	"beds",
] as const;

type TableCountRow = {
	table_count: number;
};

/**
 * Confirms the local or bound D1 database has the six StayNest tables.
 * Uses a fixed allow-list of table names. No user input is interpolated.
 */
export async function hasRequiredSchema(db: D1Database): Promise<boolean> {
	const placeholders = requiredTables.map(() => "?").join(", ");
	const row = await db
		.prepare(
			`SELECT COUNT(*) AS table_count
			FROM sqlite_master
			WHERE type = 'table'
				AND name IN (${placeholders})`,
		)
		.bind(...requiredTables)
		.first<TableCountRow>();

	return row?.table_count === requiredTables.length;
}
