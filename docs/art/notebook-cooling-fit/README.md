# Mobile Study 14 底座散热模组适配候选

沿用底座和主板坐标。复用原离心风扇的蜗壳、独立叶轮与风扇插头，调整为底盖进气姿态。为本教学机重新制作低矮冷板、双铜热路径、四点固定件、风扇支承、鳍片、风道口及线束。原散热模组继续保留，适用于独立观察或回退。

- [Blender 源工程](notebook-cooling-fit.blend) · [底盖侧渲染](notebook-cooling-fit.png)
- [GLB 分件](realtime-candidate/notebook-cooling-fit.glb) · [节点清单](realtime-candidate/manifest.json)
- [底座坐标](../notebook-base-fit/README.md) · [原散热资产与参考资料](../notebook-cooling/realtime-candidate/README.md) · [装配合同](../notebook-assembly-contract.md)

## 坐标、位置与分件

将 mobile_cooling_fit_asset 按单位变换挂到底座根。GLB 米制，X 横向，+Y 朝 C 面，−Z 朝后缘。表中坐标采用底座坐标，单位 mm。

| 节点 | 位置及用途 |
| --- | --- |
| fit_cooling_cpu_contact_anchor、fit_cooling_cold_plate | 冷板接触面 (38,−17.45,−54)。由已翻转的主板、CPU 封装与裸芯平面推得，25 × 19 mm 名义接触片朝 +Y，覆盖 19 × 14.6 mm 裸芯投影。 |
| fit_cooling_mount_1..4、fit_cooling_screw_1..4 | 四点 (X,Z) 分别为 (23,−43)、(53,−43)、(53,−65)、(23,−65)。独立捕获螺丝和条件式安装柱。现有主板未为此四点开孔，后续须选择主板开孔变体或能绕开 PCB 的独立支架。 |
| fit_cooling_fan_housing、fit_cooling_fan_rotor | 蜗壳中心 (−66,−16.68,−68)，底盖方向 −Y 进气，叶轮随风扇，可围绕本地轴转动。风扇接入左侧后段格栅投影，独立三处风扇支承候选。 |
| fit_cooling_heat_pipes、fit_cooling_fin_stack | 双铜路径从冷板引向后方鳍片。鳍片中心 (−66,−19.5,−94)，从风扇出口向机身后侧排风。 |
| fit_cooling_exhaust_duct、fit_cooling_rear_outlet | 独立导风框和后部出口段，出口中心 (−66,−19.5,−104.3)。以约 45 × 5 mm 名义包络为后部配合基础。底座与 USB-C 可选侧梁仍保有原后缘壁，接入时需为出口局部留空；此资源不修改旧壳体。 |
| fit_cooling_fan_support、fit_cooling_harness、fit_cooling_connector | 风扇承托与四线束。板端参考 (74,−13.9,−42)，插头在邻近位置作拆卸示意，实际配合高度与锁扣方向待核。 |

可用于积尘、风扇异常和热降速教学。演示时按现有病例顺序先解除风扇线与散热固定件，再沿 −Y 取模组。冷板、铜管与鳍片通常随散热件整组移动，风扇根据设备结构单独操作。风扇旋转和温度仍使用现有游戏数据。

## 集成范围

名义进气面 Y 约 −21.4 mm，与底盖外表基准 −23.2 mm 相差约 1.8 mm。该尺寸未扣除盖板、格栅面、加强筋与形变。重点核对风扇进气面到格栅、铜路径越过板上器件、四点支承及后缘实际通口。还须核对屏线与风道的交界、扁线弯折、冷板接触压力和螺丝头扫掠。当前只给出教学几何与静态装配位置，无风量、温度或碰撞实测。旧资产和底座保持可独立使用。
