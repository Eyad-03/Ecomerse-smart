import { Component, NgModule, inject, signal } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../../core/services/auth.service';
import { CategoriesApiService, ProductsApiService, ServicesApiService, UsersApiService } from '../../core/services/api';
import { Category, Product, Role, ServiceItem } from '../../core/models/models';
import { nowIso } from '../../core/utils/date.utils';

const PASSWORD = 'Demo1234';
const CATS: Omit<Category, 'id'>[] = [
  { nameAr: 'كراسي وطاولات', nameEn: 'Chairs & Tables', appliesTo: 'product', icon: 'chair' }, { nameAr: 'إضاءة', nameEn: 'Lighting', appliesTo: 'product', icon: 'light' },
  { nameAr: 'صوتيات', nameEn: 'Audio', appliesTo: 'product', icon: 'speaker' }, { nameAr: 'ديكور', nameEn: 'Decor', appliesTo: 'product', icon: 'celebration' },
  { nameAr: 'تصوير', nameEn: 'Photography', appliesTo: 'service', icon: 'photo_camera' }, { nameAr: 'تنسيق فعاليات', nameEn: 'Event Planning', appliesTo: 'service', icon: 'event' },
  { nameAr: 'قاعات أفراح', nameEn: 'Wedding Halls', appliesTo: 'venue', icon: 'domain' }, { nameAr: 'قاعات مؤتمرات', nameEn: 'Conference Rooms', appliesTo: 'venue', icon: 'meeting_room' },
  { nameAr: 'بوفيه وتموين', nameEn: 'Buffet Catering', appliesTo: 'catering', icon: 'restaurant' }
];
const img = (t: string) => `https://placehold.co/600x400?text=${encodeURIComponent(t)}`;

/** صفحة تعبئة بيانات تجريبية للتدريب فقط. تظهر عندما environment.enableSeedPage = true */
@Component({
  selector: 'app-dev-seed-page', standalone: false,
  template: `<div class="container-narrow col"><app-page-header title="Seed (dev)" />
    <div class="alert warning">Training only. Creates 4 demo accounts (password <code>${PASSWORD}</code>), categories, products and services.</div>
    <div><button mat-flat-button color="primary" [disabled]="busy()" (click)="run()">Seed demo data</button></div>
    <pre class="card" style="white-space:pre-wrap">{{ log().join('\n') }}</pre></div>`
})
export class DevSeedPage {
  private auth = inject(AuthService); private users = inject(UsersApiService); private cats = inject(CategoriesApiService);
  private products = inject(ProductsApiService); private services = inject(ServicesApiService);
  busy = signal(false); log = signal<string[]>([]);
  private say(s: string) { this.log.update(l => [...l, s]); }

