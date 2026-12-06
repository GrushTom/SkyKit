import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

import { Badge } from "./badge";
import { Button } from "./button";
import { Card, CardContent, CardTitle } from "./card";
import { Switch } from "./switch";

describe("Button", () => {
  it("渲染文本并按 variant 设置 data 属性", () => {
    render(<Button variant="destructive">删除</Button>);
    const button = screen.getByRole("button", { name: "删除" });
    expect(button).toHaveAttribute("data-variant", "destructive");
    expect(button).toHaveClass("bg-destructive");
  });

  it("loading 时禁用并暴露 aria-busy", () => {
    render(<Button loading>处理中</Button>);
    const button = screen.getByRole("button", { name: "处理中" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("disables 时不可点击", async () => {
    const user = userEvent.setup();
    let clicked = 0;
    render(
      <Button disabled onClick={() => (clicked += 1)}>
        不可用
      </Button>,
    );
    await user.click(screen.getByRole("button", { name: "不可用" }));
    expect(clicked).toBe(0);
  });
});

describe("Badge", () => {
  it("按 variant 渲染样式", () => {
    render(<Badge variant="success">通过</Badge>);
    const badge = screen.getByText("通过");
    expect(badge).toHaveAttribute("data-variant", "success");
  });
});

describe("Switch", () => {
  it("点击后切换受控状态", async () => {
    const user = userEvent.setup();

    function Harness() {
      const [checked, setChecked] = useState(false);
      return (
        <Switch
          aria-label="显示接缝"
          checked={checked}
          onCheckedChange={(next) => {
            setChecked(next);
          }}
        />
      );
    }

    render(<Harness />);
    const toggle = screen.getByRole("switch", { name: "显示接缝" });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });
});

describe("Card", () => {
  it("组合标题与内容", () => {
    render(
      <Card>
        <CardTitle>运行状态</CardTitle>
        <CardContent>后端已连接</CardContent>
      </Card>,
    );
    expect(screen.getByText("运行状态")).toBeInTheDocument();
    expect(screen.getByText("后端已连接")).toBeInTheDocument();
  });
});
