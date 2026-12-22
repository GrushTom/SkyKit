# Agent Note: 项目自动保存复用项目内素材，修复文件占用错误

Status: implemented

## Problem

已保存过的项目在自动保存时持续提示「保存失败：无法复制项目素材 ... 另一个程序正在使用此文件（os error 32）」。
打开项目后，工作区中的图片 / 图层路径被还原为项目 `assets/` 内副本的绝对路径；再次保存时
`SaveCtx::store` 会把这些文件作为素材重新复制到同一 `assets/` 目标路径，Windows 上覆写被
WebView 打开的文件（或复制到自身）会触发共享冲突。

## Decision（现在时）

- `apps/desktop/src-tauri/src/projects.rs` 的 `SaveCtx::store` 先比较源文件与目标文件
  canonical path：相同则直接复用 `assets/<name>` 并登记引用，不再调用 `fs::copy`。
- 目标文件名已被另一份旧素材占用时不覆盖，改用 `<stem>-<seq>.<ext>` 递增后缀写入；未被引用的
  旧文件由 `prune` 清理。
- 项目封面不再覆写固定 `cover.<ext>`，而是写入唯一的 `cover-<timestamp>.<ext>` 后替换项目
  记录中的引用，并尽力删除旧封面，避免封面被占用导致保存失败。
- 单元测试 `reuses_asset_already_inside_project_without_self_copy` 覆盖同一文件复用、原文件
  字节不变、同名不同源文件使用新文件名。

## Alternatives considered

- **只忽略 os error 32**：会悄悄丢失素材、导致项目状态与磁盘不一致，不可接受。
- **加文件锁或重试**：不解决自复制语义本身，只是掩盖问题；WebView 可能长期持有只读句柄。
- **每次保存都把素材复制到新文件名**：可避开占用但会无限膨胀项目文件夹，且历史路径需不断改写；
  仅对发生冲突的同名目标使用递增后缀即可。

## Consequences

- 收益：自动保存、手动保存与多次保存不再因项目内素材自复制报错；项目文件夹保持可迁移。
- 代价：素材旧版本可能短暂留存到下一次 `prune`；封面文件名带时间戳，但通过 `project.json`
  的相对引用读取，不影响项目库界面。
- 限制：若源素材本身被其他程序以独占方式打开，保存仍会如实失败并保留未保存状态。
