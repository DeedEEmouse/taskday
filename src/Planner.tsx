import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { Check, Link2, Plus, Trash2, X } from 'lucide-react'
import { type Task } from './model'
import './planner.css'

export type Lane = 'planned' | 'actual'
export type ScheduleEntry = {
  id: string
  user_id: string
  day: string
  start_time: string
  end_time: string
  start_hour: number
  end_hour: number
  lane: Lane
  title: string
  notes: string
  status: 'planned' | 'done'
  task_id: string | null
}

type Props = {
  day: string
  entries: ScheduleEntry[]
  userId: string
  busy: boolean
  tasks: Task[]
  doneIds: Set<string>
  onToggleTask: (task: Task) => Promise<void>
  onSave: (entry: ScheduleEntry) => Promise<boolean>
  onDelete: (entry: ScheduleEntry) => Promise<boolean>
  quickPlanTask?: Task | null
  onClearQuickPlan?: () => void
}

type Selection = { lane: Lane; start: number; end: number }
type Gesture =
  | {
      kind: 'select'
      lane: Lane
      anchor: number
      last: number
      activated: boolean
      startX: number
      startY: number
      timer: ReturnType<typeof setTimeout> | null
    }
  | {
      kind: 'move'
      entry: ScheduleEntry
      activated: boolean
      target: number
      startX: number
      startY: number
      timer: ReturnType<typeof setTimeout>
    }

const FIRST = 8
const LAST = 26
const LONG_PRESS_MS = 350
const SCROLL_CANCEL_PX = 8
const hours = Array.from({ length: LAST - FIRST }, (_, i) => FIRST + i)
const label = (hour: number) => `${String(hour % 24).padStart(2, '0')}:00`

const newEntry = (userId: string, day: string, lane: Lane, start: number, end: number): ScheduleEntry => ({
  id: crypto.randomUUID(),
  user_id: userId,
  day,
  lane,
  start_hour: start,
  end_hour: end,
  start_time: label(start),
  end_time: label(end),
  title: '',
  notes: '',
  status: 'planned',
  task_id: null,
})

