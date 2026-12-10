import type {
  BoyAnimState,
  HomePlacementDTO,
  HomeRotation,
  HomeSurfaceType,
  HomeZoneId,
  OwnedHomeItemDTO,
} from "@lifeos/contracts";

export const CELL_SIZE = 0.5;
export const GRID_COLS = 22; // world x in [-5.5, +5.5]
export const GRID_ROWS = 32; // world z in [-8.0, +8.0] (indoor rows 10..31 = 22x22 spacious room)
export const WORLD_WIDTH_M = GRID_COLS * CELL_SIZE; // 11.0m
export const WORLD_DEPTH_M = GRID_ROWS * CELL_SIZE; // 16.0m
export const WORLD_MIN_X = -WORLD_WIDTH_M / 2; // -5.5
export const WORLD_MIN_Z = -WORLD_DEPTH_M / 2; // -8.0
export const INDOOR_START_ROW = 10; // z = -3.0 panoramic window partition
export const INDOOR_NORTH_WALL_Z = WORLD_MIN_Z + INDOOR_START_ROW * CELL_SIZE; // -3.0
export const WALL_HEIGHT_M = 3.0;
export const MAX_WALL_GRID_Y = 5;

export const DOORWAY_BOUNDS = {
  minX: 8,
  maxX: 10,
  minZ: 8,
  maxZ: 11,
} as const;

export const DOORWAY_CELLS: ReadonlyArray<{ gridX: number; gridZ: number }> = (() => {
  const cells: Array<{ gridX: number; gridZ: number }> = [];
  for (let gridZ = DOORWAY_BOUNDS.minZ; gridZ <= DOORWAY_BOUNDS.maxZ; gridZ++) {
    for (let gridX = DOORWAY_BOUNDS.minX; gridX <= DOORWAY_BOUNDS.maxX; gridX++) {
      cells.push({ gridX, gridZ });
    }
  }
  return cells;
})();

export function isDoorwayCell(gridX: number, gridZ: number): boolean {
  return (
    gridX >= DOORWAY_BOUNDS.minX &&
    gridX <= DOORWAY_BOUNDS.maxX &&
    gridZ >= DOORWAY_BOUNDS.minZ &&
    gridZ <= DOORWAY_BOUNDS.maxZ
  );
}

export interface HomeZoneMeta {
  id: HomeZoneId;
  title: string;
  subtitle: string;
  coreItemKey: string;
  defaultRoute: string;
  secondaryRoutes: readonly string[];
  boyAnim: BoyAnimState;
}

export const HOME_ZONES_META: readonly HomeZoneMeta[] = [
  {
    id: "desk_study",
    title: "书桌·深度输出",
    subtitle: "任务待办、项目推进、目标 KR 与番茄专注",
    coreItemKey: "core_desk_study",
    defaultRoute: "/tasks",
    secondaryRoutes: ["/projects", "/goals"],
    boyAnim: "TypeAtDesk",
  },
  {
    id: "finance_desk",
    title: "财务管理",
    subtitle: "三资金池余额、快捷记账与奖励商店",
    coreItemKey: "core_finance_desk",
    defaultRoute: "/assets",
    secondaryRoutes: ["/rewards"],
    boyAnim: "CheckLedger",
  },
  {
    id: "lounge_sofa",
    title: "休闲沙发",
    subtitle: "音乐电台、祈愿召唤与小柯基陪伴",
    coreItemKey: "core_lounge_sofa",
    defaultRoute: "/gacha",
    secondaryRoutes: [],
    boyAnim: "ReadOnSofa",
  },
  {
    id: "sleep_bed",
    title: "睡眠床铺",
    subtitle: "今日日程打卡与晚安小憩模式",
    coreItemKey: "core_sleep_bed",
    defaultRoute: "/routines",
    secondaryRoutes: [],
    boyAnim: "SleepOnBed",
  },
  {
    id: "bookshelf_notes",
    title: "书架·知识沉淀",
    subtitle: "最近笔记浏览、灵感速记与每日复盘",
    coreItemKey: "core_bookshelf_notes",
    defaultRoute: "/notes",
    secondaryRoutes: ["/review"],
    boyAnim: "BrowseShelf",
  },
  {
    id: "courtyard_workout",
    title: "庭院运动",
    subtitle: "正负习惯打卡与日常周期任务",
    coreItemKey: "core_courtyard_workout",
    defaultRoute: "/habits",
    secondaryRoutes: ["/events"],
    boyAnim: "Workout",
  },
  {
    id: "courtyard_stroll",
    title: "庭院散步",
    subtitle: "庭院放空漫步、人生原则与关键决策",
    coreItemKey: "core_courtyard_stroll",
    defaultRoute: "/principles",
    secondaryRoutes: ["/decisions"],
    boyAnim: "Stroll",
  },
] as const;

export const HOME_ZONES_BY_ID: Record<HomeZoneId, HomeZoneMeta> = HOME_ZONES_META.reduce(
  (acc, zone) => {
    acc[zone.id] = zone;
    return acc;
  },
  {} as Record<HomeZoneId, HomeZoneMeta>,
);

export function getHomeZoneMeta(zoneId: HomeZoneId): HomeZoneMeta {
  return HOME_ZONES_BY_ID[zoneId];
}

export type HomeItemCategory =
  | "core"
  | "decor"
  | "lighting"
  | "plant"
  | "wall"
  | "pet"
  | "outdoor";

export interface HomeItemDef {
  itemKey: string;
  name: string;
  description: string;
  category: HomeItemCategory;
  surfaceType: HomeSurfaceType;
  widthCells: number;
  depthCells: number;
  heightM: number;
  priceGold: number;
  starterQuantity: number;
  isCoreFurniture: boolean;
  walkable?: boolean;
  zoneId?: HomeZoneId;
  supportedSurfaceHeightM?: number;
  interactLocalOffset?: [number, number];
  interactFacingOffset?: number;
  boyAnim?: BoyAnimState;
}

