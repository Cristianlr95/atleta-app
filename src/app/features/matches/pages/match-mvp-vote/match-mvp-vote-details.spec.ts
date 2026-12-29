import { signal } from '@angular/core';
import { Observable, of, Subject, throwError } from 'rxjs';
import { MatchMvpVotePage } from './match-mvp-vote.page';
import { MatchPlayerSummary, MatchResponse } from '../../models/match.models';

describe('MatchMvpVotePage candidate detail hydration', () => {
  function fixture(players?: MatchPlayerSummary[], fields: Partial<MatchResponse> = {}): MatchResponse {
    return { id: 42, players, ...fields } as MatchResponse;
  }
  function player(uuid: string, fields: Partial<MatchPlayerSummary> = {}): MatchPlayerSummary {
    return { id: 1, player: {atletaUuid: uuid, alias: uuid}, confirmado: true, ...fields };
  }
  function setup(result: Observable<MatchResponse>) {
    const page = Object.create(MatchMvpVotePage.prototype) as MatchMvpVotePage;
    const getById = jasmine.createSpy('getById').and.returnValue(result);
    Object.assign(page, {
      viewVersion: 7, candidateDetails: signal<Record<string, string>>({ prior: 'existing' }),
      matchesApi: { getById },
    });
    return {page, getById};
  }
  it('preserves legacy confirmed players, explicit sides, team fallback, position and order', async () => {
    const {page, getById} = setup(of(fixture([
      player('a', {team: {id: 1, nombre: 'Nombre jugador'}, teamSide: 'VISITA', position: {id: 3, nombre: 'Punta'}}),
      player('b', {team: {id: 2, nombre: ''}}),
      player('c', {position: {id: 1, nombre: 'Arquero'}}),
      player('ignored', {confirmado: false, position: {id: 1, nombre: 'Defensa'}}),
      player('', {position: {id: 1, nombre: 'Sin uuid'}}), player('unlabelled'),
    ], { matchTeams: [
      {id: 1, esLocal: true, goles: null, team: {id: 1, nombre: 'Local roster'}},
      {id: 2, esLocal: false, goles: null, team: {id: 2, nombre: 'Fallback only if nullish'}},
    ]})));
    await page['loadCandidateDetails'](42, 7);
    expect(getById).toHaveBeenCalledOnceWith(42);
    expect(page.candidateDetails()).toEqual({a: 'Nombre jugador · Visita · Punta', b: 'Visita', c: 'Arquero'});
  });
  it('only displays confirmed and explicitly played club players', async () => {
    const {page} = setup(of(fixture([
      player('played', {played: true, teamSide: 'LOCAL'}),
      player('bench', {played: false, teamSide: 'VISITA'}),
      player('legacy-null', {played: null, teamSide: 'VISITA'}),
      player('missing-played', {teamSide: 'VISITA'}),
      player('not-confirmed', {played: true, confirmado: false, teamSide: 'LOCAL'}),
    ], {clubChallengeStatus: 'ACCEPTED'})));
    await page['loadCandidateDetails'](42, 7);
    expect(page.candidateDetails()).toEqual({played: 'Local'});
  });
  it('uses first matching team and last nonempty detail for duplicate players', async () => {
    const {page} = setup(of(fixture([
      player('a', {team: {id: 3, nombre: 'Primero'}}),
      player('a', {team: {id: 3, nombre: 'Último'}}), player('a'), player('b', {teamSide: 'LOCAL'}),
    ], {matchTeams: [
      {id: 1, esLocal: false, goles: null, team: {id: 3, nombre: 'A'}},
      {id: 2, esLocal: true, goles: null, team: {id: 3, nombre: 'B'}},
    ]})));
    await page['loadCandidateDetails'](42, 7);
    expect(page.candidateDetails()).toEqual({a: 'Último · Visita', b: 'Local'});
  });
  it('uses the local side from the matching team when no explicit side is present', async () => {
    const {page} = setup(of(fixture([
      player('local', {team: {id: 9, nombre: 'Casa'}, position: {id: 2, nombre: 'Defensa'}}),
    ], {matchTeams: [{id: 2, esLocal: true, goles: null, team: {id: 9, nombre: 'Casa'}}]})));
    await page['loadCandidateDetails'](42, 7);
    expect(page.candidateDetails()).toEqual({local: 'Casa · Local · Defensa'});
  });
  it('clears details when the valid match has no players', async () => {
    const {page} = setup(of(fixture()));
    await page['loadCandidateDetails'](42, 7);
    expect(page.candidateDetails()).toEqual({});
  });
  it('retains prior details for a different match', async () => {
    const {page} = setup(of(fixture([player('b', {teamSide: 'VISITA'})], {id: 43})));
    await page['loadCandidateDetails'](42, 7);
    expect(page.candidateDetails()).toEqual({prior: 'existing'});
  });
  it('ignores a response after the view changes', async () => {
    const response = new Subject<MatchResponse>();
    const {page} = setup(response);
    const pending = page['loadCandidateDetails'](42, 7);
    Object.assign(page, {viewVersion: 8});
    response.next(fixture([player('b', {teamSide: 'VISITA'})]));
    await pending;
    expect(page.candidateDetails()).toEqual({prior: 'existing'});
  });
  it('retains existing details when optional detail hydration fails', async () => {
    const {page} = setup(throwError(() => new Error('network')));
    await page['loadCandidateDetails'](42, 7);
    expect(page.candidateDetails()).toEqual({prior: 'existing'});
  });
});
