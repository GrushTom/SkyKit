/**
 * 桌面集成能力（项目库 + 应用内更新）的 Tauri 命令封装。
 *
 * 对应 Rust 侧 `src-tauri/src/projects.rs` 与 `src-tauri/src/update.rs`。
 * 浏览器预览模式没有 Tauri 运行时：读取类调用返回空结果，写操作抛出明确错误由 UI 提示。
 */

import { invokeCommand, isTauriRuntime, type Unlisten } from "@/lib/backend";
import type { WorkspaceSnapshot } from "@/features/workspace/types";

/* ------------------------------- 项目库 ------------------------------- */

export interface ProjectSummary {
  id: string;
  name: string;
  ratio: string;
  createdAt: number;
  updatedAt: number;
  coverPath: string | null;
}

export interface TrashSummary {
  trashName: string;
  id: string;
  name: string;
  ratio: string;
  updatedAt: number;
  coverPath: string | null;
}

export interface ProjectDocument {
  id: string;
  name: string;
  ratio: string;
  createdAt: number;
  updatedAt: number;
  coverPath: string | null;
  state: Partial<WorkspaceSnapshot>;
}

export interface SaveProjectRequest {
  id: string | null;
  name: string;
  ratio: string;
  coverSource: string | null;
  state: WorkspaceSnapshot;
}

export async function projectRootGet(): Promise<string> {
  if (!isTauriRuntime()) return "";
  return invokeCommand<string>("project_root_get");
}

export async function projectRootSet(path: string): Promise<string> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法设置项目保存位置");
  return invokeCommand<string>("project_root_set", { path });
}

export async function projectList(): Promise<ProjectSummary[]> {
  if (!isTauriRuntime()) return [];
  return invokeCommand<ProjectSummary[]>("project_list");
}

export async function projectGet(id: string): Promise<ProjectDocument> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法读取本地项目");
  return invokeCommand<ProjectDocument>("project_get", { id });
}

export async function projectSave(
  request: SaveProjectRequest,
): Promise<ProjectSummary> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法保存到本地项目库");
  return invokeCommand<ProjectSummary>("project_save", { request });
}

export async function projectDelete(id: string): Promise<void> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法删除本地项目");
  await invokeCommand<null>("project_delete", { id });
}

export async function projectTrashList(): Promise<TrashSummary[]> {
  if (!isTauriRuntime()) return [];
  return invokeCommand<TrashSummary[]>("project_trash_list");
}

export async function projectRestore(trashName: string): Promise<ProjectSummary> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法恢复项目");
  return invokeCommand<ProjectSummary>("project_restore", { trashName });
}

export async function projectPurge(trashName: string): Promise<void> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法彻底删除项目");
  await invokeCommand<null>("project_purge", { trashName });
}

export async function projectTrashEmpty(): Promise<void> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法清空回收站");
  await invokeCommand<null>("project_trash_empty");
}

export async function projectDuplicate(id: string): Promise<ProjectSummary> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法复制项目");
  return invokeCommand<ProjectSummary>("project_duplicate", { id });
}

/* ------------------------------- 应用更新 ------------------------------- */

export interface UpdateAsset {
  name: string;
  size: number;
  url: string;
}

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  name: string;
  body: string;
  htmlUrl: string;
  publishedAt: string;
  asset: UpdateAsset | null;
}

export interface UpdateProgress {
  downloaded: number;
  total: number;
  percent: number;
}

export async function updateCheck(): Promise<UpdateInfo> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法检查更新");
  return invokeCommand<UpdateInfo>("update_check");
}

export async function updateDownload(
  url: string,
  fileName: string,
  total?: number,
): Promise<string> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法下载更新");
  return invokeCommand<string>("update_download", {
    url,
    fileName,
    total: total ?? null,
  });
}

export async function updateInstall(path: string): Promise<void> {
  if (!isTauriRuntime()) throw new Error("浏览器预览模式无法安装更新");
  await invokeCommand<null>("update_install", { path });
}

export async function onUpdateProgress(
  handler: (progress: UpdateProgress) => void,
): Promise<Unlisten> {
  if (!isTauriRuntime()) return () => undefined;
  const { listen } = await import("@tauri-apps/api/event");
  return listen<UpdateProgress>("update-progress", (event) => {
    handler(event.payload);
  });
}
