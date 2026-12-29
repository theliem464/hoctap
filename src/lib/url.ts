export type QueryValue = string | number | boolean | null | undefined;

/** Ghép query string, bỏ qua giá trị rỗng. */
export function buildHref(pathname: string, params: Record<string, QueryValue> = {}): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === '') continue;
    sp.set(key, String(value));
  }
  const qs = sp.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/** Lấy query hiện tại (object) rồi ghi đè bằng các thay đổi, trả về href. */
export function hrefWith(
  pathname: string,
  current: Record<string, string | string[] | undefined>,
  changes: Record<string, QueryValue>,
): string {
  const merged: Record<string, QueryValue> = {};
  for (const [key, value] of Object.entries(current)) {
    merged[key] = Array.isArray(value) ? value[0] : value;
  }
  for (const [key, value] of Object.entries(changes)) {
    merged[key] = value;
  }
  return buildHref(pathname, merged);
}
