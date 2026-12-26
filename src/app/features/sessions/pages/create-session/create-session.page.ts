import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { NavigationService } from 'src/app/core/services/navigation.service';
import { NotificationBadgeService } from 'src/app/features/matches/services/notification-badge.service';
import { TeamSummary } from 'src/app/features/teams/models/team.models';
import { TeamCreatorComponent } from 'src/app/features/teams/components/team-creator/team-creator.component';
import { buildMainBottomNav } from 'src/app/shared/navigation/main-bottom-nav';
import {
  MetallicBottomNavComponent,
  MetallicBottomNavItem,
} from 'src/app/shared/ui/metallic-bottom-nav/metallic-bottom-nav.component';
import { MetallicButtonComponent } from 'src/app/shared/ui/metallic-button/metallic-button.component';
import { MetallicCardComponent } from 'src/app/shared/ui/metallic-card/metallic-card.component';
import { PageNavComponent } from 'src/app/shared/ui/page-nav/page-nav.component';
import { AssociatedTeamRosterComponent } from '../../components/associated-team-roster/associated-team-roster.component';

type PlayMode = 'none' | 'team';

@Component({
  selector: 'app-create-session-page',
  standalone: true,
  templateUrl: './create-session.page.html',
  styleUrls: ['./create-session.page.scss'],
  imports: [
    CommonModule,
    IonicModule,
    MetallicCardComponent,
    MetallicButtonComponent,
    MetallicBottomNavComponent,
    PageNavComponent,
    TeamCreatorComponent,
    AssociatedTeamRosterComponent,
  ],
})
export class CreateSessionPage {
  private readonly navigationService = inject(NavigationService);
  private readonly notificationBadgeService = inject(NotificationBadgeService);

  private readonly route = inject(ActivatedRoute, { optional: true });
  playMode: PlayMode = this.route?.snapshot.data['createTeamDirectly'] ? 'team' : 'none';
  teamCreated = false;
  readonly iconBase = 'assets/icons/atleta-raster-v1';
  readonly sessionTitleIconAsset = `${this.iconBase}/ic_match_play_96.png`;
  readonly createTeamIconAsset = `${this.iconBase}/ic_match_teams_96.png`;

  get bottomNavItems(): ReadonlyArray<MetallicBottomNavItem> {
    return buildMainBottomNav('matches', this.notificationBadgeService.totalPending());
  }

  ionViewWillEnter(): void {
    void this.notificationBadgeService.refresh();
  }

  onStartCreateMatchFlow(): void {
    void this.navigationService.safeNavigate(['/matches/create']);
  }

  onStartCreateTeamFlow(): void {
    this.teamCreated = false;
    this.playMode = 'team';
  }

  async onTeamCreated(team?: TeamSummary): Promise<void> {
    this.teamCreated = true;
    this.playMode = 'none';
    if (team && Number.isSafeInteger(team.id) && team.id > 0) {
      await this.navigationService.safeNavigate(['/teams', String(team.id)], { replaceUrl: true });
    }
  }

  openTeam(teamId: number): void {
    void this.navigationService.safeNavigate(['/teams', String(teamId)]);
  }

  onNavItemSelected(itemId: string): void {
    void this.navigationService.goToMainBottomSection(itemId);
  }
}
