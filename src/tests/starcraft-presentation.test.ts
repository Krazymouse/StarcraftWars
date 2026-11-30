import assert from "node:assert/strict";
import test from "node:test";
// This queue uses AbortController and has no Pixi or DOM dependencies.
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { AnimationQueue } from "pixi/animation-queue";
import { visibleImpact, visibleMovement } from "server/routers/match/battlefield-animation";
import { prepareStarcraftAction } from "shared/match-logic/events/action-to-event";
import type { Position } from "shared/schemas/position";
import { apply, move, scenario } from "./starcraft-scenario";

void test("movement presents only contiguous visible tiles and no concealed destination", () => {
  const { add } = scenario(true);
  const mover = add(0, "marine", [0, 0]);
  const viewer = add(1, "zealot", [3, 0]).player.team;
  const path: Position[] = Array.from({ length: 9 }, (_, x) => [x, 1]);
  const event = { type: "move" as const, path, trap: false, subEvent: { type: "wait" as const } };
  const visible = visibleMovement(event, mover, viewer);

  assert.deepEqual(visible?.segments, [
    [
      [2, 1],
      [3, 1],
      [4, 1],
    ],
  ]);
  assert.deepEqual(visible.unit.position, [2, 1]);
  assert.equal(visible.endsVisible, false);
});

void test("a trapped cloaked unit animates only the resolved route to its own team", () => {
  const { match, add } = scenario(true);
  const banshee = add(0, "banshee", [0, 0]);
  banshee.player.data.research = ["R013"];
  Object.assign(banshee.data, { hidden: true });
  const observer = add(1, "observer", [3, 0]);
  // A trapped route cannot end on the blocking unit's position.
  const event = prepareStarcraftAction(
    match,
    move([
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ]),
  );
  assert.equal(event.type, "move");
  assert.equal(event.trap, true);
  assert.deepEqual(visibleMovement(event, banshee, banshee.player.team)?.segments, [
    [
      [0, 0],
      [1, 0],
      [2, 0],
    ],
  ]);
  assert.deepEqual(visibleMovement(event, banshee, observer.player.team)?.segments, [[[2, 0]]]);
  apply(match, event);
  assert.deepEqual(visibleImpact(event, banshee.player.team), {
    kind: "interrupted",
    positions: [[2, 0]],
  });
  assert.equal(visibleImpact(event, observer.player.team), undefined);
});

void test("animation jobs complete in order and reconnect discards queued jobs", async () => {
  const order: string[] = [];
  const busyStates: boolean[] = [];
  const queue = new AnimationQueue(
    (busy) => busyStates.push(busy),
    () => assert.fail("Unexpected queue failure"),
  );
  let finishMove: () => void = () => assert.fail("Movement did not start");
  const completed = new Promise<void>((resolve) => {
    queue.add(async () => {
      order.push("move");
      await new Promise<void>((finish) => {
        finishMove = finish;
      });
    });
    queue.add(() => {
      order.push("impact");
      resolve();
      return Promise.resolve();
    });
  });
  assert.deepEqual(order, ["move"]);
  assert.equal(queue.busy, true);
  finishMove();
  await completed;
  assert.deepEqual(order, ["move", "impact"]);
  queue.clear();
  queue.add(async (signal) => {
    await new Promise<void>((resolve) =>
      signal.addEventListener("abort", () => resolve(), { once: true }),
    );
    assert.equal(signal.aborted, true);
  });
  queue.add(() => assert.fail("Cancelled job ran"));
  queue.clear();
  assert.equal(busyStates.at(-1), false);
});
