import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { BidiModule } from '@angular/cdk/bidi';
import { TranslateDirective, TranslatePipe } from '@ngx-translate/core';
import { BaseChartDirective } from 'ng2-charts';
import { FullCalendarModule } from '@fullcalendar/angular';
import { MaterialModule } from './material.module';
import { CountdownPipe, CategoryNamePipe, LocalDatePipe, MoneyPipe, StatusLabelPipe, TimeAgoPipe } from './pipes/pipes';
import { HasRoleDirective, ImageFallbackDirective, StatusColorDirective } from './directives/directives';
import {
  BudgetBarComponent, CostBreakdownComponent, CurrencySwitcherComponent, EmptyStateComponent, LanguageSwitcherComponent,
  PageHeaderComponent, PaginatorComponent, PaymentCountdownComponent, RatingStarsComponent, SkeletonComponent,
  StatCardComponent, StatusBadgeComponent, StatusTimelineComponent, ThemeToggleComponent
} from './components/ui.components';
import { BusinessCardComponent, PackageCardComponent, ProductCardComponent, ServiceCardComponent } from './components/cards.components';
import { ApproveDialogComponent, ConfirmDialogComponent, EarlyReturnDialogComponent } from './components/dialogs.components';
import { CameraCaptureComponent, ImageGalleryComponent, ImageUploaderComponent } from './components/media.components';
import { FilterPanelComponent, RentalPickerComponent, TimeSlotPickerComponent } from './components/pickers.components';
import { ConditionCheckComponent, ContractComponent } from './components/rental.components';
import { CommentThreadComponent, ReviewFormComponent, ReviewListComponent } from './components/social.components';
import { CalendarViewComponent, ChartCardComponent, DataTableComponent, ReportViewComponent } from './components/data.components';
import {
  AiAssistantWidgetComponent, FooterComponent, NavbarComponent, NotificationBellComponent, SidebarComponent
} from './components/shell.components';

const PIPES = [MoneyPipe, StatusLabelPipe, TimeAgoPipe, CountdownPipe, CategoryNamePipe, LocalDatePipe];
const DIRECTIVES = [HasRoleDirective, ImageFallbackDirective, StatusColorDirective];
const COMPONENTS = [
  StatusBadgeComponent, StatusTimelineComponent, EmptyStateComponent, SkeletonComponent, PageHeaderComponent, StatCardComponent,
  BudgetBarComponent, RatingStarsComponent, CostBreakdownComponent, PaymentCountdownComponent, PaginatorComponent,
  ThemeToggleComponent, LanguageSwitcherComponent, CurrencySwitcherComponent,
  ProductCardComponent, ServiceCardComponent, BusinessCardComponent, PackageCardComponent,
  ConfirmDialogComponent, ApproveDialogComponent, EarlyReturnDialogComponent,
  ImageGalleryComponent, ImageUploaderComponent, CameraCaptureComponent,
  RentalPickerComponent, TimeSlotPickerComponent, FilterPanelComponent,
  ContractComponent, ConditionCheckComponent, ReviewListComponent, ReviewFormComponent, CommentThreadComponent,
  ChartCardComponent, DataTableComponent, ReportViewComponent, CalendarViewComponent,
  NotificationBellComponent, NavbarComponent, FooterComponent, SidebarComponent, AiAssistantWidgetComponent
];
const IMPORTS = [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, BidiModule, MaterialModule, TranslatePipe, TranslateDirective, BaseChartDirective, FullCalendarModule];

@NgModule({
  declarations: [...PIPES, ...DIRECTIVES, ...COMPONENTS],
  imports: IMPORTS,
  exports: [...IMPORTS, ...PIPES, ...DIRECTIVES, ...COMPONENTS]
})
export class SharedModule {}
