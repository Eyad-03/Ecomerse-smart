import { Component, NgModule, TemplateRef, computed, inject, signal, viewChild } from '@angular/core';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, RouterModule, Routes } from '@angular/router';
import { ChartType } from 'chart.js';
import { forkJoin, firstValueFrom } from 'rxjs';
import { SharedModule } from '../../shared/shared.module';
import { RequestsModule, RequestsListPage, RequestDetailsPage } from '../requests/requests.module';
import { AuthService } from '../../core/services/auth.service';
import { DirectoryService } from '../../core/services/directory.service';
import { NotificationService } from '../../core/services/notification.service';
import { ReviewService } from '../../core/services/review.service';
import { StatsService } from '../../core/services/stats.service';
import { ToastService } from '../../core/services/toast.service';
import { BookingsApiService, CategoriesApiService, CommentsApiService, OrdersApiService, ProductsApiService, RentalsApiService, ReviewsApiService, ServicesApiService, UsersApiService } from '../../core/services/api';
import { AccountStatus, AnyRequest, Category, Comment, Product, Review, ServiceItem, User } from '../../core/models/models';
import { TableColumn } from '../../shared/components/data.components';

type Tpl = TemplateRef<{ $implicit: any }> | null;

@Component({
  selector: 'app-admin-home-page', standalone: false,
  template: `
    <div class="col"><app-page-header title="dash.home" />
      @if (d(); as x) {
        <div class="grid-4"><app-stat-card title="admin.users" [value]="x.users.length" icon="groups" /><app-stat-card title="admin.pendingBusinesses" [value]="pending()" icon="hourglass_top" />
          <app-stat-card title="dash.products" [value]="x.products" icon="inventory_2" /><app-stat-card title="admin.services" [value]="x.services" icon="room_service" /></div>
        <div class="grid-2"><app-chart-card title="admin.usersByRole" type="doughnut" [labels]="roles().map(r => r.label)" [datasets]="[{ label: '#', data: roles().map(r => r.value) }]" />
          <app-chart-card title="biz.revenueByMonth" type="line" [labels]="months().map(m => m.label)" [datasets]="[{ label: 'JOD', data: months().map(m => m.value) }]" /></div>
        @if (pending() > 0) { <div class="alert">{{ 'admin.pendingNote' | translate: { n: pending() } }} <a routerLink="/admin/businesses">{{ 'admin.review' | translate }}</a></div> }
      } @else { <app-skeleton /> }</div>`
})
export class AdminHomePage {
  private stats = inject(StatsService);
  d = signal<{ users: User[]; products: number; services: number; requests: AnyRequest[] } | null>(null);
  pending = computed(() => this.d()?.users.filter(u => u.status === 'Pending').length ?? 0);
  roles = computed(() => this.stats.countBy(this.d()?.users ?? [], u => u.role));
  months = computed(() => this.stats.byMonth(this.d()?.requests ?? []));
  constructor() {
    forkJoin({ users: inject(UsersApiService).getAll(), p: inject(ProductsApiService).getAll(), s: inject(ServicesApiService).getAll(), o: inject(OrdersApiService).getAll(), r: inject(RentalsApiService).getAll(), b: inject(BookingsApiService).getAll() })
      .subscribe(x => this.d.set({ users: x.users, products: x.p.length, services: x.s.length, requests: [...x.o, ...x.r, ...x.b] }));
  }
}

