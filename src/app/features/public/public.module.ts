import { Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule, Routes } from '@angular/router';
import { NgModule } from '@angular/core';
import { forkJoin, of, switchMap } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { AuthService } from '../../core/services/auth.service';
import { DirectoryService } from '../../core/services/directory.service';
import { StatsService, QualityScore } from '../../core/services/stats.service';
import { ReviewService, ReviewSource } from '../../core/services/review.service';
import { ToastService } from '../../core/services/toast.service';
import {
  BookingsApiService, CategoriesApiService, OrdersApiService, PackagesApiService, ProductsApiService, RentalsApiService,
  ReviewsApiService, ServicesApiService, UsersApiService
} from '../../core/services/api';
import { Category, Package, Product, Review, ServiceItem, User } from '../../core/models/models';
import { LanguageService } from '../../core/services/language.service';

@Component({
  selector: 'app-home-page', standalone: false,
  template: `
    <section class="hero">
      <div class="container col">
        <h1>{{ 'home.title' | translate }}</h1><p>{{ 'home.subtitle' | translate }}</p>
        <div class="row">
          <a mat-flat-button routerLink="/products">{{ 'home.browseProducts' | translate }}</a>
          <a mat-stroked-button routerLink="/venues" class="wh">{{ 'home.browseVenues' | translate }}</a>
          <a mat-stroked-button routerLink="/ai" class="wh">{{ 'home.aiTools' | translate }}</a>
        </div>
      </div>
    </section>
    <div class="container col gap-l">
      <section>
        <h2>{{ 'home.categories' | translate }}</h2>
        <div class="chip-list">@for (c of categories(); track c.id) {
          <a class="badge info big" [routerLink]="c.appliesTo === 'product' ? '/products' : c.appliesTo === 'venue' ? '/venues' : c.appliesTo === 'catering' ? '/catering' : '/services'" [queryParams]="{ category: c.id }">
            @if (c.icon) { <mat-icon style="font-size:18px;width:18px;height:18px">{{ c.icon }}</mat-icon> } {{ c | categoryName }}</a> }</div>
      </section>
      <section><div class="row-between"><h2>{{ 'home.featuredProducts' | translate }}</h2><a routerLink="/products">{{ 'common.viewAll' | translate }}</a></div>
        <div class="grid">@for (p of products(); track p.id) { <app-product-card [product]="p" [businessName]="name(p.companyId)" /> }</div></section>
      <section><div class="row-between"><h2>{{ 'home.featuredServices' | translate }}</h2><a routerLink="/services">{{ 'common.viewAll' | translate }}</a></div>
        <div class="grid">@for (s of services(); track s.id) { <app-service-card [service]="s" [businessName]="name(s.providerId)" /> }</div></section>
      @if (packages().length) { <section><div class="row-between"><h2>{{ 'home.packages' | translate }}</h2><a routerLink="/packages">{{ 'common.viewAll' | translate }}</a></div>
        <div class="grid">@for (p of packages(); track p.id) { <app-package-card [pkg]="p" /> }</div></section> }
    </div>`,
  styles: [`.hero { background: linear-gradient(135deg, var(--primary), color-mix(in srgb, var(--primary) 50%, #000)); color: #fff; padding: 3rem 0; }
    .hero h1 { font-size: 2.2rem; } .hero p { opacity: .9; max-width: 640px; } .wh { color: #fff; border-color: #fff8; } .big { padding: .35rem .9rem; font-size: .95rem; }`]
})
export class HomePage {
  private cats = inject(CategoriesApiService); private prods = inject(ProductsApiService);
  private servs = inject(ServicesApiService); private pkgs = inject(PackagesApiService); private dir = inject(DirectoryService);
  categories = signal<Category[]>([]); products = signal<Product[]>([]); services = signal<ServiceItem[]>([]); packages = signal<Package[]>([]);
  private names = signal(new Map<string, User>());
  name(id: string) { return this.dir.nameOf(this.names(), id); }
  constructor() {
    forkJoin({ c: this.cats.getAll(), p: this.prods.getAll(), s: this.servs.getAll(), k: this.pkgs.getAll({ active: true }), d: this.dir.businesses() }).subscribe(r => {
      this.categories.set(r.c); this.names.set(r.d);
      this.products.set([...r.p].sort((a, b) => b.ratingAvg - a.ratingAvg).slice(0, 8));
      this.services.set([...r.s].sort((a, b) => b.ratingAvg - a.ratingAvg).slice(0, 8));
      this.packages.set(r.k.slice(0, 4));
    });
  }
}

@Component({
  selector: 'app-about-page', standalone: false,
  template: `<div class="container-narrow col"><app-page-header title="about.title" />
    <p>{{ 'about.p1' | translate }}</p><p>{{ 'about.p2' | translate }}</p>
    <div class="grid-3"><div class="card"><h3>{{ 'about.f1t' | translate }}</h3><p class="muted">{{ 'about.f1' | translate }}</p></div>
      <div class="card"><h3>{{ 'about.f2t' | translate }}</h3><p class="muted">{{ 'about.f2' | translate }}</p></div>
      <div class="card"><h3>{{ 'about.f3t' | translate }}</h3><p class="muted">{{ 'about.f3' | translate }}</p></div></div></div>`
})
export class AboutPage {}

