export const CHAT_PILL_HEIGHT_PX = 56;
export const CHAT_PILL_BOTTOM_GAP_PX = 6;

export const CHAT_PILL_OFFSET_BOTTOM_CSS =
  `calc(env(safe-area-inset-bottom, 0px) + ${CHAT_PILL_BOTTOM_GAP_PX}px)`;

export const CHAT_PILL_CLEARANCE_CSS =
  `calc(${CHAT_PILL_HEIGHT_PX + CHAT_PILL_BOTTOM_GAP_PX}px + env(safe-area-inset-bottom, 0px))`;

export const ABOVE_CHAT_PILL_BOTTOM_CSS =
  `calc(env(safe-area-inset-bottom, 0px) + ${CHAT_PILL_HEIGHT_PX + CHAT_PILL_BOTTOM_GAP_PX + 10}px)`;
