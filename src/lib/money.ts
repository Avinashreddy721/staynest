/** Money is stored as whole minor units (paise). These helpers convert at the edges only. */

export function formatMoney(amountMinor: number, currency = "INR"): string {
	try {
		return new Intl.NumberFormat("en-IN", {
			style: "currency",
			currency,
			maximumFractionDigits: amountMinor % 100 === 0 ? 0 : 2,
		}).format(amountMinor / 100);
	} catch {
		return `${currency} ${(amountMinor / 100).toFixed(2)}`;
	}
}

/** "5,000" or "5000.50" -> paise. Returns null for blank or invalid input. */
export function rupeesToMinor(input: string): number | null {
	const cleaned = input.replace(/[,\s]/g, "");
	if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
		return null;
	}
	return Math.round(Number(cleaned) * 100);
}

export function minorToRupeesInput(amountMinor: number | null | undefined): string {
	if (amountMinor === null || amountMinor === undefined) {
		return "";
	}
	return amountMinor % 100 === 0 ? String(amountMinor / 100) : (amountMinor / 100).toFixed(2);
}

export function currentPeriod(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}
