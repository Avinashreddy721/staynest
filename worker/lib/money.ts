/** Formats minor units (e.g. paise) for short human messages such as realtime toasts. */
export function formatMoney(amountMinor: number, currency = "INR"): string {
	const major = amountMinor / 100;
	try {
		return new Intl.NumberFormat("en-IN", {
			style: "currency",
			currency,
			maximumFractionDigits: major % 1 === 0 ? 0 : 2,
		}).format(major);
	} catch {
		return `${major.toFixed(2)} ${currency}`;
	}
}
