import assert from "node:assert/strict";
import {
  BOY_EXPRESSIONS,
  BoyExpressionSchema,
  BuyHomeItemInputSchema,
  DOG_ACTION_STATES,
  DogActionStateSchema,
  HOME_CAMERA_MODES,
  HOME_ZONE_IDS,
  HomeCameraModeSchema,
  HomePlacementSchema,
  HomeSnapshotSchema,
  SaveHomeLayoutInputSchema,
  type BoyExpression,
  type DogActionState,
  type HomeCameraMode,
  type HomePlacementDTO,
} from "@lifeos/contracts";
import {
  CELL_SIZE,
  DOORWAY_BOUNDS,
  DOORWAY_CELLS,
  GRID_COLS,
  GRID_ROWS,
  HOME_ITEM_CATALOG,
  HOME_ZONES_META,
  INDOOR_START_ROW,
  buildWalkabilityGrid,
  canStepBetweenCells,
  computeInteractAnchor,
  computeZoneActionPose,
  createDefaultHomeLayout,
  createDefaultHomeStarterInventory,
  findGridPathAStar,
  getHomeItemDef,
  gridToWorldCenter,
  placementToWorldTransform,
  validateFullHomeLayout,
  validatePlacementCandidate,
  worldToGridCell,
} from "@lifeos/domain";

function toOwnedMap(items: ReturnType<typeof createDefaultHomeStarterInventory>) {
  return new Map(items.map((item) => [item.itemKey, item.quantity]));
}

// 1. Zod Contract checks
{
  const validPlacement: HomePlacementDTO = {
    instanceId: "test-1",
    itemKey: "core_desk_study",
    isCoreFurniture: true,
    surfaceType: "floor",
    parentInstanceId: null,
    gridX: 10,
    gridY: 0,
    gridZ: 10,
    rotation: 0,
  };
  assert.deepEqual(HomePlacementSchema.parse(validPlacement), validPlacement);
  assert.equal(
    HomePlacementSchema.safeParse({ ...validPlacement, rotation: 45 }).success,
    false,
  );
  assert.equal(
    HomePlacementSchema.safeParse({ ...validPlacement, surfaceType: "ceiling" }).success,
    false,
  );
  assert.equal(
    SaveHomeLayoutInputSchema.safeParse({ placements: [validPlacement] }).success,
    true,
  );
  assert.equal(
    BuyHomeItemInputSchema.safeParse({ itemKey: "surface_coffee_set" }).success,
    true,
  );
  assert.equal(
    BuyHomeItemInputSchema.safeParse({ itemKey: "surface_coffee_set", quantity: 0 }).success,
    false,
  );
  assert.equal(
    BuyHomeItemInputSchema.safeParse({ itemKey: "surface_coffee_set", quantity: 25 }).success,
    false,
  );
}

// 2. Catalog & Zones completeness
{
  assert.equal(HOME_ZONES_META.length, 7);
  for (const zoneId of HOME_ZONE_IDS) {
    const meta = HOME_ZONES_META.find((z) => z.id === zoneId);
    assert.ok(meta, `Missing zone meta for ${zoneId}`);
    const coreDef = getHomeItemDef(meta.coreItemKey);
    assert.ok(coreDef?.isCoreFurniture, `Zone ${zoneId} coreItemKey invalid`);
  }

  const coreDefs = HOME_ITEM_CATALOG.filter((item) => item.isCoreFurniture);
  const starterDefs = HOME_ITEM_CATALOG.filter((item) => !item.isCoreFurniture && item.starterQuantity > 0);
  const shopDefs = HOME_ITEM_CATALOG.filter((item) => item.priceGold > 0);
  assert.equal(coreDefs.length, 7);
  assert.equal(
    starterDefs.reduce((sum, item) => sum + item.starterQuantity, 0),
    9,
  );
  assert.ok(shopDefs.length >= 16, `Expected >= 16 shop items, got ${shopDefs.length}`);

  const starterInv = createDefaultHomeStarterInventory();
  const defaultLayout = createDefaultHomeLayout();
  assert.equal(
    HomeSnapshotSchema.safeParse({
      items: starterInv,
      placements: defaultLayout,
      gold: 500,
    }).success,
    true,
  );

  const ownedMap = toOwnedMap(starterInv);
  assert.deepEqual(validateFullHomeLayout(defaultLayout, ownedMap), { valid: true });
}

