import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { Role } from '../models/models';

/** يمنع غير المسجلين ويحوّلهم لصفحة الدخول مع حفظ الرابط المطلوب في returnUrl */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService), router = inject(Router);
  return auth.userReady$.pipe(
    map(user => user ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } }))
  );
};

/** يمنع المسجل من فتح صفحات الدخول والتسجيل */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService), router = inject(Router);
  return auth.userReady$.pipe(map(user => user ? router.createUrlTree([auth.homeFor(user.role)]) : true));
};

/** يقارن دور المستخدم بـ route.data.roles. ينتظر userReady$ وإلا يُطرد المستخدم عند تحديث الصفحة */
export const roleGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService), router = inject(Router);
  const roles = (route.data['roles'] ?? []) as Role[];
  return auth.userReady$.pipe(
    map(user => user && roles.includes(user.role) ? true : router.createUrlTree(['/']))
  );
};

/** Pending ← /account/pending ، Suspended ← /account/suspended */
export const statusGuard: CanActivateFn = () => {
  const auth = inject(AuthService), router = inject(Router);
  return auth.userReady$.pipe(map(user => {
    if (!user) return router.createUrlTree(['/login']);
    if (user.status === 'Pending') return router.createUrlTree(['/account/pending']);
    if (user.status === 'Suspended') return router.createUrlTree(['/account/suspended']);
    return true;
  }));
};

/** تحذير عند مغادرة نموذج لم يُحفظ */
export interface HasUnsaved { hasUnsaved(): boolean; }
export const unsavedChangesGuard: CanDeactivateFn<HasUnsaved> = (component) => {
  if (!component.hasUnsaved?.()) return true;
  return confirm(inject(TranslateService).instant('common.unsavedWarning'));
};
