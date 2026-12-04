"""按钮组件（shadcn/ui 风格）。

只设置动态属性，视觉全部由 ``ui.theme.styles`` 的全局 QSS 决定。
"""

from __future__ import annotations

from PySide6.QtCore import QSize, Qt
from PySide6.QtGui import QIcon
from PySide6.QtWidgets import QPushButton, QSizePolicy, QWidget

from ui.icons import icon as make_icon

VARIANTS: tuple[str, ...] = ("default", "secondary", "outline", "ghost", "destructive", "link")
SIZES: tuple[str, ...] = ("sm", "md", "lg")


class Button(QPushButton):
    """shadcn 风格按钮。

    :param variant: default / secondary / outline / ghost / destructive / link
    :param size: sm / md / lg
    :param icon_name: Lucide 图标名（见 ui.icons.icon_names()）
    """

    def __init__(
        self,
        text: str = "",
        parent: QWidget | None = None,
        *,
        variant: str = "secondary",
        size: str = "md",
        icon_name: str | None = None,
        icon: QIcon | None = None,
        full_width: bool = False,
        tooltip: str | None = None,
        disabled: bool = False,
    ) -> None:
        super().__init__(text, parent)
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self.setIconSize(QSize(16, 16))
        self.set_variant(variant)
        self.set_button_size(size)
        if icon_name:
            self.setIcon(make_icon(icon_name))
        if icon is not None:
            self.setIcon(icon)
        if full_width:
            self.set_full_width(True)
        if tooltip:
            self.setToolTip(tooltip)
        if disabled:
            self.setEnabled(False)

    # ------------------------------------------------------------------ 属性
    def set_variant(self, variant: str) -> None:
        if variant not in VARIANTS:
            raise ValueError(f"未知按钮样式：{variant!r}（可用：{VARIANTS}）")
        self.setProperty("variant", variant)
        self._repolish()

    def variant(self) -> str:
        return str(self.property("variant") or "secondary")

    def set_button_size(self, size: str) -> None:
        if size not in SIZES:
            raise ValueError(f"未知按钮尺寸：{size!r}（可用：{SIZES}）")
        self.setProperty("btnSize", size)
        self._repolish()

    def size_name(self) -> str:
        return str(self.property("btnSize") or "md")

    def set_icon_name(self, name: str, size: int = 16) -> None:
        self.setIcon(make_icon(name, size=size))

    def set_full_width(self, full_width: bool = True) -> None:
        policy = self.sizePolicy()
        if full_width:
            policy.setHorizontalPolicy(QSizePolicy.Policy.Expanding)
        else:
            policy.setHorizontalPolicy(QSizePolicy.Policy.Preferred)
        self.setSizePolicy(policy)

    def _repolish(self) -> None:
        style = self.style()
        style.unpolish(self)
        style.polish(self)


class PrimaryButton(Button):
    """主按钮（variant=default）。"""

    def __init__(self, text: str = "", parent: QWidget | None = None, **kwargs) -> None:
        kwargs.setdefault("variant", "default")
        super().__init__(text, parent, **kwargs)


class OutlineButton(Button):
    """描边按钮。"""

    def __init__(self, text: str = "", parent: QWidget | None = None, **kwargs) -> None:
        kwargs.setdefault("variant", "outline")
        super().__init__(text, parent, **kwargs)


class GhostButton(Button):
    """幽灵按钮（无背景，悬停才出现背景）。"""

    def __init__(self, text: str = "", parent: QWidget | None = None, **kwargs) -> None:
        kwargs.setdefault("variant", "ghost")
        super().__init__(text, parent, **kwargs)


class IconButton(Button):
    """图标按钮（必须提供 tooltip）。"""

    def __init__(
        self,
        icon_name: str,
        parent: QWidget | None = None,
        *,
        tooltip: str = "",
        size: str = "md",
        variant: str = "ghost",
    ) -> None:
        if not tooltip:
            raise ValueError("图标按钮必须提供 tooltip 以便无障碍访问")
        super().__init__("", parent, variant=variant, size=size, icon_name=icon_name, tooltip=tooltip)
        self.setProperty("role", "icon")
        self._repolish()
