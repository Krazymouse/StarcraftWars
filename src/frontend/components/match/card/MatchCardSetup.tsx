import type { Match, Player } from "@prisma/client";
import { trpc } from "frontend/utils/trpc-client";
import { useState } from "react";
import { armySchema, type Army } from "shared/schemas/army";
import { coSchema, type MatchCommander } from "shared/schemas/co";
import { starcraftRuleset } from "shared/schemas/game-version";
import { commanders } from "shared/starcraft/commanders";
import { commanderIds } from "shared/starcraft/unit-registry";

type Props = {
  playerID: Player["id"];
  matchID: Match["id"];
  inMatch: boolean;
  isStarcraft: boolean;
  readyStatus: boolean;
  canCancel: boolean;
  occupiedColors: Army[];
  occupiedSlots: number[];
  maxNumberOfPlayers: number;
};

export default function MatchCardSetup({
  playerID,
  matchID,
  inMatch,
  isStarcraft,
  readyStatus,
  canCancel,
  occupiedColors,
  occupiedSlots,
  maxNumberOfPlayers,
}: Props) {
  const utils = trpc.useUtils();
  const [menu, setMenu] = useState<"commander" | "color" | "slot">();
  const input = { matchId: matchID, playerId: playerID };

  const switchOptions = trpc.match.switchOptions.useMutation({
    onSuccess() {
      setMenu(undefined);
      void utils.match.invalidate();
    },
  });
  const refreshMatches = { onSuccess: () => void utils.match.invalidate() };
  const joinMatch = trpc.match.join.useMutation(refreshMatches);
  const readyMatch = trpc.match.setReady.useMutation(refreshMatches);
  const cancelMatch = trpc.match.cancel.useMutation(refreshMatches);
  const leaveMatch = trpc.match.leave.useMutation(refreshMatches);

  if (!inMatch) {
    return (
      <div className="@flex @items-center @gap-2">
        <button
          className="btnMenu"
          disabled={joinMatch.isLoading}
          onClick={() =>
            joinMatch.mutate({
              ...input,
              playerSlot: null,
              selectedCO: isStarcraft
                ? { name: "artanis", version: starcraftRuleset }
                : { name: "sami", version: "AW2" },
            })
          }
        >
          Join Game
        </button>
        {joinMatch.error && <p role="alert">{joinMatch.error.message}</p>}
      </div>
    );
  }

  const commanderChoices: MatchCommander[] = isStarcraft
    ? commanderIds.map((name) => ({ name, version: starcraftRuleset }))
    : coSchema.options.map((name) => ({ name, version: "AW2" }));
  const menuClass = "@absolute @z-10 @grid @gap-1 @rounded @bg-bg-tertiary @p-2";
  const choiceClass =
    "@flex @items-center @gap-1 @p-1 @capitalize hover:@bg-primary disabled:@opacity-50";
  const error = switchOptions.error ?? readyMatch.error ?? leaveMatch.error ?? cancelMatch.error;

  return (
    <div className="@flex @flex-wrap @gap-1">
      <div>
        <button
          className="btnMenu"
          aria-expanded={menu === "commander"}
          onClick={() => setMenu(menu === "commander" ? undefined : "commander")}
        >
          {isStarcraft ? "Switch commander" : "Switch CO"}
        </button>
        {menu === "commander" && (
          <div className={`${menuClass} ${isStarcraft ? "@grid-cols-2" : "@grid-cols-4"}`}>
            {commanderChoices.map((selectedCO) => (
              <button
                className={choiceClass}
                key={selectedCO.name}
                onClick={() => switchOptions.mutate({ ...input, selectedCO })}
              >
                {selectedCO.version === starcraftRuleset ? (
                  commanders[selectedCO.name].name
                ) : (
                  <>
                    <img
                      src={`/img/CO/pixelated/${selectedCO.name}-small.png`}
                      className="[image-rendering:pixelated]"
                      alt=""
                    />
                    {selectedCO.name}
                  </>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <button
          className="btnMenu"
          aria-expanded={menu === "color"}
          onClick={() => setMenu(menu === "color" ? undefined : "color")}
        >
          {isStarcraft ? "Switch color" : "Switch Army"}
        </button>
        {menu === "color" && (
          <div className={`${menuClass} @grid-cols-2`}>
            {armySchema.options.map((selectedArmy) => (
              <button
                className={choiceClass}
                key={selectedArmy}
                disabled={occupiedColors.includes(selectedArmy)}
                onClick={() => switchOptions.mutate({ ...input, selectedArmy })}
              >
                <img
                  src={`/img/nations/${selectedArmy}.gif`}
                  className="[image-rendering:pixelated]"
                  alt=""
                />
                {selectedArmy}
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <button
          className="btnMenu"
          aria-expanded={menu === "slot"}
          onClick={() => setMenu(menu === "slot" ? undefined : "slot")}
        >
          Switch Slot
        </button>
        {menu === "slot" && (
          <div className={menuClass}>
            {Array.from({ length: maxNumberOfPlayers }, (_, selectedSlot) => (
              <button
                className={choiceClass}
                key={selectedSlot}
                disabled={occupiedSlots.includes(selectedSlot)}
                onClick={() => switchOptions.mutate({ ...input, selectedSlot })}
              >
                {selectedSlot}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        className="btnMenu"
        disabled={readyMatch.isLoading}
        onClick={() => readyMatch.mutate({ ...input, readyState: !readyStatus })}
      >
        {readyStatus ? "Unready" : "Ready up"}
      </button>
      <button
        className="btnMenu"
        disabled={leaveMatch.isLoading}
        onClick={() => leaveMatch.mutate(input)}
      >
        Leave
      </button>
      {canCancel && (
        <button
          type="button"
          className="btnMenu"
          disabled={cancelMatch.isLoading}
          onClick={() => {
            if (window.confirm("Cancel this unstarted match for all players?")) {
              cancelMatch.mutate(input);
            }
          }}
        >
          Cancel Match
        </button>
      )}
      {error && <p role="alert">{error.message}</p>}
    </div>
  );
}
