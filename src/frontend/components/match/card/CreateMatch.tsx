import type { Player } from "@prisma/client";
import type { SelectOption } from "frontend/components/layout/Select";
import Select from "frontend/components/layout/Select";
import SquareButton from "frontend/components/layout/SquareButton";
import { usePlayers } from "frontend/context/players";
import { trpc } from "frontend/utils/trpc-client";
import { useState } from "react";
import { starcraftRuleset } from "shared/schemas/game-version";
import { properties } from "shared/starcraft/terrain";

type Props = {
  currentPlayer: Player | undefined;
  setCurrentPlayer: (player: Player) => void;
};

export default function CreateMatch({ currentPlayer, setCurrentPlayer }: Props) {
  const { ownedPlayers } = usePlayers();
  const utils = trpc.useUtils();
  const { data: mapQuery, isLoading: isLoadingMapQuery } = trpc.map.getAll.useQuery();
  const createMatchMutation = trpc.match.create.useMutation({
    onSuccess() {
      void utils.match.invalidate();
    },
  });

  const [mapId, setMapId] = useState<string>();
  const [isStarcraft, setIsStarcraft] = useState(false);
  const [startingFunds, setStartingFunds] = useState(0);
  const [fundsPerProperty, setFundsPerProperty] = useState<number>(properties.factory.income);
  const [fogOfWar, setFogOfWar] = useState(false);

  const players = ownedPlayers?.map((player) => ({ label: player.name, value: player.id })) ?? [];
  const maps =
    mapQuery?.filter((map) =>
      isStarcraft ? map.productionOnly : map.propertyStats.crystal === 0,
    ) ?? [];
  const map = maps.find((candidate) => candidate.id === mapId) ?? maps[0];
  const validMinerals = [startingFunds, fundsPerProperty].every(
    (funds) => Number.isSafeInteger(funds) && funds >= 0,
  );

  const createMatch = () => {
    if (map === undefined || currentPlayer === undefined || (isStarcraft && !validMinerals)) {
      return;
    }

    createMatchMutation.mutate({
      rules: {
        bannedUnitTypes: [],
        captureLimit: 50,
        dayLimit: 50,
        fogOfWar: isStarcraft && fogOfWar,
        fundsPerProperty: isStarcraft ? fundsPerProperty : 1000,
        unitCapPerPlayer: 50,
        weatherSetting: "clear",
        labUnitTypes: [],
        teamMapping: Array.from({ length: map.numberOfPlayers }, (_, slot) => slot),
        ...(isStarcraft ? { ruleset: starcraftRuleset, startingFunds } : {}),
      },
      mapId: map.id,
      playerId: currentPlayer.id,
    });
  };

  const selectPlayer = (option: SelectOption | undefined) => {
    const player = ownedPlayers?.find((candidate) => candidate.id === option?.value);

    if (player !== undefined) {
      setCurrentPlayer(player);
    }
  };

  return (
    <div className="@w-full">
      <h1>Create a match</h1>
      {ownedPlayers ? (
        <div className="@flex @flex-col smallscreen:@flex-row @justify-center @items-center @py-2 @pb-6">
          <p className="@px-0 smallscreen:@pr-8">Current Player</p>
          <Select
            className="@relative @w-64 @my-4 smallscreen:@m-0"
            options={players}
            value={
              players.find((player) => player.value === currentPlayer?.id) ?? {
                label: "Select a player",
                value: "",
              }
            }
            onChange={selectPlayer}
          />
        </div>
      ) : (
        <p>Loading players…</p>
      )}

      <div className="@flex @flex-wrap @items-center @justify-center @gap-4 @px-4 @py-4">
        <label className="@flex @items-center @gap-2">
          Ruleset
          <select
            className="@rounded @bg-bg-tertiary @p-2"
            value={isStarcraft ? starcraftRuleset : "advance-wars"}
            onChange={(event) => setIsStarcraft(event.target.value === starcraftRuleset)}
          >
            <option value="advance-wars">Advance Wars</option>
            <option value={starcraftRuleset}>StarCraft Wars</option>
          </select>
        </label>
        {isLoadingMapQuery ? (
          <p>Loading maps…</p>
        ) : map === undefined ? (
          <p>No eligible maps available</p>
        ) : (
          <Select
            className="@w-64 smallscreen:@w-96"
            options={maps.map((candidate) => ({ label: candidate.name, value: candidate.id }))}
            value={{ label: map.name, value: map.id }}
            onChange={(option) =>
              setMapId(typeof option?.value === "string" ? option.value : undefined)
            }
          />
        )}
        <div className="@w-40 @h-12">
          <SquareButton
            onClick={createMatch}
            disabled={
              createMatchMutation.isLoading ||
              map === undefined ||
              currentPlayer === undefined ||
              (isStarcraft && !validMinerals)
            }
          >
            Create game
          </SquareButton>
        </div>
      </div>
      {isStarcraft && (
        <div className="@flex @flex-wrap @items-center @justify-center @gap-4 @px-4">
          <label className="@flex @items-center @gap-2">
            Starting minerals
            <input
              className="@w-24 @rounded @bg-bg-tertiary @p-1"
              type="number"
              min={0}
              value={startingFunds}
              onChange={(event) => setStartingFunds(Number(event.target.value))}
            />
          </label>
          <label className="@flex @items-center @gap-2">
            Minerals per property
            <input
              className="@w-24 @rounded @bg-bg-tertiary @p-1"
              type="number"
              min={0}
              value={fundsPerProperty}
              onChange={(event) => setFundsPerProperty(Number(event.target.value))}
            />
          </label>
          <label className="@flex @items-center @gap-2">
            <input
              type="checkbox"
              checked={fogOfWar}
              onChange={(event) => setFogOfWar(event.target.checked)}
            />
            Fog of war
          </label>
        </div>
      )}
      {createMatchMutation.error && <p role="alert">{createMatchMutation.error.message}</p>}
    </div>
  );
}