export const HOME_ITEM_CATALOG: readonly HomeItemDef[] = [
  // ── 7 大核心主家具（不可删除，可自由移动与旋转）──
  {
    itemKey: "core_desk_study",
    name: "电脑工作台",
    description: "原木双屏工作台与人体工学椅，深度专注、待办任务与项目推进核心区。",
    category: "core",
    surfaceType: "floor",
    widthCells: 5,
    depthCells: 3,
    heightM: 1.45,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: true,
    zoneId: "desk_study",
    supportedSurfaceHeightM: 0.78,
    interactLocalOffset: [0, 1.0],
    interactFacingOffset: Math.PI,
    boyAnim: "TypeAtDesk",
  },
  {
    itemKey: "core_finance_desk",
    name: "财务记账台",
    description: "带黄铜台灯与账本的记账工作台，管理三资金池与日常收支。",
    category: "core",
    surfaceType: "floor",
    widthCells: 3,
    depthCells: 2,
    heightM: 1.2,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: true,
    zoneId: "finance_desk",
    supportedSurfaceHeightM: 0.78,
    interactLocalOffset: [0, 0.75],
    interactFacingOffset: Math.PI,
    boyAnim: "CheckLedger",
  },
  {
    itemKey: "core_bookshelf_notes",
    name: "落地原木书柜",
    description: "高大实木书柜（默认朝西摆放占 2x4 格），沉淀笔记知识库与复盘反思。",
    category: "core",
    surfaceType: "floor",
    widthCells: 4,
    depthCells: 2,
    heightM: 2.1,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: true,
    zoneId: "bookshelf_notes",
    supportedSurfaceHeightM: 1.1,
    interactLocalOffset: [0, 0.75],
    interactFacingOffset: Math.PI,
    boyAnim: "BrowseShelf",
  },
  {
    itemKey: "core_lounge_sofa",
    name: "暖米白双人积木沙发与茶几",
    description: "暖米白双人积木沙发与矮木茶几组合，听歌放松、阅读思考与召唤小柯基伙伴。",
    category: "core",
    surfaceType: "floor",
    widthCells: 4,
    depthCells: 4,
    heightM: 0.9,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: true,
    zoneId: "lounge_sofa",
    supportedSurfaceHeightM: 0.48,
    interactLocalOffset: [0, 1.25],
    interactFacingOffset: 0,
    boyAnim: "ReadOnSofa",
  },
  {
    itemKey: "core_sleep_bed",
    name: "温暖原木单人床",
    description: "深蓝织物单人床与床头矮柜，查看每日日程并支持晚安小憩模式。",
    category: "core",
    surfaceType: "floor",
    widthCells: 4,
    depthCells: 5,
    heightM: 0.95,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: true,
    zoneId: "sleep_bed",
    supportedSurfaceHeightM: 0.56,
    interactLocalOffset: [1.25, 0],
    interactFacingOffset: -Math.PI / 2,
    boyAnim: "SleepOnBed",
  },
  {
    itemKey: "core_courtyard_workout",
    name: "庭院露台运动区",
    description: "木质露台瑜伽垫与哑铃架，随时进行习惯打卡与周期挑战。",
    category: "core",
    surfaceType: "floor",
    widthCells: 4,
    depthCells: 3,
    heightM: 0.85,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: true,
    walkable: true,
    zoneId: "courtyard_workout",
    interactLocalOffset: [0, 0.25],
    interactFacingOffset: 0,
    boyAnim: "Workout",
  },
  {
    itemKey: "core_courtyard_stroll",
    name: "庭院观景长椅",
    description: "绿植花箱环绕的户外长椅，开启庭院漫步并回顾人生原则与决策。",
    category: "core",
    surfaceType: "floor",
    widthCells: 4,
    depthCells: 2,
    heightM: 0.95,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: true,
    zoneId: "courtyard_stroll",
    interactLocalOffset: [0, 0.75],
    interactFacingOffset: 0,
    boyAnim: "Stroll",
  },

  // ── 初始免费精装装饰（7 种共 8 件）──
  {
    itemKey: "decor_checker_rug",
    name: "蓝白棋盘格地毯",
    description: "柔和编织的蓝白棋盘格客厅地毯，可自由踩踏穿过。",
    category: "decor",
    surfaceType: "floor",
    widthCells: 4,
    depthCells: 3,
    heightM: 0.04,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: false,
    walkable: true,
  },
  {
    itemKey: "wall_cork_board",
    name: "床头软木日程墙板",
    description: "贴满便签与日常目标卡的暖木软木板，可吸附于室内墙面。",
    category: "wall",
    surfaceType: "wall",
    widthCells: 2,
    depthCells: 1,
    heightM: 0.9,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: false,
  },
  {
    itemKey: "decor_window_tree",
    name: "窗边积木绿植树",
    description: "概念图同款翠绿层叠方块盆栽小树，为房间带来自然生机。",
    category: "plant",
    surfaceType: "floor",
    widthCells: 1,
    depthCells: 1,
    heightM: 1.45,
    priceGold: 0,
    starterQuantity: 2,
    isCoreFurniture: false,
  },
  {
    itemKey: "surface_cube_lamp",
    name: "茶几暖光方块灯",
    description: "入夜自动点亮的温馨方块小夜灯，可摆放在床头矮柜或茶几台面上。",
    category: "lighting",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.36,
    priceGold: 0,
    starterQuantity: 2,
    isCoreFurniture: false,
  },
  {
    itemKey: "surface_book_stack",
    name: "桌面精装书堆",
    description: "叠放整齐的彩色精装笔记与参考书，点缀桌面学习氛围。",
    category: "decor",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.28,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: false,
  },
  {
    itemKey: "wall_pixel_art",
    name: "墙面像素挂画",
    description: "极简像素风渐变插画框，点亮室内墙面留白。",
    category: "wall",
    surfaceType: "wall",
    widthCells: 2,
    depthCells: 1,
    heightM: 0.75,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: false,
  },
  {
    itemKey: "decor_shiba_cushion",
    name: "小狗休息软垫",
    description: "柔软暖橘条纹宠物软垫，可踩踏且小柯基/小柴犬伙伴常来这里打盹。",
    category: "pet",
    surfaceType: "floor",
    widthCells: 2,
    depthCells: 2,
    heightM: 0.12,
    priceGold: 0,
    starterQuantity: 1,
    isCoreFurniture: false,
    walkable: true,
    boyAnim: "PetDog",
  },

  // ── 金币家居商店好物（16 件，覆盖 floor / surface / wall 三层）──
  {
    itemKey: "surface_gramophone",
    name: "复古留声机",
    description: "黄铜喇叭与黑胶唱盘摆件，为书桌或茶几增添爵士氛围。",
    category: "decor",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.45,
    priceGold: 180,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "surface_gold_bank",
    name: "招财小金库",
    description: "积木风金色储蓄金库摆件，守护每一次自律攒下的金币。",
    category: "decor",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.35,
    priceGold: 150,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "surface_bonsai",
    name: "迎客松盆景",
    description: "青瓷花盆栽种的体素松柏小盆景，静心伴读。",
    category: "plant",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.42,
    priceGold: 120,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "decor_monstera",
    name: "龟背竹大盆栽",
    description: "宽叶积木龟背竹落地绿植，装点室内落地窗角落。",
    category: "plant",
    surfaceType: "floor",
    widthCells: 1,
    depthCells: 1,
    heightM: 1.15,
    priceGold: 160,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "surface_coffee_set",
    name: "手冲咖啡杯组",
    description: "原木托盘配手冲壶与拉花马克杯，专注时刻的能量补给。",
    category: "decor",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.24,
    priceGold: 80,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "surface_mecha_figure",
    name: "积木机甲手办",
    description: "白蓝金涂装体素机甲收藏模型，摆在工作台超有成就感。",
    category: "decor",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.4,
    priceGold: 220,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "surface_trophy",
    name: "金色荣誉奖杯",
    description: "刻有目标星徽的黄金奖杯，致敬每一个达成的里程碑。",
    category: "decor",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.38,
    priceGold: 260,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "surface_cat_pillow",
    name: "奶油猫咪抱枕",
    description: "软萌积木猫耳抱枕，放上沙发茶几或床头柜都治愈。",
    category: "decor",
    surfaceType: "surface",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.28,
    priceGold: 95,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "decor_round_rug",
    name: "圆形编织地毯",
    description: "暖米色同心圆羊毛地毯，踩上去柔软静音不挡路。",
    category: "decor",
    surfaceType: "floor",
    widthCells: 3,
    depthCells: 3,
    heightM: 0.04,
    priceGold: 140,
    starterQuantity: 0,
    isCoreFurniture: false,
    walkable: true,
  },
  {
    itemKey: "decor_floor_lamp",
    name: "暖光落地阅读灯",
    description: "修长原木灯架配暖黄灯罩，夜间自动照亮沙发阅读角。",
    category: "lighting",
    surfaceType: "floor",
    widthCells: 1,
    depthCells: 1,
    heightM: 1.65,
    priceGold: 210,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "wall_pixel_clock",
    name: "像素挂钟",
    description: "极简积木指针壁挂时钟，提醒每一次番茄钟与作息节奏。",
    category: "wall",
    surfaceType: "wall",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.45,
    priceGold: 110,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "wall_photo_grid",
    name: "旅行照片墙",
    description: "四格拼贴拍立得回忆墙框，装下生活高光瞬间。",
    category: "wall",
    surfaceType: "wall",
    widthCells: 2,
    depthCells: 1,
    heightM: 0.8,
    priceGold: 150,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "decor_dog_bowl",
    name: "小狗双格食盆",
    description: "陶瓷水碗与狗粮碗组合，让小柯基/小柴犬伙伴每天元气满满。",
    category: "pet",
    surfaceType: "floor",
    widthCells: 1,
    depthCells: 1,
    heightM: 0.18,
    priceGold: 75,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "decor_garden_fountain",
    name: "庭院积木小喷泉",
    description: "石砌双层流水庭院小喷泉，庭院漫步时的清凉伴奏。",
    category: "outdoor",
    surfaceType: "floor",
    widthCells: 2,
    depthCells: 2,
    heightM: 1.05,
    priceGold: 320,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "decor_flower_rack",
    name: "户外阶梯花架",
    description: "三层原木花架摆满向日葵与风信子，适合户外庭院与窗边。",
    category: "outdoor",
    surfaceType: "floor",
    widthCells: 2,
    depthCells: 1,
    heightM: 1.1,
    priceGold: 190,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
  {
    itemKey: "decor_telescope",
    name: "天文望远镜",
    description: "黄铜镜筒落地观星望远镜，夜晚透过落地窗或庭院仰望星空。",
    category: "outdoor",
    surfaceType: "floor",
    widthCells: 1,
    depthCells: 1,
    heightM: 1.35,
    priceGold: 280,
    starterQuantity: 0,
    isCoreFurniture: false,
  },
] as const;

export const HOME_ITEM_BY_KEY: Record<string, HomeItemDef> = HOME_ITEM_CATALOG.reduce(
  (acc, item) => {
    acc[item.itemKey] = item;
    return acc;
  },
  {} as Record<string, HomeItemDef>,
);

export function getHomeItemDef(itemKey: string): HomeItemDef | undefined {
  return HOME_ITEM_BY_KEY[itemKey];
}

export function createDefaultHomeLayout(): HomePlacementDTO[] {
  return [
    // 7 大核心功能区主家具（在宽敞的 22x22 室内网格中舒展排布）
    {
      instanceId: "core-desk-study",
      itemKey: "core_desk_study",
      isCoreFurniture: true,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 13,
      gridY: 0,
      gridZ: 11,
      rotation: 0,
    },
    {
      instanceId: "core-finance-desk",
      itemKey: "core_finance_desk",
      isCoreFurniture: true,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 2,
      gridY: 0,
      gridZ: 11,
      rotation: 0,
    },
    {
      instanceId: "core-bookshelf-notes",
      itemKey: "core_bookshelf_notes",
      isCoreFurniture: true,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 19,
      gridY: 0,
      gridZ: 15,
      rotation: 270,
    },
    {
      instanceId: "core-lounge-sofa",
      itemKey: "core_lounge_sofa",
      isCoreFurniture: true,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 14,
      gridY: 0,
      gridZ: 22,
      rotation: 270,
    },
    {
      instanceId: "core-sleep-bed",
      itemKey: "core_sleep_bed",
      isCoreFurniture: true,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 1,
      gridY: 0,
      gridZ: 20,
      rotation: 90,
    },
    {
      instanceId: "core-courtyard-workout",
      itemKey: "core_courtyard_workout",
      isCoreFurniture: true,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 1,
      gridY: 0,
      gridZ: 4,
      rotation: 0,
    },
    {
      instanceId: "core-courtyard-stroll",
      itemKey: "core_courtyard_stroll",
      isCoreFurniture: true,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 13,
      gridY: 0,
      gridZ: 3,
      rotation: 0,
    },

    // 初始精装地面装饰
    {
      instanceId: "starter-checker-rug",
      itemKey: "decor_checker_rug",
      isCoreFurniture: false,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 8,
      gridY: 0,
      gridZ: 19,
      rotation: 0,
    },
    {
      instanceId: "starter-shiba-cushion",
      itemKey: "decor_shiba_cushion",
      isCoreFurniture: false,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 2,
      gridY: 0,
      gridZ: 26,
      rotation: 0,
    },
    {
      instanceId: "starter-window-tree-left",
      itemKey: "decor_window_tree",
      isCoreFurniture: false,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 0,
      gridY: 0,
      gridZ: 11,
      rotation: 0,
    },
    {
      instanceId: "starter-window-tree-right",
      itemKey: "decor_window_tree",
      isCoreFurniture: false,
      surfaceType: "floor",
      parentInstanceId: null,
      gridX: 11,
      gridY: 0,
      gridZ: 11,
      rotation: 0,
    },

    // 初始桌面承载摆件（客厅茶几方块灯 + 床头矮柜方块灯 + 书桌右侧书堆）
    {
      instanceId: "starter-cube-lamp",
      itemKey: "surface_cube_lamp",
      isCoreFurniture: false,
      surfaceType: "surface",
      parentInstanceId: "core-lounge-sofa",
      gridX: 2,
      gridY: 0,
      gridZ: 2,
      rotation: 0,
    },
    {
      instanceId: "starter-cube-lamp-bed",
      itemKey: "surface_cube_lamp",
      isCoreFurniture: false,
      surfaceType: "surface",
      parentInstanceId: "core-sleep-bed",
      gridX: 3,
      gridY: 0,
      gridZ: 0,
      rotation: 0,
    },
    {
      instanceId: "starter-book-stack",
      itemKey: "surface_book_stack",
      isCoreFurniture: false,
      surfaceType: "surface",
      parentInstanceId: "core-desk-study",
      gridX: 4,
      gridY: 0,
      gridZ: 0,
      rotation: 0,
    },

    // 初始墙面装饰
    {
      instanceId: "starter-cork-board",
      itemKey: "wall_cork_board",
      isCoreFurniture: false,
      surfaceType: "wall",
      parentInstanceId: null,
      gridX: 0,
      gridY: 3,
      gridZ: 20,
      rotation: 90,
    },
    {
      instanceId: "starter-pixel-art",
      itemKey: "wall_pixel_art",
      isCoreFurniture: false,
      surfaceType: "wall",
      parentInstanceId: null,
      gridX: 14,
      gridY: 3,
      gridZ: INDOOR_START_ROW,
      rotation: 0,
    },
  ];
}

export function createDefaultHomeStarterInventory(
  unlockedAt = new Date().toISOString(),
  placements: HomePlacementDTO[] = createDefaultHomeLayout(),
): OwnedHomeItemDTO[] {
  const placedCountByKey = new Map<string, number>();
  for (const p of placements) {
    placedCountByKey.set(p.itemKey, (placedCountByKey.get(p.itemKey) ?? 0) + 1);
  }
  return HOME_ITEM_CATALOG.filter((item) => item.starterQuantity > 0).map((item) => ({
    itemKey: item.itemKey,
    quantity: item.starterQuantity,
    placedCount: placedCountByKey.get(item.itemKey) ?? 0,
    unlockedAt,
  }));
}

export function getRotatedFootprint(
  widthCells: number,
  depthCells: number,
  rotation: HomeRotation,
): { rotatedWidthCells: number; rotatedDepthCells: number } {
  if (rotation === 90 || rotation === 270) {
    return { rotatedWidthCells: depthCells, rotatedDepthCells: widthCells };
  }
  return { rotatedWidthCells: widthCells, rotatedDepthCells: depthCells };
}

export function gridToWorldCenter(
  gridX: number,
  gridZ: number,
  widthCells: number,
  depthCells: number,
  rotation: HomeRotation,
): [number, number] {
  const { rotatedWidthCells, rotatedDepthCells } = getRotatedFootprint(
    widthCells,
    depthCells,
    rotation,
  );
  const worldX = WORLD_MIN_X + (gridX + rotatedWidthCells / 2) * CELL_SIZE;
  const worldZ = WORLD_MIN_Z + (gridZ + rotatedDepthCells / 2) * CELL_SIZE;
  return [worldX, worldZ];
}

export function worldToGridCell(
  worldX: number,
  worldZ: number,
): { gridX: number; gridZ: number } {
  const rawX = Math.floor((worldX - WORLD_MIN_X) / CELL_SIZE);
  const rawZ = Math.floor((worldZ - WORLD_MIN_Z) / CELL_SIZE);
  return {
    gridX: Math.max(0, Math.min(GRID_COLS - 1, rawX)),
    gridZ: Math.max(0, Math.min(GRID_ROWS - 1, rawZ)),
  };
}

function rotateLocalXZ(localX: number, localZ: number, rotationY: number): [number, number] {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  return [localX * cos + localZ * sin, -localX * sin + localZ * cos];
}

export interface PlacementWorldTransform {
  position: [number, number, number];
  rotationY: number;
  rotatedWidthCells: number;
  rotatedDepthCells: number;
}

export function placementToWorldTransform(
  placement: HomePlacementDTO,
  allPlacements: HomePlacementDTO[] = [],
  visited: Set<string> = new Set(),
): PlacementWorldTransform {
  const def = getHomeItemDef(placement.itemKey);
  const widthCells = def?.widthCells ?? 1;
  const depthCells = def?.depthCells ?? 1;
  const { rotatedWidthCells, rotatedDepthCells } = getRotatedFootprint(
    widthCells,
    depthCells,
    placement.rotation,
  );

  if (placement.surfaceType === "surface" && placement.parentInstanceId) {
    if (!visited.has(placement.instanceId)) {
      const parent = allPlacements.find((item) => item.instanceId === placement.parentInstanceId);
      const parentDef = parent ? getHomeItemDef(parent.itemKey) : undefined;
      if (parent && parentDef) {
        visited.add(placement.instanceId);
        const parentTransform = placementToWorldTransform(parent, allPlacements, visited);
        let localX =
          (placement.gridX + rotatedWidthCells / 2 - parentDef.widthCells / 2) * CELL_SIZE;
        let localZ =
          (placement.gridZ + rotatedDepthCells / 2 - parentDef.depthCells / 2) * CELL_SIZE;

        // Align multi-zone core furniture host surfaces to their physical nightstand / coffee table tops
        if (
          parent.itemKey === "core_sleep_bed" &&
          placement.gridX === 3 &&
          rotatedWidthCells === 1 &&
          rotatedDepthCells === 1
        ) {
          if (placement.gridZ === 0) {
            localX = 0.635;
            localZ = -0.82;
          } else if (placement.gridZ === 1) {
            localX = 0.635;
            localZ = -0.68;
          }
        } else if (parent.itemKey === "core_lounge_sofa" && rotatedDepthCells === 1) {
          if (placement.gridZ === 2) {
            localZ = 0.495;
          } else if (placement.gridZ === 3) {
            localZ = 0.66;
          }
        }

        const [dx, dz] = rotateLocalXZ(localX, localZ, parentTransform.rotationY);
        const surfaceHeight = parentDef.supportedSurfaceHeightM ?? 0.75;
        const combinedRot = (((parent.rotation + placement.rotation) % 360) as HomeRotation);
        const worldFootprint = getRotatedFootprint(widthCells, depthCells, combinedRot);
        return {
          position: [
            parentTransform.position[0] + dx,
            parentTransform.position[1] + surfaceHeight + placement.gridY * CELL_SIZE,
            parentTransform.position[2] + dz,
          ],
          rotationY: (combinedRot * Math.PI) / 180,
          rotatedWidthCells: worldFootprint.rotatedWidthCells,
          rotatedDepthCells: worldFootprint.rotatedDepthCells,
        };
      }
    }
  }

  if (placement.surfaceType === "wall") {
    const wallInset = 0.05;
    const worldY = placement.gridY * CELL_SIZE;
    if (placement.rotation === 90) {
      // West wall (x = -4.0, faces +X)
      const worldX = WORLD_MIN_X + wallInset;
      const worldZ = WORLD_MIN_Z + (placement.gridZ + widthCells / 2) * CELL_SIZE;
      return {
        position: [worldX, worldY, worldZ],
        rotationY: Math.PI / 2,
        rotatedWidthCells,
        rotatedDepthCells,
      };
    }
    if (placement.rotation === 270) {
      // East wall (x = +4.0, faces -X)
      const worldX = -WORLD_MIN_X - wallInset;
      const worldZ = WORLD_MIN_Z + (placement.gridZ + widthCells / 2) * CELL_SIZE;
      return {
        position: [worldX, worldY, worldZ],
        rotationY: (3 * Math.PI) / 2,
        rotatedWidthCells,
        rotatedDepthCells,
      };
    }
    if (placement.rotation === 180) {
      // South wall (z = +6.5, faces -Z)
      const worldX = WORLD_MIN_X + (placement.gridX + widthCells / 2) * CELL_SIZE;
      const worldZ = -WORLD_MIN_Z - wallInset;
      return {
        position: [worldX, worldY, worldZ],
        rotationY: Math.PI,
        rotatedWidthCells,
        rotatedDepthCells,
      };
    }
    // North partition wall (z = -1.5, faces +Z)
    const worldX = WORLD_MIN_X + (placement.gridX + widthCells / 2) * CELL_SIZE;
    const worldZ = INDOOR_NORTH_WALL_Z + wallInset;
    return {
      position: [worldX, worldY, worldZ],
      rotationY: 0,
      rotatedWidthCells,
      rotatedDepthCells,
    };
  }

  const [worldX, worldZ] = gridToWorldCenter(
    placement.gridX,
    placement.gridZ,
    widthCells,
    depthCells,
    placement.rotation,
  );
  return {
    position: [worldX, placement.gridY * CELL_SIZE, worldZ],
    rotationY: (placement.rotation * Math.PI) / 180,
    rotatedWidthCells,
    rotatedDepthCells,
  };
}

export interface InteractAnchorResult {
  worldX: number;
  worldZ: number;
  targetGridX: number;
  targetGridZ: number;
  facingY: number;
  zoneId: HomeZoneId | null;
  boyAnim: BoyAnimState;
}

export function computeInteractAnchor(
  placement: HomePlacementDTO,
  allPlacements: HomePlacementDTO[] = [],
): InteractAnchorResult {
  const def = getHomeItemDef(placement.itemKey);
  const transform = placementToWorldTransform(placement, allPlacements);
  const [localOffX, localOffZ] = def?.interactLocalOffset ?? [0, 0.75];
  const [dx, dz] = rotateLocalXZ(localOffX, localOffZ, transform.rotationY);
  const rawWorldX = transform.position[0] + dx;
  const rawWorldZ = transform.position[2] + dz;
  const margin = CELL_SIZE * 0.5;
  const worldX = Math.max(WORLD_MIN_X + margin, Math.min(-WORLD_MIN_X - margin, rawWorldX));
  const worldZ = Math.max(WORLD_MIN_Z + margin, Math.min(-WORLD_MIN_Z - margin, rawWorldZ));
  const { gridX: targetGridX, gridZ: targetGridZ } = worldToGridCell(worldX, worldZ);
  const facingOffset = def?.interactFacingOffset ?? Math.PI;
  const twoPi = Math.PI * 2;
  const facingY = (((transform.rotationY + facingOffset) % twoPi) + twoPi) % twoPi;

  return {
    worldX,
    worldZ,
    targetGridX,
    targetGridZ,
    facingY,
    zoneId: def?.zoneId ?? null,
    boyAnim: def?.boyAnim ?? "Idle",
  };
}

export interface ZoneActionPose {
  zoneId: HomeZoneId | null;
  boyAnim: BoyAnimState;
  approachWorldX: number;
  approachWorldZ: number;
  approachGridX: number;
  approachGridZ: number;
  actionWorldX: number;
  actionWorldY: number;
  actionWorldZ: number;
  actionFacingY: number;
  hideBackpack: boolean;
  showHeadphones: boolean;
  showHeldBook: boolean;
}

interface ZoneLocalPoseSpec {
  approachLocal: [number, number];
  actionLocal: [number, number, number];
  actionFacingOffset: number;
  hideBackpack: boolean;
  showHeadphones: boolean;
  showHeldBook: boolean;
}

const ZONE_LOCAL_POSE_SPECS: Record<string, ZoneLocalPoseSpec> = {
  core_desk_study: {
    approachLocal: [-0.18, 1.08],
    actionLocal: [-0.18, 0.0, 0.42],
    actionFacingOffset: Math.PI,
    hideBackpack: true,
    showHeadphones: true,
    showHeldBook: false,
  },
  core_lounge_sofa: {
    approachLocal: [-0.98, 0.05],
    actionLocal: [-0.38, 0.0, -0.34],
    actionFacingOffset: 0,
    hideBackpack: true,
    showHeadphones: false,
    showHeldBook: true,
  },
  core_sleep_bed: {
    approachLocal: [0.95, 0.15],
    actionLocal: [-0.26, 0.48, 0.14],
    actionFacingOffset: Math.PI,
    hideBackpack: true,
    showHeadphones: false,
    showHeldBook: false,
  },
  core_courtyard_workout: {
    approachLocal: [-0.32, 0.65],
    actionLocal: [-0.32, 0.068, 0.06],
    actionFacingOffset: Math.PI,
    hideBackpack: true,
    showHeadphones: true,
    showHeldBook: false,
  },
  core_finance_desk: {
    approachLocal: [0, 0.8],
    actionLocal: [0, 0, 0.68],
    actionFacingOffset: Math.PI,
    hideBackpack: false,
    showHeadphones: false,
    showHeldBook: false,
  },
  core_bookshelf_notes: {
    approachLocal: [0, 0.8],
    actionLocal: [0, 0, 0.7],
    actionFacingOffset: Math.PI,
    hideBackpack: false,
    showHeadphones: false,
    showHeldBook: true,
  },
  core_courtyard_stroll: {
    approachLocal: [0, 0.75],
    actionLocal: [0, 0, 0.06],
    actionFacingOffset: 0,
    hideBackpack: true,
    showHeadphones: false,
    showHeldBook: false,
  },
};

function resolveWalkableApproachCell(
  approachWorldX: number,
  approachWorldZ: number,
  placement: HomePlacementDTO,
  allPlacements: HomePlacementDTO[],
): { gridX: number; gridZ: number } {
  const rawCell = worldToGridCell(approachWorldX, approachWorldZ);
  const def = getHomeItemDef(placement.itemKey);
  const walkable =
    allPlacements.length > 0
      ? buildWalkabilityGrid(allPlacements)
      : buildWalkabilityGrid([placement]);

  if (walkable[rawCell.gridZ]?.[rawCell.gridX]) {
    return rawCell;
  }

  // If approachWorld lies just inside the furniture's grid footprint (e.g. -0.98 on 4x4 sofa),
  // pick the closest walkable adjacent cell outside the furniture footprint.
  let bestCell = rawCell;
  let bestDistSq = Infinity;
  const maxR = 3;
  for (let dz = -maxR; dz <= maxR; dz++) {
    for (let dx = -maxR; dx <= maxR; dx++) {
      const gx = rawCell.gridX + dx;
      const gz = rawCell.gridZ + dz;
      if (gx < 0 || gx >= GRID_COLS || gz < 0 || gz >= GRID_ROWS) continue;
      if (!walkable[gz]?.[gx]) continue;
      // Do not snap across the North glass partition wall
      if (
        (rawCell.gridZ < INDOOR_START_ROW && gz >= INDOOR_START_ROW) ||
        (rawCell.gridZ >= INDOOR_START_ROW && gz < INDOOR_START_ROW)
      ) {
        continue;
      }
      const cx = WORLD_MIN_X + (gx + 0.5) * CELL_SIZE;
      const cz = WORLD_MIN_Z + (gz + 0.5) * CELL_SIZE;
      const distSq = (cx - approachWorldX) ** 2 + (cz - approachWorldZ) ** 2;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestCell = { gridX: gx, gridZ: gz };
      }
    }
  }

  // Fallback if no allPlacements walkable cell found (e.g. surrounded in a synthetic test)
  if (bestDistSq === Infinity && def && !def.walkable) {
    return rawCell;
  }
  return bestCell;
}

