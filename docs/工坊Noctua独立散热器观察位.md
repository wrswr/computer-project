# 工坊 Noctua NH-D14 独立观察位

ATX 拆装工坊的配置区新增“独立观察 Noctua NH-D14 样件”。它延迟载入现有 `AtlasModelViewer`，预选 reference-only 模型 `reference-noctua-nh-d14-photo`。玩家可以在观察器内打开 3D、拖动旋转、缩放和复位视角，关闭观察位后返回原装拆工作台。

该 Canvas 是独立观察面板，不替换工坊主装配模型、不改当前型号选择、部件进度、断电状态、挑战状态或成绩。样件不代表本局选中的散热器 SKU，鳍片、热管、扣具与尺寸均为近似几何，风扇正面含 CC BY 2.0 局部照片投影。原始归属和几何限制见 `docs/art/noctua-nh-d14-photo-study/README.md` 与 `public/models/noctua-nh-d14-photo-study/ATTRIBUTION.md`。

观察器复用图鉴已有加载状态、失败回退、重试、旋转、缩放和复位交互。模型路径为 `models/noctua-nh-d14-photo-study/cooler.glb`。本次只完成静态接线，未运行构建、测试、浏览器或资产 QA。后续需检查低/高性能档的第二 Canvas 行为、模型实际绘制、画布卸载后 GPU 资源释放，以及观察期间主工坊状态保持。
