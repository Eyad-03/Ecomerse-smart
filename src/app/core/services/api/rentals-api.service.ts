import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Rental } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class RentalsApiService extends BaseFirestoreService<Rental> {
  protected path = COLLECTIONS.rentals;
}
