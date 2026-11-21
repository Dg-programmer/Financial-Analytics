import { useEffect, useId, useRef, useState } from 'react'
import { tools } from '../tools.js'
import { ThemeToggle } from './ThemeToggle.jsx'
import '../chat-dock.css'

const questionLimit = 500
const titleLimit = 80
const storageKey = 'cash-flow-lab.chats.v1'
const initialChat = { id: 'initial', turns: [], draft: '' }
const initialScope = { activeId: initialChat.id, chats: [initialChat] }
const fallbackReasons = {
  'missing-key': 'Local help explains the current inputs. Edit them in the calculator to try a different value.',
  'provider-configuration': 'Gemini is unavailable for this setup.',
  'provider-quota': 'Gemini’s request limit was reached.',
  'provider-timeout': 'Gemini took too long to respond.',
  'provider-unavailable': 'Gemini was temporarily unavailable.',
  'provider-blocked': 'Gemini could not answer this request.',
}

function restoreChats() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(storageKey) ?? '{}')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}

    const restored = Object.entries(saved).flatMap(([key, scope]) => {
      if (!Array.isArray(scope?.chats)) return []
      const chats = scope.chats.filter((chat) => typeof chat?.id === 'string' && Array.isArray(chat.turns))
        .map((chat) => ({
          id: chat.id,
          ...(typeof chat.title === 'string' && { title: chat.title.trim().slice(0, titleLimit) }),
          pinned: chat.pinned === true,
          draft: typeof chat.draft === 'string' ? chat.draft.slice(0, questionLimit) : '',
          turns: chat.turns.filter((turn) => typeof turn?.id === 'string' && typeof turn.question === 'string')
            .map((turn) => {
              const question = turn.question.slice(0, questionLimit)
              if (typeof turn.answer === 'string' && turn.answer.trim()) {
                const mode = turn.mode === 'gemini' ? 'gemini' : 'local'
                const reason = typeof turn.reason === 'string' ? turn.reason : ''
                return { id: turn.id, question, answer: turn.answer, mode, reason }
              }
              const error = typeof turn.error === 'string' ? turn.error : 'The reply was interrupted.'
              return { id: turn.id, question, error }
            }),
        }))
      return [[key, { chats, activeId: scope.activeId }]]
    })
    return Object.fromEntries(restored)
  } catch {
    return {}
  }
}

function chatId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(36)).join('-')
}

function previousMessages(thread) {
  return thread.filter((turn) => turn.answer).slice(-3).flatMap(({ question, answer }) => [
    { role: 'user', text: question.slice(0, questionLimit) },
    { role: 'assistant', text: answer.slice(0, 1200) },
  ])
}

function chatLabel(chat, index) {
  const first = chat.turns[0]?.question.replace(/\s+/g, ' ')
  return chat.title || first || `Chat ${index + 1}`
}

function orderedChats(chats) {
  return chats.map((item, index) => ({ item, index })).reverse()
    .sort((left, right) => Number(Boolean(right.item.pinned)) - Number(Boolean(left.item.pinned)))
}

function CloseIcon() {
  return <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>
}

function Answer({ turn }) {
  return <article className="chat-dock-turn">
    <p className="chat-dock-question"><span className="sr-only">You asked </span>{turn.question}</p>
    <div className="chat-dock-answer">
      {turn.error ? <p className="chat-dock-error" role="alert">{turn.error}</p> : turn.answer ? <>
        <div className="chat-dock-answer-label">{turn.mode === 'gemini' ? 'Gemini' : 'Local explanation'}</div>
        {turn.mode === 'local' && turn.reason && <p className="chat-dock-reason">{Object.hasOwn(fallbackReasons, turn.reason) ? fallbackReasons[turn.reason] : 'Gemini could not answer this request.'}</p>}
        <p className="chat-dock-answer-copy">{turn.answer}</p>
      </> : <p className="chat-dock-pending" role="status"><span/>Reading this calculation…</p>}
    </div>
  </article>
}

