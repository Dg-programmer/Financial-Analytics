import { useEffect, useRef, useState } from 'react'
import '../movable-chat.css'

const margin = 12
const moveThreshold = 5
const arrowSteps = {
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
}

function readViewport() {
  const view = window.visualViewport
  return {
    left: view?.offsetLeft ?? 0,
    top: view?.offsetTop ?? 0,
    width: view?.width ?? document.documentElement.clientWidth,
    height: view?.height ?? document.documentElement.clientHeight,
  }
}

function findGrip(target) {
  const grip = target.closest('[data-chat-grip]')
  const control = target.closest('button, a, input, select, textarea, [role="button"]')
  return grip && (!control || control === grip) ? grip : null
}

function measure(frame, viewport) {
  // A shared bottom-right anchor keeps the launcher beside the open panel’s position.
  const box = frame.getBoundingClientRect()
  return {
    right: viewport.left + viewport.width - box.right,
    bottom: viewport.top + viewport.height - box.bottom,
    maxRight: viewport.width - box.width - margin,
    maxBottom: viewport.height - box.height - margin,
  }
}

function keepVisible(inset, limit) {
  return Math.max(margin, Math.min(inset, limit))
}

export default function MovableChat({ open, onToggle, disabled, children }) {
  const frame = useRef(null)
  const launcher = useRef(null)
  const gesture = useRef(null)
  const suppressClick = useRef(false)
  const wasOpen = useRef(open)
  const [viewport, setViewport] = useState(readViewport)
  const [position, setPosition] = useState(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    const view = window.visualViewport
    const update = () => setViewport(readViewport())
    window.addEventListener('resize', update)
    view?.addEventListener('resize', update)
    view?.addEventListener('scroll', update)
    return () => {
      window.removeEventListener('resize', update)
      view?.removeEventListener('resize', update)
      view?.removeEventListener('scroll', update)
    }
  }, [])

  useEffect(() => {
    if ((wasOpen.current !== open || disabled) && gesture.current) {
      gesture.current = null
      setDragging(false)
    }
    if (wasOpen.current && !open && !disabled) launcher.current?.focus({ preventScroll: true })
    wasOpen.current = open
  }, [open, disabled])

  function startDrag(event) {
    if (!event.isPrimary || event.button !== 0 || disabled) return
    const grip = findGrip(event.target)
    if (!grip) return
    suppressClick.current = false
    gesture.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      bounds: measure(frame.current, viewport),
      moved: false,
    }
    grip.setPointerCapture(event.pointerId)
  }

  function moveDrag(event) {
    const current = gesture.current
    if (!current || current.id !== event.pointerId) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (!current.moved) {
      if (Math.hypot(dx, dy) < moveThreshold) return
      current.moved = true
      suppressClick.current = true
      setDragging(true)
    }
    setPosition({
      right: keepVisible(current.bounds.right - dx, current.bounds.maxRight),
      bottom: keepVisible(current.bounds.bottom - dy, current.bounds.maxBottom),
    })
  }

  function stopDrag(event) {
    if (gesture.current?.id !== event.pointerId) return
    gesture.current = null
    setDragging(false)
  }

  function moveWithKeyboard(event) {
    if (!event.target.matches('[data-chat-grip]') || disabled) return
    if (event.key === 'Home') {
      event.preventDefault()
      setPosition(null)
      return
    }
    const direction = arrowSteps[event.key]
    if (!direction) return
    event.preventDefault()
    const step = event.shiftKey ? 48 : 16
    const bounds = measure(frame.current, viewport)
    setPosition({
      right: keepVisible(bounds.right + direction[0] * step, bounds.maxRight),
      bottom: keepVisible(bounds.bottom + direction[1] * step, bounds.maxBottom),
    })
  }

  return <div
    className={`movable-chat${open ? ' is-open' : ''}${dragging ? ' is-dragging' : ''}`}
    ref={frame}
    style={{
      '--chat-window-inset': `${margin}px`,
      '--chat-window-right': position ? `${position.right}px` : undefined,
      '--chat-window-bottom': position ? `${position.bottom}px` : undefined,
      '--chat-window-view-left': `${viewport.left}px`,
      '--chat-window-view-top': `${viewport.top}px`,
      '--chat-window-view-width': `${viewport.width}px`,
      '--chat-window-view-height': `${viewport.height}px`,
    }}
    onPointerDown={startDrag}
    onPointerMove={moveDrag}
    onPointerUp={stopDrag}
    onPointerCancel={stopDrag}
    onLostPointerCapture={stopDrag}
    onKeyDown={moveWithKeyboard}
  >
    {!open && <button
      type="button"
      className="movable-chat-launcher"
      ref={launcher}
      aria-label="Ask Gemini"
      aria-haspopup="dialog"
      aria-expanded={false}
      aria-description="Drag or use the arrow keys to move. Press Home to reset the position."
      title="Ask Gemini · Drag to move"
      data-chat-grip
      disabled={disabled}
      onClick={(event) => {
        if (suppressClick.current && event.detail !== 0) return
        onToggle()
      }}
    >
      <span className="movable-chat-pet" aria-hidden="true">
        <span className="movable-chat-pet-eyes"/>
        <span className="movable-chat-pet-beak"/>
        <span className="movable-chat-pet-belly"/>
      </span>
    </button>}
    {children}
  </div>
}
