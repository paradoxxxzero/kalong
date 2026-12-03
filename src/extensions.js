import {
  StateEffect,
  StateField,
  RangeSet,
  RangeSetBuilder,
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  gutterLineClass,
  GutterMarker,
  ViewPlugin,
  gutter,
} from '@codemirror/view'

const activeCls = Decoration.line({
  attributes: { class: 'cm-context-active' },
})
const contextCls = Decoration.line({
  attributes: { class: 'cm-context' },
})
const topCls = Decoration.line({
  attributes: { class: 'cm-context-top' },
})
const bottomCls = Decoration.line({
  attributes: { class: 'cm-context-bottom' },
})

export const contextEffect = StateEffect.define()

export const contextState = StateField.define({
  create() {
    return {
      active: 1,
      first: 1,
      last: 1,
      filename: '',
      dispatch: () => {},
    }
  },

  update(value, transaction) {
    for (let e of transaction.effects) {
      if (e.is(contextEffect)) {
        value = e.value
      }
    }
    return value
  },
})

function contextPaint(view) {
  let { active, first, last } = view.state.field(contextState)
  let builder = new RangeSetBuilder()
  for (let { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      let line = view.state.doc.lineAt(pos)
      if (line.number >= first && line.number <= last) {
        builder.add(line.from, line.from, contextCls)
        if (line.number === first) {
          builder.add(line.from, line.from, topCls)
        }
        if (line.number === last) {
          builder.add(line.from, line.from, bottomCls)
        }
      }
      if (line.number === active) {
        builder.add(line.from, line.from, activeCls)
      }
      pos = line.to + 1
    }
  }
  return builder.finish()
}

export const showContext = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.decorations = contextPaint(view)
    }

    update(update) {
      this.decorations = contextPaint(update.view)
    }
  },
  {
    decorations: v => v.decorations,
  }
)

const activeLineMarker = new (class extends GutterMarker {
  elementClass = 'cm-gutter-active'
})()

const activeLineGutterHighlighter = gutterLineClass.compute(
  [contextState, 'doc', 'selection'],
  state => {
    const active = state.field(contextState).active
    let marks = []
    if (active >= 1 && state.doc.lines >= active) {
      const linePos = state.doc.line(active)
      marks.push(activeLineMarker.range(linePos.from))
    }
    return RangeSet.of(marks)
  }
)

export function highlightActiveLineGutter() {
  return activeLineGutterHighlighter
}

export const lineWrappingHarder = EditorView.theme({
  '& .cm-lineWrapping': {
    wordBreak: 'break-all',
  },
})

export const breakpointEffect = StateEffect.define({
  map: (val, mapping) => ({ pos: mapping.mapPos(val.pos), on: val.on }),
})

export const breakpointState = StateField.define({
  create() {
    return RangeSet.empty
  },
  update(set, transaction) {
    set = set.map(transaction.changes)
    for (let e of transaction.effects) {
      if (e.is(breakpointEffect)) {
        if (e.value.on)
          set = set.update({ add: [breakpointMarker.range(e.value.pos)] })
        else set = set.update({ filter: from => from != e.value.pos })
      }
    }
    return set
  },
})

const breakpointMarker = new (class extends GutterMarker {
  toDOM() {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    circle.setAttribute('viewBox', '0 0 16 16')
    circle.setAttribute('width', '16')
    circle.setAttribute('height', '16')
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
    c.setAttribute('cx', '8')
    c.setAttribute('cy', '8')
    c.setAttribute('r', '6')
    c.setAttribute('fill', 'currentColor')
    circle.appendChild(c)
    return circle
  }
})()

export const breakpointGutter = args => [
  breakpointState,
  gutter({
    class: 'cm-breakpoint-gutter',
    markers: v => v.state.field(breakpointState),
    initialSpacer: () => breakpointMarker,
    ...args,
  }),
]

// CodeMirror only has estimated heights for lines it hasn't rendered yet. In a
// big file, scrolling to a distant line lands in the wrong place once the real
// heights are measured, or when the layout changes afterwards (the window or
// the panes being resized, the file wrapping differently...). Keep the target
// in view across these changes until the user scrolls by himself.
export const scrollTargetEffect = StateEffect.define()

export const keepTargetInView = ViewPlugin.fromClass(
  class {
    constructor(view) {
      this.view = view
      this.target = null
      this.timeout = null
      this.release = () => {
        this.target = null
      }
      this.events = ['wheel', 'touchstart', 'mousedown', 'keydown']
      this.events.forEach(event =>
        view.scrollDOM.addEventListener(event, this.release, { passive: true })
      )
    }

    update(update) {
      for (const transaction of update.transactions) {
        for (const effect of transaction.effects) {
          if (effect.is(scrollTargetEffect)) {
            this.target = effect.value
          }
        }
      }
      if (update.docChanged) {
        // The position is meaningless in another document
        this.target = null
      }
      if (
        this.target !== null &&
        (update.geometryChanged ||
          update.heightChanged ||
          update.viewportChanged)
      ) {
        this.schedule()
      }
    }

    visible(pos) {
      const coords = this.view.coordsAtPos(pos)
      if (!coords) {
        return false
      }
      const box = this.view.scrollDOM.getBoundingClientRect()
      return coords.top >= box.top && coords.bottom <= box.bottom
    }

    schedule() {
      if (this.timeout !== null) {
        return
      }
      // Dispatching is not allowed during an update
      this.timeout = setTimeout(() => {
        this.timeout = null
        const { target, view } = this
        if (target === null || target > view.state.doc.length) {
          return
        }
        if (!this.visible(target)) {
          view.dispatch({
            effects: EditorView.scrollIntoView(target, { y: 'center' }),
          })
        }
      }, 0)
    }

    destroy() {
      this.events.forEach(event =>
        this.view.scrollDOM.removeEventListener(event, this.release)
      )
      clearTimeout(this.timeout)
    }
  }
)