// 3. Coordinate transforms & walkable anchors
{
  const [cx, cz] = gridToWorldCenter(0, 0, 2, 2, 0);
  assert.equal(cx, -5.0);
  assert.equal(cz, -7.5);
  assert.deepEqual(worldToGridCell(cx, cz), { gridX: 1, gridZ: 1 });

  const layout = createDefaultHomeLayout();
  const grid = buildWalkabilityGrid(layout);
  assert.equal(grid.length, GRID_ROWS);
  assert.equal(grid[0].length, GRID_COLS);

  // Rug and yoga mat and shiba cushion are walkable
  assert.equal(grid[20][9], true); // decor_checker_rug
  assert.equal(grid[26][2], true); // decor_shiba_cushion
  assert.equal(grid[5][2], true); // core_courtyard_workout
  // Desk and bookshelf are solid obstacles
  assert.equal(grid[12][14], false); // core_desk_study
  assert.equal(grid[16][19], false); // core_bookshelf_notes

  // All 7 core anchors land on walkable cells
  for (const placement of layout.filter((p) => p.isCoreFurniture)) {
    const anchor = computeInteractAnchor(placement, layout);
    assert.ok(anchor.zoneId, `Expected zoneId for ${placement.itemKey}`);
    assert.equal(
      grid[anchor.targetGridZ]?.[anchor.targetGridX],
      true,
      `Anchor for ${placement.itemKey} (${anchor.targetGridX}, ${anchor.targetGridZ}) should be walkable`,
    );
  }
}

// 4. A* pathfinding: doorway routing, obstacle avoidance, anti-corner-cutting, blocked goal snap
{
  const layout = createDefaultHomeLayout();
  const grid = buildWalkabilityGrid(layout);

  // Indoor living room -> courtyard workout MUST pass through glass doorway (gridX 5..7)
  const path = findGridPathAStar(grid, { gridX: 8, gridZ: 15 }, { gridX: 2, gridZ: 5 });
  assert.ok(path.length > 0, "Expected valid path from indoor to courtyard");
  assert.deepEqual(
    { gridX: path[path.length - 1].gridX, gridZ: path[path.length - 1].gridZ },
    { gridX: 2, gridZ: 5 },
  );

  // Verify no step jumps across glass wall outside doorway columns
  let prev = { gridX: 8, gridZ: 15 };
  for (const step of path) {
    assert.equal(
      canStepBetweenCells(grid, prev.gridX, prev.gridZ, step.gridX, step.gridZ),
      true,
      `Illegal step (${prev.gridX},${prev.gridZ}) -> (${step.gridX},${step.gridZ})`,
    );
    if (
      (prev.gridZ === INDOOR_START_ROW && step.gridZ === INDOOR_START_ROW - 1) ||
      (prev.gridZ === INDOOR_START_ROW - 1 && step.gridZ === INDOOR_START_ROW)
    ) {
      assert.ok(
        step.gridX >= DOORWAY_BOUNDS.minX && step.gridX <= DOORWAY_BOUNDS.maxX,
        `Crossed partition outside doorway at x=${step.gridX}`,
      );
    }
    prev = step;
  }

  // Anti-corner-cutting check: block (4, 13) and (5, 14), path from (4, 14) to (5, 13) must go around
  const cornerGrid = grid.map((row) => [...row]);
  cornerGrid[13][4] = false;
  cornerGrid[14][5] = false;
  assert.equal(canStepBetweenCells(cornerGrid, 4, 14, 5, 13), false);
  const cornerPath = findGridPathAStar(cornerGrid, { gridX: 4, gridZ: 14 }, { gridX: 5, gridZ: 13 });
  // Must have length > 1 or be unreachable without squeezing diagonal corner
  for (let i = 0; i < cornerPath.length; i++) {
    const from = i === 0 ? { gridX: 4, gridZ: 14 } : cornerPath[i - 1];
    const to = cornerPath[i];
    assert.ok(
      !(Math.abs(to.gridX - from.gridX) === 1 && Math.abs(to.gridZ - from.gridZ) === 1 &&
        (!cornerGrid[from.gridZ][to.gridX] || !cornerGrid[to.gridZ][from.gridX])),
      "A* cut a blocked diagonal corner!",
    );
  }

  // Blocked goal snaps to nearest walkable cell
  const snappedPath = findGridPathAStar(grid, { gridX: 8, gridZ: 14 }, { gridX: 12, gridZ: 11 });
  assert.ok(snappedPath.length > 0);
  const finalStep = snappedPath[snappedPath.length - 1];
  assert.equal(grid[finalStep.gridZ][finalStep.gridX], true);
}

