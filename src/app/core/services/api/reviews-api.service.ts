import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Review } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class ReviewsApiService extends BaseFirestoreService<Review> {
  protected path = COLLECTIONS.reviews;
}
