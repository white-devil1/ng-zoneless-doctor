import { TestBed, fakeAsync, tick, waitForAsync } from '@angular/core/testing';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent', () => {
  beforeEach(waitForAsync(() => TestBed.configureTestingModule({ imports: [DashboardComponent] })));
  it('loads', fakeAsync(() => {
    const f = TestBed.createComponent(DashboardComponent);
    tick(500);
    tick();
    expect(f.componentInstance.loading).toBe(false);
  }));
});