// 5. Doorway blocking & 3-layer placement collision checks
{
  const layout = createDefaultHomeLayout();

  // Floor item blocking doorway
  const doorBlocker: HomePlacementDTO = {
    instanceId: "test-door-block",
    itemKey: "decor_monstera",
    isCoreFurniture: false,
    surfaceType: "floor",
    parentInstanceId: null,
    gridX: DOORWAY_CELLS[0].gridX,
    gridY: 0,
    gridZ: DOORWAY_CELLS[0].gridZ,
    rotation: 0,
  };
  assert.equal(validatePlacementCandidate(doorBlocker, layout).valid, false);

  // Wall item blocking doorway on North wall
  const wallDoorBlocker: HomePlacementDTO = {
    instanceId: "test-wall-door",
    itemKey: "wall_photo_grid",
    isCoreFurniture: false,
    surfaceType: "wall",
    parentInstanceId: null,
    gridX: DOORWAY_BOUNDS.minX,
    gridY: 3,
    gridZ: INDOOR_START_ROW,
    rotation: 0,
  };
  assert.equal(validatePlacementCandidate(wallDoorBlocker, layout).valid, false);

  // Floor straddling partition wall
  const partitionStraddler: HomePlacementDTO = {
    instanceId: "test-straddle",
    itemKey: "decor_round_rug",
    isCoreFurniture: false,
    surfaceType: "floor",
    parentInstanceId: null,
    gridX: 1,
    gridY: 0,
    gridZ: 8, // 3 deep -> 8, 9, 10 crosses row 10!
    rotation: 0,
  };
  assert.equal(validatePlacementCandidate(partitionStraddler, layout).valid, false);

  // Floor overlap with existing furniture
  const floorOverlap: HomePlacementDTO = {
    instanceId: "test-overlap",
    itemKey: "decor_floor_lamp",
    isCoreFurniture: false,
    surfaceType: "floor",
    parentInstanceId: null,
    gridX: 14,
    gridY: 0,
    gridZ: 12,
    rotation: 0,
  };
  assert.equal(validatePlacementCandidate(floorOverlap, layout).valid, false);

  // Solid floor furniture CAN sit freely on top of a walkable rug!
  const lampOnRug: HomePlacementDTO = {
    instanceId: "test-lamp-on-rug",
    itemKey: "decor_floor_lamp",
    isCoreFurniture: false,
    surfaceType: "floor",
    parentInstanceId: null,
    gridX: 9,
    gridY: 0,
    gridZ: 20,
    rotation: 0,
  };
  assert.equal(validatePlacementCandidate(lampOnRug, layout).valid, true);

  // Surface item on furniture without supportedSurfaceHeightM fails
  const invalidSurfaceHost: HomePlacementDTO = {
    instanceId: "test-bad-host",
    itemKey: "surface_coffee_set",
    isCoreFurniture: false,
    surfaceType: "surface",
    parentInstanceId: "core-courtyard-workout",
    gridX: 0,
    gridY: 0,
    gridZ: 0,
    rotation: 0,
  };
  assert.equal(validatePlacementCandidate(invalidSurfaceHost, layout).valid, false);

  // Surface item overlapping existing book stack on study desk (4, 0) fails; at (1, 1) succeeds
  const surfaceOverlap: HomePlacementDTO = {
    instanceId: "test-surf-overlap",
    itemKey: "surface_coffee_set",
    isCoreFurniture: false,
    surfaceType: "surface",
    parentInstanceId: "core-desk-study",
    gridX: 4,
    gridY: 0,
    gridZ: 0,
    rotation: 0,
  };
  assert.equal(validatePlacementCandidate(surfaceOverlap, layout).valid, false);
  assert.equal(
    validatePlacementCandidate({ ...surfaceOverlap, gridX: 1, gridZ: 1 }, layout).valid,
    true,
  );

  // Wall item on East wall (valid) vs South wall (invalid) vs overlapping corkboard (invalid)
  const validEastClock: HomePlacementDTO = {
    instanceId: "test-east-clock",
    itemKey: "wall_pixel_clock",
    isCoreFurniture: false,
    surfaceType: "wall",
    parentInstanceId: null,
    gridX: GRID_COLS - 1,
    gridY: 4,
    gridZ: 15,
    rotation: 270,
  };
  assert.equal(validatePlacementCandidate(validEastClock, layout).valid, true);
  assert.equal(
    validatePlacementCandidate({ ...validEastClock, rotation: 180, gridZ: GRID_ROWS - 1 }, layout)
      .valid,
    false,
  );
  const corkOverlap: HomePlacementDTO = {
    instanceId: "test-cork-overlap",
    itemKey: "wall_pixel_clock",
    isCoreFurniture: false,
    surfaceType: "wall",
    parentInstanceId: null,
    gridX: 0,
    gridY: 3,
    gridZ: 20,
    rotation: 90,
  };
  assert.equal(validatePlacementCandidate(corkOverlap, layout).valid, false);
}

