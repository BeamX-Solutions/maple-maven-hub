/**
 * A phone number as typed ("0803 123 4567", "+234 803 123 4567", "2348031234567") in E.164 (+2348031234567),
 * the form Twilio needs for WhatsApp. Numbers without a country code are taken as Nigerian. Null if it can't be one.
 */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  const digits = trimmed.replace(/[\s\-().]/g, "");
  if (!/^\+?\d+$/.test(digits)) return null;

  let e164: string;
  if (digits.startsWith("+")) e164 = digits;
  else if (digits.startsWith("234")) e164 = `+${digits}`;
  else if (digits.startsWith("0")) e164 = `+234${digits.slice(1)}`;
  else if (/^[789]\d{9}$/.test(digits)) e164 = `+234${digits}`; // typed without the leading 0
  else return null;

  if (e164.startsWith("+234")) return /^\+234[789][01]\d{8}$/.test(e164) ? e164 : null;
  return /^\+[1-9]\d{7,14}$/.test(e164) ? e164 : null;
}

/** +2348031234567 → +234 803 123 4567, for display. Other countries are left as stored. */
export function formatPhone(e164: string): string {
  const m = /^\+234(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? `+234 ${m[1]} ${m[2]} ${m[3]}` : e164;
}
