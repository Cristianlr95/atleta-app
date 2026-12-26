import { Component, Input, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { arrowBackOutline } from 'ionicons/icons';
import { NavigationService } from 'src/app/core/services/navigation.service';

@Component({
  selector: 'app-page-nav',
  standalone: true,
  imports: [IonicModule],
  templateUrl: './page-nav.component.html',
  styleUrls: ['./page-nav.component.scss'],
})
export class PageNavComponent {
  private readonly navigationService = inject(NavigationService);

  @Input({ required: true }) heading!: string;
  @Input() context = '';
  @Input() eyebrow = '';
  @Input() icon = '';
  @Input() back = false;
  @Input() backDisabled = false;

  readonly backIcon = arrowBackOutline;

  onBack(): void {
    void this.navigationService.goBack();
  }
}
