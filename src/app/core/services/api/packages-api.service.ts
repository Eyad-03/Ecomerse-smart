import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Package } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class PackagesApiService extends BaseFirestoreService<Package> {
  protected path = COLLECTIONS.packages;
}
