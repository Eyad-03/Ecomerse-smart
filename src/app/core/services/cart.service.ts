import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { CartLine, Order, Rental } from '../models/models';
import { Draft } from './request-flow.service';
import { nowIso, uid } from '../utils/date.utils';
import { round2 } from './pricing.service';

const KEY = 'cart.v1';

/** السلة في localStorage: منتجات للشراء والتأجير من عدة شركات */
@Injectable({ providedIn: 'root' })
export class CartService {
  readonly lines = signal<CartLine[]>(this.read());
  readonly count = computed(() => this.lines().length);
  readonly buyTotal = computed(() => round2(this.lines().filter(l => l.mode === 'buy').reduce((s, l) => s + l.unitPrice * l.quantity, 0)));
  readonly rentTotal = computed(() => round2(this.lines().filter(l => l.mode === 'rent')
    .reduce((s, l) => s + (l.rentalCost ?? 0) + (l.deposit ?? 0) + l.deliveryFee, 0)));
  readonly total = computed(() => round2(this.buyTotal() + this.rentTotal()));

  constructor() {
    effect(() => localStorage.setItem(KEY, JSON.stringify(this.lines())));
  }

  private read(): CartLine[] {
    try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; }
  }

  add(line: Omit<CartLine, 'id'>) {
    this.lines.update(ls => [...ls, { ...line, id: uid('c') }]);
  }
  remove(id: string) { this.lines.update(ls => ls.filter(l => l.id !== id)); }
  setQuantity(id: string, q: number) {
    this.lines.update(ls => ls.map(l => l.id === id ? { ...l, quantity: Math.max(1, Math.floor(q)) } : l));
  }
  clear() { this.lines.set([]); }

  /**
   * تقسيم السلة إلى طلبات:
   * كل بنود الشراء لشركة واحدة = Order واحد، وكل بند تأجير = Rental مستقل.
   * رسوم التوصيل للـOrder = أعلى رسم بين منتجاته (رحلة توصيل واحدة) — قرار تنفيذي مؤقت.
   */
  split(customerId: string, addressId: string, eventId?: string): Draft[] {
    const drafts: Draft[] = [];
    const buys = this.lines().filter(l => l.mode === 'buy');
    const byCompany = new Map<string, CartLine[]>();
    buys.forEach(l => byCompany.set(l.companyId, [...(byCompany.get(l.companyId) ?? []), l]));
    byCompany.forEach((ls, companyId) => {
      const deliveryFee = Math.max(...ls.map(l => l.deliveryFee));
      const items = ls.map(l => ({ productId: l.productId, name: l.name, quantity: l.quantity, unitPrice: l.unitPrice }));
      const data: Omit<Order, 'id'> = {
        customerId, companyId, items, addressId, deliveryFee,
        totalCost: round2(items.reduce((s, i) => s + i.unitPrice * i.quantity, 0) + deliveryFee),
        status: 'Pending', createdAt: nowIso(), ...(eventId ? { eventId } : {})
      };
      drafts.push({ kind: 'order', data });
    });
    this.lines().filter(l => l.mode === 'rent').forEach(l => {
      const data: Omit<Rental, 'id'> = {
        customerId, companyId: l.companyId, productId: l.productId, productName: l.name,
        startDate: l.startDate!, endDate: l.endDate!, quantity: l.quantity,
        rentalCost: l.rentalCost ?? 0, deposit: l.deposit ?? 0, deliveryFee: l.deliveryFee,
        totalCost: round2((l.rentalCost ?? 0) + (l.deposit ?? 0) + l.deliveryFee),
        addressId, status: 'Pending', createdAt: nowIso(), ...(eventId ? { eventId } : {})
      };
      drafts.push({ kind: 'rental', data });
    });
    return drafts;
  }
}
