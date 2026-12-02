请在当前工作区开发一个开源的 Minecraft 自定义天空材质包制作工具。

项目目标：

用户只需要将图片拖入软件，工具就能自动完成天空图片转换、天空预览、资源包生成和 ZIP 导出。

不要只生成 UI 原型。必须实现真实的图片转换逻辑和可使用的 Minecraft 资源包。

1. 技术栈

使用以下技术：

Python 3.11+

PySide6：桌面 GUI

Pillow：图片处理

NumPy：天空投影计算

Three.js：3D 天空预览

pytest：自动化测试

PyInstaller：Windows EXE 打包

如果 Three.js 与 PySide6 的集成存在问题，可以使用 QWebEngineView 加载本地预览页面。

所有图片处理必须在本地完成，不依赖在线服务器。

2. 核心功能

图片导入

支持：

PNG

JPG / JPEG

WebP

支持拖拽图片到主窗口。

导入后自动检测图片比例，并判断图片类型：

Equirectangular 360° 全景图

Minecraft Cubemap

普通图片

如果无法确定图片类型，向用户显示选择提示，不要错误地自动转换。

普通图片不能直接假定为完整 360° 天空。

天空图片转换

实现以下转换：

Equirectangular → Cubemap

Cubemap → Minecraft Java Custom Sky

转换过程中支持：

自定义单面分辨率

256 × 256

512 × 512

1024 × 1024

2048 × 2048

默认分辨率设置为 1024 × 1024。

转换算法必须正确处理：

六个天空面的方向

上下左右前后关系

面之间的旋转

纹理采样

双线性或更高质量重采样

边缘接缝

不要通过简单裁剪图片来假装完成 Cubemap 转换。

请参考可靠的天空盒投影算法，并使用测试图片验证方向正确性。

Minecraft 格式生成

第一阶段只支持：

Minecraft Java Edition + OptiFine Custom Sky。

生成完整资源包结构：

MySkyPack/
pack.mcmeta
assets/
minecraft/
optifine/
sky/
world0/
sky0.png
sky0.properties

必须根据目标 Minecraft 和 OptiFine 版本核实天空贴图格式。

不要凭猜测生成六面布局。

在代码中明确实现天空贴图布局转换，并编写测试验证每个面的位置和方向。

自动生成 sky0.properties。

配置项包括：

source

blend

rotate

speed

startFadeIn

endFadeIn

startFadeOut

endFadeOut

提供默认配置，确保用户不修改配置也能生成可用的天空材质包。

天空预览

导入图片后，显示实时 3D 天空预览。

支持：

鼠标拖动视角

鼠标滚轮调整视角

显示天空接缝

显示方向标识

切换天空旋转

调整天空亮度

切换预览背景

预览结果必须使用实际转换后的 Cubemap，而不是单纯显示原始图片。

导出功能

提供：

导出 Minecraft 资源包 ZIP

导出天空 PNG

导出 Cubemap 六面图片

导出配置文件

自动生成 pack.mcmeta

自动检查资源包目录结构

导出前显示：

图片分辨率

资源包名称

Minecraft 版本

输出文件大小

3. UI 设计

采用现代化、简洁的深色桌面界面。

主窗口分为三个区域：

左侧：

图片导入

图片类型

分辨率设置

天空参数

中间：

3D 天空实时预览

右侧：

转换结果

接缝检查

导出设置

主界面必须支持拖拽图片。

拖入图片后自动开始分析，不需要用户手动点击多个按钮。

提供明显的“生成材质包”按钮。

4. 项目结构

请采用模块化架构：

src/
main.py
ui/
main_window.py
preview_widget.py
settings_panel.py
core/
image_loader.py
image_detector.py
equirectangular.py
cubemap.py
optifine_converter.py
pack_builder.py
models/
settings.py
utils/
image_utils.py
validation.py

tests/
test_image_detector.py
test_cubemap.py
test_optifine_converter.py
test_pack_builder.py

assets/
icons/

README.md
requirements.txt
pyproject.toml

5. 质量要求

必须做到：

所有功能有真实实现

不允许使用空函数或 TODO 代替核心功能

不允许生成假的转换结果

不允许将普通图片直接重命名为天空贴图

不允许忽略六面天空的方向关系

所有异常必须显示清晰的中文错误信息

图片处理失败时不得导致整个程序崩溃

大图片处理时显示进度

避免 GUI 主线程长时间阻塞

6. 自动测试

至少实现以下测试：

读取 2:1 等距柱状全景图。

将全景图转换为六面 Cubemap。

验证六面尺寸一致。

验证天空面方向正确。

验证转换后没有明显的方向错位。

验证 Minecraft 天空布局。

验证资源包 ZIP 内文件路径正确。

验证 pack.mcmeta 和 sky0.properties 内容。

验证导出的 ZIP 可以正常解压。

使用程序生成的测试图片，不依赖用户素材。

7. 开发执行方式

请按以下顺序执行：

第一步：检查当前工作区和已有文件，不要覆盖已有项目。

第二步：研究并确认 OptiFine Custom Sky 的实际天空贴图格式、配置规范和目标版本兼容性。

第三步：设计图片转换算法，并先完成核心转换模块。

第四步：编写并运行测试，确保天空方向和贴图布局正确。

第五步：开发桌面 GUI 和 3D 预览。

第六步：实现资源包生成和 ZIP 导出。

第七步：运行全部测试，修复发现的问题。

第八步：编写 README，说明安装、运行、使用和打包方式。

第九步：尝试使用 PyInstaller 生成 Windows EXE。

如果某一步失败，请分析原因并修复，不要直接跳过。

最终交付：

完整源代码

requirements.txt

README.md

自动化测试

可运行的桌面程序

Windows EXE 打包配置

请直接开始检查工作区并实施开发，不要只输出开发计划或伪代码。