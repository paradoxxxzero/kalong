// Only pinned prompts are persisted, and without their answers: those hold
// object ids that are meaningless in a new session. They are evaluated again
// as soon as the debugger pauses.
export const serializePinned = scrollback =>
  scrollback
    .filter(
      ({ watching, noRefresh, command }) =>
        watching?.includes('pin.') &&
        !noRefresh &&
        !['help', 'breakpoint'].includes(command)
    )
    .map(({ key, prompt, source, command, watching, level }) => ({
      key,
      prompt: (source ?? prompt).replace(/…$/, ''),
      source: source ?? prompt.replace(/…$/, ''),
      command,
      watching,
      level,
    }))

export const restorePinned = scrollback =>
  (Array.isArray(scrollback) ? scrollback : [])
    .filter(
      entry =>
        entry &&
        typeof entry.key === 'string' &&
        typeof entry.prompt === 'string' &&
        entry.watching?.includes?.('pin.')
    )
    .map(({ key, prompt, source, command, watching, level }) => ({
      key,
      prompt,
      source: typeof source === 'string' ? source : prompt,
      command,
      watching,
      level: level || 0,
      frame: null,
      answer: [],
    }))

export const restoreHistory = history =>
  (Array.isArray(history) ? history : [])
    .filter(prompt => typeof prompt === 'string')
    .slice(0, 1000)

export const restoreSpacing = spacing =>
  Number.isInteger(spacing) ? Math.min(Math.max(spacing, 0), 3) : 2