/** المستخدمون كلهم، أو الشركات والمزوّدون فقط (موافقة وتعليق) حسب route.data.businesses */
@Component({
  selector: 'app-manage-users-page', standalone: false,
  template: `
    <div class="col"><app-page-header [title]="businesses ? 'admin.businesses' : 'admin.users'" />
      <mat-button-toggle-group [value]="filter()" (change)="filter.set($event.value)"><mat-button-toggle value="">{{ 'common.all' | translate }}</mat-button-toggle>
        @for (s of statuses; track s) { <mat-button-toggle [value]="s">{{ 'status.' + s | translate }}</mat-button-toggle> }</mat-button-toggle-group>
      <app-data-table [columns]="columns" [rows]="rows()" [actions]="act() ?? null" />
      <ng-template #rowActions let-u>@if (u.role !== 'Admin') {
        @if (u.status !== 'Approved') { <button mat-stroked-button (click)="set(u, 'Approved')">{{ 'admin.approve' | translate }}</button> }
        @if (u.status !== 'Suspended') { <button mat-stroked-button color="warn" (click)="set(u, 'Suspended')">{{ 'admin.suspend' | translate }}</button> } }</ng-template></div>`
})
export class ManageUsersPage {
  private api = inject(UsersApiService); private route = inject(ActivatedRoute); private notify = inject(NotificationService); private auth = inject(AuthService);
  private dir = inject(DirectoryService); private toast = inject(ToastService);
  businesses = !!this.route.snapshot.data['businesses']; statuses: AccountStatus[] = ['Pending', 'Approved', 'Suspended'];
  act = viewChild<TemplateRef<{ $implicit: any }>>('rowActions'); users = signal<User[]>([]); filter = signal('');
  rows = computed(() => this.users().filter(u => (!this.businesses || u.role === 'Company' || u.role === 'ServiceProvider') && (!this.filter() || u.status === this.filter()))
    .map(u => ({ ...u, biz: u.business?.name ?? '' })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  columns: TableColumn[] = [{ key: 'fullName', header: 'auth.fullName' }, { key: 'biz', header: 'business.name' }, { key: 'email', header: 'auth.email' }, { key: 'phone', header: 'auth.phone' },
    { key: 'role', header: 'common.role', get: (u: User) => u.role }, { key: 'status', header: 'common.status', type: 'status' }, { key: 'createdAt', header: 'common.date', type: 'date' }];
  constructor() { this.api.getAll().subscribe(l => this.users.set(l)); }
  async set(u: User, status: AccountStatus) {
    if (u.id === this.auth.currentUser()?.id) return;
    const upd = await firstValueFrom(this.api.update(u.id, { status }));
    this.users.update(l => l.map(x => (x.id === u.id ? upd : x))); this.dir.refresh();
    this.notify.send(u.id, status === 'Approved' ? 'AccountApproved' : 'AccountSuspended', this.auth.homeFor(u.role)).subscribe();
    this.toast.success('common.saved');
  }
}

@Component({
  selector: 'app-admin-products-page', standalone: false,
  template: `<div class="col"><app-page-header title="dash.products" /><app-data-table [columns]="columns" [rows]="rows()" [actions]="act() ?? null" />
    <ng-template #rowActions let-p><a mat-icon-button [routerLink]="['/products', p.id]"><mat-icon>visibility</mat-icon></a><button mat-icon-button (click)="remove(p)"><mat-icon>delete</mat-icon></button></ng-template></div>`
})
export class AdminProductsPage {
  private api = inject(ProductsApiService); private dir = inject(DirectoryService); private toast = inject(ToastService);
  private reqs = { o: inject(OrdersApiService), r: inject(RentalsApiService) };
  act = viewChild<TemplateRef<{ $implicit: any }>>('rowActions'); rows = signal<any[]>([]);
  columns: TableColumn[] = [{ key: 'img', header: 'common.image', type: 'image', get: (p: Product) => p.images[0] }, { key: 'name', header: 'common.name' }, { key: 'owner', header: 'business.name' }, { key: 'offerType', header: 'product.offerType' },
    { key: 'price', header: 'common.price', type: 'money' }, { key: 'totalQuantity', header: 'product.totalQuantity', type: 'number' }, { key: 'ratingAvg', header: 'review.rating', type: 'number' }];
  constructor() { this.load(); }
  load() { forkJoin({ p: this.api.getAll(), u: this.dir.everyone() }).subscribe(({ p, u }) => this.rows.set(p.map(x => ({ ...x, owner: this.dir.displayName(u, x.companyId), price: x.salePrice ?? x.dailyPrice ?? 0 })))); }
  async remove(p: Product) {
    const [o, r] = await Promise.all([firstValueFrom(this.reqs.o.getAll()), firstValueFrom(this.reqs.r.getAll({ productId: p.id }))]);
    const live = ['Pending', 'AwaitingPayment', 'Confirmed', 'Delivered', 'EarlyReturnRequested'];
    if (o.some(x => live.includes(x.status) && x.items.some(i => i.productId === p.id)) || r.some(x => live.includes(x.status))) { this.toast.error('product.hasActiveRequests'); return; }
    if (confirm('?')) this.api.delete(p.id).subscribe(() => this.load());
  }
}

@Component({
  selector: 'app-admin-services-page', standalone: false,
  template: `<div class="col"><app-page-header title="admin.services" /><app-data-table [columns]="columns" [rows]="rows()" [actions]="act() ?? null" />
    <ng-template #rowActions let-s><a mat-icon-button [routerLink]="['/' + (s.type === 'service' ? 'services' : s.type === 'venue' ? 'venues' : 'catering'), s.id]"><mat-icon>visibility</mat-icon></a><button mat-icon-button (click)="remove(s)"><mat-icon>delete</mat-icon></button></ng-template></div>`
})
export class AdminServicesPage {
  private api = inject(ServicesApiService); private dir = inject(DirectoryService); private bookings = inject(BookingsApiService); private toast = inject(ToastService);
  act = viewChild<TemplateRef<{ $implicit: any }>>('rowActions'); rows = signal<any[]>([]);
  columns: TableColumn[] = [{ key: 'img', header: 'common.image', type: 'image', get: (s: ServiceItem) => s.images[0] }, { key: 'name', header: 'common.name' }, { key: 'owner', header: 'business.name' }, { key: 'type', header: 'service.type' },
    { key: 'basePrice', header: 'common.price', type: 'money' }, { key: 'ratingAvg', header: 'review.rating', type: 'number' }];
  constructor() { this.load(); }
  load() { forkJoin({ s: this.api.getAll(), u: this.dir.everyone() }).subscribe(({ s, u }) => this.rows.set(s.map(x => ({ ...x, owner: this.dir.displayName(u, x.providerId) })))); }
  async remove(s: ServiceItem) {
    const b = await firstValueFrom(this.bookings.getAll({ serviceId: s.id }));
    if (b.some(x => ['Pending', 'AwaitingPayment', 'Confirmed'].includes(x.status))) { this.toast.error('service.hasActiveBookings'); return; }
    if (confirm('?')) this.api.delete(s.id).subscribe(() => this.load());
  }
}

@Component({
  selector: 'app-manage-categories-page', standalone: false,
  template: `
    <div class="col"><app-page-header title="admin.categories" />
      <form class="card row" [formGroup]="form" (ngSubmit)="save()">
        <mat-form-field><mat-label>{{ 'category.nameAr' | translate }}</mat-label><input matInput formControlName="nameAr" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'category.nameEn' | translate }}</mat-label><input matInput formControlName="nameEn" /></mat-form-field>
        <mat-form-field style="width:160px"><mat-label>{{ 'category.appliesTo' | translate }}</mat-label><mat-select formControlName="appliesTo"><mat-option value="product">{{ 'category.product' | translate }}</mat-option><mat-option value="service">{{ 'service.t.service' | translate }}</mat-option><mat-option value="venue">{{ 'service.t.venue' | translate }}</mat-option><mat-option value="catering">{{ 'service.t.catering' | translate }}</mat-option></mat-select></mat-form-field>
        <mat-form-field style="width:140px"><mat-label>{{ 'category.icon' | translate }}</mat-label><input matInput formControlName="icon" /></mat-form-field>
        <button mat-flat-button color="primary" [disabled]="form.invalid">{{ (editId() ? 'common.save' : 'common.add') | translate }}</button>@if (editId()) { <button mat-button type="button" (click)="reset()">{{ 'common.cancel' | translate }}</button> }</form>
      <app-data-table [columns]="columns" [rows]="rows()" [actions]="act() ?? null" />
      <ng-template #rowActions let-c><button mat-icon-button (click)="edit(c)"><mat-icon>edit</mat-icon></button><button mat-icon-button (click)="remove(c)"><mat-icon>delete</mat-icon></button></ng-template></div>`
})
export class ManageCategoriesPage {
  private api = inject(CategoriesApiService); private fb = inject(NonNullableFormBuilder); private toast = inject(ToastService);
  private used = { p: inject(ProductsApiService), s: inject(ServicesApiService) };
  act = viewChild<TemplateRef<{ $implicit: any }>>('rowActions'); rows = signal<Category[]>([]); editId = signal<string | null>(null);
  form = this.fb.group({ nameAr: ['', Validators.required], nameEn: ['', Validators.required], appliesTo: ['product' as Category['appliesTo']], icon: [''] });
  columns: TableColumn[] = [{ key: 'nameAr', header: 'category.nameAr' }, { key: 'nameEn', header: 'category.nameEn' }, { key: 'appliesTo', header: 'category.appliesTo' }, { key: 'icon', header: 'category.icon' }];
  constructor() { this.load(); }
  load() { this.api.getAll().subscribe(l => this.rows.set(l)); }
  edit(c: Category) { this.editId.set(c.id); this.form.patchValue({ ...c, icon: c.icon ?? '' }); }
  reset() { this.editId.set(null); this.form.reset({ nameAr: '', nameEn: '', appliesTo: 'product', icon: '' }); }
  save() {
    const v = this.form.getRawValue(), id = this.editId(); const data = { nameAr: v.nameAr, nameEn: v.nameEn, appliesTo: v.appliesTo, ...(v.icon ? { icon: v.icon } : {}) };
    (id ? this.api.update(id, data) : this.api.create({ ...data, createdAt: new Date().toISOString() })).subscribe(() => { this.toast.success('common.saved'); this.reset(); this.load(); });
  }
  async remove(c: Category) {
    const [p, s] = await Promise.all([firstValueFrom(this.used.p.getAll({ categoryId: c.id })), firstValueFrom(this.used.s.getAll({ categoryId: c.id }))]);
    if (p.length || s.length) { this.toast.error('category.inUse'); return; }
    if (confirm('?')) this.api.delete(c.id).subscribe(() => this.load());
  }
}

@Component({
  selector: 'app-admin-orders-page', standalone: false,
  template: `<nav mat-tab-nav-bar [tabPanel]="p"><a mat-tab-link routerLink="/admin/orders" routerLinkActive #a="routerLinkActive" [active]="a.isActive" [routerLinkActiveOptions]="{ exact: true }">{{ 'admin.orders' | translate }}</a>
    <a mat-tab-link routerLink="/admin/orders/rentals" routerLinkActive #b="routerLinkActive" [active]="b.isActive">{{ 'dash.rentals' | translate }}</a></nav><mat-tab-nav-panel #p><router-outlet /></mat-tab-nav-panel>`
})
export class AdminOrdersPage {}

@Component({
  selector: 'app-admin-reports-page', standalone: false,
  template: `<div class="col"><app-page-header title="admin.reports" /><app-report-view title="admin.reports" [columns]="columns" [rows]="rows()" fileName="platform-report" [chartFn]="chartFn" [summaryFn]="summaryFn" />
    <div class="grid-2"><app-chart-card title="admin.byKind" type="doughnut" [labels]="byKind().map(x => x.label)" [datasets]="[{ label: '#', data: byKind().map(x => x.value) }]" />
      <app-chart-card title="admin.topBusinesses" type="bar" [labels]="top().map(x => x.label)" [datasets]="[{ label: 'JOD', data: top().map(x => x.value) }]" /></div></div>`
})
export class AdminReportsPage {
  private stats = inject(StatsService); private dir = inject(DirectoryService);
  rows = signal<any[]>([]);
  columns: TableColumn[] = [{ key: 'createdAt', header: 'common.date', type: 'date' }, { key: 'kind', header: 'report.type' }, { key: 'business', header: 'business.name' }, { key: 'customer', header: 'report.customer' }, { key: 'status', header: 'common.status', type: 'status' }, { key: 'revenue', header: 'biz.revenue', type: 'money' }];
  chartFn = (rows: any[]) => { const m = this.stats.byMonth(rows.map(r => r.req)); return { type: 'line' as ChartType, labels: m.map(x => x.label), datasets: [{ label: 'JOD', data: m.map(x => x.value) }] }; };
  summaryFn = (rows: any[]) => [{ label: 'biz.revenue', value: rows.reduce((s, r) => s + r.revenue, 0).toFixed(2), icon: 'payments' }, { label: 'report.count', value: rows.length, icon: 'receipt_long' }];
  byKind = computed(() => this.stats.countBy(this.rows(), r => r.kind));
  top = computed(() => { const m = new Map<string, number>(); this.rows().forEach(r => m.set(r.business, (m.get(r.business) ?? 0) + r.revenue)); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value })); });
  constructor() {
    forkJoin({ u: this.dir.everyone(), o: inject(OrdersApiService).getAll(), r: inject(RentalsApiService).getAll(), b: inject(BookingsApiService).getAll() }).subscribe(({ u, o, r, b }) => {
      const mk = (l: AnyRequest[], kind: string) => l.map(x => ({ createdAt: x.createdAt, kind, business: this.dir.displayName(u, (x as any).companyId ?? (x as any).providerId), customer: u.get(x.customerId)?.fullName ?? '',
        status: x.status, revenue: this.stats.isRevenue(x) ? this.stats.revenueNet(x) : 0, req: x }));
      this.rows.set([...mk(o, 'order'), ...mk(r, 'rental'), ...mk(b, 'booking')].sort((a, b2) => b2.createdAt.localeCompare(a.createdAt)));
    });
  }
}

