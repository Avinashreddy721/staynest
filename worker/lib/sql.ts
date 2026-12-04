/**
 * Small SQL helpers shared by repositories.
 *
 * All values are bound through D1 prepared statements. Table and column names
 * passed to helpers come from repository constants, never from request input.
 */

export type PatchColumns = Record<string, string>;

/**
 * Builds `UPDATE <table> SET col = ?, ... WHERE <whereSql>` from the keys of
 * `patch` that are not `undefined`. A value of `null` clears the column.
 * Returns null when the patch is empty.
 */
export function buildPatchStatement(
	db: D1Database,
	input: {
		table: string;
		columns: PatchColumns;
		patch: Record<string, unknown>;
		whereSql: string;
		whereBinds: unknown[];
	},
): D1PreparedStatement | null {
	const assignments: string[] = [];
	const binds: unknown[] = [];

	for (const [key, column] of Object.entries(input.columns)) {
		const value = input.patch[key];
		if (value === undefined) {
			continue;
		}
		assignments.push(`${column} = ?`);
		binds.push(value);
	}

	if (assignments.length === 0) {
		return null;
	}

	return db
		.prepare(`UPDATE ${input.table} SET ${assignments.join(", ")} WHERE ${input.whereSql}`)
		.bind(...binds, ...input.whereBinds);
}

/** Escapes `%`, `_`, and `\` for use with `LIKE ? ESCAPE '\'`. */
export function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : "";
}

export function isUniqueViolation(error: unknown): boolean {
	return errorMessage(error).includes("UNIQUE constraint failed");
}

export function isForeignKeyViolation(error: unknown): boolean {
	return errorMessage(error).includes("FOREIGN KEY constraint failed");
}

export function isTriggerAbort(error: unknown, fragment: string): boolean {
	return errorMessage(error).includes(fragment);
}

export function changesOf(result: D1Result): number {
	return result.meta.changes ?? 0;
}

/** SQLite stores booleans as INTEGER 0/1. */
export function boolToInt(value: boolean): 0 | 1 {
	return value ? 1 : 0;
}

export function intToBool(value: number): boolean {
	return value === 1;
}

/** Normalizes optional free-text input: trims, and maps blank to null. */
export function blankToNull(value: string | null | undefined): string | null | undefined {
	if (value === undefined || value === null) {
		return value;
	}
	const trimmed = value.trim();
	return trimmed.length === 0 ? null : trimmed;
}
