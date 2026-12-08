import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Order } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class OrdersApiService extends BaseFirestoreService<Order> {
  protected path = COLLECTIONS.orders;
}