export default function ChatDock({ open, onClose, tool, issuer, inputs, geminiEnabled, theme, onToggleTheme }) {
  const titleId = useId()
  const inputId = useId()
  const panel = useRef(null)
  const closeButton = useRef(null)
  const composer = useRef(null)
  const newChatButton = useRef(null)
  const actionPanel = useRef(null)
  const scroller = useRef(null)
  const focusComposer = useRef(false)
  const inFlight = useRef(new Map())
  const [scopes, setScopes] = useState(restoreChats)
  const [management, setManagement] = useState(null)

  const context = `${tool}:${issuer?.id ?? ''}`
  const definition = tools[tool]
  const scope = scopes[context] ?? initialScope
  const chat = scope.chats.find(({ id }) => id === scope.activeId) ?? scope.chats.at(-1)
  const thread = chat?.turns
  const draft = chat?.draft ?? ''
  const requestKey = `${context}/${chat?.id ?? ''}`
  const busy = thread?.some((turn) => !turn.answer && !turn.error)
  const hasCalculation = Boolean(issuer?.id && inputs)

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(scopes))
    } catch {
      // The current workspace still works when browser storage is unavailable.
    }
  }, [scopes])

  useEffect(() => {
    const requests = inFlight.current
    return () => {
      requests.forEach((controller) => controller.abort())
      requests.clear()
    }
  }, [])

  useEffect(() => {
    if (open) closeButton.current?.focus({ preventScroll: true })
    else setManagement(null)
  }, [open])

  useEffect(() => {
    if (!open || !focusComposer.current) return
    focusComposer.current = false
    if (!composer.current?.disabled) composer.current?.focus({ preventScroll: true })
  }, [open, chat?.id])

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const activeDialog = document.activeElement?.closest('[role="dialog"]')
      if (activeDialog && activeDialog !== panel.current) return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [open, onClose])

  useEffect(() => {
    if (open && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [open, thread])

  useEffect(() => {
    if (open && management?.context === context) actionPanel.current?.scrollIntoView({ block: 'nearest' })
  }, [open, context, management?.context, management?.id, management?.mode])

  function updateScope(update) {
    setScopes((previous) => ({
      ...previous,
      [context]: update(previous[context] ?? initialScope),
    }))
  }

  function updateChat(id, update) {
    updateScope((previous) => ({
      ...previous,
      chats: previous.chats.map((item) => item.id === id ? update(item) : item),
    }))
  }

  function newChat() {
    const id = chatId()
    focusComposer.current = true
    setManagement(null)
    updateScope((previous) => ({
      activeId: id,
      chats: [...previous.chats, { ...initialChat, id }],
    }))
  }

  function closeManagement(event) {
    setManagement(null)
    event.currentTarget.closest('li')?.querySelector('.chat-dock-session-options')?.focus()
  }

  function deleteChat(id) {
    const key = `${context}/${id}`
    inFlight.current.get(key)?.abort()
    inFlight.current.delete(key)
    updateScope((previous) => {
      const chats = previous.chats.filter((item) => item.id !== id)
      const keepSelected = chats.some((item) => item.id === previous.activeId)
      return { chats, activeId: keepSelected ? previous.activeId : orderedChats(chats)[0]?.item.id ?? null }
    })
    setManagement(null)
    newChatButton.current?.focus()
  }

  async function ask(value) {
    const question = value.trim()
    if (!chat || !question || question.length > questionLimit || !hasCalculation || busy || inFlight.current.has(requestKey)) return

    const history = previousMessages(thread)
    const id = chatId()
    const controller = new AbortController()
    inFlight.current.set(requestKey, controller)
    updateChat(chat.id, (previous) => ({ ...previous, draft: '', turns: [...previous.turns, { id, question }] }))

    function finish(result) {
      if (controller.signal.aborted) return
      updateChat(chat.id, (previous) => ({
        ...previous,
        turns: previous.turns.map((turn) => turn.id === id ? { ...turn, ...result } : turn),
        draft: result.error ? previous.draft || question : previous.draft,
      }))
    }

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, issuerId: issuer.id, inputs, question, ...(history.length ? { history } : {}) }),
        signal: controller.signal,
      })
      const body = await response.json().catch(() => null)
      if (!response.ok || typeof body?.answer !== 'string' || !body.answer.trim()) {
        throw new Error(body?.error || 'The chat service could not answer. Try again.')
      }
      finish({ answer: body.answer, mode: body.mode, reason: typeof body.reason === 'string' ? body.reason : '' })
    } catch (failure) {
      finish({ error: failure.message || 'The chat service could not answer. Try again.' })
    } finally {
      if (inFlight.current.get(requestKey) === controller) inFlight.current.delete(requestKey)
    }
  }

  if (!open) return null

  return <section id="chat-dock" className="chat-dock" role="dialog" aria-labelledby={titleId} ref={panel}>
    <div className="chat-dock-header" data-chat-grip>
      <div><h2 id={titleId}>Ask Gemini</h2><p>{definition?.name ?? 'Calculator'}{issuer?.name ? ` · ${issuer.name}` : ''}</p></div>
      <div className="chat-dock-header-actions">
        <ThemeToggle theme={theme} onToggle={onToggleTheme} compact/>
        <button className="chat-dock-grip" type="button" data-chat-grip title="Drag or use arrow keys to move" aria-label="Move chat window" aria-description="Use arrow keys to move or Home to reset the position."><i aria-hidden="true"/></button>
        <button className="chat-dock-close" type="button" onClick={onClose} aria-label="Close chat" ref={closeButton}><CloseIcon/></button>
      </div>
    </div>
    <aside className="chat-dock-sessions" aria-label="Chat history">
      <button type="button" className="chat-dock-new" onClick={newChat} disabled={!issuer} ref={newChatButton}><span aria-hidden="true">+</span> New chat</button>
      {!scope.chats.length && <p className="chat-dock-empty-history">No chats yet.</p>}
      <ul className="chat-dock-session-list">
        {orderedChats(scope.chats).map(({ item, index }) => {
          const label = chatLabel(item, index)
          const mode = management?.context === context && management.id === item.id ? management.mode : null
          return <li key={item.id} onKeyDown={(event) => {
            if (mode && event.key === 'Escape') {
              event.preventDefault()
              closeManagement(event)
            }
          }}>
            <div className="chat-dock-session-row">
              <button type="button" className="chat-dock-session-select" title={label} aria-current={item.id === chat?.id ? 'true' : undefined} onClick={() => {
                setManagement(null)
                updateScope((previous) => ({ ...previous, activeId: item.id }))
              }}>
                {item.pinned && <svg className="chat-dock-pinned" role="img" aria-label="Pinned" width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <path d="M6 2.5h4m-.2 0v4l2.2 2v1H4v-1l2.2-2v-4M8 9.5v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>}{label}
              </button>
              <button type="button" className="chat-dock-session-options" aria-label={`Options for ${label}`} aria-expanded={Boolean(mode)} title="Chat options" disabled={!issuer} onClick={() => {
                setManagement(mode ? null : { context, id: item.id, mode: 'options' })
              }}>⋯</button>
            </div>
            {mode === 'options' && <div className="chat-dock-session-actions" role="group" aria-label="Chat actions" ref={actionPanel}>
              <button type="button" onClick={() => setManagement({ context, id: item.id, mode: 'rename', value: label.slice(0, titleLimit) })}>Rename</button>
              <button type="button" onClick={(event) => {
                updateChat(item.id, (previous) => ({ ...previous, pinned: !previous.pinned }))
                closeManagement(event)
              }}>{item.pinned ? 'Unpin' : 'Pin'}</button>
              <button type="button" className="chat-dock-delete" onClick={() => setManagement({ context, id: item.id, mode: 'delete' })}>Delete</button>
            </div>}
            {mode === 'rename' && <form className="chat-dock-session-actions chat-dock-rename" ref={actionPanel} onSubmit={(event) => {
              event.preventDefault()
              const title = management.value.trim()
              if (!title) return
              updateChat(item.id, (previous) => ({ ...previous, title }))
              closeManagement(event)
            }}>
              <input type="text" aria-label="Chat name" value={management.value} maxLength={titleLimit} autoFocus onFocus={(event) => event.currentTarget.select()} onChange={(event) => {
                setManagement({ ...management, value: event.target.value })
              }}/>
              <div className="chat-dock-action-buttons">
                <button type="submit" disabled={!management.value.trim()}>Save</button>
                <button type="button" onClick={closeManagement}>Cancel</button>
              </div>
            </form>}
            {mode === 'delete' && <div className="chat-dock-session-actions" role="group" aria-label={`Delete ${label}?`} ref={actionPanel}>
              <p>Delete this chat?</p>
              <div className="chat-dock-action-buttons">
                <button type="button" className="chat-dock-delete" onClick={() => deleteChat(item.id)}>Delete</button>
                <button type="button" autoFocus onClick={closeManagement}>Cancel</button>
              </div>
            </div>}
          </li>
        })}
      </ul>
    </aside>
    <div className="chat-dock-activity" ref={scroller}>
      {!chat && <p className="chat-dock-inactive">Start a new chat to ask a question.</p>}
      {chat && !hasCalculation && <p className="chat-dock-inactive">Calculate a result to ask about it.</p>}
      {thread?.length === 0 && <div className="chat-dock-starters">
        {hasCalculation && <p>{geminiEnabled ? 'Ask about the formula or a change to an input.' : 'Local help is available for this calculation.'}</p>}
        {definition?.questions?.map((question) => <button type="button" key={question} disabled={!hasCalculation || busy} onClick={() => void ask(question)}>{question}<span aria-hidden="true">↗</span></button>)}
      </div>}
      <div className="chat-dock-log" role="log" aria-label="Conversation" aria-live="polite">
        {thread?.map((turn) => <Answer key={turn.id} turn={turn}/>)}
      </div>
    </div>
    {chat && <form className="chat-dock-form" onSubmit={(event) => { event.preventDefault(); void ask(draft) }}>
      <label className="sr-only" htmlFor={inputId}>Your question</label>
      <textarea ref={composer} id={inputId} rows={2} maxLength={questionLimit} value={draft} disabled={!hasCalculation} placeholder="Ask about this result…" onChange={(event) => {
        const next = event.target.value
        updateChat(chat.id, (previous) => ({ ...previous, draft: next }))
      }} onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void ask(draft) }
      }}/>
      <button type="submit" className="chat-dock-send" disabled={!hasCalculation || !draft.trim() || busy}>{busy ? 'Sending…' : 'Send'}</button>
    </form>}
  </section>
}
