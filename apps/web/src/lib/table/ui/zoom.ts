/**
 * The pointer gestures that open the large view of a card: a mouse hovers (from tablet width up), a finger
 * presses and holds. `show` opens it, `hide` closes it when the mouse leaves.
 */
export function zoomGestures(show: () => void, hide: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let held = false;
  const clear = (): void => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  return {
    clear,
    down(e: PointerEvent): void {
      held = false;
      clear();
      // Long-press zooms on touch; a mouse hovers instead, and a press means "act", not "look": the zoom goes.
      if (e.pointerType === "mouse") {
        hide();
        return;
      }
      timer = setTimeout(() => {
        held = true;
        show();
      }, 450);
    },
    enter(e: PointerEvent): void {
      // A phone-sized window shows the card on a long press or a right click instead.
      if (e.pointerType !== "mouse" || innerWidth < 768) return;
      clear();
      timer = setTimeout(show, 350);
    },
    leave(e: PointerEvent): void {
      clear();
      if (e.pointerType === "mouse") hide();
    },
    /** True once after a long press: the click that follows it is not a tap. */
    wasHeld(): boolean {
      const was = held;
      held = false;
      return was;
    },
  };
}
