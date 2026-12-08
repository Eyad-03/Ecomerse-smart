import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { EventPlan } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class EventsApiService extends BaseFirestoreService<EventPlan> {
  protected path = COLLECTIONS.events;
}