// 6. Moving & rotating host furniture dynamically updates child surface & interact anchor transforms
{
  const layout = createDefaultHomeLayout();
  const desk = layout.find((p) => p.instanceId === "core-desk-study")!;
  const bookStack = layout.find((p) => p.instanceId === "starter-book-stack")!;

  const beforeBook = placementToWorldTransform(bookStack, layout);
  assert.ok(Math.abs(beforeBook.position[1] - 0.78) < 1e-6);

  // Move desk to (6, 15) and rotate 90 degrees (occupies 3x5: gridX 6..8, gridZ 15..19)
  const movedLayout = layout.map((p) =>
    p.instanceId === "core-desk-study"
      ? { ...p, gridX: 6, gridZ: 15, rotation: 90 as const }
      : p,
  );
  const movedDesk = movedLayout.find((p) => p.instanceId === "core-desk-study")!;
  const movedDeskTransform = placementToWorldTransform(movedDesk, movedLayout);
  const afterBook = placementToWorldTransform(bookStack, movedLayout);

  // Book stack was at local (gridX=4, gridZ=0) on a 5x3 desk -> localOffset = (+1.0m, -0.5m).
  // Rotated +90 deg (rotationY = pi/2): dx = localZ = -0.5m, dz = -localX = -1.0m.
  assert.ok(Math.abs(afterBook.position[0] - (movedDeskTransform.position[0] - 0.5)) < 1e-6);
  assert.ok(Math.abs(afterBook.position[1] - 0.78) < 1e-6);
  assert.ok(Math.abs(afterBook.position[2] - (movedDeskTransform.position[2] - 1.0)) < 1e-6);
  assert.ok(Math.abs(afterBook.rotationY - Math.PI / 2) < 1e-6);

  // Anchor also moves and rotates dynamically with the desk
  const beforeAnchor = computeInteractAnchor(desk, layout);
  const afterAnchor = computeInteractAnchor(movedDesk, movedLayout);
  assert.notEqual(afterAnchor.targetGridX, beforeAnchor.targetGridX);
  // Desk rotated 90 deg (front faces +X East), boy anchor should be at +1.0m East of desk center, facing West (3pi/2)
  assert.ok(Math.abs(afterAnchor.worldX - (movedDeskTransform.position[0] + 1.0)) < 1e-6);
  assert.ok(Math.abs(afterAnchor.facingY - 1.5 * Math.PI) < 1e-6);
  assert.equal(CELL_SIZE, 0.5);
}

