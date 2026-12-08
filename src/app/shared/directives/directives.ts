import { Directive, ElementRef, HostListener, Input, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';
import { Role } from '../../core/models/models';

/** *appHasRole="['Admin']" يعرض العنصر فقط للأدوار المحددة */
@Directive({ selector: '[appHasRole]', standalone: false })
export class HasRoleDirective {
  private tpl = inject(TemplateRef);
  private vcr = inject(ViewContainerRef);
  private auth = inject(AuthService);
  readonly appHasRole = input.required<Role[]>();
  private shown = false;
  constructor() {
    effect(() => {
      const ok = !!this.auth.role() && this.appHasRole().includes(this.auth.role()!);
      if (ok && !this.shown) { this.vcr.createEmbeddedView(this.tpl); this.shown = true; }
      if (!ok && this.shown) { this.vcr.clear(); this.shown = false; }
    });
  }
}

/** يضع صورة بديلة عندما يفشل تحميل الصورة */
@Directive({ selector: 'img[appImageFallback]', standalone: false })
export class ImageFallbackDirective {
  private el = inject<ElementRef<HTMLImageElement>>(ElementRef);
  @Input() appImageFallback = '';
  private static readonly FALLBACK = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="100%" height="100%" fill="#d9dce3"/><text x="50%" y="50%" fill="#8a8f9a" font-family="sans-serif" font-size="28" text-anchor="middle" dominant-baseline="middle">No image</text></svg>');
  @HostListener('error') onError() {
    const img = this.el.nativeElement;
    const fb = this.appImageFallback || ImageFallbackDirective.FALLBACK;
    if (img.src !== fb) img.src = fb;
  }
}

const STATUS_CLASS: Record<string, string> = {
  Pending: 'warning', AwaitingPayment: 'info', Confirmed: 'success', Delivered: 'success', EarlyReturnRequested: 'warning',
  Returned: 'info', Completed: 'success', Rejected: 'danger', Expired: 'neutral', Cancelled: 'neutral',
  Approved: 'success', Suspended: 'danger', Open: 'info', Closed: 'neutral', Awarded: 'success', Submitted: 'info', Accepted: 'success'
};
/** يلوّن شارة الحالة */
@Directive({ selector: '[appStatusColor]', standalone: false })
export class StatusColorDirective {
  private el = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly appStatusColor = input.required<string>();
  constructor() {
    effect(() => {
      const el = this.el.nativeElement;
      ['success', 'warning', 'danger', 'info', 'neutral'].forEach(c => el.classList.remove(c));
      el.classList.add('badge', STATUS_CLASS[this.appStatusColor()] ?? 'neutral');
    });
  }
}
