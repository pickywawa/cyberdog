// Reordering the bar while customizing it: the dragged view moves live and the others slide out of its way (the
// <TransitionGroup> of the bar animates them); the order is saved when it is dropped on the bar, and Escape or a drop
// elsewhere puts it back.
import { ref } from 'vue'
import { saveBarOrder } from './bar-layout'

export function useBarDrag() {
  /** the keys of the configurable views while one is dragged */
  const order = ref<string[] | null>(null)
  const dragging = ref<string | null>(null)
  let dropped = false

  function start(event: DragEvent, key: string, shown: string[]): void {
    order.value = shown
    dropped = false
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
      event.dataTransfer.setData('text/plain', key)
    }
    // the placeholder look comes after the browser took its picture of the button
    requestAnimationFrame(() => (dragging.value = key))
  }

  function over(event: DragEvent, key: string): void {
    const moving = dragging.value
    if (!order.value || !moving) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
    if (moving === key) return
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const after = event.clientY > box.top + box.height / 2
    const next = order.value.filter(k => k !== moving)
    next.splice(next.indexOf(key) + (after ? 1 : 0), 0, moving)
    if (next.join() !== order.value.join()) order.value = next
  }

  /** the bar itself accepts the drop (between two buttons, on the spacer) */
  function overBar(event: DragEvent): void {
    if (order.value) event.preventDefault()
  }

  function drop(event: DragEvent): void {
    if (!order.value) return
    event.preventDefault()
    dropped = true
  }

  function end(): void {
    if (dropped && order.value) saveBarOrder(order.value)
    order.value = null
    dragging.value = null
  }

  return { order, dragging, start, over, overBar, drop, end }
}