// 7. Full layout validation: core furniture anti-delete, anti-duplicate, inventory limits
{
  const starterInv = createDefaultHomeStarterInventory();
  const ownedMap = toOwnedMap(starterInv);
  const layout = createDefaultHomeLayout();

  // Deleting any core furniture fails
  const missingBed = layout.filter((p) => p.instanceId !== "core-sleep-bed");
  const missingResult = validateFullHomeLayout(missingBed, ownedMap);
  assert.equal(missingResult.valid, false);
  assert.ok(missingResult.error?.includes("温暖原木单人床"));

  // Duplicating a core furniture fails
  const dupDesk = [
    ...layout,
    {
      ...layout[0],
      instanceId: "dup-desk",
      gridX: 0,
      gridZ: 12,
    },
  ];
  assert.equal(validateFullHomeLayout(dupDesk, ownedMap).valid, false);

  // Exceeding owned quantity fails; buying item and increasing inventory passes
  const extraLamp: HomePlacementDTO = {
    instanceId: "extra-coffee",
    itemKey: "surface_coffee_set",
    isCoreFurniture: false,
    surfaceType: "surface",
    parentInstanceId: "core-desk-study",
    gridX: 1,
    gridY: 0,
    gridZ: 1,
    rotation: 0,
  };
  assert.equal(validateFullHomeLayout([...layout, extraLamp], ownedMap).valid, false);
  ownedMap.set("surface_coffee_set", 1);
  assert.deepEqual(validateFullHomeLayout([...layout, extraLamp], ownedMap), { valid: true });
}

