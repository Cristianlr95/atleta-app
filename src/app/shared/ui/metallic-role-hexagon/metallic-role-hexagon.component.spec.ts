import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MetallicRoleHexagonComponent } from './metallic-role-hexagon.component';

describe('MetallicRoleHexagonComponent', () => {
  let component: MetallicRoleHexagonComponent;
  let fixture: ComponentFixture<MetallicRoleHexagonComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MetallicRoleHexagonComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(MetallicRoleHexagonComponent);
    component = fixture.componentInstance;
    component.stats = [
      { role: 'ATAQUE', rating: 85 },
      { role: 'MEDIOCAMPO', rating: 78 },
      { role: 'CARRILERO', rating: 72 },
      { role: 'DEFENSA', rating: 65 },
      { role: 'ARQUERO', rating: 55 },
      { role: 'DT', rating: 60 },
    ];
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should compute classification from best role', () => {
    expect(component.overallClassification).toBe('Elite');
  });

  it('shows six numeric preview labels and preserves zero and absent values', () => {
    component.preview = true;
    component.stats = [{ role: 'ATAQUE', rating: 0 }];
    fixture.detectChanges();
    const values: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.metallic-role-hexagon__value'));
    expect(values.length).toBe(6);
    expect(values[0].textContent?.trim()).toBe('0');
    expect(values[1].textContent?.trim()).toBe('S/V');
    expect(fixture.nativeElement.querySelectorAll('.metallic-role-hexagon__label').length).toBe(0);
    expect(component.points.every(point => point.labelX > 0 && point.labelX < component.size && point.labelY > 0 && point.labelY < component.size)).toBeTrue();
  });

  it('labels an absent rating without confusing it with a real zero', () => {
    component.stats = [{ role: 'ATAQUE', rating: 0 }];
    fixture.detectChanges();
    const values: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.metallic-role-hexagon__value'));
    expect(values[0].textContent?.trim()).toBe('0');
    expect(values[1].textContent?.trim()).toBe('S/V');
    expect(fixture.nativeElement.textContent).toContain('Sin valoración');
  });
});
