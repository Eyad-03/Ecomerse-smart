import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Package, Product, ServiceItem, User } from '../../core/models/models';
import { QualityScore } from '../../core/services/stats.service';

@Component({
  selector: 'app-product-card', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card pc">
      <a [routerLink]="['/products', product().id]"><img class="thumb" appImageFallback [src]="product().images[0]" [alt]="product().name" /></a>
      <div class="row-between"><h3><a [routerLink]="['/products', product().id]">{{ product().name }}</a></h3>
        <span class="badge neutral">{{ 'condition.' + product().condition | translate }}</span></div>
      @if (businessName()) { <div class="muted small">{{ businessName() }}</div> }
      <app-rating-stars [value]="product().ratingAvg" [count]="product().ratingCount" />
      <div class="row gap-l">
        @if (product().offerType !== 'rent') { <span><span class="muted small">{{ 'product.sale' | translate }}</span> <span class="price">{{ product().salePrice | money }}</span></span> }
        @if (product().offerType !== 'sale') { <span><span class="muted small">{{ 'product.perDay' | translate }}</span> <span class="price">{{ product().dailyPrice | money }}</span></span> }
      </div>
      <div class="row-between">
        <span>
          <button mat-icon-button (click)="wish.emit()" [attr.aria-label]="'common.wishlist' | translate"><mat-icon [style.color]="inWishlist() ? 'var(--danger)' : ''">{{ inWishlist() ? 'favorite' : 'favorite_border' }}</mat-icon></button>
          <button mat-icon-button (click)="compare.emit()" [attr.aria-label]="'common.compare' | translate"><mat-icon [style.color]="inCompare() ? 'var(--primary)' : ''">compare_arrows</mat-icon></button>
        </span>
        <a mat-stroked-button [routerLink]="['/products', product().id]">{{ 'common.details' | translate }}</a>
      </div>
    </div>`,
  styles: [`.pc { display: flex; flex-direction: column; gap: .4rem; height: 100%; } h3 { margin: 0; font-size: 1rem; } .pc > :last-child { margin-top: auto; }`]
})
export class ProductCardComponent {
  readonly product = input.required<Product>();
  readonly businessName = input<string>('');
  readonly inWishlist = input(false);
  readonly inCompare = input(false);
  readonly wish = output<void>();
  readonly compare = output<void>();
}

@Component({
  selector: 'app-service-card', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card sc">
      <a [routerLink]="[base(), service().id]"><img class="thumb" appImageFallback [src]="service().images[0]" [alt]="service().name" /></a>
      <h3><a [routerLink]="[base(), service().id]">{{ service().name }}</a></h3>
      @if (businessName()) { <div class="muted small">{{ businessName() }}</div> }
      <app-rating-stars [value]="service().ratingAvg" [count]="service().ratingCount" />
      <div class="row-between">
        <span class="price">{{ service().basePrice | money }} <span class="muted small">/ {{ 'pricing.' + service().pricingModel | translate }}</span></span>
        @if (service().type === 'venue') { <span class="badge info"><mat-icon style="font-size:16px;width:16px;height:16px">groups</mat-icon> {{ service().maxGuests }}</span> }
        @if (service().type === 'catering' && service().minOrder) { <span class="badge neutral">{{ 'service.minOrder' | translate }} {{ service().minOrder }}</span> }
      </div>
      <div class="row-between">
        <button mat-icon-button (click)="wish.emit()"><mat-icon [style.color]="inWishlist() ? 'var(--danger)' : ''">{{ inWishlist() ? 'favorite' : 'favorite_border' }}</mat-icon></button>
        <a mat-stroked-button [routerLink]="[base(), service().id]">{{ 'common.details' | translate }}</a>
      </div>
    </div>`,
  styles: [`.sc { display: flex; flex-direction: column; gap: .4rem; height: 100%; } h3 { margin: 0; font-size: 1rem; } .sc > :last-child { margin-top: auto; }`]
})
export class ServiceCardComponent {
  readonly service = input.required<ServiceItem>();
  readonly businessName = input<string>('');
  readonly inWishlist = input(false);
  readonly wish = output<void>();
  readonly base = computed(() => ({ service: '/services', venue: '/venues', catering: '/catering' })[this.service().type]);
}

@Component({
  selector: 'app-business-card', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a class="card bc" [routerLink]="['/businesses', business().id]">
      <div class="cover" [style.background-image]="business().business?.coverUrl ? 'url(' + business().business?.coverUrl + ')' : ''"></div>
      <div class="body">
        <img class="avatar logo" appImageFallback [src]="business().business?.logoUrl" alt="" />
        <h3>{{ business().business?.name }}</h3>
        <div class="muted small">{{ (business().role === 'Company' ? 'role.Company' : 'role.ServiceProvider') | translate }} · {{ business().business?.city }}</div>
        <div class="row gap-s small">
          <span class="badge neutral">{{ itemCount() }} {{ 'business.items' | translate }}</span>
          @if (quality()) { <span class="badge" [class.success]="quality()!.score >= 70" [class.warning]="quality()!.score < 70">{{ 'business.quality' | translate }} {{ quality()!.score }}</span> }
        </div>
      </div>
    </a>`,
  styles: [`.bc { display: block; padding: 0; overflow: hidden; color: inherit; text-decoration: none; } .cover { height: 90px; background: var(--surface-2) center/cover; }
    .body { padding: .75rem 1rem 1rem; position: relative; } .logo { width: 56px; height: 56px; margin-top: -40px; border: 3px solid var(--surface); } h3 { margin: .25rem 0 0; font-size: 1.05rem; }`]
})
export class BusinessCardComponent {
  readonly business = input.required<User>();
  readonly itemCount = input(0);
  readonly quality = input<QualityScore | null>(null);
}

@Component({
  selector: 'app-package-card', standalone: false, changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card col">
      @if (pkg().images[0]) { <img class="thumb" appImageFallback [src]="pkg().images[0]" [alt]="pkg().name" /> }
      <h3><a [routerLink]="['/packages', pkg().id]">{{ pkg().name }}</a></h3>
      <div class="muted small">{{ pkg().eventType }} · {{ pkg().attendees }} {{ 'common.persons' | translate }}</div>
      <ul class="small">@for (i of pkg().items; track i.itemId) { <li>{{ i.quantity }} × {{ i.name }}</li> }</ul>
      <div class="row-between"><span class="price">{{ pkg().price | money }}</span><a mat-stroked-button [routerLink]="['/packages', pkg().id]">{{ 'common.details' | translate }}</a></div>
    </div>`,
  styles: [`ul { margin: 0; padding-inline-start: 1.1rem; }`]
})
export class PackageCardComponent { readonly pkg = input.required<Package>(); }
