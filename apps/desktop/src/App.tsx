import { Cloud } from "lucide-react";
import { useState } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkspacePage } from "@/features/workspace/WorkspacePage";
import { ShowcasePage } from "@/pages/showcase-page";
import { StatusPage } from "@/pages/status-page";

type PageKey = "workspace" | "status" | "showcase";

function isPageKey(value: string): value is PageKey {
  return value === "workspace" || value === "status" || value === "showcase";
}

export default function App(): React.JSX.Element {
  const [page, setPage] = useState<PageKey>("workspace");

  const handlePageChange = (value: string): void => {
    if (isPageKey(value)) {
      setPage(value);
    }
  };

  return (
    <Tabs
      value={page}
      onValueChange={handlePageChange}
      className="flex h-full min-h-0 flex-col bg-background"
    >
      <header className="flex shrink-0 items-center gap-4 border-b border-border bg-card/70 px-6 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Cloud className="size-5" aria-hidden="true" />
          </span>
          <div className="flex flex-col">
            <span className="text-lg font-semibold leading-tight">MC 天空材质包工具</span>
            <span className="text-xs text-muted-foreground">
              Tauri 2 + React + Python Core · 迁移进行中
            </span>
          </div>
        </div>

        <TabsList className="ml-4">
          <TabsTrigger value="workspace">工作台</TabsTrigger>
          <TabsTrigger value="status">运行状态</TabsTrigger>
          <TabsTrigger value="showcase">组件库</TabsTrigger>
        </TabsList>

        <div className="ml-auto flex items-center gap-2">
          <Badge variant="outline">v0.4.0 · Task 06</Badge>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        <TabsContent value="workspace" className="m-0 flex min-h-0 flex-1 flex-col">
          <WorkspacePage />
        </TabsContent>
        <TabsContent value="status" className="m-0 min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-6xl px-6 py-5">
            <StatusPage />
          </div>
        </TabsContent>
        <TabsContent value="showcase" className="m-0 min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-6xl px-6 py-5">
            <ShowcasePage />
          </div>
        </TabsContent>
      </main>

      <footer className="flex shrink-0 items-center justify-between border-t border-border bg-card/50 px-6 py-2 text-xs text-muted-foreground">
        <span>Python Sidecar · JSON Lines 协议 v1</span>
        <span>设计系统：Tailwind CSS + shadcn/ui 风格组件</span>
      </footer>
    </Tabs>
  );
}
