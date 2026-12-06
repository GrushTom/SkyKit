import { Cloud } from "lucide-react";
import { useState } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ShowcasePage } from "@/pages/showcase-page";
import { StatusPage } from "@/pages/status-page";

type PageKey = "status" | "showcase";

function isPageKey(value: string): value is PageKey {
  return value === "status" || value === "showcase";
}

export default function App(): React.JSX.Element {
  const [page, setPage] = useState<PageKey>("status");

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
          <TabsTrigger value="status">运行状态</TabsTrigger>
          <TabsTrigger value="showcase">组件库</TabsTrigger>
        </TabsList>

        <div className="ml-auto flex items-center gap-2">
          <Badge variant="outline">v0.2.0 · Task 04</Badge>
          <ThemeToggle />
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl px-6 py-5">
          <TabsContent value="status" className="mt-0">
            <StatusPage />
          </TabsContent>
          <TabsContent value="showcase" className="mt-0">
            <ShowcasePage />
          </TabsContent>
        </div>
      </main>

      <footer className="flex shrink-0 items-center justify-between border-t border-border bg-card/50 px-6 py-2 text-xs text-muted-foreground">
        <span>Python Sidecar · JSON Lines 协议 v1</span>
        <span>设计系统：Tailwind CSS + shadcn/ui 风格组件</span>
      </footer>
    </Tabs>
  );
}
