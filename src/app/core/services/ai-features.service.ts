import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { AiService } from './ai.service';
import { AvailabilityService, SplitPart } from './availability.service';
import { PricingService, round2 } from './pricing.service';
import { LanguageService } from './language.service';
import { CategoriesApiService, ProductsApiService, ServicesApiService, RentalsApiService, OrdersApiService } from './api';
import { Category, EventPlan, Package, PackageItem, Product, ServiceItem } from '../models/models';
import { todayStr } from '../utils/date.utils';

/**
 * Prompt و Schema لكل ميزة ذكاء اصطناعي فوق AiService.
 * القاعدة: النموذج يقترح JSON، والكود يتحقق من المخرجات ويجلب المنتجات والأسعار الحقيقية من Firestore.
 * النموذج لا يخترع منتجات ولا أسعار، والحسابات يقوم بها الكود.
 */

// ---- أدوات التحقق ----
const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const int = (v: unknown, min = 1, max = 100000): number => Math.min(max, Math.max(min, Math.round(Number(v) || min)));
const num = (v: unknown, d = 0): number => (Number.isFinite(Number(v)) ? Number(v) : d);
const S = {
  str: { type: 'string' }, num: { type: 'number' }, int: { type: 'integer' },
  strs: { type: 'array', items: { type: 'string' } }
};
const obj = (properties: Record<string, object>, required?: string[]) =>
  ({ type: 'object', properties, required: required ?? Object.keys(properties) });
const list = (item: object) => ({ type: 'array', items: item });

export interface ProductSuggestion { product: Product; quantity: number; reason?: string; }
export interface ZonePlan { zone: string; note: string; suggestions: ProductSuggestion[]; }

@Injectable({ providedIn: 'root' })
export class AiFeaturesService {
  private ai = inject(AiService);
  private lang = inject(LanguageService);
  private categoriesApi = inject(CategoriesApiService);
  private productsApi = inject(ProductsApiService);
  private servicesApi = inject(ServicesApiService);
  private rentalsApi = inject(RentalsApiService);
  private ordersApi = inject(OrdersApiService);
  private availability = inject(AvailabilityService);
  private pricing = inject(PricingService);

  private get langName() { return this.lang.lang() === 'ar' ? 'Arabic' : 'English'; }
  private base(role: string) {
    return `You are ${role} for an event-planning marketplace in Jordan. Reply ONLY with JSON matching the schema. `
      + `Write all user-facing text in ${this.langName}. Never invent products, prices or availability; only use the category ids provided.`;
  }
  private catList(cats: Category[], types?: Category['appliesTo'][]) {
    return cats.filter(c => !types || types.includes(c.appliesTo)).map(c => `${c.id}: ${c.nameEn} / ${c.nameAr}`).join('\n');
  }
  private validCat(cats: Category[], id: unknown): string | null {
    return cats.find(c => c.id === id)?.id ?? null;
  }

  /** منتجات حقيقية لتصنيف معيّن: الأعلى تقييمًا ثم الأرخص */
  productsFor(categoryId: string, all: Product[]): Product[] {
    return all.filter(p => p.categoryId === categoryId)
      .sort((a, b) => b.ratingAvg - a.ratingAvg || (a.salePrice ?? a.dailyPrice ?? 0) - (b.salePrice ?? b.dailyPrice ?? 0));
  }

  loadCatalog() {
    return forkJoin({ cats: this.categoriesApi.getAll(), products: this.productsApi.getAll(), services: this.servicesApi.getAll() });
  }

