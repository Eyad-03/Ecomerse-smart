import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Product } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class ProductsApiService extends BaseFirestoreService<Product> {
  protected path = COLLECTIONS.products;
}