export function computeZoneActionPose(
  placement: HomePlacementDTO,
  allPlacements: HomePlacementDTO[] = [],
): ZoneActionPose {
  const def = getHomeItemDef(placement.itemKey);
  const transform = placementToWorldTransform(placement, allPlacements);
  const spec = ZONE_LOCAL_POSE_SPECS[placement.itemKey];
  const margin = CELL_SIZE * 0.5;
  const twoPi = Math.PI * 2;
  const clampWorldX = (wx: number) =>
    Math.max(WORLD_MIN_X + margin, Math.min(-WORLD_MIN_X - margin, wx));
  const clampWorldZ = (wz: number) =>
    Math.max(WORLD_MIN_Z + margin, Math.min(-WORLD_MIN_Z - margin, wz));

  if (!spec) {
    const fallbackAnchor = computeInteractAnchor(placement, allPlacements);
    return {
      zoneId: fallbackAnchor.zoneId,
      boyAnim: fallbackAnchor.boyAnim,
      approachWorldX: fallbackAnchor.worldX,
      approachWorldZ: fallbackAnchor.worldZ,
      approachGridX: fallbackAnchor.targetGridX,
      approachGridZ: fallbackAnchor.targetGridZ,
      actionWorldX: fallbackAnchor.worldX,
      actionWorldY: transform.position[1],
      actionWorldZ: fallbackAnchor.worldZ,
      actionFacingY: fallbackAnchor.facingY,
      hideBackpack: false,
      showHeadphones: false,
      showHeldBook: false,
    };
  }

  const [appDx, appDz] = rotateLocalXZ(
    spec.approachLocal[0],
    spec.approachLocal[1],
    transform.rotationY,
  );
  const approachWorldX = clampWorldX(transform.position[0] + appDx);
  const approachWorldZ = clampWorldZ(transform.position[2] + appDz);
  const approachCell = resolveWalkableApproachCell(
    approachWorldX,
    approachWorldZ,
    placement,
    allPlacements,
  );

  const [actDx, actDz] = rotateLocalXZ(
    spec.actionLocal[0],
    spec.actionLocal[2],
    transform.rotationY,
  );
  const actionWorldX = clampWorldX(transform.position[0] + actDx);
  const actionWorldY = transform.position[1] + spec.actionLocal[1];
  const actionWorldZ = clampWorldZ(transform.position[2] + actDz);
  const actionFacingY =
    (((transform.rotationY + spec.actionFacingOffset) % twoPi) + twoPi) % twoPi;

  return {
    zoneId: def?.zoneId ?? null,
    boyAnim: def?.boyAnim ?? "Idle",
    approachWorldX,
    approachWorldZ,
    approachGridX: approachCell.gridX,
    approachGridZ: approachCell.gridZ,
    actionWorldX,
    actionWorldY,
    actionWorldZ,
    actionFacingY,
    hideBackpack: spec.hideBackpack,
    showHeadphones: spec.showHeadphones,
    showHeldBook: spec.showHeldBook,
  };
}