@Component({
  selector: 'app-contact-page', standalone: false,
  template: `<div class="container-narrow col"><app-page-header title="contact.title" />
    <form class="card col" [formGroup]="form" (ngSubmit)="send()">
      <mat-form-field><mat-label>{{ 'contact.name' | translate }}</mat-label><input matInput formControlName="name" /></mat-form-field>
      <mat-form-field><mat-label>{{ 'auth.email' | translate }}</mat-label><input matInput type="email" formControlName="email" /></mat-form-field>
      <mat-form-field><mat-label>{{ 'contact.message' | translate }}</mat-label><textarea matInput rows="4" formControlName="message"></textarea></mat-form-field>
      <div><button mat-flat-button color="primary" [disabled]="form.invalid">{{ 'contact.send' | translate }}</button></div>
    </form>
    <h2>{{ 'contact.faq' | translate }}</h2>
    <mat-accordion>@for (n of [1,2,3,4,5]; track n) { <mat-expansion-panel><mat-expansion-panel-header><mat-panel-title>{{ 'faq.q' + n | translate }}</mat-panel-title></mat-expansion-panel-header>{{ 'faq.a' + n | translate }}</mat-expansion-panel> }</mat-accordion></div>`
})
export class ContactPage {
  private fb = inject(NonNullableFormBuilder);
  private toast = inject(ToastService);
  form = this.fb.group({ name: ['', Validators.required], email: ['', [Validators.required, Validators.email]], message: ['', [Validators.required, Validators.minLength(5)]] });
  send() { this.toast.success('contact.sent'); this.form.reset(); }
}

@Component({
  selector: 'app-business-list-page', standalone: false,
  template: `<div class="container"><app-page-header title="business.listTitle" />
    <div class="row mb">
      <mat-button-toggle-group [value]="type()" (change)="type.set($event.value)">
        <mat-button-toggle value="">{{ 'common.all' | translate }}</mat-button-toggle>
        <mat-button-toggle value="Company">{{ 'role.Company' | translate }}</mat-button-toggle>
        <mat-button-toggle value="ServiceProvider">{{ 'role.ServiceProvider' | translate }}</mat-button-toggle></mat-button-toggle-group>
      <mat-form-field style="max-width:280px"><mat-label>{{ 'common.search' | translate }}</mat-label><input matInput [value]="q()" (input)="q.set($any($event.target).value)" /></mat-form-field>
    </div>
    <div class="grid">@for (b of shown(); track b.id) { <app-business-card [business]="b" [itemCount]="counts().get(b.id) ?? 0" [quality]="quality().get(b.id) ?? null" /> } @empty { <app-empty-state /> }</div></div>`
})
export class BusinessListPage {
  private users = inject(UsersApiService); private prods = inject(ProductsApiService); private servs = inject(ServicesApiService);
  private orders = inject(OrdersApiService); private rentals = inject(RentalsApiService); private bookings = inject(BookingsApiService);
  private reviews = inject(ReviewsApiService); private stats = inject(StatsService);
  list = signal<User[]>([]); counts = signal(new Map<string, number>()); quality = signal(new Map<string, QualityScore>());
  type = signal(''); q = signal('');
  shown = computed(() => this.list().filter(b => (!this.type() || b.role === this.type()) && (!this.q() || (b.business?.name ?? '').toLowerCase().includes(this.q().toLowerCase()))));
  constructor() {
    forkJoin({ u: this.users.getAll(), p: this.prods.getAll(), s: this.servs.getAll(), o: this.orders.getAll(), r: this.rentals.getAll(), b: this.bookings.getAll(), rv: this.reviews.getAll() }).subscribe(d => {
      const biz = d.u.filter(u => (u.role === 'Company' || u.role === 'ServiceProvider') && u.status === 'Approved');
      this.list.set(biz);
      const c = new Map<string, number>(), qm = new Map<string, QualityScore>();
      biz.forEach(b => {
        c.set(b.id, b.role === 'Company' ? d.p.filter(p => p.companyId === b.id).length : d.s.filter(s => s.providerId === b.id).length);
        const reqs = b.role === 'Company' ? [...d.o.filter(o => o.companyId === b.id), ...d.r.filter(r => r.companyId === b.id)] : d.b.filter(x => x.providerId === b.id);
        const itemIds = new Set([...d.p.filter(p => p.companyId === b.id).map(p => p.id), ...d.s.filter(s => s.providerId === b.id).map(s => s.id), b.id]);
        qm.set(b.id, this.stats.quality(reqs, d.rv.filter(r => itemIds.has(r.targetId))));
      });
      this.counts.set(c); this.quality.set(qm);
    });
  }
}

