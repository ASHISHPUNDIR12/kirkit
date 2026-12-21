export function normalizePhone(value: string): string | null {
  let phone = value.trim().replace(/[\s().-]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^91\d{10}$/.test(phone)) phone = '+' + phone;
  if (/^0\d{10}$/.test(phone)) phone = '+91' + phone.slice(1);
  if (/^\d{10}$/.test(phone)) phone = '+91' + phone;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}