  // ===== 1. مصمم الفعالية (+ 17. محسّن التوزيع في الصفحة نفسها) =====
  designEvent(i: { type: string; attendees: number; budget: number; description: string; image?: string }): Observable<ZonePlan[]> {
    return this.loadCatalog().pipe(switchMap(({ cats, products }) => {
      const sys = this.base('an event designer') + ' Split the event into zones; for each zone pick categories and quantities from the list.';
      const user = `Event: ${i.type}, ${i.attendees} attendees, budget ${i.budget} JOD. ${i.description}\nCategories:\n${this.catList(cats, ['product'])}`;
      const schema = obj({ zones: list(obj({ zone: S.str, note: S.str, items: list(obj({ categoryId: S.str, quantity: S.int })) })) });
      return this.ai.ask<{ zones: any[] }>(sys, user, schema, i.image ? [i.image] : undefined).pipe(map(r =>
        arr(r.zones).map(z => ({
          zone: str(z.zone), note: str(z.note),
          suggestions: arr(z.items).map(it => {
            const cid = this.validCat(cats, it.categoryId);
            const p = cid ? this.productsFor(cid, products)[0] : undefined;
            return p ? { product: p, quantity: int(it.quantity, 1, i.attendees * 2) } : null;
          }).filter((x): x is ProductSuggestion => !!x)
        })).filter(z => z.suggestions.length)));
    }));
  }

  // ===== 2. ماسح القاعة: مواضع مقترحة بالنسب (x, y) فوق الصورة الأصلية =====
  scanRoom(image: string, attendees: number): Observable<{ venueType: string; placements: { label: string; x: number; y: number; categoryId: string | null; product?: Product }[] }> {
    return this.loadCatalog().pipe(switchMap(({ cats, products }) => {
      const sys = this.base('a venue layout analyst') + ' Look at the photo and suggest where to place event items. x and y are percentages 0-100 of the image width/height.';
      const user = `Capacity target: ${attendees} guests.\nCategories:\n${this.catList(cats, ['product'])}`;
      const schema = obj({ venueType: S.str, placements: list(obj({ label: S.str, x: S.num, y: S.num, categoryId: S.str })) });
      return this.ai.ask<any>(sys, user, schema, [image]).pipe(map(r => ({
        venueType: str(r.venueType),
        placements: arr(r.placements).slice(0, 12).map(p => {
          const cid = this.validCat(cats, p.categoryId);
          return {
            label: str(p.label), x: Math.min(100, Math.max(0, num(p.x))), y: Math.min(100, Math.max(0, num(p.y))), categoryId: cid,
            product: cid ? this.productsFor(cid, products)[0] : undefined
          };
        })
      })));
    }));
  }

  // ===== 3. توصية المعدات =====
  recommendEquipment(text: string): Observable<ProductSuggestion[]> {
    return this.loadCatalog().pipe(switchMap(({ cats, products }) => {
      const sys = this.base('an equipment advisor');
      const user = `Need: ${text}\nCategories:\n${this.catList(cats, ['product'])}`;
      const schema = obj({ items: list(obj({ categoryId: S.str, quantity: S.int, reason: S.str })) });
      return this.ai.ask<any>(sys, user, schema).pipe(map(r => arr(r.items).map((it): ProductSuggestion | null => {
        const cid = this.validCat(cats, it.categoryId);
        const p = cid ? this.productsFor(cid, products)[0] : undefined;
        return p ? { product: p, quantity: int(it.quantity, 1, 1000), reason: str(it.reason) } : null;
      }).filter((x): x is ProductSuggestion => !!x)));
    }));
  }

  // ===== 4. المقارنة الذكية (هجين): الكود يرتّب والنموذج يشرح =====
  smartCompare(products: Product[]): Observable<{ ranking: { product: Product; score: number }[]; summary: string; bestId: string }> {
    const price = (p: Product) => p.salePrice ?? p.dailyPrice ?? 0;
    const max = Math.max(...products.map(price), 1);
    const ranking = products.map(p => ({ product: p, score: Math.round((0.4 * (1 - price(p) / max) + 0.4 * (p.ratingAvg / 5) + 0.2 * (p.totalQuantity - p.soldQuantity > 0 ? 1 : 0)) * 100) }))
      .sort((a, b) => b.score - a.score);
    const sys = this.base('a product comparison expert') + ' The ranking was computed by code; explain briefly why the top item is best.';
    const user = JSON.stringify(ranking.map(r => ({ id: r.product.id, name: r.product.name, price: price(r.product), rating: r.product.ratingAvg, condition: r.product.condition, score: r.score })));
    return this.ai.ask<any>(sys, user, obj({ summary: S.str })).pipe(map(r => ({ ranking, summary: str(r.summary), bestId: ranking[0].product.id })));
  }

