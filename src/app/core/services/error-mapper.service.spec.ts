import { ErrorMapperService } from './error-mapper.service';

describe('ErrorMapperService', () => {
  it('explains why an invitation without a team cannot be accepted', () => {
    const service = new ErrorMapperService();
    expect(service.toUserMessage({ status: 409, code: 'MATCH_TEAM_REQUIRED', message: 'Conflict' }, 'social'))
      .toBe('El partido no tiene equipo asociado. Pide al organizador que lo configure.');
  });

  it('explains social conflicts and invalid requests without server-error language', () => {
    const service = new ErrorMapperService();
    expect(service.toUserMessage({ status: 409, code: 'SOCIAL_CONFLICT', message: 'Conflict' }, 'social'))
      .toContain('otra sesión');
    expect(service.toUserMessage({ status: 400, code: 'SOCIAL_REQUEST_INVALID', message: 'Invalid' }, 'social'))
      .toContain('estado actualizado');
  });

  it('keeps the actionable reason returned by atomic match creation', () => {
    const service = new ErrorMapperService();

    expect(service.toUserMessage({
      status: 400,
      code: 'MATCH_CREATION_FAILED',
      message: 'Uno o mas jugadores invitados no existen',
    }, 'matches')).toBe('Uno o mas jugadores invitados no existen');
  });
});

describe('ErrorMapperService dispatch precedence', () => {
  const mapper = new ErrorMapperService();
  type Context = import('./error-mapper.service').ErrorContext;
  const cases: Array<[unknown, Context, string]> = [
    [{status: 503, code: 'MATCH_TEAM_REQUIRED', message: 'timeout'}, 'matches', 'El partido no tiene equipo asociado. Pide al organizador que lo configure.'],
    [{status: 401, code: 'CAPTAIN_TRANSFER_REQUIRED', message: 'timeout'}, 'default', 'Transfiere la capitanía desde Plantel en tus equipos con otros integrantes antes de eliminar tu cuenta.'],
    [{status: 403, code: 'SOCIAL_CONFLICT', message: 'balanceado por genero'}, 'matches', 'La solicitud cambió en otra sesión. Revisa el estado actualizado antes de volver a responder.'],
    [{status: 500, code: 'SOCIAL_REQUEST_INVALID', message: 'timeout'}, 'invitations', 'La solicitud ya no está disponible o los datos no son válidos. Revisa el estado actualizado.'],
    [{status: 401, code: 'MATCH_CREATION_FAILED', message: '  Error Exacto  '}, 'matches', '  Error Exacto  '],
    [{status: 404, code: 'MATCH_CREATION_FAILED', message: '   '}, 'matches', 'No encontramos este partido.'],
    [{status: 400, code: 'MATCH_CREATION_FAILED', message: 'error exacto'}, 'social', 'No se pudo completar la accion social. Intenta nuevamente.'],
    [{status: 401, message: 'BALANCEADO POR GENERO y timeout'}, 'matches', 'En partidos mixtos, selecciona titulares con una diferencia máxima de uno entre hombres y mujeres.'],
    [{status: 403, message: 'convocatoria solo mujeres'}, 'matches', 'La selección no coincide con la categoría de género del partido.'],
    [{status: 500, message: 'convocatoria solo hombres'}, 'matches', 'La selección no coincide con la categoría de género del partido.'],
    [{status: 500, message: 'integrantes activos del club'}, 'matches', 'Algunos titulares ya no son integrantes activos de tu club. Actualiza la alineación.'],
    [{status: 500, message: 'sin genero definido'}, 'matches', 'Hay jugadores sin genero definido. Completa su perfil antes de armar equipos.'],
    [{status: 500, message: 'solo mujeres'}, 'matches', 'Convocatoria solo mujeres: no puedes asignar hombres.'],
    [{status: 500, message: 'solo hombres'}, 'matches', 'Convocatoria solo hombres: no puedes asignar mujeres.'],
    ...['balance por genero', 'diferencia maxima de 1', 'convocatoria mixta'].map((message): [unknown, Context, string] => [
      {status: 500, message}, 'matches', 'En mixto, cada equipo debe quedar equilibrado por genero (misma cantidad o diferencia maxima de 1).',
    ]),
    [null, 'default', 'No se pudo conectar al servidor. Intenta nuevamente.'],
    [{status: 403, message: 'timeout'}, 'default', 'No se pudo conectar al servidor. Intenta nuevamente.'],
    [new Error('Failed to FETCH'), 'social', 'No se pudo conectar al servidor. Intenta nuevamente.'],
    [{status: 401, message: 'ventana de 3 horas'}, 'matches', 'Tu sesion expiro. Vuelve a iniciar sesion.'],
    [{status: 403, message: 'solo el creador o capitanes'}, 'matches', 'No tienes permisos para esta accion del partido.'],
    [{status: 403}, 'social', 'No tienes permisos para esta accion.'],
    [{status: 404, message: 'partido iniciado'}, 'matches', 'No encontramos este partido.'],
    [{status: 404}, 'default', 'No se encontro la informacion solicitada.'],
    ...['ventana de 3 horas', 'se supero la ventana'].map((message): [unknown, Context, string] => [
      {status: 500, message}, 'matches', 'Ya pasaron mas de 3 horas desde el inicio. No se pueden cargar o cerrar eventos.',
    ]),
    [{status: 500, message: 'solo el creador o capitanes'}, 'matches', 'Solo el creador o capitanes pueden realizar esta accion.'],
    [{status: 500, message: 'eventos pendientes de confirmacion'}, 'matches', 'Aun hay eventos por confirmar antes de finalizar el partido.'],
    [{status: 500, message: 'partido iniciado'}, 'matches', 'El partido debe estar iniciado para registrar o confirmar eventos.'],
    [{status: 500, message: 'ventana de 3 horas'}, 'social', 'Tuvimos un problema en el servidor. Reintenta en unos segundos.'],
    [{status: 400}, 'invitations', 'No se pudo procesar la invitacion. Intenta nuevamente.'],
    [{status: 400}, 'social', 'No se pudo completar la accion social. Intenta nuevamente.'],
    [{status: 400}, 'matches', 'No se pudo completar la accion del partido. Intenta nuevamente.'],
    [{status: 400}, 'default', 'No se pudo completar la accion. Intenta nuevamente.'],
    ['timeout', 'default', 'No se pudo conectar al servidor. Intenta nuevamente.'],
  ];
  cases.forEach(([error, context, expected], index) => {
    it(`retains the exact message for dispatch case ${index + 1}`, () => {
      expect(mapper.toUserMessage(error, context)).toBe(expected);
    });
  });
  it('uses default context when omitted', () => {
    expect(mapper.toUserMessage({status: 400})).toBe('No se pudo completar la accion. Intenta nuevamente.');
  });
  it('does not treat a malformed status or code as recognized', () => {
    expect(mapper.toUserMessage({status: '403', code: ['MATCH_TEAM_REQUIRED'], message: 'unknown'}))
      .toBe('No se pudo completar la accion. Intenta nuevamente.');
  });
});
