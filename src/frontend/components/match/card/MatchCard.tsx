import { usePlayers } from "frontend/context/players";
import { trpc } from "frontend/utils/trpc-client";
import Link from "next/link";
import { starcraftRuleset } from "shared/schemas/game-version";
import type { FrontendMatch } from "shared/types/component-data";
import MatchCardSetup from "./MatchCardSetup";
import MatchCardTop from "./MatchCardTop";
import MatchPlayer from "./MatchPlayer";

type Props = {
  match: FrontendMatch;
  inMatch: boolean;
};

export default function MatchCard({ match, inMatch }: Props) {
  const { currentPlayer } = usePlayers();
  const localPlayer = match.players.find((player) => player.id === currentPlayer?.id);
  const firstPlayer = localPlayer ?? match.players[0];
  const otherPlayers = match.players.filter((player) => player !== firstPlayer);
  const isStarcraft = match.ruleset === starcraftRuleset;
  const isFull = match.players.length === match.map.numberOfPlayers;
  const utils = trpc.useUtils();

  const refreshLobby = () => {
    if (localPlayer !== undefined) {
      void utils.match.getPlayerMatches.invalidate({ playerId: localPlayer.id });
      void utils.match.getAll.invalidate();
    }
  };

  trpc.action.onEvent.useSubscription(
    { matchId: match.id, playerId: localPlayer?.id ?? "" },
    {
      enabled: match.state !== "finished" && localPlayer !== undefined,
      onStarted: refreshLobby,
      onData(event) {
        if (
          match.state === "setup" ||
          event.type === "match-updated" ||
          (event.type === "starcraft-state-changed" && event.update?.status === "finished")
        ) {
          refreshLobby();
        }
      },
    },
  );

  return (
    <div className="@grid @bg-bg-primary @relative">
      <MatchCardTop
        mapName={match.map.name}
        day={match.turn}
        state={match.state}
        favorites={0}
        spectators={0}
        time={0.15}
      />
      {isStarcraft && <p className="@text-sm">StarCraft Wars</p>}
      <div className="@grid @grid-cols-2 @gap-3">
        {[firstPlayer, ...otherPlayers].map((player, index) => (
          <MatchPlayer
            key={player.id}
            name={player.name}
            co={player.coId}
            country={player.army}
            flipCO={index === 0 ? undefined : true}
            playerReady={player.ready}
            slot={player.slot}
          />
        ))}
        {otherPlayers.length === 0 && (
          <MatchPlayer
            name="Opponent"
            co={isStarcraft ? undefined : { name: "andy", version: "AW2" }}
            country="black-hole"
            flipCO
            opponent
            playerReady
          />
        )}
      </div>
      {currentPlayer !== undefined && match.state === "setup" && (inMatch || !isFull) && (
        <MatchCardSetup
          matchID={match.id}
          playerID={currentPlayer.id}
          inMatch={inMatch}
          isStarcraft={isStarcraft}
          canCancel={localPlayer?.isHost === true}
          readyStatus={localPlayer?.ready ?? false}
          occupiedColors={match.players.map((player) => player.army)}
          occupiedSlots={match.players.map((player) => player.slot)}
          maxNumberOfPlayers={match.map.numberOfPlayers}
        />
      )}
      {match.state !== "setup" && isFull && (inMatch || !isStarcraft) && (
        <Link href={`/match2/${match.id}`} className="btnMenu @inline-block">
          {match.state === "finished" ? "View Match" : "Enter Match"}
        </Link>
      )}
      {!inMatch && isFull && match.state === "setup" && <div>Match hasn’t started yet.</div>}
    </div>
  );
}
