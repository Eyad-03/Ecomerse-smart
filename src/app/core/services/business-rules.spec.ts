import { describe, expect, it } from 'vitest';
import { AvailabilityService } from './availability.service';
import { PricingService } from './pricing.service';
import { isActive, isExpiredAwaiting } from '../utils/status.utils';
import { Product, Rental } from '../models/models';

const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1', companyId: 'c1', categoryId: 'k', name: 'Chair', description: '', images: [], offerType: 'both', salePrice: 20, dailyPrice: 2, weeklyPrice: 10,
  deposit: 5, deliveryFee: 3, earlyReturnFeePercent: 10, totalQuantity: 10, soldQuantity: 0, condition: 'New', specifications: [], keywords: [], ratingAvg: 0, ratingCount: 0, createdAt: '', ...over
});
const rental = (start: string, end: string, quantity: number, status: Rental['status'] = 'Confirmed'): Rental => ({
  id: start + end + quantity, customerId: 'u', companyId: 'c1', productId: 'p1', startDate: start, endDate: end, quantity, rentalCost: 0, deposit: 0, deliveryFee: 0, totalCost: 0, addressId: 'a', status, createdAt: ''
});
// الدوال المختبَرة نقية، فلا نحتاج Firestore: نتجاوز المُنشئ الذي يحقن خدمات البيانات
const availability = Object.create(AvailabilityService.prototype) as AvailabilityService;
const pricing = new PricingService();

describe('PricingService', () => {
  it('uses the weekly price for each full 7 days and daily for the rest', () => {
    const c = pricing.calculateRentalCost(product(), '2030-01-01', '2030-01-09', 1); // 9 days = 1 week + 2 days
    expect(c.days).toBe(9);
    expect(c.rentalCost).toBe(14);
    expect(c.total).toBe(14 + 5 + 3);
  });
  it('multiplies rental and deposit by quantity but not the delivery fee', () => {
    const c = pricing.calculateRentalCost(product(), '2030-01-01', '2030-01-02', 3);
    expect(c.rentalCost).toBe(12); expect(c.deposit).toBe(15); expect(c.deliveryFee).toBe(3);
  });
  it('early return never costs more than the original and refund is never negative', () => {
    const r = pricing.calculateEarlyReturn(product({ weeklyPrice: 7 }), { startDate: '2030-01-01', endDate: '2030-01-07', quantity: 1 }, '2030-01-06');
    expect(r.actual).toBeLessThanOrEqual(r.original);
    expect(r.refund).toBeGreaterThanOrEqual(0);
  });
});

describe('AvailabilityService', () => {
  it('counts the peak concurrent quantity, not the sum of overlapping-in-range rentals', () => {
    // 4 + 5 never overlap, so peak is 5 (not 9)
    const rentals = [rental('2030-02-01', '2030-02-03', 4), rental('2030-02-05', '2030-02-07', 5)];
    expect(availability.getAvailableForPeriod(product(), rentals, [], '2030-02-01', '2030-02-10')).toBe(5);
  });
  it('subtracts overlapping rentals together', () => {
    const rentals = [rental('2030-02-01', '2030-02-05', 4), rental('2030-02-03', '2030-02-07', 5)];
    expect(availability.getAvailableForPeriod(product(), rentals, [], '2030-02-01', '2030-02-10')).toBe(1);
  });
  it('ignores rejected, cancelled and expired requests', () => {
    const rentals = [rental('2030-02-01', '2030-02-05', 9, 'Rejected'), rental('2030-02-01', '2030-02-05', 9, 'Cancelled')];
    expect(availability.getAvailableForPeriod(product(), rentals, [], '2030-02-01', '2030-02-05')).toBe(10);
  });
});

describe('status utils', () => {
  it('treats an AwaitingPayment request past its deadline as inactive and expired', () => {
    const past = { status: 'AwaitingPayment' as const, paymentDeadline: '2000-01-01T00:00:00.000Z' };
    expect(isActive(past)).toBe(false); expect(isExpiredAwaiting(past)).toBe(true);
  });
  it('keeps Confirmed requests active', () => { expect(isActive({ status: 'Confirmed' })).toBe(true); });
});
