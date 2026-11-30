import type { Army } from "shared/schemas/army";
import type { MatchCommander } from "shared/schemas/co";
import { starcraftRuleset } from "shared/schemas/game-version";
import { commanders } from "shared/starcraft/commanders";

type matchData = {
  name: string;
  co?: MatchCommander;
  country: Army;
  flipCO?: boolean;
  opponent?: boolean;
  playerReady?: boolean;
  slot?: number;
};

export default function MatchPlayer({
  name,
  co,
  country,
  flipCO,
  opponent,
  playerReady,
  slot,
}: matchData) {
  if (co === undefined || co.version === starcraftRuleset) {
    const commander = co === undefined ? undefined : commanders[co.name];

    return (
      <div className="@grid @gap-2 @bg-bg-tertiary @p-3">
        <div className="@flex @items-center @justify-center @gap-2">
          <img
            src={`/img/nations/${country}.gif`}
            className="@h-7 [image-rendering:pixelated]"
            alt={commander === undefined ? "" : country}
          />
          <p>{name}</p>
        </div>
        {commander !== undefined && (
          <>
            <p>
              {commander.name} <span className="@capitalize">({commander.race})</span>
            </p>
            <p className="@text-sm">{playerReady === true ? "Ready" : "Waiting"}</p>
          </>
        )}
      </div>
    );
  }

  //TODO: allow for changes in co versions (right now they are all AWDS verions
  //opponent (non-current user) OR an unpicked spot (a greyed out upcoming "opponent")
  if (flipCO !== undefined) {
    return (
      <div className={"@truncate @text-right"}>
        <div
          style={{
            backgroundImage: `url("/img/CO/pixelated/${co.name}-full.png")`,
          }}
          className={`@h-[200px] [image-rendering:pixelated] @bg-cover 
             ${opponent !== undefined ? "@brightness-[0.1]" : ""} 
             ${playerReady === true ? "@contrast-[1]" : "@contrast-[0.5]"}`}
        ></div>
        <div
          className={`@flex @flex-row-reverse
      ${opponent !== undefined ? "@bg-gray-600" : `@bg-${country}`}`}
        >
          <img
            src={
              opponent !== undefined ? `/img/nations/black-hole.gif` : `/img/nations/${country}.gif`
            }
            className="@h-7 [image-rendering:pixelated]"
            alt="opponent chosen CO"
          />
          <p className="@truncate @px-0.5 @text-sm">
            {slot !== undefined ? `${name} slot: ${slot}` : name}
          </p>
        </div>
      </div>
    );
  }
  //it is the current player/user
  else {
    return (
      <div className={"@truncate @text-left"}>
        <div
          style={{
            backgroundImage: `url("/img/CO/pixelated/${co.name}-full.png")`,
          }}
          className={`@h-[200px] [image-rendering:pixelated] @bg-cover @scale-x-[-1] ${
            playerReady === true ? "@contrast-[1]" : "@contrast-[0.5]"
          }`}
        ></div>
        <div className={`@flex @bg-${country}`}>
          <img
            src={`/img/nations/${country}.gif`}
            className="@h-7 [image-rendering:pixelated]"
            alt="opponent chosen CO"
          />
          <p className="@truncate @px-0.5 @text-sm">
            {slot !== undefined ? `${name} slot: ${slot}` : name}
          </p>
        </div>
      </div>
    );
  }
}
