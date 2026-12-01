// Layout rhythm, shared by every screen. Values sit on a 4 pt grid.

/** Side padding of every page. Headings, cards and buttons all start on this line. */
export const GUTTER = 20;
/** Space above the top bar, below the status bar. */
export const HEADER_TOP = 8;
/** Height of the top-bar controls (back, settings, theme). Titles centre on this row. */
export const HEADER_ROW = 44;
/** Between sections. Larger than GROUP_GAP so every heading has more space above than below. */
export const SECTION_GAP = 28;
/** Between a section heading and its items, and between items in a group. */
export const GROUP_GAP = 12;
/** Inner padding of cards. */
export const CARD_PAD = 16;
/** Maximum content width on large screens; content centres beyond it. */
export const CONTENT_MAX = 560;
/** Floating tab bar: pill height, and its minimum gap to the bottom edge. Tab pages pad their content past it. */
export const TAB_BAR_H = 64;
export const TAB_BAR_GAP = 12;
