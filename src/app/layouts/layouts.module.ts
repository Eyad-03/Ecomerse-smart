import { Component, computed, effect, inject, signal } from '@angular/core';
import { NgModule } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/services/auth.service';
import { CartService } from '../core/services/cart.service';
import { NotificationService } from '../core/services/notification.service';
import { LanguageService } from '../core/services/language.service';
import { AppNotification, Role } from '../core/models/models';
import { SharedModule } from '../shared/shared.module';
import { NavItem } from '../shared/components/shell.components';

/** Navbar + Footer + الزر العائم للمساعد الذكي */
@Component({
  selector: 'app-public-layout', standalone: false,
  template: `
    <app-navbar [user]="auth.currentUser()" [cartCount]="cart.count()" [notifications]="notifications.list()" [unread]="notifications.unread()"
      (logout)="logout()" (search)="search($event)" (openNotification)="openNotification($event)" (markAllRead)="notifications.markAllRead()" />
    <main class="main"><router-outlet /></main>
    <app-footer />
    @if (showAi()) { <app-ai-assistant-widget /> }`,
  styles: [`.main { min-height: 60vh; }`]
})
export class PublicLayoutComponent {
  auth = inject(AuthService);
  cart = inject(CartService);
  notifications = inject(NotificationService);
  private router = inject(Router);
  readonly showAi = computed(() => true);
  constructor() {
    effect(() => { if (this.auth.currentUser()) void this.notifications.ensureReminders().catch(() => undefined); });
  }
  async logout() { await this.auth.logout(); this.router.navigateByUrl('/'); }
  search(q: string) { if (q.trim()) this.router.navigate(['/search'], { queryParams: { q: q.trim() } }); }
  async openNotification(n: AppNotification) { await this.notifications.markRead(n); this.router.navigateByUrl(n.link); }
}

const MENU: Record<'Company' | 'ServiceProvider' | 'Admin', NavItem[]> = {
  Company: [
    { icon: 'dashboard', label: 'dash.home', link: '/company', exact: true },
    { icon: 'inventory_2', label: 'dash.products', link: '/company/products' },
    { icon: 'receipt_long', label: 'dash.orders', link: '/company/orders' },
    { icon: 'event_repeat', label: 'dash.rentals', link: '/company/rentals' },
    { icon: 'warehouse', label: 'dash.inventory', link: '/company/inventory' },
    { icon: 'calendar_month', label: 'dash.calendar', link: '/company/calendar' },
    { icon: 'redeem', label: 'dash.packages', link: '/company/packages' },
    { icon: 'request_quote', label: 'dash.rfqs', link: '/company/rfqs' },
    { icon: 'query_stats', label: 'dash.reports', link: '/company/reports' },
    { icon: 'storefront', label: 'dash.profile', link: '/company/profile' }
  ],
  ServiceProvider: [
    { icon: 'dashboard', label: 'dash.home', link: '/provider', exact: true },
    { icon: 'room_service', label: 'dash.services', link: '/provider/services' },
    { icon: 'event_available', label: 'dash.bookings', link: '/provider/bookings' },
    { icon: 'calendar_month', label: 'dash.calendar', link: '/provider/calendar' },
    { icon: 'redeem', label: 'dash.packages', link: '/provider/packages' },
    { icon: 'request_quote', label: 'dash.rfqs', link: '/provider/rfqs' },
    { icon: 'query_stats', label: 'dash.reports', link: '/provider/reports' },
    { icon: 'storefront', label: 'dash.profile', link: '/provider/profile' }
  ],
  Admin: [
    { icon: 'dashboard', label: 'dash.home', link: '/admin', exact: true },
    { icon: 'groups', label: 'admin.users', link: '/admin/users' },
    { icon: 'verified', label: 'admin.businesses', link: '/admin/businesses' },
    { icon: 'inventory_2', label: 'dash.products', link: '/admin/products' },
    { icon: 'room_service', label: 'admin.services', link: '/admin/services' },
    { icon: 'category', label: 'admin.categories', link: '/admin/categories' },
    { icon: 'receipt_long', label: 'admin.orders', link: '/admin/orders' },
    { icon: 'event_available', label: 'dash.bookings', link: '/admin/bookings' },
    { icon: 'query_stats', label: 'admin.reports', link: '/admin/reports' },
    { icon: 'gavel', label: 'admin.moderation', link: '/admin/moderation' }
  ]
};

/** Sidebar حسب الدور + Topbar */
@Component({
  selector: 'app-dashboard-layout', standalone: false,
  template: `
    <mat-sidenav-container class="dl" [dir]="lang.dir()">
      <mat-sidenav [mode]="narrow() ? 'over' : 'side'" [opened]="!narrow() || menuOpen()" (closedStart)="menuOpen.set(false)" class="sn">
        <div class="brand row"><mat-icon>celebration</mat-icon> {{ 'app.name' | translate }}</div>
        <app-sidebar [items]="items()" (click)="narrow() && menuOpen.set(false)" />
      </mat-sidenav>
      <mat-sidenav-content>
        <mat-toolbar class="tb">
          @if (narrow()) { <button mat-icon-button (click)="menuOpen.set(!menuOpen())"><mat-icon>menu</mat-icon></button> }
          <span class="grow"></span>
          <a mat-button routerLink="/"><mat-icon>public</mat-icon> {{ 'nav.site' | translate }}</a>
          <app-currency-switcher /><app-language-switcher /><app-theme-toggle />
          <app-notification-bell [items]="notifications.list()" [unread]="notifications.unread()" (open)="openNotification($event)" (markAll)="notifications.markAllRead()" />
          <button mat-button [matMenuTriggerFor]="m"><mat-icon>account_circle</mat-icon> {{ auth.currentUser()?.fullName }}</button>
          <mat-menu #m="matMenu"><a mat-menu-item routerLink="/me/profile">{{ 'nav.profile' | translate }}</a><button mat-menu-item (click)="logout()">{{ 'nav.logout' | translate }}</button></mat-menu>
        </mat-toolbar>
        <div class="container"><router-outlet /></div>
      </mat-sidenav-content>
    </mat-sidenav-container>`,
  styles: [`.dl { min-height: 100vh; } .sn { width: 250px; background: var(--surface); } .brand { padding: 1rem; font-weight: 700; color: var(--primary); }
    .tb { position: sticky; top: 0; z-index: 10; background: var(--bg); border-bottom: 1px solid var(--border); }`]
})
export class DashboardLayoutComponent {
  auth = inject(AuthService);
  lang = inject(LanguageService);
  notifications = inject(NotificationService);
  private router = inject(Router);
  readonly narrow = signal(window.innerWidth < 900);
  readonly menuOpen = signal(false);
  readonly items = computed(() => {
    const r = this.auth.role() as Role | null;
    return r && r !== 'Customer' ? MENU[r] : [];
  });
  constructor() {
    window.addEventListener('resize', () => this.narrow.set(window.innerWidth < 900));
    effect(() => { if (this.auth.currentUser()) void this.notifications.ensureReminders().catch(() => undefined); });
  }
  async logout() { await this.auth.logout(); this.router.navigateByUrl('/login'); }
  async openNotification(n: AppNotification) { await this.notifications.markRead(n); this.router.navigateByUrl(n.link); }
}

@NgModule({
  declarations: [PublicLayoutComponent, DashboardLayoutComponent],
  imports: [SharedModule],
  exports: [PublicLayoutComponent, DashboardLayoutComponent]
})
export class LayoutsModule {}
