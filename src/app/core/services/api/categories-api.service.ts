import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Category } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class CategoriesApiService extends BaseFirestoreService<Category> {
  protected path = COLLECTIONS.categories;
}
