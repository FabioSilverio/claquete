import { createStore } from "../lib/store";
import type { Slash } from "./slash";
import type { BlockId } from "./schema";

export type Rect = { left: number; right: number; top: number; bottom: number };
export type PostHeading = { pos: number; level: number; text: string };

export const pst = createStore({
  block: "paragraph" as BlockId,
  marks: [] as string[],
  rect: null as Rect | null,
  caret: null as { left: number; top: number; bottom: number } | null,
  link: null as string | null,
  slash: null as Slash,
  ghost: false,
  focused: false,
  thinking: false,
  words: 0,
  minutes: 1,
  headings: [] as PostHeading[],
  headingIndex: -1,
});