  // ===== 5. مخطط الميزانية =====
  planBudget(i: { type: string; attendees: number; budget: number }): Observable<{ allocation: { label: string; percent: number; amount: number }[]; tips: string[] }> {
    const sys = this.base('an event budget planner') + ' Percentages must sum to 100.';
    const user = `Event type ${i.type}, ${i.attendees} attendees, budget ${i.budget} JOD.`;
    const schema = obj({ allocation: list(obj({ label: S.str, percent: S.num })), tips: S.strs });
    return this.ai.ask<any>(sys, user, schema).pipe(map(r => {
      const raw = arr(r.allocation).map(a => ({ label: str(a.label), percent: Math.max(0, num(a.percent)) })).filter(a => a.label);
      const sum = raw.reduce((s, a) => s + a.percent, 0) || 1;
      const allocation = raw.map(a => { const percent = Math.round(a.percent / sum * 1000) / 10; return { ...a, percent, amount: round2(i.budget * percent / 100) }; });
      return { allocation, tips: arr(r.tips).map(t => str(t)).filter(Boolean) };
    }));
  }

  // ===== 6. مساعد التسوق (محادثة) =====
  shoppingAssistant(message: string, history: { role: 'user' | 'assistant'; text: string }[]): Observable<{ reply: string; products: Product[]; intent: string }> {
    return this.loadCatalog().pipe(switchMap(({ cats, products }) => {
      const sys = this.base('a friendly shopping assistant') + ' Detect the user intent (search | rent | buy | help) and extract filters.';
      const ctx = history.slice(-4).map(h => `${h.role}: ${h.text}`).join('\n');
      const user = `${ctx}\nuser: ${message}\nCategories:\n${this.catList(cats, ['product'])}`;
      const schema = obj({ intent: S.str, reply: S.str, categoryIds: S.strs, keywords: S.strs, maxPrice: S.num });
      return this.ai.ask<any>(sys, user, schema).pipe(map(r => {
        const cids = arr(r.categoryIds).map(c => this.validCat(cats, c)).filter((c): c is string => !!c);
        const kws = arr(r.keywords).map(k => str(k).toLowerCase()).filter(Boolean);
        const max = num(r.maxPrice, 0);
        let found = products.filter(p => (!cids.length || cids.includes(p.categoryId))
          && (!kws.length || kws.some(k => (p.name + ' ' + p.keywords.join(' ') + ' ' + p.description).toLowerCase().includes(k)))
          && (!max || (p.salePrice ?? p.dailyPrice ?? 0) <= max));
        if (!found.length && cids.length) found = products.filter(p => cids.includes(p.categoryId));
        return { reply: str(r.reply), intent: str(r.intent), products: found.slice(0, 4) };
      }));
    }));
  }

  // ===== 7. مستشار الشراء أو التأجير (هجين) =====
  rentOrBuy(p: Product, days: number, times: number): Observable<{ rentTotal: number; buyTotal: number; breakEvenTimes: number; verdict: 'rent' | 'buy'; explanation: string }> {
    const start = todayStr();
    const end = new Date(Date.now() + (days - 1) * 86400000).toISOString().slice(0, 10);
    const one = this.pricing.calculateRentalCost(p, start, end, 1);
    const rentTotal = round2((one.rentalCost) * times);
    const buyTotal = p.salePrice ?? 0;
    const breakEven = one.rentalCost > 0 ? Math.ceil(buyTotal / one.rentalCost) : 0;
    const verdict: 'rent' | 'buy' = rentTotal < buyTotal ? 'rent' : 'buy';
    const sys = this.base('a rent-vs-buy advisor') + ' The numbers were computed by code; explain the verdict simply.';
    const user = JSON.stringify({ item: p.name, days, timesPerYear: times, rentTotal, buyTotal, breakEvenTimes: breakEven, verdict });
    return this.ai.ask<any>(sys, user, obj({ explanation: S.str })).pipe(
      map(r => ({ rentTotal, buyTotal, breakEvenTimes: breakEven, verdict, explanation: str(r.explanation) })));
  }

