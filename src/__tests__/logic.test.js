import { describe, expect, it } from 'vitest'
import { doCommand, setPrompt, requestInspect } from '../actions'
import reducer from '../reducer'
import { joinLocation, parseLocation, splitLocation } from '../Prompt/utils'
import valueReducer, { initialValue } from '../Prompt/valueReducer'
import {
  restoreHistory,
  restorePinned,
  restoreSpacing,
  serializePinned,
} from '../persistence'
import { prettyTime, uid } from '../util'

const run = (...actions) =>
  actions.reduce((state, action) => reducer(state, action), undefined)

describe('locations', () => {
  it('parses a bare line with the default file', () => {
    expect(parseLocation(' 12 ', '/a.py')).toEqual({ file: '/a.py', line: 12 })
  })
  it('parses file:line, including windows paths', () => {
    expect(parseLocation('/a/b.py:3', null)).toEqual({
      file: '/a/b.py',
      line: 3,
    })
    expect(parseLocation('C:\\x\\y.py:7', null)).toEqual({
      file: 'C:\\x\\y.py',
      line: 7,
    })
  })
  it('rejects garbage', () => {
    expect(parseLocation('abc', '/a.py')).toBeNull()
    expect(parseLocation('12', undefined)).toBeNull()
    expect(parseLocation('/a.py:x', null)).toBeNull()
  })
  it('round trips', () => {
    const id = joinLocation('C:\\x.py', 4)
    expect(splitLocation(id)).toEqual({ file: 'C:\\x.py', line: 4 })
  })
})

describe('valueReducer', () => {
  it('keeps every line after a ?command', () => {
    const state = valueReducer(initialValue, {
      type: 'new-value',
      value: '?inspect a\nb',
    })
    expect(state.command).toBe('inspect')
    expect(state.value).toBe('a\nb')
  })
})

describe('reducer', () => {
  it('does not wait for answers to pause and kill', () => {
    const state = run(doCommand('pause'), doCommand('kill'))
    expect(state.loadingLevel).toBe(0)
    expect(run(doCommand('step')).loadingLevel).toBe(1)
  })
  it('never goes below zero pending requests', () => {
    expect(run({ type: 'X', local: true }).loadingLevel).toBe(0)
  })
  it('remembers what to evaluate again', () => {
    const state = run(setPrompt('k', 'x + 1', 'inspect', null))
    expect(state.scrollback[0].source).toBe('x + 1')
  })
  it('does not allow refreshing an inspected object', () => {
    expect(run(requestInspect('k', 12)).scrollback[0].noRefresh).toBe(true)
  })
  it('caps history', () => {
    let state = reducer(undefined, { type: '@@init' })
    for (let i = 0; i < 1100; i++) {
      state = reducer(state, setPrompt(`k${i}`, `p${i}`, null, null))
    }
    expect(state.history).toHaveLength(1000)
    expect(state.history[0]).toBe('p1099')
  })
})

describe('util', () => {
  it('formats durations', () => {
    expect(prettyTime(500)).toBe('500ns')
    expect(prettyTime(2500000)).toBe('2.50ms')
  })
  it('makes unique ids', () => {
    expect(new Set(Array.from({ length: 100 }, uid)).size).toBe(100)
  })
})

describe('persistence', () => {
  it('keeps only pinned prompts, without their answers', () => {
    const scrollback = [
      {
        key: 'a',
        prompt: 'x…',
        source: 'x',
        watching: 'pin.all',
        answer: [{ type: 'obj' }],
      },
      { key: 'b', prompt: 'y', watching: 'all', answer: [] },
      { key: 'c', prompt: 'help', watching: 'pin.all', command: 'help' },
      { key: 'd', prompt: '12…', watching: 'pin.all', noRefresh: true },
    ]
    expect(serializePinned(scrollback)).toEqual([
      {
        key: 'a',
        prompt: 'x',
        source: 'x',
        command: undefined,
        watching: 'pin.all',
        level: undefined,
      },
    ])
  })
  it('survives corrupt or old-format saved state', () => {
    const restored = restorePinned([
      {
        key: 'p1',
        prompt: 'n * 2…',
        watching: 'pin.all',
        frame: 99,
        answer: [{ type: 'bogus' }],
      },
      { key: 'p2' },
      { prompt: 'no key', watching: 'pin.all' },
      null,
      42,
    ])
    expect(restored).toHaveLength(1)
    expect(restored[0]).toMatchObject({
      key: 'p1',
      frame: null,
      answer: [],
      source: 'n * 2…',
    })
    expect(restorePinned('nope')).toEqual([])
  })
  it('sanitizes history and spacing', () => {
    expect(restoreHistory(['a', 3, null, 'b'])).toEqual(['a', 'b'])
    expect(restoreHistory({})).toEqual([])
    expect(restoreHistory(Array(2000).fill('x'))).toHaveLength(1000)
    expect(restoreSpacing(9)).toBe(3)
    expect(restoreSpacing('x')).toBe(2)
  })
})
