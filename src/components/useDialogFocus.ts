import { useEffect, useRef } from 'react';

const dialogs: HTMLElement[] = [];
const focusableSelector = [
  'button:not(:disabled)', 'a[href]', 'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)', 'textarea:not(:disabled)', '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableElements(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(focusableSelector)].filter((element) =>
    element.tabIndex >= 0 && element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility !== 'hidden' && !element.closest('[inert]'));
}

/** Keep keyboard navigation in the topmost dialog and return focus to its opener. */
export function useDialogFocus<T extends HTMLElement = HTMLElement>(open: boolean, onClose: () => void, initialFocusSelector?: string) {
  const dialogRef = useRef<T>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const opener = document.activeElement;
    dialogs.push(dialog);
    const targets = focusableElements(dialog);
    const preferred = initialFocusSelector ? targets.find((element) => element.matches(initialFocusSelector)) : undefined;
    (preferred ?? targets[0] ?? dialog).focus();
    function onKeyDown(event: KeyboardEvent) {
      if (dialogs.at(-1) !== dialog) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const targets = focusableElements(dialog!);
      const first = targets[0];
      const last = targets.at(-1);
      if (!first || !last) {
        event.preventDefault();
        dialog!.focus();
      } else if (!dialog!.contains(document.activeElement) ||
          document.activeElement === (event.shiftKey ? first : last) || document.activeElement === dialog) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      const index = dialogs.indexOf(dialog);
      if (index >= 0) dialogs.splice(index, 1);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [open, initialFocusSelector]);
  return dialogRef;
}
