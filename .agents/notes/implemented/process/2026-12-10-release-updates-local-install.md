# Agent Note: 发布 Release 时同轮更新本机安装

Status: implemented

## Problem

0.5.5 首版的「未知方法：random_image_fetch」暴露了一条发布链路上的空缺：代码、tag、GitHub 资产都推上去了，
但 owner 本机 `D:\SkyKit` 里跑的还是旧安装。于是「发布完成」和「软件能用」之间出现了一段只有人工点按钮
才会发现的盲区——而且那次真的点出了问题（安装包里 sidecar 比前端旧）。

owner 的要求因此变成一条常驻规则：**每次说「发布 release」，就要把本机安装一起升上去**，不要等他再提一次。

## Decision（现在时）

发布动作里固定包含本机更新，并有可执行的核验，而不是「装完就算完」：

- 本机安装位置固定为 `D:\SkyKit`（NSIS `currentUser`，版本号在 `HKCU:\...\Uninstall` 的 `DisplayVersion`）。
- 静默安装：结束 `skykit-desktop` / `sky-backend` → `SkyKit_<版本>_x64-setup.exe /S /D=D:\SkyKit`
  （NSIS 的 `/D=` 必须在最后且不加引号，否则会被当成参数值）。
- 装完必须过三项核验：安装目录 `resources\backend\sky-backend.exe` 的 SHA-256 与
  `python-backend\dist\sky-backend\sky-backend.exe` 一致；启动应用后子进程 sidecar 路径落在
  `D:\SkyKit\resources\backend\`；对该 sidecar 直连协议能拿到本次发布涉及的方法（如
  `random_image_fetch` 与 `health.random_image_categories`）。
- 规则写进 `AGENTS.md` §2.2，保证以后任何一次 session 都会继承，而不依赖本次对话的记忆。

## Alternatives considered

1. **只写进当次回复里**：跨 session 就会丢，下一个人（或下一次我）照样只推 tag。
2. **让 owner 自己装**：安装包是真的能跑，但「发布」对 owner 的意义就是「我这台机器上已经是新版」，
   把最后一步推回去等于没交付。
3. **只检查安装器退出码**：0.5.5 首版的安装器退出码就是 0，问题在包的内容里。核验必须落在
   sidecar 哈希与协议响应上，才算证明「这次发布的东西真的能跑」。

## Consequences

收益：每次发布结束都有一台可运行、且被验证过的新版；「本机是旧版」这类误判不会再发生；sidecar 版本错配
会被哈希核验立刻抓住，而不是等用户点按钮。

代价：每次发布多一次约 20 MB 的静默安装和一次进程启动核验（约 20 秒）；`D:\SkyKit` 成为事实上的
「本机验机位」，移动安装目录需要同步改 `AGENTS.md` §2.2。
