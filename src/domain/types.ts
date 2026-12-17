export interface TaskNode {
  id: string;
  text: string;
  note?: string;
  completed: boolean;
  collapsed: boolean;
  createdAt: number;
  children: TaskNode[];
}

export type ThemeMode = 'system' | 'dark' | 'light';

export type StartupMode = 'off' | 'on' | 'minimized';

export interface AppSettings {
  opacity: number;
  zoom: number;
  theme: ThemeMode;
  shortcut: string;
  alwaysOnTop: boolean;
  showCompleted: boolean;
  startup: StartupMode;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AppData {
  version: number;
  tasks: TaskNode[];
  settings: AppSettings;
  windowBounds: WindowBounds | null;
}

export const DEFAULT_SETTINGS: AppSettings = {
  opacity: 0.9,
  zoom: 1,
  theme: 'dark',
  shortcut: 'Ctrl+Shift+Space',
  alwaysOnTop: false,
  showCompleted: true,
  startup: 'off',
};

export const DEFAULT_APP_DATA: AppData = {
  version: 1,
  tasks: [],
  settings: DEFAULT_SETTINGS,
  windowBounds: null,
};

export type DropPosition = 'before' | 'after' | 'inside';

export type ResizeDirection =
  | 'North' | 'South' | 'East' | 'West'
  | 'NorthEast' | 'NorthWest' | 'SouthEast' | 'SouthWest';

export interface FlatTaskRow {
  node: TaskNode;
  depth: number;
  parentId: string | null;
  siblingIndex: number;
  siblingCount: number;
  hasChildren: boolean;
  directChildCount: number;
  totalDescendants: number;
  completedDescendants: number;
  ancestorIds: string[];
  guideColumns: boolean[];
}

export interface TaskStats {
  total: number;
  completed: number;
  remaining: number;
}