  // ===== 8. مساعد التوفر (هجين): تقسيم الكمية على عدة شركات =====
  availabilityAssistant(p: Product, qty: number, start: string, end: string): Observable<{ parts: SplitPart[]; missing: number; explanation: string }> {
    return forkJoin({ products: this.productsApi.getAll(), rentals: this.rentalsApi.getAll(), orders: this.ordersApi.getAll() }).pipe(switchMap(({ products, rentals, orders }) => {
      const same = products.filter(x => x.categoryId === p.categoryId && (x.offerType === 'rent' || x.offerType === 'both'));
      const options = same.map(x => ({
        product: x, unitPrice: x.dailyPrice ?? 0,
        available: this.availability.getAvailableForPeriod(x, rentals.filter(r => r.productId === x.id), orders.filter(o => o.companyId === x.companyId), start, end)
      }));
      const { parts, missing } = this.availability.suggestSplit(qty, options);
      const sys = this.base('an availability assistant') + ' Explain the split computed by code in one or two sentences.';
      const user = JSON.stringify({ requested: qty, parts: parts.map(x => ({ name: x.product.name, quantity: x.quantity })), missing });
      return this.ai.ask<any>(sys, user, obj({ explanation: S.str })).pipe(map(r => ({ parts, missing, explanation: str(r.explanation) })));
    }));
  }

  // ===== 9. مساعد البائع (صورة) =====
  sellerAssistant(image: string): Observable<{ name: string; description: string; categoryId: string | null; keywords: string[]; specifications: { key: string; value: string }[]; suggestedPrice: number | null }> {
    return this.loadCatalog().pipe(switchMap(({ cats, products }) => {
      const sys = this.base('a product listing assistant') + ' Describe the product shown in the photo. The seller will review everything.';
      const user = `Choose the best category.\nCategories:\n${this.catList(cats, ['product'])}`;
      const schema = obj({ name: S.str, description: S.str, categoryId: S.str, keywords: S.strs, specifications: list(obj({ key: S.str, value: S.str })) });
      return this.ai.ask<any>(sys, user, schema, [image]).pipe(map(r => {
        const cid = this.validCat(cats, r.categoryId);
        const similar = products.filter(p => p.categoryId === cid && (p.salePrice ?? 0) > 0);
        const avg = similar.length ? round2(similar.reduce((s, p) => s + (p.salePrice ?? 0), 0) / similar.length) : null;
        return {
          name: str(r.name), description: str(r.description), categoryId: cid,
          keywords: arr(r.keywords).map(k => str(k)).filter(Boolean).slice(0, 8),
          specifications: arr(r.specifications).map(s => ({ key: str(s.key), value: str(s.value) })).filter(s => s.key).slice(0, 8),
          suggestedPrice: avg
        };
      }));
    }));
  }

  // ===== 11. فاحص حالة المعدات (صورة) =====
  inspectCondition(image: string): Observable<{ condition: Product['condition']; defects: string[] }> {
    const sys = this.base('an equipment condition inspector') + ' condition is one of New, Excellent, Good, Fair.';
    const schema = obj({ condition: { type: 'string', enum: ['New', 'Excellent', 'Good', 'Fair'] }, defects: S.strs });
    return this.ai.ask<any>(sys, 'Inspect the equipment in the photo.', schema, [image]).pipe(map(r => ({
      condition: (['New', 'Excellent', 'Good', 'Fair'].includes(r.condition) ? r.condition : 'Good') as Product['condition'],
      defects: arr(r.defects).map(d => str(d)).filter(Boolean)
    })));
  }

