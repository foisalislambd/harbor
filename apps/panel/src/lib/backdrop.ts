import { useRef, type MouseEvent } from "react";

/** Close a layer only when the press starts and ends on the backdrop.
 * A control that moves on mousedown must not turn the following click into a dismiss. */
export function useBackdropDismiss(onClose: () => void) {
  const armed = useRef(false);
  return {
    onMouseDown(event: MouseEvent) {
      armed.current = event.target === event.currentTarget;
    },
    onClick(event: MouseEvent) {
      if (armed.current && event.target === event.currentTarget) onClose();
      armed.current = false;
    },
  };
}

/** Escape closes a nested picker first. The next Escape closes the layer.
 * A dialog whose own search field is a combobox is not a nested picker. */
export function onLayerEscape(event: KeyboardEvent, panel: ParentNode | null, onClose: () => void) {
  if (event.key !== "Escape") return;
  if (panel?.querySelector("[data-nested-layer]")) return;
  event.preventDefault();
  event.stopPropagation();
  onClose();
}