// 8. V2: ZoneActionPose alignment (all 7 zones + 90/270 rotation) & dual cube lamps
{
  const layout = createDefaultHomeLayout();
  const grid = buildWalkabilityGrid(layout);

  // Dual cube lamps: coffee table (y=0.48) + bed nightstand (y=0.56) + desk book stack (y=0.78)
  const sofaLamp = layout.find((p) => p.instanceId === "starter-cube-lamp")!;
  const bedLamp = layout.find((p) => p.instanceId === "starter-cube-lamp-bed")!;
  const deskBook = layout.find((p) => p.instanceId === "starter-book-stack")!;
  assert.ok(sofaLamp && bedLamp && deskBook, "Expected dual cube lamps + desk book stack");

  const sofaTf = placementToWorldTransform(
    layout.find((p) => p.instanceId === "core-lounge-sofa")!,
    layout,
  );
  const bedTf = placementToWorldTransform(
    layout.find((p) => p.instanceId === "core-sleep-bed")!,
    layout,
  );
  const sofaLampTf = placementToWorldTransform(sofaLamp, layout);
  const bedLampTf = placementToWorldTransform(bedLamp, layout);
  const deskBookTf = placementToWorldTransform(deskBook, layout);

  // Coffee table lamp lands at local (+0.25, +0.495) rotated 270 deg -> (-0.495, +0.25) from sofa center
  assert.ok(Math.abs(sofaLampTf.position[0] - (sofaTf.position[0] - 0.495)) < 1e-6);
  assert.ok(Math.abs(sofaLampTf.position[1] - 0.48) < 1e-6);
  assert.ok(Math.abs(sofaLampTf.position[2] - (sofaTf.position[2] + 0.25)) < 1e-6);

  // Nightstand lamp lands at local (+0.635, -0.82) rotated 90 deg -> (-0.82, -0.635) from bed center
  assert.ok(Math.abs(bedLampTf.position[0] - (bedTf.position[0] - 0.82)) < 1e-6);
  assert.ok(Math.abs(bedLampTf.position[1] - 0.56) < 1e-6);
  assert.ok(Math.abs(bedLampTf.position[2] - (bedTf.position[2] - 0.635)) < 1e-6);
  assert.ok(Math.abs(deskBookTf.position[1] - 0.78) < 1e-6);

  // All 7 core zones produce walkable approach cells & valid ZoneActionPose
  for (const core of layout.filter((p) => p.isCoreFurniture)) {
    const pose = computeZoneActionPose(core, layout);
    assert.ok(pose.zoneId, `Missing zoneId for ${core.itemKey}`);
    assert.equal(
      grid[pose.approachGridZ]?.[pose.approachGridX],
      true,
      `Approach cell (${pose.approachGridX}, ${pose.approachGridZ}) for ${core.itemKey} must be walkable`,
    );
  }

  // Desk pose checks + prop flags (1.55m boy calibration)
  const desk = layout.find((p) => p.instanceId === "core-desk-study")!;
  const deskPose0 = computeZoneActionPose(desk, layout);
  assert.equal(deskPose0.boyAnim, "TypeAtDesk");
  assert.equal(deskPose0.hideBackpack, true);
  assert.equal(deskPose0.showHeadphones, true);
  assert.equal(deskPose0.showHeldBook, false);
  const deskCenter0 = placementToWorldTransform(desk, layout).position;
  assert.ok(Math.abs(deskPose0.actionWorldX - (deskCenter0[0] - 0.18)) < 1e-6);
  assert.ok(Math.abs(deskPose0.actionWorldZ - (deskCenter0[2] + 0.42)) < 1e-6);
  assert.ok(Math.abs(deskPose0.actionFacingY - Math.PI) < 1e-6);

  // Rotate desk 90 deg & 270 deg: verify actionWorld & actionFacingY transform cleanly
  const deskRot90: HomePlacementDTO = { ...desk, gridX: 6, gridZ: 14, rotation: 90 };
  const deskCenter90 = placementToWorldTransform(deskRot90, layout).position;
  const deskPose90 = computeZoneActionPose(deskRot90, layout);
  // local (-0.18, +0.42) rotated +90 deg -> dx = +0.42, dz = +0.18
  assert.ok(Math.abs(deskPose90.actionWorldX - (deskCenter90[0] + 0.42)) < 1e-6);
  assert.ok(Math.abs(deskPose90.actionWorldZ - (deskCenter90[2] + 0.18)) < 1e-6);
  assert.ok(Math.abs(deskPose90.actionFacingY - 1.5 * Math.PI) < 1e-6);

  const deskRot270: HomePlacementDTO = { ...desk, gridX: 6, gridZ: 14, rotation: 270 };
  const deskCenter270 = placementToWorldTransform(deskRot270, layout).position;
  const deskPose270 = computeZoneActionPose(deskRot270, layout);
  // local (-0.18, +0.42) rotated 270 deg (-90 deg) -> dx = -0.42, dz = -0.18
  assert.ok(Math.abs(deskPose270.actionWorldX - (deskCenter270[0] - 0.42)) < 1e-6);
  assert.ok(Math.abs(deskPose270.actionWorldZ - (deskCenter270[2] - 0.18)) < 1e-6);
  assert.ok(Math.abs(deskPose270.actionFacingY - 0.5 * Math.PI) < 1e-6);

  // Lounge sofa pose sits on left cushion with HeldBook, rotated 270 deg in default layout
  const sofa = layout.find((p) => p.instanceId === "core-lounge-sofa")!;
  const sofaPose = computeZoneActionPose(sofa, layout);
  assert.equal(sofaPose.boyAnim, "ReadOnSofa");
  assert.equal(sofaPose.hideBackpack, true);
  assert.equal(sofaPose.showHeadphones, false);
  assert.equal(sofaPose.showHeldBook, true);
  // local (-0.38, -0.34) rotated 270 deg -> dx = +0.34, dz = -0.38
  assert.ok(Math.abs(sofaPose.actionWorldX - (sofaTf.position[0] + 0.34)) < 1e-6);
  assert.ok(Math.abs(sofaPose.actionWorldZ - (sofaTf.position[2] - 0.38)) < 1e-6);
  assert.ok(Math.abs(sofaPose.actionFacingY - 1.5 * Math.PI) < 1e-6);

  // Sleep bed & courtyard stroll poses calibrated for 1.55m boy
  const bed = layout.find((p) => p.instanceId === "core-sleep-bed")!;
  const bedPose = computeZoneActionPose(bed, layout);
  assert.equal(bedPose.boyAnim, "SleepOnBed");
  assert.equal(bedPose.hideBackpack, true);
  // local (-0.26, +0.14) rotated 90 deg -> dx = +0.14, dz = +0.26
  assert.ok(Math.abs(bedPose.actionWorldX - (bedTf.position[0] + 0.14)) < 1e-6);
  assert.ok(Math.abs(bedPose.actionWorldY - 0.48) < 1e-6);
  assert.ok(Math.abs(bedPose.actionWorldZ - (bedTf.position[2] + 0.26)) < 1e-6);

  const bench = layout.find((p) => p.instanceId === "core-courtyard-stroll")!;
  const benchTf = placementToWorldTransform(bench, layout);
  const benchPose = computeZoneActionPose(bench, layout);
  assert.equal(benchPose.boyAnim, "Stroll");
  assert.equal(benchPose.hideBackpack, true);
  assert.ok(Math.abs(benchPose.actionWorldZ - (benchTf.position[2] + 0.06)) < 1e-6);

  // Courtyard workout pose sits on yoga mat with headphones and no backpack
  const workout = layout.find((p) => p.instanceId === "core-courtyard-workout")!;
  const workoutPose = computeZoneActionPose(workout, layout);
  assert.equal(workoutPose.boyAnim, "Workout");
  assert.equal(workoutPose.hideBackpack, true);
  assert.equal(workoutPose.showHeadphones, true);
  assert.ok(Math.abs(workoutPose.actionWorldY - 0.068) < 1e-6);
}

