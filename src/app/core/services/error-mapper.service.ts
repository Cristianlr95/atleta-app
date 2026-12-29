import { Injectable } from '@angular/core';
import { ApiError } from '../models/api-error.model';

export type ErrorContext = 'default' | 'social' | 'matches' | 'invitations';

type MessageRule = readonly [needles: readonly string[], message: string];

const MATCH_CREATION_RULES: readonly MessageRule[] = [
  [['balanceado por genero'], 'En partidos mixtos, selecciona titulares con una diferencia máxima de uno entre hombres y mujeres.'],
  [['convocatoria solo mujeres', 'convocatoria solo hombres'], 'La selección no coincide con la categoría de género del partido.'],
  [['integrantes activos del club'], 'Algunos titulares ya no son integrantes activos de tu club. Actualiza la alineación.'],
  [['sin genero definido'], 'Hay jugadores sin genero definido. Completa su perfil antes de armar equipos.'],
  [['solo mujeres'], 'Convocatoria solo mujeres: no puedes asignar hombres.'],
  [['solo hombres'], 'Convocatoria solo hombres: no puedes asignar mujeres.'],
  [['balance por genero', 'diferencia maxima de 1', 'convocatoria mixta'],
    'En mixto, cada equipo debe quedar equilibrado por genero (misma cantidad o diferencia maxima de 1).'],
];

const MATCH_LIFECYCLE_RULES: readonly MessageRule[] = [
  [['ventana de 3 horas', 'se supero la ventana'],
    'Ya pasaron mas de 3 horas desde el inicio. No se pueden cargar o cerrar eventos.'],
  [['solo el creador o capitanes'], 'Solo el creador o capitanes pueden realizar esta accion.'],
  [['eventos pendientes de confirmacion'], 'Aun hay eventos por confirmar antes de finalizar el partido.'],
  [['partido iniciado'], 'El partido debe estar iniciado para registrar o confirmar eventos.'],
];

@Injectable({ providedIn: 'root' })
export class ErrorMapperService {
  toUserMessage(error: unknown, context: ErrorContext = 'default'): string {
    const apiError = this.asApiError(error);
    const status = apiError?.status ?? 0;
    const raw = this.extractRawMessage(error, apiError).toLowerCase();

    // Keep the precedence: domain code, creation errors, connection/status,
    // match lifecycle errors, server failure, then the context fallback.
    return this.primaryMessage(context, apiError, status, raw)
      ?? this.fallbackMessage(context, status, raw);
  }

  private primaryMessage(context: ErrorContext, apiError: ApiError | null, status: number, raw: string): string | undefined {
    return this.knownCodeMessage(apiError?.code)
      ?? this.matchCreationMessage(context, apiError, raw)
      ?? this.connectionMessage(status, raw)
      ?? this.httpStatusMessage(status, context);
  }

  private fallbackMessage(context: ErrorContext, status: number, raw: string): string {
    return this.matchLifecycleMessage(context, raw)
      ?? this.serverErrorMessage(status)
      ?? this.contextFallback(context);
  }

  private knownCodeMessage(code: string | undefined): string | undefined {
    switch (code) {
      case 'MATCH_TEAM_REQUIRED':
        return 'El partido no tiene equipo asociado. Pide al organizador que lo configure.';
      case 'SOCIAL_CONFLICT':
        return 'La solicitud cambió en otra sesión. Revisa el estado actualizado antes de volver a responder.';
      case 'SOCIAL_REQUEST_INVALID':
        return 'La solicitud ya no está disponible o los datos no son válidos. Revisa el estado actualizado.';
      case 'CAPTAIN_TRANSFER_REQUIRED':
        return 'Transfiere la capitanía desde Plantel en tus equipos con otros integrantes antes de eliminar tu cuenta.';
      default:
        return undefined;
    }
  }

  private matchCreationMessage(context: ErrorContext, apiError: ApiError | null, raw: string): string | undefined {
    if (context !== 'matches') return undefined;
    if (apiError?.code === 'MATCH_CREATION_FAILED' && apiError.message.trim()) return apiError.message;
    return this.firstMatchingMessage(raw, MATCH_CREATION_RULES);
  }

  private firstMatchingMessage(raw: string, rules: readonly MessageRule[]): string | undefined {
    return rules.find(([needles]) => needles.some(needle => raw.includes(needle)))?.[1];
  }

  private connectionMessage(status: number, raw: string): string | undefined {
    if ((status === 0 && !raw) || raw.includes('timeout') || raw.includes('failed to fetch')) {
      return 'No se pudo conectar al servidor. Intenta nuevamente.';
    }
    return undefined;
  }

  private httpStatusMessage(status: number, context: ErrorContext): string | undefined {
    switch (status) {
      case 401:
        return 'Tu sesion expiro. Vuelve a iniciar sesion.';
      case 403:
        return context === 'matches'
          ? 'No tienes permisos para esta accion del partido.'
          : 'No tienes permisos para esta accion.';
      case 404:
        return context === 'matches'
          ? 'No encontramos este partido.'
          : 'No se encontro la informacion solicitada.';
      default:
        return undefined;
    }
  }

  private matchLifecycleMessage(context: ErrorContext, raw: string): string | undefined {
    return context === 'matches' ? this.firstMatchingMessage(raw, MATCH_LIFECYCLE_RULES) : undefined;
  }

  private serverErrorMessage(status: number): string | undefined {
    return status >= 500 ? 'Tuvimos un problema en el servidor. Reintenta en unos segundos.' : undefined;
  }

  private contextFallback(context: ErrorContext): string {
    switch (context) {
      case 'invitations':
        return 'No se pudo procesar la invitacion. Intenta nuevamente.';
      case 'social':
        return 'No se pudo completar la accion social. Intenta nuevamente.';
      case 'matches':
        return 'No se pudo completar la accion del partido. Intenta nuevamente.';
      default:
        return 'No se pudo completar la accion. Intenta nuevamente.';
    }
  }

  private asApiError(error: unknown): ApiError | null {
    if (!error || typeof error !== 'object') {
      return null;
    }

    const candidate = error as Partial<ApiError>;
    if (typeof candidate.status === 'number' || typeof candidate.message === 'string') {
      return {
        status: typeof candidate.status === 'number' ? candidate.status : 0,
        message: typeof candidate.message === 'string' ? candidate.message : '',
        details: candidate.details,
        code: candidate.code,
      };
    }

    return null;
  }

  private extractRawMessage(error: unknown, apiError: ApiError | null): string {
    if (apiError?.message) {
      return apiError.message;
    }

    if (error instanceof Error && typeof error.message === 'string') {
      return error.message;
    }

    if (error && typeof error === 'object') {
      const candidate = error as Record<string, unknown>;
      const message = candidate['message'];
      if (typeof message === 'string') {
        return message;
      }
    }

    return '';
  }
}
