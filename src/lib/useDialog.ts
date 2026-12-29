import { useEffect, useRef, type RefObject } from "react";

/** Modal layer shared by the collectibles and the chest: Esc / backdrop closes, focus moves in and back out. */
export function useDialog(onClose: () => void, firstRef: RefObject<HTMLElement | null>, returnTo: RefObject<HTMLElement | null>) {
  // the latest onClose without re-running the open/close effect on every Home render (focus must not jump)
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  // a passive effect on purpose: its cleanup runs after the page behind is no longer inert, so focus can go back
  useEffect(() => {
    // returnTo is set by whoever opened the dialog *before* opening it: once the page behind turns inert the
    // browser has already dropped focus from the opener, so document.activeElement is no longer it here
    const back = returnTo.current;
    (firstRef.current?.querySelector("button") ?? firstRef.current)?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      back?.focus();
    };
  }, [firstRef, returnTo]);
}
