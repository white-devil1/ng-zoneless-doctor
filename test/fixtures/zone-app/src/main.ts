import { bootstrapApplication } from '@angular/platform-browser';
import { provideZoneChangeDetection } from '@angular/core';
import { DashboardComponent } from './app/dashboard.component';

bootstrapApplication(DashboardComponent, {
  providers: [provideZoneChangeDetection({ eventCoalescing: true })],
});
