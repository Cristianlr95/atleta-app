import { SocialRequestItem } from '../../social/models/social.models';
import { MatchResponse } from '../models/match.models';
import {
  Match,
  MatchGenderCategory,
  MatchSize,
  MatchStatus,
  MatchType,
  PlayerInvitationStatus,
} from '../models/progressive-match.models';
import { buildUnifiedMatchParticipants } from './match-participant-mapper.util';

describe('match-participant-mapper util', () => {
  it('merges api players with invites and keeps accepted api status authoritative', () => {
    const match = buildMatch({});
    const response: MatchResponse = {
      id: 10,
      modalidad: 'CINCO_VS_CINCO',
      fechaHoraProgramada: match.scheduledAt,
      estado: 'CREADO',
      players: [
        {
          id: 1,
          rol: 'JUGADOR',
          confirmado: true,
          teamSide: 'LOCAL',
          player: { atletaUuid: 'player-1', alias: 'Api Player', genero: 'MASCULINO' },
          position: { id: 1, nombre: 'Defensa' },
        },
      ],
    };
    const invites: SocialRequestItem[] = [
      buildInvite({ targetUuid: 'player-1', targetAlias: 'Invited Name', status: 'RECHAZADA' }),
      buildInvite({ targetUuid: 'player-2', targetAlias: 'Invite Only', status: 'PENDIENTE' }),
    ];

    const participants = buildUnifiedMatchParticipants(match, response, invites, { 'player-2': 'Delantero' });

    expect(participants).toEqual([
      {
        userId: 'player-1',
        name: 'Invited Name',
        status: PlayerInvitationStatus.ACCEPTED,
        gender: 'MASCULINO',
        position: 'Defensa',
        teamSide: 'HOME',
        kitColor: 'Azul',
      },
      {
        userId: 'player-2',
        name: 'Invite Only',
        status: PlayerInvitationStatus.PENDING,
        gender: undefined,
        position: 'Delantero',
        teamSide: undefined,
      },
      {
        userId: 'creator-1',
        name: 'Creador',
        status: PlayerInvitationStatus.ACCEPTED,
        gender: undefined,
        position: 'Creador',
      },
    ]);
  });

  it('keeps first valid API row, club membership and actual accepted status authoritative', () => {
    const match = buildMatch({ homePlayers: [], awayPlayers: [{ uuid: 'local', name: 'Stored', position: 'D', role: 'JUGADOR' }] });
    const response: MatchResponse = {
      id: 10, modalidad: 'CINCO_VS_CINCO', fechaHoraProgramada: match.scheduledAt, estado: 'CREADO',
      clubChallengeStatus: 'ACCEPTED',
      matchTeams: [
        { id: 1, esLocal: true, team: { id: 1, nombre: 'Local' }, goles: 0 },
        { id: 2, esLocal: false, team: { id: 2, nombre: 'Visita' }, goles: 0 },
      ],
      players: [
        { id: 1, player: { atletaUuid: '', alias: 'Ignored' } },
        { id: 2, player: { atletaUuid: 'local', alias: 'Local' }, team: { id: 1, nombre: 'Local' }, teamSide: 'VISITA', rol: 'CAPITAN' },
        { id: 3, player: { atletaUuid: 'local', alias: 'Duplicate' }, confirmado: true },
        { id: 4, player: { atletaUuid: 'away', alias: 'Visita' }, team: { id: 2, nombre: 'Visita' }, teamSide: 'LOCAL', confirmado: true },
      ],
    };
    const result = buildUnifiedMatchParticipants(match, response, [], {});
    expect(result.map(p => p.userId)).toEqual(['local', 'away', 'creator-1']);
    expect(result[0].name).toBe('Local');
    expect(result[0].status).toBe(PlayerInvitationStatus.PENDING);
    expect(result[0].teamSide).toBe('HOME');
    expect(result[0].kitColor).toBe('Azul');
    expect(result[1].status).toBe(PlayerInvitationStatus.ACCEPTED);
    expect(result[1].teamSide).toBe('AWAY');
    expect(result[1].kitColor).toBe('Rojo');

    const legacy = buildUnifiedMatchParticipants(match, { ...response, clubChallengeStatus: null }, [], {});
    expect(legacy[0].status).toBe(PlayerInvitationStatus.ACCEPTED);
  });

  it('preserves invite precedence on repeated requests and never demotes accepted API or invitation state', () => {
    const match = buildMatch({ homePlayers: [], awayPlayers: [] });
    const invites = [
      buildInvite({ targetUuid: 'wait', status: 'LISTA_ESPERA', targetAlias: 'Wait' }),
      buildInvite({ targetUuid: 'wait', status: 'PENDIENTE', targetAlias: '' }),
      buildInvite({ targetUuid: 'declined', status: 'RECHAZADA' }),
      buildInvite({ targetUuid: 'declined', status: 'CANCELADA' }),
      buildInvite({ targetUuid: 'accepted', status: 'ACEPTADA' }),
      buildInvite({ targetUuid: 'accepted', status: 'RECHAZADA' }),
      buildInvite({ targetUuid: 'override', status: 'LISTA_ESPERA' }),
      buildInvite({ targetUuid: 'override', status: 'ACEPTADA' }),
    ];
    const result = buildUnifiedMatchParticipants(match, null, invites, {});
    expect(result.map(p => p.status)).toEqual([
      PlayerInvitationStatus.WAITLIST, PlayerInvitationStatus.DECLINED,
      PlayerInvitationStatus.ACCEPTED, PlayerInvitationStatus.ACCEPTED, PlayerInvitationStatus.ACCEPTED,
    ]);
    expect(result[0].name).toBe('Wait');
  });

  it('preserves explicit empty API position, avatar-free mapping, and creator from an existing invite', () => {
    const match = buildMatch({ creatorName: '', homePlayers: [], awayPlayers: [] });
    const response: MatchResponse = {
      id: 10, modalidad: 'CINCO_VS_CINCO', fechaHoraProgramada: match.scheduledAt, estado: 'CREADO',
      players: [
        { id: 1, player: { atletaUuid: 'player-1', alias: '' }, position: { id: 2, nombre: '' }, teamSide: 'VISITA' },
        { id: 2, player: { atletaUuid: 'player-2', alias: 'B' } },
      ],
    };
    const invites = [
      buildInvite({ targetUuid: 'creator-1', targetAlias: '', status: 'PENDIENTE' }),
      buildInvite({ targetUuid: 'player-1', targetAlias: '', status: 'PENDIENTE' }),
    ];
    const result = buildUnifiedMatchParticipants(match, response, invites, { 'player-1': 'Fallback', 'player-2': 'D' });
    expect(result[0].name).toBe('Jugador');
    expect(result[0].position).toBe('');
    expect(result[0].teamSide).toBe('AWAY');
    expect(result[1].position).toBe('D');
    expect(result[2].userId).toBe('creator-1');
    expect(result[2].status).toBe(PlayerInvitationStatus.PENDING);
    expect(result.filter(p => p.userId === 'creator-1').length).toBe(1);
  });

  it('preserves safe partial API data, empty aliases, empty fallback positions and stored away side', () => {
    const match = buildMatch({
      creatorName: '', homePlayers: [],
      awayPlayers: [{ uuid: 'stored', name: 'Away', position: 'D', role: 'JUGADOR' }],
    });
    const response: MatchResponse = {
      id: 10, modalidad: 'CINCO_VS_CINCO', fechaHoraProgramada: match.scheduledAt, estado: 'CREADO',
      matchTeams: [{ id: 1, esLocal: true, goles: 0 }, { id: 2, esLocal: false, goles: 0 }],
      players: [
        { id: 1, player: { atletaUuid: 'empty', alias: '' } },
        { id: 2 }, { id: 3, player: { atletaUuid: 'stored', alias: 'Stored' } },
      ],
    };
    const result = buildUnifiedMatchParticipants(match, response, [], { empty: '', 'creator-1': '' });
    expect(result.map(p => p.userId)).toEqual(['empty', 'stored', 'creator-1']);
    expect(result[0].name).toBe('');
    expect(result[0].position).toBe('');
    expect(result[1].teamSide).toBe('AWAY');
    expect(result[1].kitColor).toBe('Rojo');
    expect(result[2].name).toBe('Creador');
    expect(result[2].position).toBe('');
  });

  it('adds creator once and applies local team kit presentation', () => {
    const match = buildMatch({
      homeKitColor: 'Negro',
      creatorUuid: 'creator-1',
      homePlayers: [
        {
          uuid: 'creator-1',
          name: 'Creador local',
          gender: 'FEMENINO',
          role: 'CAPITAN',
          position: 'Medio',
        },
      ],
    });

    const participants = buildUnifiedMatchParticipants(match, null, [], {});

    expect(participants).toEqual([
      {
        userId: 'creator-1',
        name: 'Creador',
        status: PlayerInvitationStatus.ACCEPTED,
        gender: 'FEMENINO',
        position: 'Creador',
        teamSide: 'HOME',
        kitColor: 'Negro',
      },
    ]);
  });
});

