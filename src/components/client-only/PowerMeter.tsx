import { useId } from "react";
import { powerMeterRules } from "shared/starcraft/commanders";
import { getStarcraftPower } from "shared/starcraft/powers";
import { unitPropertiesMap } from "shared/match-logic/game-constants/unit-properties";
import type { PlayerInMatchWrapper } from "shared/wrappers/player-in-match";
import styles from "./BattlefieldFrame.module.css";

type Power = NonNullable<ReturnType<typeof getStarcraftPower>>;
const star = "M10 1.5 12.6 7.2 19 8 14.3 12.3 15.5 18.5 10 15.4 4.5 18.5 5.7 12.3 1 8 7.4 7.2Z";

function describePower(power: Power) {
  const { effect } = power;
  let description: string;

  switch (effect.type) {
    case "refresh":
      description = `Refreshes eligible infantry for ${effect.hpCost / 10} HP each and lets them capture twice this turn.`;
      break;
    case "scanAndDeploy":
      description = `Scans a ${effect.scanSideLength}×${effect.scanSideLength} area and deploys ${unitPropertiesMap[effect.unit].displayName}s around a visible center you choose.`;
      break;
    case "strike":
      description = `Deals ${effect.damage / 10} nonlethal damage to enemy units in a cross around the chosen tile.`;
      break;
    case "alliedDefense":
      description = `Gives allied units +${effect.defenseBonus} defense.`;
      break;
  }

  return `${description} Your units also gain +${powerMeterRules.ownerAttackBonus} attack and +${powerMeterRules.ownerDefenseBonus} defense until your next turn.`;
}

export function PowerMeter({
  player,
  controlsDisabled,
  onActivate,
}: {
  player: PlayerInMatchWrapper;
  controlsDisabled: boolean;
  onActivate: (isSuper: boolean) => void;
}) {
  const id = useId();
  const normal = getStarcraftPower(player, false);
  const superPower = getStarcraftPower(player, true);

  if (normal === undefined || superPower === undefined) {
    return null;
  }

  const charge = player.data.powerMeter;
  const maximum = superPower.cost;
  const fraction = Math.max(0, Math.min(charge / maximum, 1));
  const stars = Array.from({ length: superPower.stars }, (_, index) => index);
  const svgWidth = stars.length * 21;
  const outlinePaths = (thresholds: boolean) =>
    stars.map((index) => {
      const threshold = index === normal.stars - 1 || index === stars.length - 1;
      const stroke = index === normal.stars - 1 ? "#faf4d1" : "var(--faction-color)";
      return (
        <path
          key={index}
          d={star}
          transform={`translate(${index * 21 + 0.5} 0)`}
          fill={thresholds ? "none" : "white"}
          stroke={thresholds ? (threshold ? stroke : "#7a8ea4") : "none"}
          strokeWidth={threshold ? 1.55 : 0.9}
        />
      );
    });

  return (
    <div className={styles.powers} aria-label="Commander powers">
      <div className={styles.powerButtons}>
        {[normal, superPower].map((power, index) => (
          <div className={styles.powerButton} key={power.name}>
            <button
              type="button"
              className={styles.command}
              aria-describedby={`${id}-power-${index}`}
              // Keeping the control focusable makes its description available while it is dimmed.
              aria-disabled={controlsDisabled || charge < power.cost}
              onClick={() => {
                if (!controlsDisabled && charge >= power.cost) {
                  onActivate(index === 1);
                }
              }}
            >
              {power.name}
            </button>
            <span id={`${id}-power-${index}`} className={styles.powerTooltip} role="tooltip">
              {describePower(power)} Requires {power.cost.toLocaleString()} charge. Current charge{" "}
              {charge.toLocaleString(undefined, { maximumFractionDigits: 3 })}.
            </span>
          </div>
        ))}
      </div>
      <svg
        className={styles.stars}
        role="meter"
        aria-label="Commander power charge"
        aria-valuemin={0}
        aria-valuemax={maximum}
        aria-valuenow={Math.min(charge, maximum)}
        viewBox={`0 0 ${svgWidth} 20`}
      >
        <defs>
          <mask id={`${id}-stars`}>{outlinePaths(false)}</mask>
          <linearGradient id={`${id}-rainbow`}>
            <stop offset="0%" stopColor="#ff626e" />
            <stop offset="24%" stopColor="#ffdf53" />
            <stop offset="49%" stopColor="#63fb98" />
            <stop offset="74%" stopColor="#68b3ff" />
            <stop offset="100%" stopColor="#ef73ff" />
          </linearGradient>
        </defs>
        <g mask={`url(#${id}-stars)`}>
          <rect width={svgWidth} height={20} fill="#172b3f" />
          <rect
            className={fraction === 1 ? styles.rainbowFill : styles.starFill}
            height={20}
            style={{ width: svgWidth * fraction }}
            fill={fraction === 1 ? `url(#${id}-rainbow)` : "var(--faction-color)"}
          />
        </g>
        {outlinePaths(true)}
      </svg>
    </div>
  );
}
