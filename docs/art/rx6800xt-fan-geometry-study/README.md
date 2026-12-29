# Radeon RX 6800 XT 公版三风扇几何候选

沿用[原照片样件](../radeon-rx6800xt-photo-study/README.md)的坐标和卡体比例制作独立观察模型。此次修改集中在风扇面。

- 在照片纹理网格上沿实拍风罩描出三个开口，裁掉开口内的照片叶片。照片纹理仍用于开口外的风罩、轮毂标志和背板。
- 每组风扇由独立的轮毂、九片有厚度的弯曲叶片、倒角环框、下沉内壁与后方鳍片组成。卡体原来的实心前表面退到鳍片后方，空隙从斜视角仍能看到。
- 两张预览共享相机、灯光、色调映射和采样。斜视可看到叶片前后高度和鳍片遮挡变化。外罩仍带有照片本身的暖色与光照，和渲染材质之间有色差。顶部鳍片、卡侧和背板沿用旧版近似。

## 文件

| 文件 | 用途 |
| --- | --- |
| [候选斜视图](candidate-oblique.png) | 720 × 440，Cycles CPU 两线程、10 采样。预览可见低采样颗粒。 |
| [原版同机位](original-oblique.png) | 同一工程内恢复原照片面、叠加环框和卡体代理后生成。 |
| [Blender 工程](rx6800xt-fan-geometry-study.blend) | 保留可编辑分件、打包照片、灯光与相机。原正面相关对象默认隐藏，供对比使用。 |
| [GLB](rx6800xt-fan-geometry-study.glb) | 导出候选与共用卡体细节，排除被替换的原正面对象、灯光和相机。 |
| [生成脚本](build_fan_candidate.py) | 以原照片样件的 Blender 工程为输入，生成工程、GLB 和同机位预览。 |

GLB 容器记录为 1,513,524 字节，92 个网格，33,256 个三角面，13 种材质，2 张内嵌图像。SHA-256 为 `2875615C7B039CD64D38AFB3B4754DE25FF8DB92E991D1AD08AA7903C3AB089D`。

## 比例与适用范围

沿用原样件约 267 × 120 × 50 mm 的卡体建模尺寸。Blender 使用米制，X 为卡长，Z 为卡高，风扇面朝 −Y。GLB 使用 Y-up。环框轮廓由照片投影估计，叶片曲面、叶片相位、转子深度、风道及鳍片尺寸都是可视化近似。该模型仅供外观观察，不适用于真实尺寸、安装净空、风量、维修或评分判断。已接入图鉴 RX 6800 XT 的可选“立体三风扇”视图，默认保留原版照片模型。已完成离线渲染目视和文件记录，资产 QA 与运行时表现待验。

## 来源和许可

摄影者为 **Vitaly Zdanevich**。风罩、轮毂和背板保留原照，经裁切、描边和 UV 映射后用于模型。风扇周边新增三维几何。附照片的 Blender 工程、GLB 与渲染图按 CC BY-SA 4.0 提供，分发或改编时应保留作者、来源、许可及修改说明，遵循相同方式共享条款。[Wikimedia Commons 正面原照](https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-front.jpg) · [Wikimedia Commons 背面原照](https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-back.jpg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

从仓库根目录运行 Blender 5.3.1 可重建候选。

```powershell
& 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe' -b 'docs/art/radeon-rx6800xt-photo-study/rx6800xt-photo-reference.blend' --threads 2 --python-exit-code 1 --python 'docs/art/rx6800xt-fan-geometry-study/build_fan_candidate.py'
```
