# SkyKit 演示片（构建说明）

成片：[`skykit-demo.mp4`](skykit-demo.mp4)（1600×900 · 24fps · 72s · H.264 + AAC，7.7MB），海报：[`skykit-demo-poster.jpg`](skykit-demo-poster.jpg)。

风格取自本地风格库（`代码动画_341种风格提示词`）的 **L42 暗色科技发布 / Dark Tech Keynote**：近黑舞台 + 径向冷光 + 48px 发丝网格 + 三档深色表面 + 单一强调色（SkyKit 蓝 `#3B82F6`）+ 网格对齐运动 + 「转场 = UI 元素展开/收拢」+ 暗色胶囊字幕。镜头语言另借 **L43 活体实机录屏** 的推近、潜入细节、慢漂移。

片中所有画面都来自真实运行中的 SkyKit 窗口（`PrintWindow` 抓图），没有手绘 UI 伪造。

## 已提交的内容

| 文件 | 作用 |
| --- | --- |
| `film.js` | 整部片子的时间轴与全部绘制逻辑（Canvas 2D，`renderAt(t)` 是纯函数，改文案/时间/镜头都在这一个文件里） |
| `index.html` | 浏览器预览页，`index.html?t=12.5` 可定格某一秒 |
| `render.mjs` | Playwright 逐帧导出脚本（需复制到 `apps/desktop/` 下运行，依赖在那里） |
| `capture.ps1` | 从真实窗口 `PrintWindow` 抓图，支持 `-Burst` 连拍抓瞬态（浮出卡片、引导步骤） |
| `audio.py` | 程序化配乐：pad / 马林巴 / 低频脉冲 / 玻璃音 / pluck / whoosh + 尾端混响，纯 numpy 合成，无采样版权 |
| `narration.md` | 旁白稿与时间码 |
| `demo-build.md` | 本文件 |

## 未提交的内容（本地可再生，见 `.gitignore`）

- `shots/`：应用真实截图（含 2D 贴图、3D 预览、浮出卡片、第 5/13 步引导、生成完成侧栏）——由 `capture.ps1` 现抓；
- `input/`：测试用天空图；
- `frames/`：1728 张渲染帧；
- `sound.wav` / `sound_norm.wav`：配乐与 −14 LUFS 归一化版。

## 重建

```powershell
# 1) 起本地静态服务（canvas 用 drawImage 读截图，file:// 会被 CORS 拦）
python -m http.server 8777 --bind 127.0.0.1      # cwd = 本目录

# 2) 抓应用截图（先把 SkyKit 摆到目标状态，窗口保持最前）
.\capture.ps1 -Out shots\imported.png
.\capture.ps1 -Burst -Frames 150 -IntervalMs 1000 -OutDir burst   # 抓瞬态后人工挑帧

# 3) 逐帧渲染（约 7 分钟 / 1728 帧）
Copy-Item render.mjs ..\..\apps\desktop\render-skykit.mjs -Force
cd ..\..\apps\desktop
$env:OUT="<本目录>\frames"; node render-skykit.mjs

# 4) 配乐 + 归一化 + 编码
cd ..\..\docs\demo
python audio.py --out sound.wav
ffmpeg -y -i sound.wav -af "loudnorm=I=-14:TP=-1.5:LRA=11" -c:a pcm_s16le sound_norm.wav
ffmpeg -y -framerate 24 -i frames/%05d.png -i sound_norm.wav -c:v libx264 -pix_fmt yuv420p -crf 18 -preset medium -movflags +faststart -c:a aac -b:a 192k -shortest skykit-demo.mp4
```

## 已知取舍

- **截图右侧栏偏窄**：抓图时系统缩放 125%（逻辑宽度只有 1638），三栏布局在该宽度下会把右侧卡片压扁，所以片中右侧栏是「被挤压」而不是「被截断」，边缘用同色渐变收边。若在 100% 缩放、窗口最大化下重抓，可得到舒展的三栏。
- **素材署名**：片中天空素材为 Thennicke 的 [Cumulonimbus sunset panorama, Albury NSW Australia](https://commons.wikimedia.org/wiki/File:Cumulonimbus_sunset_panorama,_Albury_NSW_Australia.jpg)（Wikimedia Commons，**CC BY-SA 4.0**）。署名目前落在 README「演示片」「致谢」两处；`film.js` 片尾已写好 `SKY PHOTO THENNICKE · CC BY-SA 4.0` 一行，但**当前成片是按不重渲染的版本导出的，片尾还未上字**——公开发布前若要求画面内署名，重新渲染一遍即可。
- 配乐为程序合成、无人声；字幕即旁白（`.srt` 可由 `narration.md` 的时间码派生）。