@Component({
  selector: 'app-business-profile-page', standalone: false,
  template: `
    @if (biz(); as b) {
      <div class="cover" [style.background-image]="b.business?.coverUrl ? 'url(' + b.business?.coverUrl + ')' : ''"></div>
      <div class="container col">
        <div class="row" style="margin-top:-3rem"><img class="avatar big" appImageFallback [src]="b.business?.logoUrl" alt="" />
          <div><h1>{{ b.business?.name }}</h1><div class="muted">{{ 'role.' + b.role | translate }} · {{ b.business?.city }}</div></div>
          @if (quality(); as q) { <span class="badge" [class.success]="q.score >= 70" [class.warning]="q.score < 70" style="margin-inline-start:auto">{{ 'business.quality' | translate }}: {{ q.score }}</span> }</div>
        <p>{{ b.business?.description }}</p>
        <dl class="kv">
          <dt>{{ 'business.location' | translate }}</dt><dd>{{ b.business?.location }}</dd>
          <dt>{{ 'business.coveredAreas' | translate }}</dt><dd>{{ b.business?.coveredAreas?.join('، ') }}</dd>
          @if (b.business?.website) { <dt>{{ 'business.website' | translate }}</dt><dd><a [href]="b.business?.website" target="_blank" rel="noopener">{{ b.business?.website }}</a></dd> }
        </dl>
        @if (b.business?.gallery?.length) { <h2>{{ 'business.gallery' | translate }}</h2><div class="row">@for (g of b.business!.gallery; track g) { <img class="gimg" appImageFallback [src]="g" alt="" /> }</div> }
        <h2>{{ 'business.items' | translate }}</h2>
        <div class="grid">
          @for (p of products(); track p.id) { <app-product-card [product]="p" /> }
          @for (s of services(); track s.id) { <app-service-card [service]="s" /> }
        </div>
        <h2>{{ 'review.title' | translate }} <app-rating-stars [value]="avg()" [count]="reviews().length" /></h2>
        <app-review-form [eligible]="!!source()" [reason]="reason()" (submitted)="submit($event)" />
        <app-review-list [reviews]="reviews()" />
      </div>
    }`,
  styles: [`.cover { height: 200px; background: var(--surface-2) center/cover; } .big { width: 96px; height: 96px; border: 4px solid var(--bg); } .gimg { width: 180px; height: 130px; object-fit: cover; border-radius: 10px; }`]
})
export class BusinessProfilePage {
  private route = inject(ActivatedRoute); private users = inject(UsersApiService); private prods = inject(ProductsApiService);
  private servs = inject(ServicesApiService); private reviewsApi = inject(ReviewsApiService); private reviewSvc = inject(ReviewService);
  private auth = inject(AuthService); private toast = inject(ToastService); private stats = inject(StatsService);
  private orders = inject(OrdersApiService); private rentals = inject(RentalsApiService); private bookings = inject(BookingsApiService);
  biz = signal<User | null>(null); products = signal<Product[]>([]); services = signal<ServiceItem[]>([]); reviews = signal<Review[]>([]);
  quality = signal<QualityScore | null>(null); source = signal<ReviewSource | null>(null);
  avg = computed(() => this.reviewSvc.average(this.reviews()));
  reason = computed(() => (this.auth.currentUser()?.role === 'Customer' ? 'review.needCompleted' : this.auth.currentUser() ? '' : 'review.loginFirst'));
  constructor() {
    const id = this.route.snapshot.paramMap.get('id')!;
    this.users.getById(id).subscribe(b => {
      this.biz.set(b);
      forkJoin({ p: this.prods.getAll({ companyId: id }), s: this.servs.getAll({ providerId: id }), rv: this.reviewsApi.getAll(), o: this.orders.getAll({ companyId: id }), r: this.rentals.getAll({ companyId: id }), bk: this.bookings.getAll({ providerId: id }) }).subscribe(d => {
        this.products.set(d.p); this.services.set(d.s);
        this.reviews.set(d.rv.filter(r => r.targetType === 'business' && r.targetId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
        const ids = new Set([...d.p.map(p => p.id), ...d.s.map(s => s.id), id]);
        this.quality.set(this.stats.quality([...d.o, ...d.r, ...d.bk], d.rv.filter(r => ids.has(r.targetId))));
      });
      this.checkEligible();
    });
  }
  private checkEligible() {
    const u = this.auth.currentUser();
    if (u?.role === 'Customer') this.reviewSvc.eligibleSource(u.id, 'business', this.biz()!.id).subscribe(s => this.source.set(s));
  }
  submit(e: { rating: number; comment: string }) {
    const u = this.auth.currentUser(), s = this.source();
    if (!u || !s) return;
    this.reviewSvc.submit(u, 'business', this.biz()!.id, s, e.rating, e.comment).subscribe(r => {
      this.reviews.update(l => [r, ...l]); this.toast.success('review.thanks'); this.checkEligible();
    });
  }
}

const routes: Routes = [
  { path: '', component: HomePage, pathMatch: 'full' },
  { path: 'about', component: AboutPage },
  { path: 'contact', component: ContactPage },
  { path: 'businesses', component: BusinessListPage },
  { path: 'businesses/:id', component: BusinessProfilePage }
];

@NgModule({
  declarations: [HomePage, AboutPage, ContactPage, BusinessListPage, BusinessProfilePage],
  imports: [SharedModule, RouterModule.forChild(routes)]
})
export class PublicModule {}