export function buildWalkabilityGrid(placements: HomePlacementDTO[]): boolean[][] {
  const grid: boolean[][] = Array.from({ length: GRID_ROWS }, () =>
    Array.from({ length: GRID_COLS }, () => true),
  );

  for (const placement of placements) {
    if (placement.surfaceType !== "floor") continue;
    const def = getHomeItemDef(placement.itemKey);
    if (def?.walkable) continue;
    const widthCells = def?.widthCells ?? 1;
    const depthCells = def?.depthCells ?? 1;
    const { rotatedWidthCells, rotatedDepthCells } = getRotatedFootprint(
      widthCells,
      depthCells,
      placement.rotation,
    );
    for (let z = placement.gridZ; z < placement.gridZ + rotatedDepthCells; z++) {
      if (z < 0 || z >= GRID_ROWS) continue;
      for (let x = placement.gridX; x < placement.gridX + rotatedWidthCells; x++) {
        if (x < 0 || x >= GRID_COLS) continue;
        grid[z][x] = false;
      }
    }
  }

  return grid;
}

export function isPartitionWallBlocked(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): boolean {
  const crossesPartition =
    (fromZ === INDOOR_START_ROW - 1 && toZ === INDOOR_START_ROW) ||
    (fromZ === INDOOR_START_ROW && toZ === INDOOR_START_ROW - 1);
  if (!crossesPartition) return false;
  const fromInDoor = fromX >= DOORWAY_BOUNDS.minX && fromX <= DOORWAY_BOUNDS.maxX;
  const toInDoor = toX >= DOORWAY_BOUNDS.minX && toX <= DOORWAY_BOUNDS.maxX;
  return !(fromInDoor && toInDoor);
}

