import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { authGuard, roleGuard } from '../../core/guards/guards';
import { ComparePage, ProductDetailsPage, ProductListPage, SearchPage } from './products.pages';
import { BookingFormPage, PackageDetailsPage, PackageListPage, ServiceDetailsPage, ServiceListPage } from './services.pages';

const customer = { canActivate: [authGuard, roleGuard], data: { roles: ['Customer'] } };
const routes: Routes = [
  { path: 'products', component: ProductListPage },
  { path: 'products/:id', component: ProductDetailsPage },
  { path: 'compare', component: ComparePage },
  { path: 'search', component: SearchPage },
  { path: 'services', component: ServiceListPage, data: { type: 'service' } },
  { path: 'services/:id', component: ServiceDetailsPage },
  { path: 'services/:id/book', component: BookingFormPage, canActivate: customer.canActivate, data: customer.data },
  { path: 'venues', component: ServiceListPage, data: { type: 'venue' } },
  { path: 'venues/:id', component: ServiceDetailsPage },
  { path: 'venues/:id/book', component: BookingFormPage, canActivate: customer.canActivate, data: customer.data },
  { path: 'catering', component: ServiceListPage, data: { type: 'catering' } },
  { path: 'catering/:id', component: ServiceDetailsPage },
  { path: 'catering/:id/book', component: BookingFormPage, canActivate: customer.canActivate, data: customer.data },
  { path: 'packages', component: PackageListPage },
  { path: 'packages/:id', component: PackageDetailsPage }
];

@NgModule({
  declarations: [ProductListPage, ProductDetailsPage, ComparePage, SearchPage, ServiceListPage, ServiceDetailsPage, BookingFormPage, PackageListPage, PackageDetailsPage],
  imports: [SharedModule, RouterModule.forChild(routes)]
})
export class CatalogModule {}
