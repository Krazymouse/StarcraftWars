import type { MatchWrapper } from "shared/wrappers/match";

const pending = new WeakMap<MatchWrapper, Promise<unknown>>();

export function serializeMatchMutation<T>(
  match: MatchWrapper,
  mutate: () => Promise<T>,
): Promise<T> {
  const result = (pending.get(match) ?? Promise.resolve()).catch(() => undefined).then(mutate);
  pending.set(match, result);

  return result.finally(() => {
    if (pending.get(match) === result) {
      pending.delete(match);
    }
  });
}
