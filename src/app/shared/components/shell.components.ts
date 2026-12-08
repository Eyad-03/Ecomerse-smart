import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AppNotification, Product, User } from '../../core/models/models';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { AiService } from '../../core/services/ai.service';
import { CartService } from '../../core/services/cart.service';
import { LanguageService } from '../../core/services/language.service';
import { ToastService } from '../../core/services/toast.service';
import { Subscription } from 'rxjs';

export interface NavItem { icon: string; label: string; link: string; exact?: boolean; }

@Component({
  selector: 'app-notification-bell', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button mat-icon-button [matMenuTriggerFor]="menu" [attr.aria-label]="'nav.notifications' | translate">
      <mat-icon [matBadge]="unread() || null" matBadgeColor="warn" matBadgeSize="small">notifications</mat-icon>
    </button>
    <mat-menu #menu="matMenu" class="bell-menu">
      <div class="head row-between" (click)="$event.stopPropagation()"><b>{{ 'nav.notifications' | translate }}</b>
        <button mat-button (click)="markAll.emit()" [disabled]="!unread()">{{ 'notifications.markAll' | translate }}</button></div>
      @for (n of latest(); track n.id) {
        <button mat-menu-item (click)="open.emit(n)" [style.opacity]="n.read ? .6 : 1">
          <span class="col" style="gap:0"><b>{{ n.title | translate: n.params }}</b><span class="small muted">{{ n.body | translate: n.params }}</span><span class="small muted">{{ n.createdAt | timeAgo }}</span></span>
        </button>
      } @empty { <div class="muted center" style="padding:1rem">{{ 'notifications.none' | translate }}</div> }
      <a mat-menu-item routerLink="/me/notifications">{{ 'notifications.all' | translate }}</a>
    </mat-menu>`,
  styles: [`.head { padding: .4rem 1rem; }`]
})
export class NotificationBellComponent {
  readonly items = input.required<AppNotification[]>();
  readonly unread = input(0);
  readonly open = output<AppNotification>();
  readonly markAll = output<void>();
  readonly latest = computed(() => this.items().slice(0, 6));
}

@Component({
  selector: 'app-navbar', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="nav">
      <div class="container row-between" style="padding-block:.5rem">
        <div class="row">
          <button mat-icon-button class="burger" (click)="open.set(!open())"><mat-icon>menu</mat-icon></button>
          <a routerLink="/" class="logo"><mat-icon>celebration</mat-icon> {{ 'app.name' | translate }}</a>
        </div>
        <nav class="links" [class.open]="open()" (click)="open.set(false)">
          <a routerLink="/products" routerLinkActive="act">{{ 'nav.products' | translate }}</a>
          <a routerLink="/services" routerLinkActive="act">{{ 'nav.services' | translate }}</a>
          <a routerLink="/venues" routerLinkActive="act">{{ 'nav.venues' | translate }}</a>
          <a routerLink="/catering" routerLinkActive="act">{{ 'nav.catering' | translate }}</a>
          <a routerLink="/packages" routerLinkActive="act">{{ 'nav.packages' | translate }}</a>
          <a routerLink="/businesses" routerLinkActive="act">{{ 'nav.businesses' | translate }}</a>
          @if (user()?.role === 'Customer') { <a routerLink="/events" routerLinkActive="act">{{ 'nav.events' | translate }}</a> <a routerLink="/ai" routerLinkActive="act">{{ 'nav.ai' | translate }}</a> }
        </nav>
        <div class="row gap-s">
          <mat-form-field class="q" subscriptSizing="dynamic"><mat-icon matPrefix>search</mat-icon>
            <input matInput [placeholder]="'nav.search' | translate" (keyup.enter)="search.emit($any($event.target).value); $any($event.target).value = ''" /></mat-form-field>
          <app-currency-switcher /><app-language-switcher /><app-theme-toggle />
          @if (user()?.role === 'Customer' || !user()) {
            <a mat-icon-button routerLink="/cart" [attr.aria-label]="'nav.cart' | translate"><mat-icon [matBadge]="cartCount() || null" matBadgeSize="small" matBadgeColor="warn">shopping_cart</mat-icon></a>
          }
          @if (user(); as u) {
            <app-notification-bell [items]="notifications()" [unread]="unread()" (open)="openNotification.emit($event)" (markAll)="markAllRead.emit()" />
            <button mat-button [matMenuTriggerFor]="acc"><mat-icon>account_circle</mat-icon> <span class="uname">{{ u.fullName }}</span></button>
            <mat-menu #acc="matMenu">
              @if (u.role !== 'Customer') { <a mat-menu-item [routerLink]="home()"><mat-icon>dashboard</mat-icon> {{ 'nav.dashboard' | translate }}</a> }
              @if (u.role === 'Customer') {
                <a mat-menu-item routerLink="/me/orders"><mat-icon>receipt_long</mat-icon> {{ 'nav.myOrders' | translate }}</a>
                <a mat-menu-item routerLink="/me/rentals"><mat-icon>inventory_2</mat-icon> {{ 'nav.myRentals' | translate }}</a>
                <a mat-menu-item routerLink="/me/bookings"><mat-icon>event_available</mat-icon> {{ 'nav.myBookings' | translate }}</a>
                <a mat-menu-item routerLink="/me/rfqs"><mat-icon>request_quote</mat-icon> {{ 'nav.rfqs' | translate }}</a>
                <a mat-menu-item routerLink="/me/wishlist"><mat-icon>favorite</mat-icon> {{ 'nav.wishlist' | translate }}</a>
              }
              <a mat-menu-item routerLink="/me/profile"><mat-icon>person</mat-icon> {{ 'nav.profile' | translate }}</a>
              <button mat-menu-item (click)="logout.emit()"><mat-icon>logout</mat-icon> {{ 'nav.logout' | translate }}</button>
            </mat-menu>
          } @else {
            <a mat-stroked-button routerLink="/login">{{ 'nav.login' | translate }}</a>
            <a mat-flat-button color="primary" routerLink="/register">{{ 'nav.register' | translate }}</a>
          }
        </div>
      </div>
    </header>`,
  styles: [`.nav { position: sticky; top: 0; z-index: 100; background: var(--bg); border-bottom: 1px solid var(--border); }
    .logo { font-weight: 700; font-size: 1.15rem; display: flex; align-items: center; gap: .3rem; color: var(--primary); }
    .links { display: flex; gap: 1rem; } .links a { color: var(--text); padding: .25rem .4rem; border-radius: 6px; } .links a.act { color: var(--primary); font-weight: 600; }
    .q { width: 190px; } .burger { display: none; } .uname { max-width: 110px; overflow: hidden; text-overflow: ellipsis; }
    @media (max-width: 1100px) { .burger { display: inline-flex; } .links { display: none; position: absolute; top: 100%; inset-inline: 0; background: var(--bg); flex-direction: column; padding: 1rem; border-bottom: 1px solid var(--border); } .links.open { display: flex; } .q, .uname { display: none; } }`]
})
export class NavbarComponent {
  readonly user = input<User | null>(null);
  readonly cartCount = input(0);
  readonly notifications = input<AppNotification[]>([]);
  readonly unread = input(0);
  readonly logout = output<void>();
  readonly search = output<string>();
  readonly openNotification = output<AppNotification>();
  readonly markAllRead = output<void>();
  readonly open = signal(false);
  readonly home = computed(() => ({ Company: '/company', ServiceProvider: '/provider', Admin: '/admin', Customer: '/' })[this.user()?.role ?? 'Customer']);
}