  private async account(role: Role, email: string, fullName: string, business?: any) {
    try { await this.auth.logout(); } catch { /* غير مسجّل */ }
    let u;
    try { u = await this.auth.register({ email, password: PASSWORD, fullName, phone: '0790000000', role, business }); this.say(`created ${email}`); }
    catch (e: any) {
      if (e?.code !== 'auth/email-already-in-use') throw e;
      u = await this.auth.login(email, PASSWORD); this.say(`exists ${email}`);
    }
    if (u.status !== 'Approved') { await firstValueFrom(this.users.update(u.id, { status: 'Approved' })); }
    return u.id;
  }
  private async seedProducts(companyId: string, cat: (t: Category['appliesTo'], i?: number) => string) {
    if ((await firstValueFrom(this.products.getAll({ companyId }))).length) return;
    const base = { companyId, images: [], soldQuantity: 0, ratingAvg: 0, ratingCount: 0, specifications: [{ key: 'Material', value: 'Plastic' }], keywords: ['event'], createdAt: nowIso(), deliveryFee: 5, deposit: 0, earlyReturnFeePercent: 10, condition: 'New' as const };
    const list: Omit<Product, 'id'>[] = [
      { ...base, categoryId: cat('product', 0), name: 'Banquet chair', description: 'Comfortable banquet chair', images: [img('Chair')], offerType: 'both', salePrice: 25, dailyPrice: 2, weeklyPrice: 10, deposit: 5, totalQuantity: 200 },
      { ...base, categoryId: cat('product', 0), name: 'Round table', description: 'Round table for 8', images: [img('Table')], offerType: 'rent', dailyPrice: 8, deposit: 20, totalQuantity: 40 },
      { ...base, categoryId: cat('product', 1), name: 'LED par light', description: 'RGB LED stage light', images: [img('LED')], offerType: 'both', salePrice: 90, dailyPrice: 12, deposit: 30, totalQuantity: 30 },
      { ...base, categoryId: cat('product', 2), name: 'PA speaker', description: 'Powered PA speaker', images: [img('Speaker')], offerType: 'rent', dailyPrice: 35, deposit: 80, totalQuantity: 10 },
      { ...base, categoryId: cat('product', 3), name: 'Flower arch', description: 'Artificial flower arch', images: [img('Arch')], offerType: 'sale', salePrice: 120, totalQuantity: 6 }
    ];
    for (const p of list) await firstValueFrom(this.products.create(p));
    this.say(`products: ${list.length}`);
  }
  private async seedServices(providerId: string, cat: (t: Category['appliesTo'], i?: number) => string) {
    if ((await firstValueFrom(this.services.getAll({ providerId }))).length) return;
    const base = { providerId, images: [], coveredAreas: ['Amman'], workingDays: [0, 1, 2, 3, 4, 5], openTime: '09:00', closeTime: '22:00', paymentDeadlineHours: 24, ratingAvg: 0, ratingCount: 0, createdAt: nowIso(), tiers: [] };
    const list: Omit<ServiceItem, 'id'>[] = [
      { ...base, categoryId: cat('service', 0), type: 'service', name: 'Event photography', description: 'Professional photographer', images: [img('Photo')], pricingModel: 'perHour', basePrice: 40, capacity: 2, tiers: [{ name: 'Basic', price: 40, features: ['2 hours'] }, { name: 'Premium', price: 90, features: ['5 hours', 'Album'] }] },
      { ...base, categoryId: cat('venue', 0), type: 'venue', name: 'Grand wedding hall', description: 'Hall for 400 guests', images: [img('Hall')], pricingModel: 'perHour', basePrice: 150, capacity: 1, maxGuests: 400, amenities: ['Parking', 'A/C'] },
      { ...base, categoryId: cat('catering', 0), type: 'catering', name: 'Royal buffet', description: 'Full buffet service', images: [img('Buffet')], pricingModel: 'perPerson', basePrice: 12, capacity: 3, minOrder: 20, menu: [{ name: 'Classic', pricePerPerson: 12, items: ['Rice', 'Chicken', 'Salad'] }, { name: 'Deluxe', pricePerPerson: 20, items: ['Mansaf', 'Grill', 'Dessert'] }] }
    ];
    for (const s of list) await firstValueFrom(this.services.create(s));
    this.say(`services: ${list.length}`);
  }
  async run() {
    this.busy.set(true); this.log.set([]);
    try {
      const biz = (name: string, city: string) => ({ name, description: `${name} — demo business`, city, location: city, coveredAreas: ['Amman', 'Zarqa'], gallery: [] });
      // قواعد Firestore تتطلب مستخدمًا مسجّلًا للكتابة، لذلك تُنشأ كل فئة بيانات أثناء تسجيل الدخول بحساب مناسب
      await this.account('Admin', 'admin@demo.com', 'Demo Admin');
      let cats = await firstValueFrom(this.cats.getAll());
      if (!cats.length) { for (const c of CATS) await firstValueFrom(this.cats.create({ ...c, createdAt: nowIso() })); cats = await firstValueFrom(this.cats.getAll()); this.say(`categories: ${cats.length}`); }
      const cat = (type: Category['appliesTo'], i = 0) => cats.filter(c => c.appliesTo === type)[i]?.id ?? '';
      const companyId = await this.account('Company', 'company@demo.com', 'Demo Company', biz('Amman Event Rentals', 'Amman'));
      await this.seedProducts(companyId, cat);
      const providerId = await this.account('ServiceProvider', 'provider@demo.com', 'Demo Provider', biz('Royal Events Services', 'Amman'));
      await this.seedServices(providerId, cat);
      await this.account('Customer', 'customer@demo.com', 'Demo Customer');
      await this.auth.logout();
      this.say('done. Accounts: admin/company/provider/customer@demo.com');
    } catch (e: any) { this.say('ERROR ' + (e?.code ?? e?.message ?? e)); }
    this.busy.set(false);
  }
}

const routes: Routes = [{ path: 'dev/seed', component: DevSeedPage }];
@NgModule({ declarations: [DevSeedPage], imports: [SharedModule, RouterModule.forChild(routes)] })
export class DevModule {}