function buildInvite(overrides: Partial<SocialRequestItem>): SocialRequestItem {
  return {
    id: 1,
    type: 'MATCH_INVITE',
    status: 'PENDIENTE',
    requesterUuid: 'creator-1',
    requesterAlias: 'Creador',
    targetUuid: 'player-1',
    targetAlias: 'Jugador',
    matchId: 10,
    ...overrides,
  };
}

function buildMatch(overrides: Partial<Match>): Match {
  return {
    id: 'match-10',
    backendMatchId: 10,
    creatorUuid: 'creator-1',
    creatorName: 'Creador',
    type: MatchType.FRIENDLY,
    modality: MatchSize.FIVE_VS_FIVE,
    genderCategory: MatchGenderCategory.MIXED,
    status: MatchStatus.CREATED,
    team: { id: 1, name: 'Equipo' },
    location: 'Cancha',
    scheduledAt: '2026-06-15T20:00:00',
    invitedCount: 0,
    minRequired: 10,
    homeKitColor: 'Azul',
    awayKitColor: 'Rojo',
    homePlayers: [{ uuid: 'player-1', name: 'Home', position: 'Defensa', role: 'JUGADOR' }],
    awayPlayers: [],
    createdAt: '2026-06-15T10:00:00',
    ...overrides,
  };
}