@Component({
  selector: 'app-footer', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="ft"><div class="container grid-3">
      <div><h3>{{ 'app.name' | translate }}</h3><p class="muted small">{{ 'footer.tagline' | translate }}</p></div>
      <div class="col gap-s"><b>{{ 'footer.links' | translate }}</b><a routerLink="/about">{{ 'nav.about' | translate }}</a><a routerLink="/contact">{{ 'nav.contact' | translate }}</a><a routerLink="/businesses">{{ 'nav.businesses' | translate }}</a></div>
      <div class="col gap-s"><b>{{ 'footer.contact' | translate }}</b><span class="muted small">info&#64;smart-events.local</span><span class="muted small">+962 7X XXX XXXX</span></div>
    </div><div class="center muted small" style="padding:.75rem">© {{ year }} {{ 'app.name' | translate }} — {{ 'footer.training' | translate }}</div></footer>`,
  styles: [`.ft { background: var(--surface); border-top: 1px solid var(--border); margin-top: 3rem; }`]
})
export class FooterComponent { readonly year = new Date().getFullYear(); }

@Component({
  selector: 'app-sidebar', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="sb">
      @for (i of items(); track i.link) {
        <a [routerLink]="i.link" routerLinkActive="act" [routerLinkActiveOptions]="{ exact: !!i.exact }"><mat-icon>{{ i.icon }}</mat-icon><span>{{ i.label | translate }}</span></a>
      }
    </nav>`,
  styles: [`.sb { display: flex; flex-direction: column; gap: .15rem; padding: .75rem; } a { display: flex; gap: .6rem; align-items: center; padding: .55rem .75rem; border-radius: 10px; color: var(--text); }
    a:hover { background: var(--surface-2); text-decoration: none; } a.act { background: var(--primary); color: var(--on-primary); }`]
})
export class SidebarComponent { readonly items = input.required<NavItem[]>(); }

