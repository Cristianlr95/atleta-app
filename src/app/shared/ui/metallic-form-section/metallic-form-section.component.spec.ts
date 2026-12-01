import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MetallicFormSectionComponent } from './metallic-form-section.component';

describe('MetallicFormSectionComponent', () => {
  let component: MetallicFormSectionComponent;
  let fixture: ComponentFixture<MetallicFormSectionComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MetallicFormSectionComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(MetallicFormSectionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('preserves the default card and enables the opt-in plain variant', () => {
    expect(fixture.nativeElement.classList.contains('metallic-form-section--plain')).toBeFalse();
    component.variant = 'plain';
    fixture.detectChanges();
    expect(fixture.nativeElement.classList.contains('metallic-form-section--plain')).toBeTrue();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