export function canStepBetweenCells(
  walkable: boolean[][],
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): boolean {
  if (toX < 0 || toX >= GRID_COLS || toZ < 0 || toZ >= GRID_ROWS) return false;
  if (!walkable[toZ]?.[toX]) return false;
  if (isPartitionWallBlocked(fromX, fromZ, toX, toZ)) return false;

  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (dx !== 0 && dz !== 0) {
    // Strictly forbid diagonal corner-cutting across blocked cells or glass wall corners
    if (!walkable[fromZ]?.[toX] || !walkable[toZ]?.[fromX]) return false;
    if (isPartitionWallBlocked(fromX, fromZ, toX, fromZ)) return false;
    if (isPartitionWallBlocked(fromX, fromZ, fromX, toZ)) return false;
  }
  return true;
}

export interface GridPathWaypoint {
  gridX: number;
  gridZ: number;
  worldX: number;
  worldZ: number;
}

function cellToWorldCenter(gridX: number, gridZ: number): [number, number] {
  return [
    WORLD_MIN_X + (gridX + 0.5) * CELL_SIZE,
    WORLD_MIN_Z + (gridZ + 0.5) * CELL_SIZE,
  ];
}

function clampCell(cell: { gridX: number; gridZ: number }): { gridX: number; gridZ: number } {
  return {
    gridX: Math.max(0, Math.min(GRID_COLS - 1, Math.round(cell.gridX))),
    gridZ: Math.max(0, Math.min(GRID_ROWS - 1, Math.round(cell.gridZ))),
  };
}

