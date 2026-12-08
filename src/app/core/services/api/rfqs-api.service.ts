import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { Rfq } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class RfqsApiService extends BaseFirestoreService<Rfq> {
  protected path = COLLECTIONS.rfqs;
}
