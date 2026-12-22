import {
  AlertTriangle,
  Copy,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { isTauriRuntime } from "@/lib/backend";
import { cn } from "@/lib/utils";

import { NewProjectDialog } from "./NewProjectDialog";
import { TrashDialog } from "./TrashDialog";
import { useProjectsStore, type ProjectCard } from "./store";

function formatDate(timestamp: number): string {
  if (!timestamp) return "";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function LibraryPage({
  hasWorkspace,
  onEnterWorkspace,
}: {
  hasWorkspace: boolean;
  onEnterWorkspace: () => void;
}): React.JSX.Element {
  const initialized = useProjectsStore((state) => state.initialized);
  const loading = useProjectsStore((state) => state.loading);
  const error = useProjectsStore((state) => state.error);
  const root = useProjectsStore((state) => state.root);
  const projects = useProjectsStore((state) => state.projects);
  const trash = useProjectsStore((state) => state.trash);
  const currentId = useProjectsStore((state) => state.currentId);
  const initialize = useProjectsStore((state) => state.initialize);
  const refresh = useProjectsStore((state) => state.refresh);
  const refreshTrash = useProjectsStore((state) => state.refreshTrash);
  const pickRoot = useProjectsStore((state) => state.pickRoot);
  const createNew = useProjectsStore((state) => state.createNew);
  const openProject = useProjectsStore((state) => state.openProject);
  const deleteProject = useProjectsStore((state) => state.deleteProject);
  const duplicateProject = useProjectsStore((state) => state.duplicateProject);
  const restoreTrash = useProjectsStore((state) => state.restoreTrash);
  const purgeTrash = useProjectsStore((state) => state.purgeTrash);
  const emptyTrash = useProjectsStore((state) => state.emptyTrash);

  const [search, setSearch] = React.useState("");
  const [sort, setSort] = React.useState<"recent" | "name">("recent");
  const [newOpen, setNewOpen] = React.useState(false);
  const [trashOpen, setTrashOpen] = React.useState(false);
  const [openingId, setOpeningId] = React.useState<string | null>(null);

  React.useEffect(() => {
    void initialize();
  }, [initialize]);

  const filtered = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();
    const list = projects.filter((item) =>
      keyword ? item.name.toLowerCase().includes(keyword) : true,
    );
    return [...list].sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "zh-CN")
        : b.updatedAt - a.updatedAt,
    );
  }, [projects, search, sort]);

  const handleOpen = async (project: ProjectCard): Promise<void> => {
    if (openingId) return;
    setOpeningId(project.id);
    try {
      await openProject(project.id);
      onEnterWorkspace();
    } catch {
      // 错误已写入 store.error，在页面顶部展示。
    } finally {
      setOpeningId(null);
    }
  };

  const handleCreate = async (name: string, ratio: string): Promise<void> => {
    await createNew(name, ratio);
    setNewOpen(false);
    onEnterWorkspace();
  };

  const openTrash = (): void => {
    setTrashOpen(true);
    void refreshTrash();
  };

  const browserMode = !isTauriRuntime();

  return (
    <div className="h-full overflow-y-auto bg-canvas">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-5 py-5">
        {/* 顶部横幅 */}
        <section className="relative overflow-hidden rounded-lg border border-border bg-card">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-28 size-72 rounded-full bg-primary/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/3 size-56 rounded-full bg-ring/10 blur-3xl"
          />
          <div className="relative flex flex-wrap items-end justify-between gap-4 px-6 py-6">
            <div className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                项目库
              </h1>
              <p className="max-w-md text-xs leading-relaxed text-muted-foreground">
                把做过的天空材质包工程保存在这里，随时继续编辑、换色或重新导出。
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  data-tour="new-project"
                  onClick={() => {
                    setNewOpen(true);
                  }}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  新建项目
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    void refresh();
                    void refreshTrash();
                  }}
                  disabled={loading || browserMode}
                >
                  <RefreshCw
                    className={cn("size-3.5", loading && "animate-spin")}
                    aria-hidden="true"
                  />
                  刷新
                </Button>
                {hasWorkspace ? (
                  <Button
                    variant="ghost"
                    onClick={onEnterWorkspace}
                  >
                    <FolderOpen className="size-3.5" aria-hidden="true" />
                    返回编辑器
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="hidden items-center gap-2 text-[11px] text-muted-foreground sm:flex">
              <Badge variant="outline" className="font-mono">
                v{__APP_VERSION__}
              </Badge>
              <span>本地项目，离线可用</span>
            </div>
          </div>
        </section>

        {/* 保存位置 */}
        <section className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-3.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
            <Folder className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-medium text-foreground">
              新项目默认保存在哪里？
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground" title={root ?? ""}>
              {browserMode
                ? "浏览器预览模式没有本地项目库"
                : root || (initialized ? "尚未选择保存位置" : "正在读取保存位置…")}
            </div>
          </div>
          {browserMode ? (
            <Badge variant="outline">仅桌面应用</Badge>
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                void pickRoot();
              }}
              disabled={loading}
            >
              <FolderOpen className="size-3.5" aria-hidden="true" />
              选择文件夹
            </Button>
          )}
          <span className="hidden basis-full text-[11px] text-muted-foreground md:block">
            项目素材会复制到所选文件夹内；切换保存位置不会移动已有项目。
          </span>
        </section>

        {error ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="break-words">{error}</span>
          </div>
        ) : null}

        {/* 我的项目 */}
        <section className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">我的项目</h2>
            <Badge variant="secondary" className="font-mono">
              {projects.length}
            </Badge>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  aria-label="搜索项目"
                  placeholder="搜索项目"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                  }}
                  className="h-7 w-44 pl-7 text-xs"
                />
              </div>
              <Select
                value={sort}
                onValueChange={(value) => {
                  setSort(value === "name" ? "name" : "recent");
                }}
              >
                <SelectTrigger aria-label="排序方式" className="h-7 w-28 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">最近编辑</SelectItem>
                  <SelectItem value="name">按名称</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
                onClick={openTrash}
                disabled={browserMode}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                回收站
                {trash.length > 0 ? (
                  <Badge variant="secondary" className="px-1 py-0 font-mono text-[10px]">
                    {trash.length}
                  </Badge>
                ) : null}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(228px,1fr))] gap-3">
            <button
              type="button"
              className="group flex flex-col gap-1.5 text-left focus-visible:outline-none"
              onClick={() => {
                setNewOpen(true);
              }}
            >
              <div className="flex aspect-video w-full items-center justify-center rounded-md border border-dashed border-border-strong bg-card/60 text-muted-foreground transition-colors group-hover:border-primary/60 group-hover:bg-primary/5 group-focus-visible:ring-2 group-focus-visible:ring-ring">
                <span className="flex flex-col items-center gap-1">
                  <Plus className="size-5" aria-hidden="true" />
                  <span className="text-xs">新建项目</span>
                </span>
              </div>
              <div className="px-0.5">
                <div className="text-xs font-medium text-foreground">新建封面</div>
                <div className="text-[11px] text-muted-foreground">选择比例和工作区</div>
              </div>
            </button>

            {filtered.map((project) => (
              <article
                key={project.id}
                className="group flex flex-col gap-1.5 rounded-md"
              >
                <div className="relative aspect-video w-full overflow-hidden rounded-md border border-border bg-muted">
                  <button
                    type="button"
                    aria-label={`打开项目 ${project.name}`}
                    className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    onClick={() => {
                      void handleOpen(project);
                    }}
                  >
                    {project.coverUrl ? (
                      <img
                        src={project.coverUrl}
                        alt=""
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        draggable={false}
                      />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/15 via-muted to-muted text-muted-foreground">
                        <ImageIcon className="size-6" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                  {currentId === project.id ? (
                    <Badge
                      variant="success"
                      className="pointer-events-none absolute left-2 top-2 gap-1 bg-panel/85 backdrop-blur"
                    >
                      <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
                      当前
                    </Badge>
                  ) : null}
                  <Badge
                    variant="outline"
                    className="pointer-events-none absolute bottom-2 right-2 bg-panel/85 font-mono text-[10px] backdrop-blur"
                  >
                    {project.ratio || "16:9"}
                  </Badge>
                  {openingId === project.id ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-overlay/50 text-foreground">
                      <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                    </span>
                  ) : null}
                  <div className="absolute right-2 top-2 flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                    <Tooltip label="复制项目">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`复制 ${project.name}`}
                        className="size-6 bg-panel/85 backdrop-blur hover:bg-panel"
                        onClick={() => {
                          void duplicateProject(project.id);
                        }}
                      >
                        <Copy className="size-3" aria-hidden="true" />
                      </Button>
                    </Tooltip>
                    <Tooltip label="移到回收站">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`删除 ${project.name}`}
                        className="size-6 bg-panel/85 text-muted-foreground backdrop-blur hover:bg-panel hover:text-destructive"
                        onClick={() => {
                          void deleteProject(project.id);
                        }}
                      >
                        <Trash2 className="size-3" aria-hidden="true" />
                      </Button>
                    </Tooltip>
                  </div>
                </div>
                <div className="flex items-start justify-between gap-2 px-0.5">
                  <button
                    type="button"
                    className="min-w-0 text-left focus-visible:outline-none focus-visible:underline"
                    onClick={() => {
                      void handleOpen(project);
                    }}
                  >
                    <div className="truncate text-xs font-medium text-foreground">
                      {project.name || "未命名项目"}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {formatDate(project.updatedAt)}
                    </div>
                  </button>
                </div>
              </article>
            ))}
          </div>

          {!loading && projects.length === 0 ? (
            <div className="mt-2 rounded-md border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
              还没有保存过的项目。新建项目后，在编辑器标题栏点击保存（或按 Ctrl+S）即可出现在这里。
            </div>
          ) : null}
          {projects.length > 0 && filtered.length === 0 ? (
            <div className="mt-2 text-center text-xs text-muted-foreground">
              没有匹配「{search}」的项目
            </div>
          ) : null}
        </section>
      </div>

      <NewProjectDialog open={newOpen} onOpenChange={setNewOpen} onCreate={handleCreate} />
      <TrashDialog
        open={trashOpen}
        onOpenChange={(open) => {
          setTrashOpen(open);
          if (open) void refreshTrash();
        }}
        items={trash}
        onRestore={restoreTrash}
        onPurge={purgeTrash}
        onEmpty={emptyTrash}
      />
    </div>
  );
}
