import { create } from "zustand";

export type DockZone = "left" | "right" | "floating";

export type PanelCardId =
  | "import"
  | "image-settings"
  | "layers"
  | "history"
  | "sky"
  | "seam"
  | "pack"
  | "export";

export interface FloatingRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DockCardState {
  id: PanelCardId;
  zone: DockZone;
  /** 停靠在 left/right 时的顺序索引 */
  order: number;
  /** 记住浮出前的停靠侧，点击归位时自动回到原侧 */
  lastDockedZone: "left" | "right";
  collapsed: boolean;
  floatingRect: FloatingRect;
  zIndex: number;
}

interface PersistedDockState {
  version: number;
  cards: Record<PanelCardId, DockCardState>;
  nextZ: number;
}

const STORAGE_KEY = "skykit-dock-layout-v1";
const SCHEMA_VERSION = 1;

export const DEFAULT_CARD_CONFIG: Record<PanelCardId, DockCardState> = {
  import: {
    id: "import",
    zone: "left",
    order: 0,
    lastDockedZone: "left",
    collapsed: false,
    floatingRect: { x: 80, y: 96, width: 300, height: 380 },
    zIndex: 40,
  },
  "image-settings": {
    id: "image-settings",
    zone: "left",
    order: 1,
    lastDockedZone: "left",
    collapsed: false,
    floatingRect: { x: 110, y: 140, width: 300, height: 260 },
    zIndex: 41,
  },
  layers: {
    id: "layers",
    zone: "left",
    order: 2,
    lastDockedZone: "left",
    collapsed: false,
    floatingRect: { x: 140, y: 184, width: 320, height: 360 },
    zIndex: 42,
  },
  history: {
    id: "history",
    zone: "left",
    order: 3,
    lastDockedZone: "left",
    collapsed: false,
    floatingRect: { x: 170, y: 228, width: 300, height: 300 },
    zIndex: 43,
  },
  sky: {
    id: "sky",
    zone: "right",
    order: 0,
    lastDockedZone: "right",
    collapsed: false,
    floatingRect: { x: 520, y: 96, width: 320, height: 340 },
    zIndex: 44,
  },
  seam: {
    id: "seam",
    zone: "right",
    order: 1,
    lastDockedZone: "right",
    collapsed: true,
    floatingRect: { x: 550, y: 136, width: 320, height: 300 },
    zIndex: 45,
  },
  pack: {
    id: "pack",
    zone: "right",
    order: 2,
    lastDockedZone: "right",
    collapsed: false,
    floatingRect: { x: 580, y: 176, width: 320, height: 340 },
    zIndex: 46,
  },
  export: {
    id: "export",
    zone: "right",
    order: 3,
    lastDockedZone: "right",
    collapsed: false,
    floatingRect: { x: 610, y: 216, width: 320, height: 360 },
    zIndex: 47,
  },
};

function cloneDefaults(): Record<PanelCardId, DockCardState> {
  const result = {} as Record<PanelCardId, DockCardState>;
  (Object.keys(DEFAULT_CARD_CONFIG) as PanelCardId[]).forEach((key) => {
    const item = DEFAULT_CARD_CONFIG[key];
    result[key] = {
      ...item,
      floatingRect: { ...item.floatingRect },
    };
  });
  return result;
}

