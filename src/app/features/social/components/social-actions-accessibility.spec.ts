import { TestBed } from '@angular/core/testing';
import { ActivityCardComponent } from '../activity/components/activity-card/activity-card.component';
import { ActivityType } from '../activity/models/activity.models';
import { FriendsPanelComponent } from './friends-panel/friends-panel.component';
import { MatchInvitationsPanelComponent } from './match-invitations-panel/match-invitations-panel.component';
import { TeamsPanelComponent } from './teams-panel/teams-panel.component';

describe('Social action names', () => {
  const request = { id: 1, type: 'FRIENDSHIP' as const, status: 'PENDIENTE' as const,
    requesterUuid: 'a', requesterAlias: 'Ana', targetUuid: 'b', targetAlias: 'Beto', teamId: 7, teamName: 'Azules', matchId: 42 };

  it('identifies whose friendship request is being answered', () => {
    const fixture = TestBed.createComponent(FriendsPanelComponent);
    fixture.componentInstance.pendingRequests = [request];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button').getAttribute('aria-label')).toBe('Aceptar solicitud de Ana');
  });

  it('disables friendship writes but preserves profile access during a pending action', () => {
    const fixture = TestBed.createComponent(FriendsPanelComponent);
    fixture.componentInstance.pendingRequests = [request];
    fixture.componentInstance.candidates = [{ atletaUuid: 'c', alias: 'Cata' }];
    fixture.componentInstance.friendActionPending = true;
    fixture.detectChanges();
    for (const name of ['Aceptar solicitud de Ana', 'Rechazar solicitud de Ana', 'Enviar solicitud a Cata']) {
      expect(fixture.nativeElement.querySelector(`[aria-label="${name}"]`).disabled).toBeTrue();
    }
    expect(fixture.nativeElement.querySelector('[aria-label="Ver perfil de Cata"]').disabled).toBeFalse();
    fixture.componentInstance.friendActionPending = false;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[aria-label="Aceptar solicitud de Ana"]').disabled).toBeFalse();
  });

  it('blocks friendship decisions from the activity feed without blocking other actions', () => {
    const fixture = TestBed.createComponent(ActivityCardComponent);
    const card = fixture.componentInstance;
    card.item = { id: 'friend-1', type: ActivityType.FRIEND_REQUEST_RECEIVED,
      createdAt: new Date().toISOString(), isRead: false, priority: 'HIGH', actor: { name: 'Ana' },
      target: { requestId: 1 }, payload: null, title: 'Solicitud', subtitle: '',
      actions: [{ type: 'ACCEPT', label: 'Aceptar' }, { type: 'REJECT', label: 'Rechazar' }, { type: 'MARK_READ', label: 'Leer' }] };
    card.friendActionPending = true;
    const emitted = spyOn(card.actionSelected, 'emit');
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('.activity-card__actions button');
    expect(buttons[0].disabled).toBeTrue();
    expect(buttons[1].disabled).toBeTrue();
    expect(buttons[2].disabled).toBeFalse();
    const open = spyOn(card.openContext, 'emit');
    const title: HTMLButtonElement = fixture.nativeElement.querySelector('.activity-card__title');
    expect(title.disabled).toBeFalse();
    title.click();
    expect(open).toHaveBeenCalledOnceWith(card.item);
    card.onAction('ACCEPT');
    expect(emitted).not.toHaveBeenCalled();
    card.onAction('MARK_READ');
    expect(emitted).toHaveBeenCalledTimes(1);
    card.writesDisabled = true;
    fixture.detectChanges();
    expect(buttons[2].disabled).toBeTrue();
    card.onAction('MARK_READ');
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(title.disabled).toBeFalse();

  });

  it('disables team and match decision controls while a request is processing but keeps navigation available', () => {
    const teamFixture = TestBed.createComponent(TeamsPanelComponent);
    teamFixture.componentInstance.pendingInvites = [request];
    teamFixture.componentInstance.principalTeam = { id: 7, nombre: 'Azules' };
    teamFixture.componentInstance.inviteTeams = [{ id: 7, nombre: 'Azules' }];
    teamFixture.componentInstance.inviteTeamId = '7';
    teamFixture.componentInstance.inviteCandidates = [{ atletaUuid: 'c', alias: 'Cata' }];
    teamFixture.componentInstance.actionPending = true;
    teamFixture.detectChanges();
    for (const name of ['Aceptar invitación a Azules', 'Rechazar invitación a Azules', 'Invitar a Cata']) {
      expect(teamFixture.nativeElement.querySelector('[aria-label="' + name + '"]').disabled).toBeTrue();
    }
    expect(teamFixture.nativeElement.querySelector('[aria-label="Abrir equipo Azules"]').disabled).toBeFalse();
    const matchFixture = TestBed.createComponent(MatchInvitationsPanelComponent);
    matchFixture.componentInstance.pendingInvites = [request];
    matchFixture.componentInstance.confirmedMatches = [{ id: 17, title: 'Confirmado' }];
    matchFixture.componentInstance.actionPending = true;
    matchFixture.detectChanges();
    expect(matchFixture.nativeElement.querySelector('[aria-label="Aceptar invitación al partido 42 de Ana"]').disabled).toBeTrue();
    expect(matchFixture.nativeElement.querySelector('[aria-label="No puedo asistir al partido 42 de Ana"]').disabled).toBeTrue();
    expect(matchFixture.nativeElement.querySelector('[aria-label="Abrir detalle de Confirmado"]').disabled).toBeFalse();
  });

  it('identifies the match and inviter when answering', () => {
    const fixture = TestBed.createComponent(MatchInvitationsPanelComponent);
    fixture.componentInstance.pendingInvites = [request];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button').getAttribute('aria-label')).toBe('Aceptar invitación al partido 42 de Ana');
  });

  it('identifies the team when opening the roster or answering invitations', () => {
    const fixture = TestBed.createComponent(TeamsPanelComponent);
    fixture.componentInstance.otherTeams = [{ id: 7, nombre: 'Azules' }];
    fixture.componentInstance.pendingInvites = [request];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[aria-label="Ver plantel de Azules"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[aria-label="Aceptar invitación a Azules"]')).not.toBeNull();
  });
});
