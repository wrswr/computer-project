# SAPPHIRE PULSE RX 6600 8GB

## 参考

- [SAPPHIRE 11310-01-20G 官方规格与多视图](https://www.sapphiretech.com/en/consumer/pulse-radeon-rx-6600-8g-gddr6)列出 193 × 120.05 × 40.05 mm、双风扇、8-pin 供电及 3 DP + 1 HDMI。此处使用标准版，Lite 版输出接口不同。
- [HKEPC 实物拆解](https://www.hkepc.com/20636/)用于观察 PCB 与供电区域。
- [实物外观与端口照片](https://www.thefpsreview.com/2021/10/13/sapphire-pulse-radeon-rx-6600-gaming-video-card-review/)辅助核对。照片仅作观察，没有嵌入模型。

## 资源

- `docs/art/sapphire-rx6600-pulse/sapphire-rx6600.blend` 是可编辑工程，`build.py` 生成分件、导出和渲染。
- `fan.png`、`back.png`、`io.png` 为 Blender 双线程离线渲染。
- `public/models/sapphire-rx6600-pulse-preview/gpu.glb` 为游戏资源，1,194,624 字节，15 个材质网格，28,558 个三角面。
- SHA-256 `55F503ADCDAE106C6A4B2EFCB6727E02C61481511C2A6017EE798825E0A92DE8`。

## 接入

仅选中 `gpu-sapphire-rx-6600-pulse` 且使用 V4.2 标准资源集时加载此模型。单件加载失败由现有资源边界回退标准显卡并显示提示。其他型号及默认资源保留。模型沿用 V4.2 GPU 局部坐标、导出比例与整件拾取、装拆路径。

## 近似边界

风罩、扇叶、红色脉冲线、鳍片、热管、背板和接口为原创近似；文字为简化标记。PCB 布线、金手指、端子针序、固定点及风扇曲率未经厂家机械图测量。8-pin 朝卡上缘开口，线束接合净空和实际插槽对齐仍需游戏内验证。模型不可用作维修针序或机械公差依据。

本轮仅离线建模与静态接线，未运行游戏测试、构建、浏览器或 Docker。
