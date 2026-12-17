const messages = {
  rooms: 'No se pudieron revisar los ambientes. Revisá la conexión de la casa.',
  browse: 'No se pudieron cargar los favoritos ni las listas. Probá de nuevo en un rato.',
  queue: 'No se pudo ver lo que sigue. Revisá la conexión de la casa.',
  search: 'La búsqueda en Spotify no terminó. Probá de nuevo en un rato.',
  collection: 'No se pudieron cargar las canciones. Probá de nuevo en un rato.',
  command: 'El parlante no terminó de hacer eso. Revisá los ambientes antes de probar de nuevo.',
  heart: 'No se pudo guardar tu favorito. Probá de nuevo en un rato.',
  target: 'No se pudo elegir ese ambiente. Revisá la conexión de la casa.',
  keeper: 'No se pudieron cargar o guardar los parlantes de casa. Probá de nuevo en un rato.',
};
/** Only the Music API boundary constructs these after applying its response policy. */
export class MusicRequestError extends Error {}
export function musicFailure(context: keyof typeof messages, error?: unknown) {
  return error instanceof MusicRequestError ? error.message : messages[context];
}
