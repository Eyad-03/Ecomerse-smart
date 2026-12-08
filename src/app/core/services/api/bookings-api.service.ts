import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Booking } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class BookingsApiService extends BaseFirestoreService<Booking> {
  protected path = COLLECTIONS.bookings;
}