  // ===== 12. باني الباقات: بنود من منتجات/خدمات المالك نفسه، والسعر يحسبه الكود =====
  buildPackage(prompt: string, ownerRole: 'Company' | 'ServiceProvider', ownerItems: (Product | ServiceItem)[], discountPercent = 10): Observable<Partial<Package>> {
    const sys = this.base('a package builder') + ' Pick items ONLY from the owner catalog list by id.';
    const user = `Request: ${prompt}\nOwner catalog:\n${ownerItems.map(i => `${i.id}: ${i.name}`).join('\n')}`;
    const schema = obj({ name: S.str, description: S.str, eventType: S.str, attendees: S.int, items: list(obj({ itemId: S.str, quantity: S.int })) });
    return this.ai.ask<any>(sys, user, schema).pipe(map(r => {
      const items: PackageItem[] = arr(r.items).map(it => {
        const found = ownerItems.find(o => o.id === it.itemId);
        return found ? { itemType: ownerRole === 'Company' ? 'product' as const : 'service' as const, itemId: found.id, name: found.name, quantity: int(it.quantity, 1, 1000) } : null;
      }).filter((x): x is PackageItem => !!x);
      const sum = items.reduce((s, it) => {
        const f = ownerItems.find(o => o.id === it.itemId)!;
        const unit = 'basePrice' in f ? f.basePrice : (f.salePrice ?? f.dailyPrice ?? 0);
        return s + unit * it.quantity;
      }, 0);
      return { name: str(r.name), description: str(r.description), eventType: str(r.eventType), attendees: int(r.attendees, 1, 100000), items, price: round2(sum * (1 - discountPercent / 100)) };
    }));
  }

  // ===== 13. مولّد جدول الفعالية =====
  generateSchedule(e: Pick<EventPlan, 'name' | 'type' | 'startTime' | 'endTime' | 'attendees' | 'description'>): Observable<{ start: string; end: string; title: string; speaker?: string }[]> {
    const sys = this.base('an event program writer') + ' Times are HH:mm 24h, sorted, without overlaps, inside the event hours.';
    const user = `Event ${e.name} (${e.type}), ${e.startTime ?? '09:00'}-${e.endTime ?? '17:00'}, ${e.attendees} attendees. ${e.description ?? ''}`;
    const schema = obj({ sessions: list(obj({ start: S.str, end: S.str, title: S.str, speaker: S.str }, ['start', 'end', 'title'])) });
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
    return this.ai.ask<any>(sys, user, schema).pipe(map(r => arr(r.sessions)
      .map(s => ({ start: str(s.start), end: str(s.end), title: str(s.title), speaker: str(s.speaker) || undefined }))
      .filter(s => hhmm.test(s.start) && hhmm.test(s.end) && s.start < s.end && s.title)
      .sort((a, b) => a.start.localeCompare(b.start))));
  }

  // ===== 14. دعم العملاء: جواب + مسار صفحة (من قائمة مسموحة) =====
  readonly supportPaths: Record<string, string> = {
    '/products': 'Products catalog', '/services': 'Services', '/venues': 'Venues', '/catering': 'Catering',
    '/packages': 'Packages', '/cart': 'Cart', '/me/orders': 'My orders', '/me/rentals': 'My rentals (contract, early return)',
    '/me/bookings': 'My bookings', '/events': 'My events', '/me/rfqs': 'Quote requests (RFQ)', '/me/profile': 'Profile', '/me/addresses': 'Addresses',
    '/me/notifications': 'Notifications', '/ai': 'AI tools', '/contact': 'Contact and FAQ'
  };
  support(question: string): Observable<{ answer: string; path: string | null }> {
    const sys = this.base('a customer support agent') + ' Answer briefly and pick the best page path from the list (or empty).';
    const user = `Question: ${question}\nPages:\n${Object.entries(this.supportPaths).map(([p, d]) => `${p}: ${d}`).join('\n')}`;
    return this.ai.ask<any>(sys, user, obj({ answer: S.str, path: S.str })).pipe(map(r => ({
      answer: str(r.answer), path: r.path in this.supportPaths ? str(r.path) : null
    })));
  }