function loadPersisted(): {
  cards: Record<PanelCardId, DockCardState>;
  nextZ: number;
} {
  const defaults = cloneDefaults();
  if (typeof window === "undefined") {
    return { cards: defaults, nextZ: 50 };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { cards: defaults, nextZ: 50 };
    const parsed = JSON.parse(raw) as {
      version?: unknown;
      cards?: Record<string, Record<string, unknown> | undefined>;
      nextZ?: unknown;
    };
    if (parsed.version !== SCHEMA_VERSION || !parsed.cards) {
      return { cards: defaults, nextZ: 50 };
    }
    const merged = cloneDefaults();
    (Object.keys(merged) as PanelCardId[]).forEach((id) => {
      const saved = parsed.cards?.[id];
      if (!saved) return;
      const rect = saved.floatingRect as Record<string, unknown> | undefined;
      merged[id] = {
        ...merged[id],
        zone:
          saved.zone === "left" ||
          saved.zone === "right" ||
          saved.zone === "floating"
            ? saved.zone
            : merged[id].zone,
        order: typeof saved.order === "number" ? saved.order : merged[id].order,
        lastDockedZone:
          saved.lastDockedZone === "left" || saved.lastDockedZone === "right"
            ? saved.lastDockedZone
            : merged[id].lastDockedZone,
        collapsed:
          typeof saved.collapsed === "boolean"
            ? saved.collapsed
            : merged[id].collapsed,
        floatingRect:
          rect &&
          typeof rect.x === "number" &&
          typeof rect.y === "number" &&
          typeof rect.width === "number" &&
          typeof rect.height === "number"
            ? {
                x: Math.max(8, rect.x),
                y: Math.max(40, rect.y),
                width: Math.max(240, rect.width),
                height: Math.max(180, rect.height),
              }
            : merged[id].floatingRect,
        zIndex:
          typeof saved.zIndex === "number" ? saved.zIndex : merged[id].zIndex,
      };
    });
    return {
      cards: merged,
      nextZ: typeof parsed.nextZ === "number" ? Math.max(50, parsed.nextZ) : 50,
    };
  } catch {
    return { cards: defaults, nextZ: 50 };
  }
}

