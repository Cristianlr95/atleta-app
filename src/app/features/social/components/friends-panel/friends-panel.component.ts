import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { MetallicInputComponent } from 'src/app/shared/ui/metallic-input/metallic-input.component';
import { SocialPlayerLookupItem, SocialRequestItem } from '../../models/social.models';

@Component({
  selector: 'app-friends-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, IonicModule, MetallicInputComponent],
  templateUrl: './friends-panel.component.html',
  styleUrls: ['./friends-panel.component.scss'],
})
export class FriendsPanelComponent {
  @Input() pendingRequests: SocialRequestItem[] = [];
  @Input() acceptedFriendships: SocialRequestItem[] = [];
  @Input() candidates: SocialPlayerLookupItem[] = [];
  @Input() loadingSearch = false;
  @Input() friendActionPending = false;
  @Input() currentPlayerUuid: string | null = null;

  @Output() searchChange = new EventEmitter<string>();
  @Output() sendRequest = new EventEmitter<string>();
  @Output() respondRequest = new EventEmitter<{ requestId: number; accept: boolean }>();
  @Output() openProfile = new EventEmitter<string>();

  query = '';

  onSearchQueryChange(value: string): void {
    this.query = value;
    this.searchChange.emit(value);
  }

  get showNoSearchResults(): boolean {
    return this.query.trim().length >= 2 && !this.loadingSearch && this.candidates.length === 0;
  }

  formatCandidate(candidate: SocialPlayerLookupItem): string {
    if (candidate.alias && candidate.athleteName) {
      return `${candidate.alias} (${candidate.athleteName})`;
    }
    return candidate.alias || candidate.athleteName || candidate.atletaUuid;
  }

  isFriend(uuid: string): boolean {
    return this.acceptedFriendships.some(item => this.getFriendProfileUuid(item) === uuid);
  }

  getFriendAlias(item: SocialRequestItem): string {
    return item.requesterUuid === this.currentPlayerUuid ? item.targetAlias : item.requesterAlias;
  }

  getFriendProfileUuid(item: SocialRequestItem): string {
    if (item.requesterUuid === this.currentPlayerUuid && item.targetUuid) {
      return item.targetUuid;
    }

    return item.requesterUuid;
  }
}
