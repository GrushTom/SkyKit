import { FolderPlus, Loader2 } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const RATIOS = [
  { value: "16:9", label: "16:9", hint: "宽屏" },
  { value: "2:1", label: "2:1", hint: "全景天空" },
  { value: "4:3", label: "4:3", hint: "经典" },
  { value: "1:1", label: "1:1", hint: "方形" },
] as const;

function NewProjectForm({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (name: string, ratio: string) => Promise<void> | void;
}): React.JSX.Element {
  const [name, setName] = React.useState("我的天空项目");
  const [ratio, setRatio] = React.useState("16:9");
  const [creating, setCreating] = React.useState(false);

  const handleSubmit = async (): Promise<void> => {
    if (creating) return;
    setCreating(true);
    try {
      await onCreate(name.trim() || "未命名项目", ratio);
    } finally {
      setCreating(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleSubmit();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="new-project-name" className="text-xs">
          项目名称
        </Label>
        <Input
          id="new-project-name"
          autoFocus
          maxLength={60}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          placeholder="例如：黄昏空岛"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">画布比例</Label>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="画布比例">
          {RATIOS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="radio"
              aria-checked={ratio === item.value}
              className={cn(
                "flex h-12 flex-col items-center justify-center gap-0.5 rounded-md border text-xs transition-colors",
                ratio === item.value
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-foreground hover:bg-surface-hover",
              )}
              onClick={() => {
                setRatio(item.value);
              }}
            >
              <span className="font-mono text-[13px] font-semibold">{item.label}</span>
              <span className="text-[10px] text-muted-foreground">{item.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={creating}>
          取消
        </Button>
        <Button type="submit" disabled={creating}>
          {creating ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : null}
          创建并进入
        </Button>
      </DialogFooter>
    </form>
  );
}

export function NewProjectDialog({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (name: string, ratio: string) => Promise<void> | void;
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        key={open ? "open" : "closed"}
        data-tour="new-project-dialog"
        className="w-[min(92vw,26rem)] max-w-none"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderPlus className="size-4 text-ring" aria-hidden="true" />
            新建项目
          </DialogTitle>
          <DialogDescription>
            命名并选择天空比例；进入工作台后导入或随机一张天空图开始创作。
          </DialogDescription>
        </DialogHeader>
        <NewProjectForm
          onCancel={() => {
            onOpenChange(false);
          }}
          onCreate={onCreate}
        />
      </DialogContent>
    </Dialog>
  );
}