function savePersisted(
  cards: Record<PanelCardId, DockCardState>,
  nextZ: number,
): void {
  if (typeof window === "undefined") return;
  try {
    const payload: PersistedDockState = {
      version: SCHEMA_VERSION,
      cards,
      nextZ,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // 忽略持久化异常
  }
}

function reindexZone(
  cards: Record<PanelCardId, DockCardState>,
  zone: "left" | "right",
): void {
  const list = Object.values(cards)
    .filter((c) => c.zone === zone)
    .sort((a, b) => a.order - b.order);
  list.forEach((card, index) => {
    cards[card.id] = { ...card, order: index };
  });
}

interface DockStore {
  cards: Record<PanelCardId, DockCardState>;
  nextZ: number;
  draggingCardId: PanelCardId | null;
  setDraggingCard: (id: PanelCardId | null) => void;
  toggleCollapse: (id: PanelCardId) => void;
  floatCard: (id: PanelCardId, rect?: Partial<FloatingRect>) => void;
  dockCard: (
    id: PanelCardId,
    targetZone?: "left" | "right",
    beforeId?: PanelCardId | null,
  ) => void;
  moveFloatingCard: (id: PanelCardId, x: number, y: number) => void;
  resizeFloatingCard: (id: PanelCardId, width: number, height: number) => void;
  bringToFront: (id: PanelCardId) => void;
  resetDockLayout: () => void;
}

const initial = loadPersisted();

export const useDockStore = create<DockStore>((set, get) => ({
  cards: initial.cards,
  nextZ: initial.nextZ,
  draggingCardId: null,

  setDraggingCard: (id) => {
    set({ draggingCardId: id });
  },

  toggleCollapse: (id) => {
    const current = get().cards;
    const card = current[id];
    const nextCards: Record<PanelCardId, DockCardState> = {
      ...current,
      [id]: { ...card, collapsed: !card.collapsed },
    };
    savePersisted(nextCards, get().nextZ);
    set({ cards: nextCards });
  },

  floatCard: (id, rect) => {
    const current = get().cards;
    const card = current[id];
    const nextZ = get().nextZ + 1;
    const lastDockedZone =
      card.zone === "left" || card.zone === "right"
        ? card.zone
        : card.lastDockedZone;

    const maxX = typeof window !== "undefined" ? Math.max(80, window.innerWidth - 340) : 640;
    const maxY = typeof window !== "undefined" ? Math.max(80, window.innerHeight - 280) : 420;

    const nextRect: FloatingRect = {
      x: Math.min(maxX, Math.max(12, rect?.x ?? card.floatingRect.x)),
      y: Math.min(maxY, Math.max(44, rect?.y ?? card.floatingRect.y)),
      width: Math.max(240, rect?.width ?? card.floatingRect.width),
      height: Math.max(180, rect?.height ?? card.floatingRect.height),
    };

    const nextCards: Record<PanelCardId, DockCardState> = {
      ...current,
      [id]: {
        ...card,
        zone: "floating",
        lastDockedZone,
        collapsed: false,
        floatingRect: nextRect,
        zIndex: nextZ,
      },
    };
    reindexZone(nextCards, "left");
    reindexZone(nextCards, "right");
    savePersisted(nextCards, nextZ);
    set({ cards: nextCards, nextZ });
  },

  dockCard: (id, targetZone, beforeId = null) => {
    const current = get().cards;
    const card = current[id];
    const destZone = targetZone ?? card.lastDockedZone;

    const nextCards: Record<PanelCardId, DockCardState> = { ...current };
    const siblings = Object.values(nextCards)
      .filter((c) => c.zone === destZone && c.id !== id)
      .sort((a, b) => a.order - b.order);

    const moved: DockCardState = {
      ...card,
      zone: destZone,
      lastDockedZone: destZone,
    };

    if (beforeId && beforeId !== id) {
      const insertIndex = siblings.findIndex((c) => c.id === beforeId);
      if (insertIndex >= 0) {
        siblings.splice(insertIndex, 0, moved);
      } else {
        siblings.push(moved);
      }
    } else {
      siblings.push(moved);
    }

    siblings.forEach((item, index) => {
      nextCards[item.id] = { ...item, order: index };
    });

    const otherZone = destZone === "left" ? "right" : "left";
    reindexZone(nextCards, otherZone);
    savePersisted(nextCards, get().nextZ);
    set({ cards: nextCards });
  },

  moveFloatingCard: (id, x, y) => {
    const current = get().cards;
    const card = current[id];
    if (card.zone !== "floating") return;
    const maxX = typeof window !== "undefined" ? Math.max(40, window.innerWidth - 120) : 1000;
    const maxY = typeof window !== "undefined" ? Math.max(44, window.innerHeight - 60) : 700;
    const clampedX = Math.min(maxX, Math.max(0, Math.round(x)));
    const clampedY = Math.min(maxY, Math.max(36, Math.round(y)));

    const nextCards: Record<PanelCardId, DockCardState> = {
      ...current,
      [id]: {
        ...card,
        floatingRect: {
          ...card.floatingRect,
          x: clampedX,
          y: clampedY,
        },
      },
    };
    savePersisted(nextCards, get().nextZ);
    set({ cards: nextCards });
  },

  resizeFloatingCard: (id, width, height) => {
    const current = get().cards;
    const card = current[id];
    if (card.zone !== "floating") return;
    const nextCards: Record<PanelCardId, DockCardState> = {
      ...current,
      [id]: {
        ...card,
        floatingRect: {
          ...card.floatingRect,
          width: Math.max(240, Math.round(width)),
          height: Math.max(180, Math.round(height)),
        },
      },
    };
    savePersisted(nextCards, get().nextZ);
    set({ cards: nextCards });
  },

  bringToFront: (id) => {
    const current = get().cards;
    const card = current[id];
    const nextZ = get().nextZ + 1;
    const nextCards: Record<PanelCardId, DockCardState> = {
      ...current,
      [id]: { ...card, zIndex: nextZ },
    };
    savePersisted(nextCards, nextZ);
    set({ cards: nextCards, nextZ });
  },

  resetDockLayout: () => {
    const defaults = cloneDefaults();
    savePersisted(defaults, 50);
    set({ cards: defaults, nextZ: 50, draggingCardId: null });
  },
}));
