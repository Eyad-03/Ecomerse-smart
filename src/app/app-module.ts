import { NgModule, provideBrowserGlobalErrorListeners } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { getApp, getApps, initializeApp, provideFirebaseApp } from '@angular/fire/app';
import { connectAuthEmulator, getAuth, provideAuth } from '@angular/fire/auth';
import { connectFirestoreEmulator, getFirestore, initializeFirestore, provideFirestore } from '@angular/fire/firestore';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { TranslatedPaginatorIntl } from './core/services/paginator-intl';
import { provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { provideCharts, withDefaultRegisterables } from 'ng2-charts';
import { AppRoutingModule } from './app-routing-module';
import { App, NotFoundPage } from './app';
import { SharedModule } from './shared/shared.module';
import { LayoutsModule } from './layouts/layouts.module';
import { errorInterceptor, loadingInterceptor } from './core/interceptors/interceptors';
import { environment } from '../environments/environment';

// التطبيق يُنشأ مرة واحدة هنا ليكون جاهزًا قبل أي استدعاء لـ getAuth/getFirestore
const firebaseApp = getApps().length ? getApp() : initializeApp(environment.firebase);

@NgModule({
  declarations: [App, NotFoundPage],
  imports: [BrowserModule, AppRoutingModule, SharedModule, LayoutsModule],
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([loadingInterceptor, errorInterceptor])),
    provideFirebaseApp(() => firebaseApp),
    provideAuth(() => {
      const auth = getAuth(firebaseApp);
      if (environment.useEmulators) connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
      return auth;
    }),
    // ignoreUndefinedProperties: لأن Firestore يرفض أي حقل قيمته undefined
    provideFirestore(() => {
      const fs = initializeFirestore(firebaseApp, { ignoreUndefinedProperties: true });
      if (environment.useEmulators) connectFirestoreEmulator(fs, 'localhost', 8080);
      return fs;
    }),
    provideTranslateService({
      loader: provideTranslateHttpLoader({ prefix: '/assets/i18n/', suffix: '.json' }),
      fallbackLang: 'ar', lang: 'ar'
    }),
    { provide: MatPaginatorIntl, useClass: TranslatedPaginatorIntl },
    provideCharts(withDefaultRegisterables())
  ],
  bootstrap: [App]
})
export class AppModule {}
