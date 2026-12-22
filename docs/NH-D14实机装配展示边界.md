# NH-D14 实机装配展示边界

## 当前结论

现已增加一个明确限定为教学近似的型号显示分支。选择 NH-D14 时，主装配图使用现有照片参考 GLB，按 V4.2 通用 cooler motion/进度状态显示；它没有改变装拆动作、评分、存档或验分。代码中的旋转与接触板对位是根据建模脚本坐标推导的初始变换，不是装配精度或主板净空验证。

## 代码与资产依据

- `src/scene/realPcV42/RealPcModelV42.tsx` 的通用 `cooler` 锚点由板面坐标与 `motion-paths.json` 安装偏移组合。NH-D14 分支保留该父级、运动与进度，只替换其子模型。
- `docs/art/noctua-nh-d14-photo-study/build_nhd14.py` 将接触板底面建在 Blender `z=.006 m`，中心为 `x=0,y=.003 m`。GLB 导出为 Y-up，代码以 +90° X 旋转映射回 XY 板面，再按场景现有 6.35 比例缩放，并用 `(-.003,-.006) m` 的平面/高度偏移将接触面基准对到既有 cooler anchor。
- `ResilientRealPcModel.tsx` 仅在精确 `cooler-noctua-nh-d14` ID 时加载照片参考资源。单件资源失败沿原 cooler 失败回退路径切回标准散热器示意，并显示恢复提示；资源 key 含 NH-D14 型号标记，切回其它型号会重新取相应资源分支。
- `public/models/noctua-nh-d14-photo-study/cooler.glb` 是独立观察样件。其[资产说明](art/noctua-nh-d14-photo-study/README.md)把 140 × 130 × 160 mm 裸体和带前风扇深度约 158 mm 列作场景设计目标，并明确风扇曲率、扣具、鳍片节距等为近似，尺寸目标尚未完成计量核对。前风扇含平面照片投影。
- NH-D14 目录规格中的 160 mm 总高足以参与现有机箱限高规则，不能单独证明该样件的 GLB 原点、局部轴向、底座接触面、风扇避让和现有主板上的完整净空。当前游戏规则也不检查 DIMM、VRM 散热片或主板具体布局干涉。

## 仍待确认的物理边界

1. 代码使用建模脚本声明的设计坐标作为近似对位依据。资产 README 将外廓描述为设计目标，未完成计量核验，因此实际 GLB 包围盒仍待资产 QA。
2. 需在运行画面核对接触板与 CPU/插座关系，以及前/中风扇与 DIMM、VRM、GPU、侧板的遮挡和净空。已登记的 160 mm 只参与目录现有机箱限高逻辑，不能替代这些检查。
3. 动态验收后再确认 NH-D14 资源失败时标准模型确实显示、提示可读、切换型号会正确更换资源，以及拆装插值和拾取无回退。

独立观察入口仍保留。此项修改 `RealPcModelV42.tsx`、`ResilientRealPcModel.tsx` 与 `BuilderAssemblyPreview.tsx`，只改变 NH-D14 的展示资源与状态提示。未运行测试、构建、浏览器、资产 QA 或 Docker，实际视觉与清理性能尚未验收。