// 9. V5 contracts: HomeCameraMode (with "island"), BoyExpression (6), DogActionState (6)
{
  const camModes: HomeCameraMode[] = [...HOME_CAMERA_MODES];
  assert.deepEqual(camModes, ["follow", "overview", "island"]);
  assert.equal(HomeCameraModeSchema.parse("island"), "island");
  assert.equal(HomeCameraModeSchema.safeParse("topdown").success, false);

  const expressions: BoyExpression[] = [...BOY_EXPRESSIONS];
  assert.deepEqual(expressions, [
    "default",
    "focus",
    "thinking",
    "surprised",
    "happy",
    "tired",
  ]);
  for (const expr of expressions) {
    assert.equal(BoyExpressionSchema.parse(expr), expr);
  }
  assert.equal(BoyExpressionSchema.safeParse("angry").success, false);

  const dogActions: DogActionState[] = [...DOG_ACTION_STATES];
  assert.deepEqual(dogActions, ["walk", "run", "play", "rest", "sleep", "wait"]);
  for (const act of dogActions) {
    assert.equal(DogActionStateSchema.parse(act), act);
  }
  assert.equal(DogActionStateSchema.safeParse("jump").success, false);
}

console.log(
  "home 3d tests passed: contracts, 30-item catalog, A* doorway routing, anti-corner-cutting, 3-layer collisions, dynamic child/anchor sync, core furniture protection, and V5 1.55m ZoneActionPose + enums",
);
