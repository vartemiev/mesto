import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// jsdom still ships <dialog> without its methods; Modal.tsx only needs the open/closed state.
if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}

// Testing Library does not unmount by itself without globals, so every test starts with an empty DOM.
// BookingForm remembers the organizer, so storage is cleared too: otherwise tests depend on order.
afterEach(() => {
  cleanup();
  localStorage.clear();
});
