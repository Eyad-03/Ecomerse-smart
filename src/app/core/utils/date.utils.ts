/** التاريخ المحلي بصيغة YYYY-MM-DD (وليس UTC، لتجنب فرق منتصف الليل بالأردن). */
export function todayStr(): string {
  return toDateStr(new Date());
}
export function toDateStr(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
export function addDays(date: string, n: number): string {
  const d = new Date(date + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}
/** عدد الأيام شاملًا اليومين: من 1 إلى 3 = 3 */
export function inclusiveDays(start: string, end: string): number {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1;
}
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}
export function minutesToTime(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}
export function nowIso(): string {
  return new Date().toISOString();
}
export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
/** يوم الأسبوع حسب الدليل: 0 = الأحد */
export function weekday(date: string): number {
  return new Date(date + 'T00:00:00').getDay();
}
