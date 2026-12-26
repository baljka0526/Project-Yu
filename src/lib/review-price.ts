// Accept grouped prices from the field or clipboard without dropping signs or decimals.
export function priceDigits(value: string): string | null {
  const text = value.trim().replace(/^₮\s*|\s*₮$/, "");
  if (!text) return "";
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:\s\d{3})+)$/.test(text)) return null;
  return text.replace(/[,\s]/g, "").replace(/^0+(?=\d)/, "");
}

export function formatPriceInput(value: string) {
  const digits = priceDigits(value);
  return digits === null ? value : digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