function findNearestWalkableCell(
  walkable: boolean[][],
  origin: { gridX: number; gridZ: number },
  reference: { gridX: number; gridZ: number },
  maxRadius = 6,
): { gridX: number; gridZ: number } | null {
  if (walkable[origin.gridZ]?.[origin.gridX]) return origin;
  let best: { gridX: number; gridZ: number } | null = null;
  let bestDistSq = Infinity;
  let bestRefDistSq = Infinity;

  for (let r = 1; r <= maxRadius; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = origin.gridX + dx;
        const nz = origin.gridZ + dz;
        if (nx < 0 || nx >= GRID_COLS || nz < 0 || nz >= GRID_ROWS) continue;
        if (!walkable[nz]?.[nx]) continue;
        // Avoid snapping through the partition glass wall unless origin & candidate are on same side or doorway
        if (
          (origin.gridZ < INDOOR_START_ROW && nz >= INDOOR_START_ROW && (nx < DOORWAY_BOUNDS.minX || nx > DOORWAY_BOUNDS.maxX)) ||
          (origin.gridZ >= INDOOR_START_ROW && nz < INDOOR_START_ROW && (nx < DOORWAY_BOUNDS.minX || nx > DOORWAY_BOUNDS.maxX))
        ) {
          continue;
        }
        const distSq = dx * dx + dz * dz;
        const refDistSq = (nx - reference.gridX) ** 2 + (nz - reference.gridZ) ** 2;
        if (
          distSq < bestDistSq ||
          (distSq === bestDistSq && refDistSq < bestRefDistSq)
        ) {
          best = { gridX: nx, gridZ: nz };
          bestDistSq = distSq;
          bestRefDistSq = refDistSq;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

const NEIGHBOR_DIRS: ReadonlyArray<[number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

export function findGridPathAStar(
  walkable: boolean[][],
  startCell: { gridX: number; gridZ: number },
  goalCell: { gridX: number; gridZ: number },
): GridPathWaypoint[] {
  const clampedStart = clampCell(startCell);
  const clampedGoal = clampCell(goalCell);

  const resolvedGoal = findNearestWalkableCell(walkable, clampedGoal, clampedStart);
  if (!resolvedGoal) return [];

  const resolvedStart = walkable[clampedStart.gridZ]?.[clampedStart.gridX]
    ? clampedStart
    : findNearestWalkableCell(walkable, clampedStart, resolvedGoal, 2);
  if (!resolvedStart) return [];

  if (
    resolvedStart.gridX === resolvedGoal.gridX &&
    resolvedStart.gridZ === resolvedGoal.gridZ
  ) {
    return [];
  }

  const totalCells = GRID_COLS * GRID_ROWS;
  const gScore = new Float64Array(totalCells).fill(Infinity);
  const fScore = new Float64Array(totalCells).fill(Infinity);
  const cameFrom = new Int32Array(totalCells).fill(-1);
  const closed = new Uint8Array(totalCells);
  const inOpen = new Uint8Array(totalCells);

  const idxOf = (x: number, z: number) => z * GRID_COLS + x;
  const heuristic = (x: number, z: number) => {
    const dx = Math.abs(x - resolvedGoal.gridX);
    const dz = Math.abs(z - resolvedGoal.gridZ);
    // Octile distance heuristic
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  };

  const startIdx = idxOf(resolvedStart.gridX, resolvedStart.gridZ);
  const goalIdx = idxOf(resolvedGoal.gridX, resolvedGoal.gridZ);

  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(resolvedStart.gridX, resolvedStart.gridZ);
  const openList: number[] = [startIdx];
  inOpen[startIdx] = 1;

  while (openList.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < openList.length; i++) {
      if (fScore[openList[i]] < fScore[openList[bestPos]]) {
        bestPos = i;
      }
    }
    const currentIdx = openList[bestPos];
    openList.splice(bestPos, 1);
    inOpen[currentIdx] = 0;

    if (currentIdx === goalIdx) {
      const pathIndices: number[] = [];
      let cursor = currentIdx;
      while (cursor !== -1 && cursor !== startIdx) {
        pathIndices.push(cursor);
        cursor = cameFrom[cursor];
      }
      pathIndices.reverse();
      return pathIndices.map((idx) => {
        const gridX = idx % GRID_COLS;
        const gridZ = Math.floor(idx / GRID_COLS);
        const [worldX, worldZ] = cellToWorldCenter(gridX, gridZ);
        return { gridX, gridZ, worldX, worldZ };
      });
    }

    closed[currentIdx] = 1;
    const cx = currentIdx % GRID_COLS;
    const cz = Math.floor(currentIdx / GRID_COLS);

    for (const [dx, dz, stepCost] of NEIGHBOR_DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nx >= GRID_COLS || nz < 0 || nz >= GRID_ROWS) continue;
      const neighborIdx = idxOf(nx, nz);
      if (closed[neighborIdx]) continue;
      if (!canStepBetweenCells(walkable, cx, cz, nx, nz)) continue;

      const tentativeG = gScore[currentIdx] + stepCost;
      if (tentativeG < gScore[neighborIdx]) {
        cameFrom[neighborIdx] = currentIdx;
        gScore[neighborIdx] = tentativeG;
        fScore[neighborIdx] = tentativeG + heuristic(nx, nz);
        if (!inOpen[neighborIdx]) {
          openList.push(neighborIdx);
          inOpen[neighborIdx] = 1;
        }
      }
    }
  }

  return [];
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export interface PlacementValidationResult {
  valid: boolean;
  reason?: string;
}

export function validatePlacementCandidate(
  candidate: HomePlacementDTO,
  existingPlacements: HomePlacementDTO[],
  ignoreInstanceId?: string,
): PlacementValidationResult {
  const def = getHomeItemDef(candidate.itemKey);
  if (!def) {
    return { valid: false, reason: `未知家居物品：${candidate.itemKey}` };
  }
  if (candidate.surfaceType !== def.surfaceType) {
    return { valid: false, reason: `${def.name} 必须放置在 ${def.surfaceType} 层级` };
  }

  const others = existingPlacements.filter((p) => p.instanceId !== ignoreInstanceId);
  const { rotatedWidthCells, rotatedDepthCells } = getRotatedFootprint(
    def.widthCells,
    def.depthCells,
    candidate.rotation,
  );

  if (candidate.surfaceType === "floor") {
    if (candidate.parentInstanceId !== null) {
      return { valid: false, reason: "地面家具不能绑定宿主家具" };
    }
    if (candidate.gridY !== 0) {
      return { valid: false, reason: "地面家具必须位于地面层（gridY = 0）" };
    }
    if (
      candidate.gridX < 0 ||
      candidate.gridZ < 0 ||
      candidate.gridX + rotatedWidthCells > GRID_COLS ||
      candidate.gridZ + rotatedDepthCells > GRID_ROWS
    ) {
      return { valid: false, reason: "超出房间或庭院网格边界" };
    }
    if (
      candidate.gridZ < INDOOR_START_ROW &&
      candidate.gridZ + rotatedDepthCells > INDOOR_START_ROW
    ) {
      return { valid: false, reason: "不能横跨室内外落地窗隔断墙" };
    }

    const overlapsDoorway =
      rangesOverlap(
        candidate.gridX,
        candidate.gridX + rotatedWidthCells,
        DOORWAY_BOUNDS.minX,
        DOORWAY_BOUNDS.maxX + 1,
      ) &&
      rangesOverlap(
        candidate.gridZ,
        candidate.gridZ + rotatedDepthCells,
        DOORWAY_BOUNDS.minZ,
        DOORWAY_BOUNDS.maxZ + 1,
      );
    if (overlapsDoorway) {
      return { valid: false, reason: "不能堵塞室内外落地玻璃门通道" };
    }

    for (const other of others) {
      if (other.surfaceType !== "floor") continue;
      const otherDef = getHomeItemDef(other.itemKey);
      // Allow solid floor furniture to sit freely on top of flat walkable rugs/mats
      if (Boolean(def.walkable) !== Boolean(otherDef?.walkable)) continue;
      const otherSize = getRotatedFootprint(
        otherDef?.widthCells ?? 1,
        otherDef?.depthCells ?? 1,
        other.rotation,
      );
      const overlapX = rangesOverlap(
        candidate.gridX,
        candidate.gridX + rotatedWidthCells,
        other.gridX,
        other.gridX + otherSize.rotatedWidthCells,
      );
      const overlapZ = rangesOverlap(
        candidate.gridZ,
        candidate.gridZ + rotatedDepthCells,
        other.gridZ,
        other.gridZ + otherSize.rotatedDepthCells,
      );
      if (overlapX && overlapZ) {
        return {
          valid: false,
          reason: `与「${otherDef?.name ?? other.itemKey}」位置重叠`,
        };
      }
    }

    return { valid: true };
  }

  if (candidate.surfaceType === "surface") {
    if (!candidate.parentInstanceId) {
      return { valid: false, reason: "桌面摆件必须选择宿主家具" };
    }
    const parent = others.find((p) => p.instanceId === candidate.parentInstanceId);
    if (!parent) {
      return { valid: false, reason: "宿主家具不存在" };
    }
    if (parent.surfaceType !== "floor") {
      return { valid: false, reason: "只能在地面家具的承载面上摆放物品" };
    }
    const parentDef = getHomeItemDef(parent.itemKey);
    if (!parentDef || parentDef.supportedSurfaceHeightM === undefined) {
      return { valid: false, reason: "该家具没有可用的桌面承载面" };
    }
    if (
      candidate.gridX < 0 ||
      candidate.gridZ < 0 ||
      candidate.gridX + rotatedWidthCells > parentDef.widthCells ||
      candidate.gridZ + rotatedDepthCells > parentDef.depthCells
    ) {
      return { valid: false, reason: `超出「${parentDef.name}」桌面承载范围` };
    }

    for (const other of others) {
      if (
        other.surfaceType !== "surface" ||
        other.parentInstanceId !== candidate.parentInstanceId
      ) {
        continue;
      }
      const otherDef = getHomeItemDef(other.itemKey);
      const otherSize = getRotatedFootprint(
        otherDef?.widthCells ?? 1,
        otherDef?.depthCells ?? 1,
        other.rotation,
      );
      const overlapX = rangesOverlap(
        candidate.gridX,
        candidate.gridX + rotatedWidthCells,
        other.gridX,
        other.gridX + otherSize.rotatedWidthCells,
      );
      const overlapZ = rangesOverlap(
        candidate.gridZ,
        candidate.gridZ + rotatedDepthCells,
        other.gridZ,
        other.gridZ + otherSize.rotatedDepthCells,
      );
      if (overlapX && overlapZ) {
        return {
          valid: false,
          reason: `桌面位置与「${otherDef?.name ?? other.itemKey}」冲突`,
        };
      }
    }

    return { valid: true };
  }

  // Wall layer: interior North (rot 0), West (rot 90), East (rot 270)
  if (candidate.parentInstanceId !== null) {
    return { valid: false, reason: "墙面装饰不能绑定桌面宿主家具" };
  }
  if (candidate.rotation === 180) {
    return { valid: false, reason: "墙面装饰仅可挂在北、西、东三面室内墙上" };
  }
  const heightUnits = Math.max(1, Math.ceil(def.heightM / CELL_SIZE));
  if (candidate.gridY < 1 || candidate.gridY > MAX_WALL_GRID_Y) {
    return { valid: false, reason: "墙面高度超出范围（gridY 须在 1..5）" };
  }

  let wallAxisStart = 0;
  if (candidate.rotation === 0) {
    if (candidate.gridZ !== INDOOR_START_ROW) {
      return { valid: false, reason: "北墙装饰须贴合北隔断墙（gridZ = 10）" };
    }
    if (candidate.gridX < 0 || candidate.gridX + def.widthCells > GRID_COLS) {
      return { valid: false, reason: "超出北墙宽度范围" };
    }
    if (
      rangesOverlap(
        candidate.gridX,
        candidate.gridX + def.widthCells,
        DOORWAY_BOUNDS.minX,
        DOORWAY_BOUNDS.maxX + 1,
      )
    ) {
      return { valid: false, reason: "不能遮挡室内外落地玻璃门" };
    }
    wallAxisStart = candidate.gridX;
  } else {
    const expectedX = candidate.rotation === 90 ? 0 : GRID_COLS - 1;
    if (candidate.gridX !== expectedX) {
      return {
        valid: false,
        reason:
          candidate.rotation === 90
            ? "西墙装饰须贴合西墙（gridX = 0）"
            : `东墙装饰须贴合东墙（gridX = ${GRID_COLS - 1}）`,
      };
    }
    if (
      candidate.gridZ < INDOOR_START_ROW ||
      candidate.gridZ + def.widthCells > GRID_ROWS
    ) {
      return { valid: false, reason: "超出室内侧墙范围" };
    }
    wallAxisStart = candidate.gridZ;
  }

  for (const other of others) {
    if (other.surfaceType !== "wall" || other.rotation !== candidate.rotation) continue;
    const otherDef = getHomeItemDef(other.itemKey);
    const otherWidth = otherDef?.widthCells ?? 1;
    const otherHeightUnits = Math.max(1, Math.ceil((otherDef?.heightM ?? 0.5) / CELL_SIZE));
    const otherAxisStart = other.rotation === 0 ? other.gridX : other.gridZ;

    const overlapH = rangesOverlap(
      wallAxisStart,
      wallAxisStart + def.widthCells,
      otherAxisStart,
      otherAxisStart + otherWidth,
    );
    const overlapY = rangesOverlap(
      candidate.gridY,
      candidate.gridY + heightUnits,
      other.gridY,
      other.gridY + otherHeightUnits,
    );
    if (overlapH && overlapY) {
      return {
        valid: false,
        reason: `墙面位置与「${otherDef?.name ?? other.itemKey}」冲突`,
      };
    }
  }

  return { valid: true };
}

export function validateFullHomeLayout(
  placements: HomePlacementDTO[],
  ownedQuantitiesMap: Map<string, number> | Record<string, number>,
): { valid: boolean; error?: string } {
  const getOwnedQty = (itemKey: string): number =>
    ownedQuantitiesMap instanceof Map
      ? ownedQuantitiesMap.get(itemKey) ?? 0
      : ownedQuantitiesMap[itemKey] ?? 0;

  const seenInstanceIds = new Set<string>();
  const placedCounts = new Map<string, number>();

  for (const placement of placements) {
    if (seenInstanceIds.has(placement.instanceId)) {
      return { valid: false, error: `存在重复的家具实例 ID：${placement.instanceId}` };
    }
    seenInstanceIds.add(placement.instanceId);

    const def = getHomeItemDef(placement.itemKey);
    if (!def) {
      return { valid: false, error: `未知家居物品：${placement.itemKey}` };
    }
    if (placement.isCoreFurniture !== def.isCoreFurniture) {
      return { valid: false, error: `${def.name} 的核心家具标记无效` };
    }
    if (placement.surfaceType !== def.surfaceType) {
      return { valid: false, error: `${def.name} 的摆放层级无效` };
    }

    placedCounts.set(placement.itemKey, (placedCounts.get(placement.itemKey) ?? 0) + 1);
  }

  // 7 大核心功能主家具不可删除且不可重复
  for (const def of HOME_ITEM_CATALOG) {
    if (!def.isCoreFurniture) continue;
    const count = placedCounts.get(def.itemKey) ?? 0;
    if (count === 0) {
      return { valid: false, error: `缺少核心功能主家具：${def.name}（不可删除）` };
    }
    if (count > 1) {
      return { valid: false, error: `核心功能主家具不能重复摆放：${def.name}` };
    }
  }

  // 校验所有摆放数量不超过已拥有库存
  for (const [itemKey, count] of placedCounts.entries()) {
    const def = getHomeItemDef(itemKey);
    const owned = getOwnedQty(itemKey);
    if (count > owned) {
      return {
        valid: false,
        error: `物品「${def?.name ?? itemKey}」摆放数量 (${count}) 超出已拥有库存 (${owned})`,
      };
    }
  }

  // 校验每个摆件的空间位置、门道通道与三层碰撞
  for (const placement of placements) {
    const check = validatePlacementCandidate(placement, placements, placement.instanceId);
    if (!check.valid) {
      return { valid: false, error: check.reason ?? "布局校验失败" };
    }
  }

  return { valid: true };
}
