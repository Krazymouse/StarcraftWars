import type { Match } from "@prisma/client";

type MatchId = Match["id"];

export const createEmitter = <Event extends { matchId: MatchId }>() => {
  type Listener = (event: Event) => void;
  const listenersByMatch = new Map<MatchId, Map<string, Set<Listener>>>();

  const unsubscribe = (matchId: MatchId, playerId: string, listener: Listener) => {
    const listenersByPlayer = listenersByMatch.get(matchId);
    const listeners = listenersByPlayer?.get(playerId);

    listeners?.delete(listener);

    if (listenersByPlayer !== undefined && listeners?.size === 0) {
      listenersByPlayer.delete(playerId);
    }

    if (listenersByPlayer?.size === 0) {
      listenersByMatch.delete(matchId);
    }
  };

  return {
    subscribe(matchId: MatchId, playerId: string, listener: Listener) {
      const listenersByPlayer = listenersByMatch.get(matchId) ?? new Map<string, Set<Listener>>();
      const listeners = listenersByPlayer.get(playerId) ?? new Set<Listener>();
      listeners.add(listener);
      listenersByPlayer.set(playerId, listeners);
      listenersByMatch.set(matchId, listenersByPlayer);

      return () => unsubscribe(matchId, playerId, listener);
    },
    unsubscribe,

    emit(playerId: string, event: Event) {
      listenersByMatch
        .get(event.matchId)
        ?.get(playerId)
        ?.forEach((listener) => listener(event));
    },
  };
};
