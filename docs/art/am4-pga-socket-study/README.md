# AM4 PGA 插座独立教学样件

本目录包含一套 Blender 可编辑样件，表现 AM4 桌面平台的处理器侧针脚与主板侧插座关系。它是原创的结构示意，不是 ASUS ROG Strix B550-F 的精确替换件。

## 图鉴观察入口

5600G 图鉴提供插座与处理器封装的手动切换观察。运行时副本位于 `public/models/am4-pga-socket-study/socket.glb`。插座加载失败时返回处理器视图，可手动重试。此入口不模拟锁杆运动或精确装配，不改变兼容与评分规则。实际显示与加载回退仍待测试恢复后验收。

## 文件

- `build_socket.py`：Blender 生成脚本，使用本机 Blender 5.3.1。
- `am4-pga-socket.blend`：包含模型、摄影灯光与相机的可编辑工程。
- `am4-pga-socket.glb`：导出的插座/周边板面几何，不含背景、相机和灯光。
- `am4-pga-socket-oblique.png`：斜视预览。Blender 将预览写到了 `C:\docs\art\am4-pga-socket-study\`，随后已复制到本目录。预览为一次 480 × 370、4 samples、Cycles CPU 单线程渲染。

## 比例与结构

场景采用米制单位，样件中心为原点，PCB 平面为 XY，厚度方向为 Z。示意 PCB 外围约 95 × 95 mm，插座外框约 60 × 60 mm。插座方框内是稀疏的 13 × 13 环形孔标记，用于展示“主板有孔、CPU 针脚插入”的概念，不是可用针位布局。压杆处于开启示意位置，便于解释放置 CPU 前先打开锁杆的动作。

## 来源与适用范围

- [AMD AM4 平台页](https://www.amd.com/en/products/processors/chipsets/am4.html)：用于确认 AM4 插槽平台身份。
- [AMD Ryzen 5 5600G 官方产品页](https://www.amd.com/en/products/apu/amd-ryzen-5-5600g)：用于确认 AM4 兼容关系；官方页面没有提供本样件所需的插座机械 CAD 或针位图。
- [TechPowerUp AM4 PGA 结构报道](https://www.techpowerup.com/221270/more-amd-socket-am4-technical-details-emerge)：二手技术资料，仅辅助确认 PGA 形式，不作为精确针位来源。
- B550-F 的现有参考和坐标限制见 [静态研究记录](../custompc-b550f-license-study/v42-coordinate-study.md)。该记录明确说明现有 GLB 的单位/轴向没有可靠物理标定，因此本样件不按其模型坐标声称装配对齐。

没有使用照片或第三方模型纹理。PCB 尺寸是局部教学取景假设，插座外形、锁杆、弹簧销、针孔稀疏图案、颜色和间隙均为近似。AM4 实际 1331 触点数字不代表本模型复现了 1331 个孔位或真实缺针图案。此资产不能用于针脚定位、维修判定、兼容规则、评分或精确的 B550-F 装配。

## 生成记录

初次 EEVEE 执行发生 Blender 进程访问冲突。脚本改为 Cycles CPU、固定单线程、低采样，并把 `.blend` 保存和 GLB 导出放在渲染之前。首次渲染调用将相对输出目录解析到 `C:\docs\art\am4-pga-socket-study\`；后续预览已复制到本目录。最新预览仍明显偏亮，只能用于粗看结构，照片级材质与灯光效果尚未达标。工程保存早于最后的摄影灯光调整，重跑脚本可重新生成场景。没有运行资产 QA、GLB 重导入验收、游戏测试、构建、浏览器或 Docker。
