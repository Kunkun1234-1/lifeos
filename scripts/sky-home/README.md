# 云上家园

## LifeOS 项目版

登录后打开首页 `/`。网页版首次默认进入 3D 家园，以后沿用看板或家园偏好。原生应用仍从看板开始。点看板的「进入 3D 家园」打开场景，点场景左上角的方格按钮返回看板。可用 `/demo/home` 免登录体验，演示数据保存在当前浏览器，与账号数据隔离。旧地址 `/demo/home/sky` 会自动跳转。

- 拖动转向，按 F 切换跟随与全景，WASD 行走，Shift 加速，E 自动进出正门。手机跟随模式下使用左侧摇杆和右侧拖动。点击地面可自动行走。
- 点击家具打开对应功能，或靠近家具后按 R。也可以打开「区域」，选中功能后点「走过去」。输入内容时场景暂停响应移动快捷键。
- 在书桌新建或完成项目待办，显示器和「项目」面板会同步更新。开启 25 或 45 分钟专注后，角色会在电脑前就座。可在画面上方暂停、继续或结束计时。
- 运动区可打卡，书架可记笔记和复盘，餐厨岛台用于记账，沙发可呼叫柯基，床铺可查日程和小憩，庭院可回顾原则与决策。登录版沿用项目的数据接口。
- 设备不支持 WebGL 2 时可从加载页进入手绘家园或看板。

### 3D 家具布置

点击右下角「布置」进入当前场景的俯视编辑器。直接拖动家具，或从「我的背包」选中一件家具，镜头会自动对准它。左侧按钮可缩放、切换正俯视和回到全景。未选中家具时拖动空白区域可平移。

- 亮点代表可摆放位置。家具出现红框时可以换位置、旋转或点「找空位」。选中地面装饰可在室内和庭院间转移，墙饰可调整高度和墙面，桌面摆件跟随承载家具移动。
- 键盘 R 旋转，Delete 收回，Esc 取消选择，⌘/Ctrl + Z 撤销，按住 Shift 重做。七件核心家具保留功能，不能收回。附带的厨房柜体、墙窗、影音区等建筑内置部件固定。
- 「家具商店」需要确认购买，确认后立即扣除金币并增加库存。「保存布置」只保存位置，退出时放弃位置修改不会退货。检测到布局冲突或无法走到门口、活动区时会提示修正。
- 两种家园共用物品、库存和布局记录。初始家具按照各自户型的预设位置显示，3D 版另外校验实际模型的占地和路线。登录版复用 `/api/home`、`/api/home/layout` 和 `/api/home/shop/buy`。界面标记「体验」或「本机」时只读写本地数据。

实机截图见 `3D归档/07_云上家园/LifeOS/`。本地运行项目后，在仓库根目录运行以下检查，端口按实际服务调整。浏览器测试仅在本机演示页创建测试数据。

```sh
npm run test:home-3d
node --import tsx --test scripts/sky-home/{walk,layout}.test.ts
node scripts/sky-home/integration.mjs http://127.0.0.1:3217
node scripts/sky-home/furniture.mjs http://127.0.0.1:3217
```

## 离线版操作

用浏览器打开 `3D归档/07_云上家园/云上家园.html` 即可离线查看。浏览器需要支持 WebGL 2 和 DecompressionStream。HTML 内含两个压缩的 GLB 和完整查看器，无需账号和网络。离线版仅展示模型与漫游，不同步 LifeOS 数据。

- 打开后点「跟随」或按 F，人物会站在正门前。按住 W 进门，转过身再往前走就能出门。再按 F 回到所在区域的全景。网址末尾加 `#follow` 可直接从第三人称视角开始。
- WASD 按镜头方向行走，按住 Shift 快跑。拖动改变视角，滚轮或双指缩放。手机进入跟随模式后，左手用摇杆行走，右手拖动场景转向。
- 点击地面会自动寻路。按 E 或点「走进屋内」「走到户外」让人物自己走到正门并通过。按 WASD 可接管走动。
- 室外可以走到下层草地和观星台。池塘、瀑布和悬崖边缘不可通行。室内是 16 × 16 米的大平层，包含书房、床铺、运动区、开放餐厨和客厅。用「大平层」查看布局，用「室内」看玄关方向。
- 用底部预设视角直接切换区域时，人物会回到对应的起始位置。步行通过门槛会保留朝向。两边都随页面加载，过门时有短暂淡入。
- 「角色」可环绕查看男孩，网址末尾加 `#boy` 可直接进入室内角色近景。右上角可切换日夜、重置人物与相机、隐藏操作栏。按 Esc 恢复操作栏。

## 文件

- `3D归档/07_云上家园/跟随漫游.mp4` 是每秒 20 帧的 WebGL 操作演示，`WebGL/` 内有桌面和手机尺寸的实机截图。
- `3D归档/07_云上家园/{island,studio}.blend` 分别为外景和室内源文件，包含材质、灯光、倒角修改器、相机和 Cycles 辉光合成。模型按部件合并，选中后可在编辑模式中用 L 选取独立的几何体。
- 同目录 PNG 为 Cycles 渲染，compare.png 左边为初版，右边为新版。WebGL 使用实时光照、顶点环境遮蔽和阴影贴图，效果会有差异。
- `3D归档/07_云上家园/boy.blend` 和 `public/models/sky-home/boy.glb` 为单独的男孩模型。眼睛、头发和四肢保留枢轴，眨眼、转头和行走由查看器实时驱动。
- `public/models/sky-home/{island,studio}.glb` 为米制、Y 轴向上的实时模型。人物各部位保留独立旋转中心，运行时动画写在查看器中。
- `src/components/homestead/sky/` 包含相机、灯光、输入、角色动作和视图组件。室外保留小屋的比例，室内使用独立的大平层模型。两边由正门触发区连接。南墙、东墙和天花板在剖面展示时隐藏。固定障碍位于 `navigation.ts`，家具占地、交互点及桌面位置位于 `layout.ts`。室内 GLB 从 `studio.py` 和 `loft.py` 分组导出，`furnishings.ts` 按名称绑定模型，`props.ts` 生成其余低多边形物品。商店图标由 `thumbnails.mjs` 从这些模型渲染。

## 从仓库根目录重建

使用 Blender 5.2 和项目的 Node 依赖。以下命令会覆盖同名生成物。如有手动修改，请先另存文件。

```sh
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender
"$BLENDER" -b --factory-startup --python-exit-code 1 --python scripts/sky-home/build.py -- island --width 1770 --samples 32 --save --export --views island lookout
"$BLENDER" -b --factory-startup --python-exit-code 1 --python scripts/sky-home/build.py -- studio --width 1740 --samples 28 --save --export --views studio inside portrait desk puppy
"$BLENDER" -b --factory-startup --python-exit-code 1 --python scripts/sky-home/build.py -- boy --width 1000 --samples 25 --save --export --views boy front back
node scripts/sky-home/thumbnails.mjs
node scripts/sky-home/pack.mjs
node --import tsx --test scripts/sky-home/walk.test.ts
node scripts/sky-home/check.mjs
```

重新录制时运行 `node scripts/sky-home/tour.mjs`，它会输出逐帧截图的临时目录。在 macOS 上用 `swift scripts/sky-home/tour.swift <截图目录> <新文件名.mp4>` 完成编码。

只生成实时模型时，模型名称后使用 `--export --no-render`。离线打包脚本使用本仓库 lockfile 中的 esbuild，浏览器检查使用 Playwright Chromium。`check.mjs` 仅检查离线查看器，项目版使用上面的 `integration.mjs`。