  // ===== 15. البحث بالصورة =====
  visualSearch(image: string): Observable<{ categoryId: string | null; keywords: string[]; products: Product[] }> {
    return this.loadCatalog().pipe(switchMap(({ cats, products }) => {
      const sys = this.base('a visual product search engine');
      const schema = obj({ categoryId: S.str, keywords: S.strs });
      return this.ai.ask<any>(sys, `Identify the item in the photo.\nCategories:\n${this.catList(cats, ['product'])}`, schema, [image]).pipe(map(r => {
        const cid = this.validCat(cats, r.categoryId);
        const kws = arr(r.keywords).map(k => str(k).toLowerCase()).filter(Boolean);
        const score = (p: Product) => (p.categoryId === cid ? 3 : 0) + kws.filter(k => (p.name + ' ' + p.keywords.join(' ')).toLowerCase().includes(k)).length;
        return { categoryId: cid, keywords: kws, products: products.map(p => ({ p, s: score(p) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).map(x => x.p).slice(0, 8) };
      }));
    }));
  }

  // ===== 16/20/21. الجدوى والمخاطر والاستدامة =====
  feasibility(description: string, budget: number, attendees: number): Observable<{ challenges: string[]; missing: { label: string; categoryId: string | null }[] }> {
    return this.categoriesApi.getAll().pipe(switchMap(cats => {
      const sys = this.base('a feasibility analyst');
      const schema = obj({ challenges: S.strs, missing: list(obj({ label: S.str, categoryId: S.str })) });
      return this.ai.ask<any>(sys, `Event: ${description}. Budget ${budget} JOD, ${attendees} attendees.\nCategories:\n${this.catList(cats)}`, schema).pipe(map(r => ({
        challenges: arr(r.challenges).map(c => str(c)).filter(Boolean),
        missing: arr(r.missing).map(m => ({ label: str(m.label), categoryId: this.validCat(cats, m.categoryId) })).filter(m => m.label)
      })));
    }));
  }
  risks(description: string): Observable<{ risks: { title: string; mitigation: string }[] }> {
    const sys = this.base('an event risk planner');
    return this.ai.ask<any>(sys, `Event: ${description}`, obj({ risks: list(obj({ title: S.str, mitigation: S.str })) })).pipe(
      map(r => ({ risks: arr(r.risks).map(x => ({ title: str(x.title), mitigation: str(x.mitigation) })).filter(x => x.title) })));
  }
  sustainability(description: string): Observable<{ suggestions: string[]; products: Product[] }> {
    return this.loadCatalog().pipe(switchMap(({ cats, products }) => {
      const sys = this.base('a sustainability advisor');
      const schema = obj({ suggestions: S.strs, categoryIds: S.strs });
      return this.ai.ask<any>(sys, `Event: ${description}\nCategories:\n${this.catList(cats, ['product'])}`, schema).pipe(map(r => {
        const cids = arr(r.categoryIds).map(c => this.validCat(cats, c)).filter((c): c is string => !!c);
        return { suggestions: arr(r.suggestions).map(s => str(s)).filter(Boolean), products: products.filter(p => cids.includes(p.categoryId)).slice(0, 6) };
      }));
    }));
  }

  // ===== 17. محسّن توزيع القاعة: أبعاد ومواضع تُرسم SVG =====
  optimizeLayout(i: { width: number; length: number; attendees: number; style: string }): Observable<{ width: number; length: number; items: { label: string; x: number; y: number; w: number; h: number }[] }> {
    const sys = this.base('a venue layout optimizer') + ' Coordinates are in meters inside the room (origin top-left). Items must not overlap and must stay inside the room.';
    const schema = obj({ items: list(obj({ label: S.str, x: S.num, y: S.num, w: S.num, h: S.num })) });
    return this.ai.ask<any>(sys, `Room ${i.width}m x ${i.length}m, ${i.attendees} attendees, layout style ${i.style}.`, schema).pipe(map(r => ({
      width: i.width, length: i.length,
      items: arr(r.items).map(it => {
        const w = Math.min(i.width, Math.max(0.3, num(it.w, 1))), h = Math.min(i.length, Math.max(0.3, num(it.h, 1)));
        return { label: str(it.label), w, h, x: Math.min(i.width - w, Math.max(0, num(it.x))), y: Math.min(i.length - h, Math.max(0, num(it.y))) };
      }).slice(0, 40)
    })));
  }

  // ===== 18. محلل العقود والعروض: يُرجع مقاطع يجب أن تكون موجودة حرفيًا في النص =====
  analyzeContract(text: string): Observable<{ clauses: { title: string; excerpt: string }[]; hiddenCosts: { title: string; excerpt: string }[]; summary: string }> {
    const sys = this.base('a contract and quote analyst') + ' "excerpt" must be copied EXACTLY from the text.';
    const item = obj({ title: S.str, excerpt: S.str });
    return this.ai.ask<any>(sys, text, obj({ summary: S.str, clauses: list(item), hiddenCosts: list(item) })).pipe(map(r => {
      const ok = (x: any) => ({ title: str(x.title), excerpt: str(x.excerpt) });
      const inText = (x: { excerpt: string }) => !!x.excerpt && text.includes(x.excerpt);
      return { summary: str(r.summary), clauses: arr(r.clauses).map(ok).filter(inText), hiddenCosts: arr(r.hiddenCosts).map(ok).filter(inText) };
    }));
  }

  // ===== 19. مستشار التسعير (هجين): الكود يحسب متوسط السوق والنموذج يشرح =====
  pricingAdvisor(i: { categoryId: string; kind: 'sale' | 'rent'; current?: number }): Observable<{ market: number; min: number; max: number; suggested: number; demand: number; explanation: string }> {
    return forkJoin({ products: this.productsApi.getAll(), rentals: this.rentalsApi.getAll() }).pipe(switchMap(({ products, rentals }) => {
      const same = products.filter(p => p.categoryId === i.categoryId);
      const prices = same.map(p => (i.kind === 'sale' ? p.salePrice : p.dailyPrice)).filter((x): x is number => !!x && x > 0);
      const market = prices.length ? round2(prices.reduce((s, x) => s + x, 0) / prices.length) : 0;
      const demand = rentals.filter(r => same.some(p => p.id === r.productId)).length;
      const factor = demand > 5 ? 1.05 : demand === 0 ? 0.95 : 1;
      const suggested = round2(market * factor);
      const sys = this.base('a pricing advisor') + ' Numbers were computed by code; explain the suggestion in one or two sentences.';
      const user = JSON.stringify({ market, min: Math.min(...prices, 0), max: Math.max(...prices, 0), demandRequests: demand, suggested, current: i.current });
      return this.ai.ask<any>(sys, user, obj({ explanation: S.str })).pipe(map(r => ({
        market, min: prices.length ? Math.min(...prices) : 0, max: prices.length ? Math.max(...prices) : 0, suggested, demand, explanation: str(r.explanation)
      })));
    }));
  }

  /** 10. محسّن الصور: داخل المتصفح بدون Ollama (@imgly/background-removal + فلاتر Canvas) */
  async enhanceImage(file: Blob): Promise<Blob> {
    const { removeBackground } = await import('@imgly/background-removal');
    const cut = await removeBackground(file);
    const bmp = await createImageBitmap(cut);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = bmp.height;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.filter = 'brightness(1.05) contrast(1.08) saturate(1.1)';
    ctx.drawImage(bmp, 0, 0);
    return new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('canvas'))), 'image/jpeg', 0.92));
  }
}
