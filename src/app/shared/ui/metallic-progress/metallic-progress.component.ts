import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { IonicModule } from '@ionic/angular';

@Component({
  selector: 'app-metallic-progress',
  standalone: true,
  templateUrl: './metallic-progress.component.html',
  styleUrls: ['./metallic-progress.component.scss'],
  imports: [CommonModule, IonicModule]
})
export class MetallicProgressComponent {
  @Input() value: number = 0;
  @Input() max: number = 100;
  @Input() label?: string;
  @Input() showValue: boolean = true;
  @Input() color: string = 'primary';
  
  get percentage(): number {
    return Math.max(0, Math.min(this.normalizedValue * 100, 100));
  }
  
  get normalizedValue(): number {
    return Number.isFinite(this.value) && Number.isFinite(this.max) && this.max > 0 ? this.value / this.max : 0;
  }
}
