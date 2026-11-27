import { useEffect, type RefObject } from 'react'

/**
 * Enables Escape-to-close and prevents scroll chaining from inside a floating modal
 * to the background page, while allowing users to scroll the background page outside the modal.
 */
export function useFloatingModal(
  modalRef: RefObject<HTMLDivElement | null>,
  isOpen: boolean,
  onClose: () => void,
) {
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  useEffect(() => {
    const el = modalRef.current
    if (!isOpen || !el) return
    let startY = 0

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 1) {
        startY = e.touches[0].clientY
      }
    }

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !e.cancelable) return
      const currentY = e.touches[0].clientY
      const dy = currentY - startY

      const target = e.target as HTMLElement | null
      if (target && target.tagName === 'TEXTAREA' && target.scrollHeight > target.clientHeight) {
        const atTop = target.scrollTop <= 0 && dy > 0
        const atBottom = target.scrollTop + target.clientHeight >= target.scrollHeight - 1 && dy < 0
        if (!atTop && !atBottom) return
      }

      const canScroll = el.scrollHeight > el.clientHeight + 1
      if (!canScroll) {
        e.preventDefault()
        return
      }
      const atTop = el.scrollTop <= 0 && dy > 0
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && dy < 0
      if (atTop || atBottom) {
        e.preventDefault()
      }
    }

    const onWheel = (e: WheelEvent) => {
      if (!e.cancelable) return
      const target = e.target as HTMLElement | null
      if (target && target.tagName === 'TEXTAREA' && target.scrollHeight > target.clientHeight) {
        const atTop = target.scrollTop <= 0 && e.deltaY < 0
        const atBottom = target.scrollTop + target.clientHeight >= target.scrollHeight - 1 && e.deltaY > 0
        if (!atTop && !atBottom) return
      }

      const canScroll = el.scrollHeight > el.clientHeight + 1
      if (!canScroll) {
        e.preventDefault()
        return
      }
      const atTop = el.scrollTop <= 0 && e.deltaY < 0
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1 && e.deltaY > 0
      if (atTop || atBottom) {
        e.preventDefault()
      }
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('wheel', onWheel)
    }
  }, [isOpen, modalRef])
}
