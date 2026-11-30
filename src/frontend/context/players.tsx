import type { Player } from "@prisma/client";
import { trpc } from "frontend/utils/trpc-client";
import { useLocalStorage } from "frontend/utils/use-local-storage";
import { useSession } from "next-auth/react";
import type { ReactNode } from "react";
import { createContext, useContext, useEffect, useMemo } from "react";

type UserContext = {
  ownedPlayers: Player[] | undefined;
  currentPlayer: Player | undefined;
  setCurrentPlayerId: (value: string | null) => void;
};

const playersContext = createContext<UserContext | undefined>(undefined);

export const ProvidePlayers = ({ children }: { children: ReactNode }) => {
  const [storedPlayerId, setCurrentPlayerId] = useLocalStorage("currentPlayerId", null);
  const { data: session } = useSession();
  const sessionUser = session?.user;
  const sessionUserId =
    sessionUser !== undefined && "id" in sessionUser && typeof sessionUser.id === "string"
      ? sessionUser.id
      : undefined;
  const { data } = trpc.user.me.useQuery(undefined, {
    enabled: sessionUserId !== undefined,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });

  const ownedPlayers =
    sessionUserId !== undefined &&
    data?.user !== undefined &&
    "id" in data.user &&
    data.user.id === sessionUserId
      ? data.ownedPlayers
      : undefined;
  const storedPlayer = ownedPlayers?.find(({ id }) => id === storedPlayerId);
  const currentPlayer = storedPlayer ?? (ownedPlayers?.length === 1 ? ownedPlayers[0] : undefined);

  useEffect(() => {
    if (ownedPlayers !== undefined && storedPlayerId !== null && storedPlayer === undefined) {
      setCurrentPlayerId(null);
    }
  }, [ownedPlayers, setCurrentPlayerId, storedPlayer, storedPlayerId]);

  const value = useMemo(
    () => ({ ownedPlayers, currentPlayer, setCurrentPlayerId }),
    [ownedPlayers, currentPlayer, setCurrentPlayerId],
  );

  return <playersContext.Provider value={value}>{children}</playersContext.Provider>;
};

export const usePlayers = () => {
  const user = useContext(playersContext);

  return {
    ownedPlayers: user?.ownedPlayers,
    currentPlayer: user?.currentPlayer,
    setCurrentPlayer: (player: Player) => user?.setCurrentPlayerId(player.id),
    clearLSCurrentPlayer: () => user?.setCurrentPlayerId(null),
  };
};
