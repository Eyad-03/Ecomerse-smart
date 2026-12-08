export const RATES_FROM_JOD = { JOD: 1, USD: 1.41, EUR: 1.30, SAR: 5.29, AED: 5.18 } as const;
export type CurrencyCode = keyof typeof RATES_FROM_JOD;
// أسعار تقريبية ثابتة لأغراض العرض فقط
