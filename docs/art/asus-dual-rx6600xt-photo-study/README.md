# ASUS Dual Radeon RX 6600 XT 照片参考样件

状态：独立离线 Blender 候选，未接入游戏。按用户要求没有运行资产 QA、GLB 重导入验收、游戏测试、构建、浏览器或 Docker。

## 文件

- `asus-dual-rx6600xt-photo-study.blend` — 可编辑工程
- `asus-dual-rx6600xt-photo-study.glb` — 独立观察 GLB，正面照片纹理已嵌入
- `build_scene.py` — Blender 5.2+ 场景生成、渲染及导出脚本
- `reference-front.jpg` — 已核实授权的正面参考照片副本
- `render-front.png`、`render-three_quarter.png`、`render-back.png` — 正面、斜视、背面渲染

## 参考、许可和准确型号

样件参考具体商品 **ASUS Dual Radeon RX 6600 XT OC 8GB，SKU Dual-RX6600XT-O8G**。它是 RX 6600 XT，不是 RX 6600。ASUS 官方规格列出 243 × 134 × 49 mm、2.5 槽、8 GB GDDR6、1 个 8-pin 接口。

正面照片作者为 **Chi Ho Chan（Eric Chan）**，Wikimedia Commons 用户/来源标识 `eric2b01.ec`。Commons 页面列明 **CC BY 2.0** 并有 FlickreviewR 2 许可复核记录。照片裁切/缩放后投影到正面卡体，继续分发需署名、链接来源及许可并说明改动。

- [双风扇正面参考照片](https://commons.wikimedia.org/wiki/File:ASUS_AMD_RX_6600_XT_-_Dual_fan_(52000061780).jpg)
- [另一完整斜视正面照片参考](https://commons.wikimedia.org/wiki/File:Asus_AMD_RX_6600_XT_GPU_in_dark_room_(52000081176).jpg)
- [ASUS 官方规格](https://www.asus.com/motherboards-components/graphics-cards/dual/dual-rx6600xt-o8g/techspec/)
- [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)

## 结构边界

模型外框按官方 243 × 134 × 49 mm 尺寸。含授权风扇面照片映射、卡体/散热体代理、两个双风扇视觉环、上缘鳍片、PCIe 金手指几何和双槽挡板接口凹位。风扇叶片、PCB、板上电子元件和精确挡板插口布局不作制造级复刻。

没有找到确认属于该确切 ASUS SKU 的背面授权照片。背面渲染使用明确的简化背板近似几何，没有镜像或重用正面照片冒充背照。它不代表厂商实际背板图案、螺丝布局或元件。此样件不能用于装配兼容、维修、电气、性能或评分判断。

## 待验

Blender 实际生成 `.blend`、`.glb` 和三视图完成。未执行任何资产 QA 或 GLB 重导入检查，比例/朝向、材质外观、网格完整性、实时资源性能及游戏内效果待后续验收。
