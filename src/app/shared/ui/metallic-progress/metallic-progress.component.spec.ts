import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular';

import { MetallicProgressComponent } from './metallic-progress.component';

describe('MetallicProgressComponent', () => {
  let component: MetallicProgressComponent;
  let fixture: ComponentFixture<MetallicProgressComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [IonicModule.forRoot(), MetallicProgressComponent]
    }).compileComponents();

    fixture = TestBed.createComponent(MetallicProgressComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('clamps the displayed fill and keeps zero or over-capacity values accurate', () => {
    component.value = 7;
    component.max = 5;
    fixture.detectChanges();
    expect(component.percentage).toBe(100);
    expect(fixture.nativeElement.textContent).toContain('7/5');
    expect(fixture.nativeElement.querySelector('.metallic-progress__fill').style.transform).toBe('scaleX(1)');
    component.value = 0;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.metallic-progress__fill').style.transform).toBe('scaleX(0)');
    component.max = 0;
    expect(component.percentage).toBe(0);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
