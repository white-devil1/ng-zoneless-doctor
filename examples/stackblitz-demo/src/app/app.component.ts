import { Component } from '@angular/core';
import { OrdersComponent } from './orders.component';
import { OrdersFixedComponent } from './orders-fixed.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [OrdersComponent, OrdersFixedComponent],
  template: `<app-orders /><app-orders-fixed />`,
})
export class AppComponent {}