/** زر عائم: مساعد التسوق + دعم العملاء + توصية المعدات */
@Component({
  selector: 'app-ai-assistant-widget', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button mat-fab color="primary" class="fab" (click)="open.set(!open())" [attr.aria-label]="'ai.assistant' | translate"><mat-icon>{{ open() ? 'close' : 'smart_toy' }}</mat-icon></button>
    @if (open()) {
      <div class="panel card">
        <mat-button-toggle-group [value]="mode()" (change)="mode.set($event.value); msgs.set([])" class="tg">
          <mat-button-toggle value="shop">{{ 'ai.shop' | translate }}</mat-button-toggle>
          <mat-button-toggle value="support">{{ 'ai.support' | translate }}</mat-button-toggle>
          <mat-button-toggle value="recommend">{{ 'ai.recommend' | translate }}</mat-button-toggle>
        </mat-button-toggle-group>
        <div class="msgs">
          @if (!msgs().length) { <div class="muted small">{{ 'ai.hint.' + mode() | translate }}</div> }
          @for (m of msgs(); track $index) {
            <div class="m" [class.me]="m.role === 'user'">
              <div>{{ m.text }}</div>
              @if (m.products?.length) {
                <div class="col">@for (p of m.products; track p.id) {
                  <div class="row-between pr"><a [routerLink]="['/products', p.id]" (click)="open.set(false)">{{ p.name }}</a><span class="price small">{{ (p.salePrice ?? p.dailyPrice) | money }}</span>
                    @if (p.offerType !== 'rent') { <button mat-icon-button (click)="addToCart(p)"><mat-icon>add_shopping_cart</mat-icon></button> }</div> }</div>
              }
              @if (m.path) { <a mat-stroked-button [routerLink]="m.path" (click)="open.set(false)">{{ 'ai.openPage' | translate }}</a> }
            </div>
          }
          @if (busy()) { <div class="row"><mat-spinner diameter="20" /> <button mat-button (click)="cancel()">{{ 'common.cancel' | translate }}</button></div> }
        </div>
        @if (error()) { <div class="field-error">{{ 'ai.error' | translate }}</div> }
        <div class="row"><mat-form-field style="flex:1" subscriptSizing="dynamic"><input matInput [value]="text()" (input)="text.set($any($event.target).value)" (keyup.enter)="send()" [placeholder]="'ai.placeholder' | translate" /></mat-form-field>
          <button mat-icon-button color="primary" [disabled]="busy() || !text().trim()" (click)="send()"><mat-icon>send</mat-icon></button></div>
      </div>
    }`,
  styles: [`.fab { position: fixed; inset-block-end: 1.25rem; inset-inline-end: 1.25rem; z-index: 500; }
    .panel { position: fixed; inset-block-end: 5.5rem; inset-inline-end: 1.25rem; width: min(380px, calc(100vw - 2rem)); z-index: 500; display: flex; flex-direction: column; gap: .5rem; }
    .msgs { max-height: 320px; overflow: auto; display: flex; flex-direction: column; gap: .5rem; } .m { background: var(--surface-2); padding: .5rem .75rem; border-radius: 10px; display: flex; flex-direction: column; gap: .35rem; }
    .m.me { background: var(--primary); color: var(--on-primary); align-self: flex-end; } .pr { background: var(--surface); padding: .2rem .5rem; border-radius: 8px; } .tg { width: 100%; }`]
})
export class AiAssistantWidgetComponent {
  private features = inject(AiFeaturesService);
  private ai = inject(AiService);
  private cart = inject(CartService);
  private toast = inject(ToastService);
  private lang = inject(LanguageService);
  readonly open = signal(false);
  readonly mode = signal<'shop' | 'support' | 'recommend'>('shop');
  readonly text = signal('');
  readonly msgs = signal<{ role: 'user' | 'assistant'; text: string; products?: Product[]; path?: string | null }[]>([]);
  readonly busy = signal(false);
  readonly error = signal(false);
  private sub?: Subscription;

  send() {
    const t = this.text().trim();
    if (!t || this.busy()) return;
    this.text.set(''); this.error.set(false); this.busy.set(true);
    const history = this.msgs().map(m => ({ role: m.role, text: m.text }));
    this.msgs.update(m => [...m, { role: 'user', text: t }]);
    const done = (e?: unknown) => { this.busy.set(false); if (e) this.error.set(true); };
    if (this.mode() === 'shop') {
      this.sub = this.features.shoppingAssistant(t, history).subscribe({
        next: r => { this.msgs.update(m => [...m, { role: 'assistant', text: r.reply, products: r.products }]); done(); }, error: e => done(e) });
    } else if (this.mode() === 'support') {
      this.sub = this.features.support(t).subscribe({
        next: r => { this.msgs.update(m => [...m, { role: 'assistant', text: r.answer, path: r.path }]); done(); }, error: e => done(e) });
    } else {
      this.sub = this.features.recommendEquipment(t).subscribe({
        next: r => { this.msgs.update(m => [...m, { role: 'assistant', text: r.map(x => `${x.quantity} × ${x.product.name}`).join('\n') || this.lang.t('common.noData'), products: r.map(x => x.product) }]); done(); },
        error: e => done(e) });
    }
  }
  cancel() { this.sub?.unsubscribe(); this.busy.set(false); }
  addToCart(p: Product) {
    this.cart.add({ productId: p.id, companyId: p.companyId, name: p.name, image: p.images[0], mode: 'buy', quantity: 1, unitPrice: p.salePrice ?? 0, deliveryFee: p.deliveryFee });
    this.toast.success('cart.added');
  }
}