export default function Planner({
  day,
  entries,
  userId,
  busy,
  tasks,
  doneIds,
  onToggleTask,
  onSave,
  onDelete,
  quickPlanTask,
  onClearQuickPlan,
}: Props) {
  const [editing, setEditing] = useState<ScheduleEntry | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [gestureActive, setGestureActive] = useState(false)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const gesture = useRef<Gesture | null>(null)
  const board = useRef<HTMLDivElement | null>(null)

  const items = entries.filter(item => item.day === day).sort((a, b) => a.start_hour - b.start_hour)
  const linked = (entry: ScheduleEntry) => tasks.find(task => task.id === entry.task_id)
  const completed = (entry: ScheduleEntry) =>
    entry.task_id && linked(entry) ? doneIds.has(entry.task_id) : entry.status === 'done'
  const conflicts = (lane: Lane, start: number, end: number, except?: string) =>
    items.some(item => item.lane === lane && item.id !== except && start < item.end_hour && end > item.start_hour)

  function clearGestureTimer(g: Gesture | null) {
    if (!g) return
    if (g.timer) clearTimeout(g.timer)
  }

  useEffect(() => {
    setSelection(null)
    setEditing(null)
    setMoving(null)
    setGestureActive(false)
    clearGestureTimer(gesture.current)
    gesture.current = null
  }, [day])

  useEffect(() => {
    return () => {
      clearGestureTimer(gesture.current)
    }
  }, [])

  const modalRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!editing) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEditing(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [editing])

  // Prevent scroll chaining from inside the schedule modal to the background page
  useEffect(() => {
    const el = modalRef.current
    if (!editing || !el) return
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

      // Allow scrolling inside textarea if it has its own overflow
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
  }, [editing])

  // Prevent browser scroll once long-press gesture is active on touch devices
  useEffect(() => {
    const el = board.current
    if (!el) return
    const handleTouchMove = (e: TouchEvent) => {
      if (gesture.current?.activated && e.cancelable) {
        e.preventDefault()
      }
    }
    el.addEventListener('touchmove', handleTouchMove, { passive: false })
    return () => {
      el.removeEventListener('touchmove', handleTouchMove)
    }
  }, [])

  // Handle quick-plan trigger from Today's To-Do list
  useEffect(() => {
    if (!quickPlanTask) return
    const hour = hours.find(h => h >= 9 && !conflicts('planned', h, h + 1)) ?? hours.find(h => !conflicts('planned', h, h + 1))
    if (hour === undefined) {
      setFormError('預計欄已排滿，請先調整時段。')
    } else {
      setEditing({
        ...newEntry(userId, day, 'planned', hour, hour + 1),
        task_id: quickPlanTask.id,
        title: quickPlanTask.title,
      })
      setFormError('')
    }
    onClearQuickPlan?.()
  }, [quickPlanTask])

  function openNew(lane: Lane, start: number, end: number) {
    setEditing(newEntry(userId, day, lane, start, end))
    setFormError('')
    setSelection(null)
  }

  function hourFromClientY(clientY: number): number | null {
    const rect = board.current?.getBoundingClientRect()
    if (!rect) return null
    const headerHeight = 44
    const rowHeight = (rect.height - headerHeight) / hours.length
    if (rowHeight <= 0) return null
    const offsetY = clientY - rect.top - headerHeight
    const rawIndex = Math.floor(offsetY / rowHeight)
    const clampedIndex = Math.max(0, Math.min(hours.length - 1, rawIndex))
    return hours[clampedIndex]
  }

  function cellAt(x: number, y: number): { lane: Lane; hour: number } | null {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-lane][data-hour]')
    if (element && board.current?.contains(element)) {
      return { lane: element.dataset.lane as Lane, hour: Number(element.dataset.hour) }
    }
    const rect = board.current?.getBoundingClientRect()
    const hour = hourFromClientY(y)
    if (!rect || hour === null) return null
    const lane: Lane = x < rect.left + rect.width / 2 ? 'planned' : 'actual'
    return { lane, hour }
  }

  function pointerDown(event: PointerEvent<HTMLElement>) {
    if (busy || editing || (event.pointerType === 'mouse' && event.button !== 0)) return
    const boardEl = event.currentTarget
    const pointerId = event.pointerId
    const isTouch = event.pointerType !== 'mouse'
    const card = (event.target as HTMLElement).closest<HTMLElement>('[data-entry]')

    if (card) {
      const entry = items.find(item => item.id === card.dataset.entry)
      if (!entry) return
      const timer = setTimeout(() => {
        const g = gesture.current
        if (g?.kind === 'move' && g.entry.id === entry.id) {
          g.activated = true
          setMoving(entry.id)
          setGestureActive(true)
          if (!boardEl.hasPointerCapture(pointerId)) {
            try { boardEl.setPointerCapture(pointerId) } catch { /* ignore */ }
          }
          navigator.vibrate?.(18)
        }
      }, LONG_PRESS_MS)
      gesture.current = {
        kind: 'move',
        entry,
        activated: false,
        target: entry.start_hour,
        startX: event.clientX,
        startY: event.clientY,
        timer,
      }
      if (!isTouch) {
        boardEl.setPointerCapture(pointerId)
      }
    } else {
      const cell = cellAt(event.clientX, event.clientY)
      if (!cell || conflicts(cell.lane, cell.hour, cell.hour + 1)) return

      if (isTouch) {
        // Touch/mobile: require long press before starting slot selection so normal scrolling works smoothly
        const timer = setTimeout(() => {
          const g = gesture.current
          if (g?.kind === 'select' && !g.activated) {
            g.activated = true
            setGestureActive(true)
            setSelection({ lane: g.lane, start: g.anchor, end: g.anchor + 1 })
            if (!boardEl.hasPointerCapture(pointerId)) {
              try { boardEl.setPointerCapture(pointerId) } catch { /* ignore */ }
            }
            navigator.vibrate?.(18)
          }
        }, LONG_PRESS_MS)
        gesture.current = {
          kind: 'select',
          lane: cell.lane,
          anchor: cell.hour,
          last: cell.hour,
          activated: false,
          startX: event.clientX,
          startY: event.clientY,
          timer,
        }
      } else {
        // Desktop mouse: immediate drag-to-select
        gesture.current = {
          kind: 'select',
          lane: cell.lane,
          anchor: cell.hour,
          last: cell.hour,
          activated: true,
          startX: event.clientX,
          startY: event.clientY,
          timer: null,
        }
        setGestureActive(true)
        setSelection({ lane: cell.lane, start: cell.hour, end: cell.hour + 1 })
        boardEl.setPointerCapture(pointerId)
      }
    }
  }

  function pointerMove(event: PointerEvent<HTMLElement>) {
    const g = gesture.current
    if (!g) return

    // Before long-press activates on touch devices, if finger moves (scrolling), cancel the gesture cleanly
    if (!g.activated) {
      const dx = Math.abs(event.clientX - g.startX)
      const dy = Math.abs(event.clientY - g.startY)
      if (dx > SCROLL_CANCEL_PX || dy > SCROLL_CANCEL_PX) {
        clearGestureTimer(g)
        gesture.current = null
      }
      return
    }

    if (event.cancelable) {
      event.preventDefault()
    }

    const hour = hourFromClientY(event.clientY)
    if (hour === null) return

    if (g.kind === 'select') {
      g.last = hour
      const start = Math.min(g.anchor, hour)
      const end = Math.max(g.anchor, hour) + 1
      setSelection({ lane: g.lane, start, end })
    } else if (g.kind === 'move') {
      const span = g.entry.end_hour - g.entry.start_hour
      g.target = Math.max(FIRST, Math.min(hour, LAST - span))
      setSelection({ lane: g.entry.lane, start: g.target, end: g.target + span })
    }
  }

  function pointerEnd(event: PointerEvent<HTMLElement>) {
    const g = gesture.current
    gesture.current = null
    setMoving(null)
    setGestureActive(false)
    if (!g) {
      setSelection(null)
      return
    }
    clearGestureTimer(g)

    if (g.kind === 'move') {
      if (!g.activated) {
        setEditing({ ...g.entry })
        setFormError('')
      } else if (g.target !== g.entry.start_hour) {
        const start = g.target
        const end = start + g.entry.end_hour - g.entry.start_hour
        if (!conflicts(g.entry.lane, start, end, g.entry.id)) {
          void onSave({ ...g.entry, start_hour: start, end_hour: end, start_time: label(start), end_time: label(end) })
        }
      }
    } else if (g.activated) {
      const start = Math.min(g.anchor, g.last)
      const end = Math.max(g.anchor, g.last) + 1
      if (conflicts(g.lane, start, end)) setFormError('所選時段與現有行程重疊，請選擇空白時段。')
      else openNew(g.lane, start, end)
    }

    setSelection(null)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      try { event.currentTarget.releasePointerCapture(event.pointerId) } catch { /* ignore */ }
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!editing) return
    if (editing.start_hour < 0 || editing.end_hour > 26 || editing.end_hour <= editing.start_hour) {
      setFormError('請選擇有效的起訖時間。')
      return
    }
    if (conflicts(editing.lane, editing.start_hour, editing.end_hour, editing.id)) {
      setFormError('此欄位的時段與現有行程重疊。')
      return
    }
    const title = editing.title.trim() || tasks.find(t => t.id === editing.task_id)?.title || ''
    if (!title) {
      setFormError('請輸入內容或連結待辦。')
      return
    }
    setSubmitting(true)
    const saved = await onSave({
      ...editing,
      title,
      start_time: label(editing.start_hour),
      end_time: label(editing.end_hour),
    })
    setSubmitting(false)
    if (saved) setEditing(null)
    else setFormError('儲存失敗，請再試一次。')
  }

  async function toggleEntry(entry: ScheduleEntry) {
    const task = linked(entry)
    if (task) await onToggleTask(task)
    else await onSave({ ...entry, status: entry.status === 'done' ? 'planned' : 'done' })
  }

  return (
    <section className="embedded-planner" aria-label="一日時間軸">
      <div className="section-title planner-section-head">
        <div>
          <h2>一日時間軸 <span className="beta-chip">BETA</span></h2>
          <p>左邊記預計、右邊記實際；手機長按空格再滑動可建立時段，長按方塊可拖動改時間。</p>
        </div>
        <button className="secondary add-slot-btn" type="button" onClick={() => openNew('planned', 9, 10)}>
          <Plus size={16} /> 新增時段
        </button>
      </div>

      {formError && !editing && <p className="validation" role="alert">{formError}</p>}

      <div
        className={`schedule-board ${gestureActive ? 'is-gesture-active' : ''}`}
        ref={board}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerEnd}
        onPointerCancel={() => {
          clearGestureTimer(gesture.current)
          gesture.current = null
          setMoving(null)
          setGestureActive(false)
          setSelection(null)
        }}
      >
        <div className="schedule-header">預計要做</div>
        <div className="schedule-header schedule-clock">時間</div>
        <div className="schedule-header">實際做了</div>

        {hours.map(hour => (
          <div className="schedule-row" key={hour}>
            <div className="schedule-cell" data-lane="planned" data-hour={hour} aria-label={`預計 ${label(hour)} 至 ${label(hour + 1)}`} />
            <div className="schedule-hour">{label(hour)}</div>
            <div className="schedule-cell" data-lane="actual" data-hour={hour} aria-label={`實際 ${label(hour)} 至 ${label(hour + 1)}`} />
          </div>
        ))}

        {selection && (
          <div
            className={`schedule-selection ${selection.lane}`}
            style={{
              top: `calc(44px + ${selection.start - FIRST} * var(--hour-height))`,
              height: `calc(${selection.end - selection.start} * var(--hour-height))`,
            }}
          />
        )}

        {items
          .filter(item => item.start_hour >= FIRST && item.end_hour <= LAST)
          .map(entry => (
            <div
              key={entry.id}
              data-entry={entry.id}
              className={`schedule-block ${entry.lane} ${completed(entry) ? 'is-done' : ''} ${moving === entry.id ? 'is-moving' : ''}`}
              style={{
                top: `calc(44px + ${entry.start_hour - FIRST} * var(--hour-height) + 3px)`,
                height: `calc(${entry.end_hour - entry.start_hour} * var(--hour-height) - 6px)`,
              }}
              role="button"
              tabIndex={0}
              aria-label={`${entry.lane === 'planned' ? '預計' : '實際'} ${label(entry.start_hour)} 到 ${label(entry.end_hour)} ${linked(entry)?.title ?? entry.title}，點擊編輯，長按拖動`}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  setEditing({ ...entry })
                  setFormError('')
                }
              }}
            >
              <strong>{linked(entry)?.title ?? entry.title}</strong>
              <span>
                {label(entry.start_hour)}–{label(entry.end_hour)} {entry.task_id && <Link2 size={12} />}
              </span>
            </div>
          ))}
      </div>

      {items.some(item => item.start_hour < FIRST) && (
        <p className="timeline-help">
          舊行程中早於 08:00 的時段：{items.filter(item => item.start_hour < FIRST).map(item => `${label(item.start_hour)} ${item.title}`).join('、')}。可用上方「新增時段」重新安排。
        </p>
      )}

      {editing && (
        <div className="modal-backdrop schedule-modal-backdrop">
          <div ref={modalRef} className="modal schedule-modal" role="dialog" aria-modal="false" aria-label="編輯行程">
            <div className="modal-head">
              <div>
                <span className="eyebrow">DAILY SCHEDULE</span>
                <h2>{items.some(item => item.id === editing.id) ? '編輯時段' : '新增時段'}</h2>
              </div>
              <button className="icon-button" aria-label="關閉" onClick={() => setEditing(null)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={submit}>
              <div className="field-grid">
                <label className="field">
                  欄位
                  <select
                    value={editing.lane}
                    onChange={event => setEditing({ ...editing, lane: event.target.value as Lane })}
                  >
                    <option value="planned">預計要做</option>
                    <option value="actual">實際做了</option>
                  </select>
                </label>
                <label className="field">
                  連結今日待辦
                  <select
                    value={editing.task_id ?? ''}
                    onChange={event => {
                      const id = event.target.value || null
                      setEditing({
                        ...editing,
                        task_id: id,
                        title: id ? tasks.find(t => t.id === id)?.title ?? editing.title : editing.title,
                      })
                    }}
                  >
                    <option value="">不連結</option>
                    {tasks.map(task => (
                      <option key={task.id} value={task.id}>
                        {task.title}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                內容
                <input
                  maxLength={100}
                  autoFocus
                  value={editing.title}
                  onChange={event => setEditing({ ...editing, title: event.target.value })}
                  placeholder="讀書、運動、休息…"
                />
              </label>
              <div className="field-grid">
                <label className="field">
                  開始
                  <select
                    value={editing.start_hour}
                    onChange={event => setEditing({ ...editing, start_hour: Number(event.target.value) })}
                  >
                    {hours.map(hour => (
                      <option key={hour} value={hour}>
                        {label(hour)}
                        {hour >= 24 ? ' 隔天' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  結束
                  <select
                    value={editing.end_hour}
                    onChange={event => setEditing({ ...editing, end_hour: Number(event.target.value) })}
                  >
                    {hours.map(hour => (
                      <option key={hour + 1} value={hour + 1}>
                        {label(hour + 1)}
                        {hour + 1 >= 24 ? ' 隔天' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                備註（選填）
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={editing.notes}
                  onChange={event => setEditing({ ...editing, notes: event.target.value })}
                />
              </label>
              {formError && (
                <p className="validation" role="alert">
                  {formError}
                </p>
              )}
              <div className="modal-actions">
                {items.some(item => item.id === editing.id) && (
                  <button
                    className="secondary delete-entry"
                    type="button"
                    disabled={busy || submitting}
                    onClick={async () => {
                      if (window.confirm('刪除這個時段？') && (await onDelete(editing))) setEditing(null)
                    }}
                  >
                    <Trash2 size={15} />
                    刪除
                  </button>
                )}
                {items.some(item => item.id === editing.id) && (
                  <button
                    className="secondary"
                    type="button"
                    disabled={busy || submitting}
                    onClick={async () => {
                      await toggleEntry(editing)
                      setEditing(null)
                    }}
                  >
                    <Check size={15} />
                    {completed(editing) ? '取消完成' : '標記完成'}
                  </button>
                )}
                <button className="secondary" type="button" onClick={() => setEditing(null)}>
                  取消
                </button>
                <button className="primary" disabled={submitting || busy}>
                  {submitting ? '儲存中…' : '儲存'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