@Component({
  selector: 'app-moderation-page', standalone: false,
  template: `
    <div class="col"><app-page-header title="admin.moderation" />
      <mat-tab-group>
        <mat-tab [label]="('admin.reviews' | translate) + ' (' + reviews().length + ')'"><div class="col" style="padding:1rem 0">
          @for (r of reviews(); track r.id) { <div class="card row-between"><div><app-rating-stars [value]="r.rating" [showNumber]="false" /> <b>{{ r.customerName }}</b><div>{{ r.comment }}</div><div class="muted small">{{ r.targetType }} · {{ r.createdAt | localDate }}</div></div>
            <button mat-icon-button (click)="delReview(r)"><mat-icon>delete</mat-icon></button></div> } @empty { <app-empty-state /> }</div></mat-tab>
        <mat-tab [label]="('admin.comments' | translate) + ' (' + comments().length + ')'"><div class="col" style="padding:1rem 0">
          @for (c of comments(); track c.id) { <div class="card row-between"><div><b>{{ c.userName }}</b><div>{{ c.text }}</div><div class="muted small">{{ c.targetType }} · {{ c.createdAt | localDate }}</div></div>
            <button mat-icon-button (click)="delComment(c)"><mat-icon>delete</mat-icon></button></div> } @empty { <app-empty-state /> }</div></mat-tab>
      </mat-tab-group></div>`
})
export class ModerationPage {
  private rv = inject(ReviewsApiService); private cm = inject(CommentsApiService); private svc = inject(ReviewService);
  reviews = signal<Review[]>([]); comments = signal<Comment[]>([]);
  constructor() { this.load(); }
  load() { this.rv.getAll().subscribe(l => this.reviews.set(l.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))); this.cm.getAll().subscribe(l => this.comments.set(l.sort((a, b) => b.createdAt.localeCompare(a.createdAt)))); }
  delReview(r: Review) { if (!confirm('?')) return; this.rv.delete(r.id).subscribe(() => { this.svc.refreshAverage(r.targetType, r.targetId).subscribe(); this.reviews.update(l => l.filter(x => x.id !== r.id)); }); }
  async delComment(c: Comment) {
    if (!confirm('?')) return;
    const replies = this.comments().filter(x => x.parentId === c.id);
    await Promise.all(replies.map(x => firstValueFrom(this.cm.delete(x.id))));
    await firstValueFrom(this.cm.delete(c.id)); this.load();
  }
}

