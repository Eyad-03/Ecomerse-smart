import { NgModule } from '@angular/core';
import { Route, RouterModule, Routes, UrlMatcher, UrlSegment } from '@angular/router';
import { PublicLayoutComponent, DashboardLayoutComponent } from './layouts/layouts.module';
import { NotFoundPage } from './app';
import { authGuard, roleGuard, statusGuard } from './core/guards/guards';
import { environment } from '../environments/environment';

/** يحمّل الـ Module فقط عندما يبدأ المسار بأحد هذه البادئات (بدون استهلاك أي segment) */
const prefix = (...list: string[]): UrlMatcher => (segments: UrlSegment[]) =>
  list.includes(segments[0]?.path ?? '') ? { consumed: [] } : null;
/** مسار بالبادئة المركّبة، مثل me/rfqs */
const exactPrefix = (...parts: string[]): UrlMatcher => (segments: UrlSegment[]) =>
  parts.every((p, i) => segments[i]?.path === p) ? { consumed: segments.slice(0, parts.length) } : null;

const PUBLIC_CHILDREN: Route[] = [
  { matcher: (s) => (s.length === 0 || ['about', 'contact', 'businesses'].includes(s[0].path) ? { consumed: [] } : null),
    loadChildren: () => import('./features/public/public.module').then(m => m.PublicModule) },
  { matcher: prefix('login', 'register', 'account'), loadChildren: () => import('./features/auth/auth.module').then(m => m.AuthModule) },
  { matcher: prefix('products', 'compare', 'search', 'services', 'venues', 'catering', 'packages'),
    loadChildren: () => import('./features/catalog/catalog.module').then(m => m.CatalogModule) },
  { matcher: prefix('cart', 'checkout', 'pay'), loadChildren: () => import('./features/cart/cart.module').then(m => m.CartModule) },
  { matcher: exactPrefix('me', 'rfqs'), loadChildren: () => import('./features/rfq/rfq.module').then(m => m.RfqModule) },
  { matcher: prefix('me'), loadChildren: () => import('./features/customer/customer.module').then(m => m.CustomerModule) },
  { matcher: prefix('events'), loadChildren: () => import('./features/events/events.module').then(m => m.EventsModule) },
  { matcher: prefix('ai'), loadChildren: () => import('./features/ai/ai.module').then(m => m.AiModule) },
  ...(environment.enableSeedPage
    ? [{ matcher: prefix('dev'), loadChildren: () => import('./features/dev/dev.module').then(m => m.DevModule) } as Route]
    : [])
];

const routes: Routes = [
  { path: '', component: PublicLayoutComponent, children: PUBLIC_CHILDREN },
  {
    path: 'company', component: DashboardLayoutComponent,
    canActivate: [authGuard, statusGuard, roleGuard], data: { roles: ['Company'] },
    loadChildren: () => import('./features/company/company.module').then(m => m.CompanyModule)
  },
  {
    path: 'provider', component: DashboardLayoutComponent,
    canActivate: [authGuard, statusGuard, roleGuard], data: { roles: ['ServiceProvider'] },
    loadChildren: () => import('./features/provider/provider.module').then(m => m.ProviderModule)
  },
  {
    path: 'admin', component: DashboardLayoutComponent,
    canActivate: [authGuard, roleGuard], data: { roles: ['Admin'] },
    loadChildren: () => import('./features/admin/admin.module').then(m => m.AdminModule)
  },
  { path: '**', component: NotFoundPage }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, { scrollPositionRestoration: 'enabled', bindToComponentInputs: true })],
  exports: [RouterModule]
})
export class AppRoutingModule {}
