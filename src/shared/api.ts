import type { Command, CommandResult } from '../application/commands';
import type { AppEvent } from '../application/engine';
import type { Snapshot } from '../application/snapshot';

export type View = 'widget' | 'tasks' | 'settings';

/** Which corner of the window the widget is drawn in. */
export interface Anchor {
  h: 'left' | 'right';
  v: 'top' | 'bottom';
}

export interface Api {
  snapshot(): Promise<Snapshot>;
  onSnapshot(listener: (s: Snapshot) => void): () => void;
  onEvent(listener: (e: AppEvent) => void): () => void;
  run(command: Command): Promise<CommandResult>;
  open(view: 'tasks' | 'settings'): void;
  close(): void;
  anchor(): Promise<Anchor>;
  onAnchor(listener: (a: Anchor) => void): () => void;
  /** Lets clicks through to other apps when the pointer is not over the widget. */
  setInteractive(on: boolean): void;
  /** Prepares the way to the center for a card of this size, or back to the corner. */
  glideTo(card: { width: number; height: number } | null): void;
  /** Moves the window to this part of the way, from 0 to 1. */
  glideStep(part: number): void;
  dragStart(): void;
  dragMove(): void;
  dragEnd(card: { width: number; height: number }): void;
}
