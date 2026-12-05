const DRAG_THRESHOLD = 10;

export function installCalendarSwipe(changeMonth, root = document) {
  let drag = null, suppressClick = false;
  root.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick = false;
    const grid = event.target.closest('.calendar-grid');
    const tapSlop = event.pointerType === 'touch' ? 6 : DRAG_THRESHOLD;
    drag = grid ? { grid, id: event.pointerId, x: event.clientX, y: event.clientY, tapSlop, axis: null } : null;
  });
  root.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId || drag.axis) return;
    const x = Math.abs(event.clientX - drag.x), y = Math.abs(event.clientY - drag.y);
    const distance = Math.max(x, y);
    if (distance >= drag.tapSlop) suppressClick = true;
    if (distance < DRAG_THRESHOLD) return;
    drag.axis = x > y * 1.25 ? 'horizontal' : 'vertical';
    if (drag.axis === 'horizontal' && event.pointerType === 'mouse' && drag.grid.isConnected) drag.grid.setPointerCapture(event.pointerId);
  });
  root.addEventListener('pointerup', event => {
    if (!drag || drag.id !== event.pointerId) return;
    const { grid, x, y, tapSlop, axis } = drag;
    drag = null;
    const dx = event.clientX - x, dy = event.clientY - y;
    suppressClick ||= Math.max(Math.abs(dx), Math.abs(dy)) >= tapSlop;
    if (grid.isConnected && axis !== 'vertical' && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.25) changeMonth(dx < 0 ? 1 : -1);
  });
  root.addEventListener('pointercancel', event => {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    suppressClick = true;
  });
  root.addEventListener('dragstart', event => { if (event.target.closest('.calendar-grid')) event.preventDefault(); });
  root.addEventListener('click', event => {
    if (suppressClick && event.detail > 0 && event.target.closest('.calendar-grid')) {
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}
