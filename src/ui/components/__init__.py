"""shadcn/ui 风格组件库（统一导出）。

页面只从这里导入组件，不直接使用零散的 Qt 控件。
"""

from __future__ import annotations

from .badge import Badge
from .button import Button, GhostButton, IconButton, OutlineButton, PrimaryButton
from .card import Card, CardContent, CardFooter, CardHeader
from .checkbox import Checkbox
from .dialog import ConfirmDialog, Dialog
from .input import ClearableInput, Input
from .select import Select
from .separator import Progress, Separator
from .switch import Switch
from .table import Table
from .tabs import Tabs
from .textarea import Textarea
from .toast import Toast, ToastManager, toast
from .tooltip import Tooltip, attach as attach_tooltip

__all__ = [
    "Badge",
    "Button",
    "GhostButton",
    "IconButton",
    "OutlineButton",
    "PrimaryButton",
    "Card",
    "CardContent",
    "CardFooter",
    "CardHeader",
    "Checkbox",
    "ConfirmDialog",
    "ClearableInput",
    "Dialog",
    "Input",
    "Select",
    "Progress",
    "Separator",
    "Switch",
    "Table",
    "Tabs",
    "Textarea",
    "Toast",
    "ToastManager",
    "Tooltip",
    "attach_tooltip",
    "toast",
]