const routes: Routes = [
  { path: '', component: AdminHomePage },
  { path: 'users', component: ManageUsersPage, data: { businesses: false } },
  { path: 'businesses', component: ManageUsersPage, data: { businesses: true } },
  { path: 'products', component: AdminProductsPage },
  { path: 'services', component: AdminServicesPage },
  { path: 'categories', component: ManageCategoriesPage },
  { path: 'orders', component: AdminOrdersPage, children: [
    { path: '', component: RequestsListPage, data: { kind: 'order', mode: 'admin' } },
    { path: 'rentals', component: RequestsListPage, data: { kind: 'rental', mode: 'admin' } }] },
  { path: 'orders/:kind/:id', component: RequestDetailsPage, data: { mode: 'admin' } },
  { path: 'bookings', component: RequestsListPage, data: { kind: 'booking', mode: 'admin' } },
  { path: 'bookings/:kind/:id', component: RequestDetailsPage, data: { mode: 'admin' } },
  { path: 'reports', component: AdminReportsPage },
  { path: 'moderation', component: ModerationPage }
];

@NgModule({
  declarations: [AdminHomePage, ManageUsersPage, AdminProductsPage, AdminServicesPage, ManageCategoriesPage, AdminOrdersPage, AdminReportsPage, ModerationPage],
  imports: [SharedModule, RequestsModule, RouterModule.forChild(routes)]
})
export class AdminModule {}
