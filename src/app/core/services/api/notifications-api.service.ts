import { Injectable } from '@angular/core';
import { COLLECTIONS } from '../../firebase/collections';
import { AppNotification } from '../../models/models';
import { BaseFirestoreService } from './base-firestore.service';

@Injectable({ providedIn: 'root' })
export class NotificationsApiService extends BaseFirestoreService<AppNotification> {
  protected path = COLLECTIONS.notifications;
}
