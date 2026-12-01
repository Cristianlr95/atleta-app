import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-metallic-form-section',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './metallic-form-section.component.html',
  styleUrls: ['./metallic-form-section.component.scss'],
  host: { '[class.metallic-form-section--plain]': "variant === 'plain'" },
})
export class MetallicFormSectionComponent {
  @Input() variant: 'card' | 'plain' = 'card';
  @Input() title = '';
  @Input() titleIconAsset?: string;
  @Input() description?: string;
  @Input() descriptionSize: 'default' | 'small' = 'default';
}
