import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { ServiceItem } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class ServicesApiService extends BaseFirestoreService<ServiceItem> {
  protected path = COLLECTIONS.services;
}
