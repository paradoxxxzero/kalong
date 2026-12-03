import { closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, historyKeymap } from '@codemirror/commands'
import { foldKeymap } from '@codemirror/language'
import { lineNumbers } from '@codemirror/view'
import { python } from '@codemirror/lang-python'
import { lintKeymap } from '@codemirror/lint'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import {
  EditorView,
  drawSelection,
  highlightSpecialChars,
  keymap,
} from '@codemirror/view'
import CodeMirror from '@uiw/react-codemirror'
import { useEffect, useRef } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { getFile, toggleBreakpoint } from './actions'
import {
  highlightActiveLineGutter,
  lineWrappingHarder,
  contextState,
  showContext,
  contextEffect,
  breakpointGutter,
  breakpointEffect,
  breakpointState,
  keepTargetInView,
  scrollTargetEffect,
} from './extensions'
import { cmTheme } from './codemirror'
import { Paper, useColorScheme, useTheme } from '@mui/material'

const RETRY_DELAY = 10
const MAX_RETRIES = 100

const whenReady = (sourceRef, isReady, run, isLaidOut = () => true) => {
  let timeout = null
  let retries = 0
  const attempt = () => {
    timeout = null
    const view = sourceRef.current?.view
    if (view && isReady(view) && isLaidOut(view)) {
      run(view)
    } else if (retries++ < MAX_RETRIES) {
      timeout = setTimeout(attempt, RETRY_DELAY)
    }
  }
  attempt()
  return () => timeout && clearTimeout(timeout)
}

const mousedown = (view, line) => {
  view.state
    .field(contextState)
    .dispatch(
      toggleBreakpoint(
        view.state.field(contextState).filename,
        view.state.doc.lineAt(line.from).number
      )
    )
}
const baseExtensions = [
  highlightSpecialChars(),
  drawSelection(),
  highlightSelectionMatches(),
  highlightActiveLineGutter(),
  keymap.of([
    ...closeBracketsKeymap,
    ...defaultKeymap,
    ...searchKeymap,
    ...historyKeymap,
    ...foldKeymap,
    ...completionKeymap,
    ...lintKeymap,
  ]),
  EditorState.readOnly.of(true),
  EditorView.lineWrapping,
  lineWrappingHarder,
  python(),
  breakpointGutter({
    domEventHandlers: {
      mousedown,
    },
  }),
  lineNumbers({
    domEventHandlers: {
      mousedown,
    },
  }),
  contextState,
  showContext,
  keepTargetInView,
]

export default function Source({ currentFile }) {
  const dispatch = useDispatch()
  const files = useSelector(state => state.files)
  const breakpoints = useSelector(state => state.breakpoints)
  const theme = useTheme()
  const { colorScheme } = useColorScheme()
  const {
    absoluteFilename,
    lineNumber,
    firstFunctionLineNumber,
    lastFunctionLineNumber,
  } = currentFile
  const sourceRef = useRef()
  const source = files[absoluteFilename]

  useEffect(() => {
    if (absoluteFilename && typeof source === 'undefined') {
      dispatch(getFile(absoluteFilename))
    }
  }, [dispatch, files, absoluteFilename, source])

  // The view is created, and its document set, after the first render: retry
  // a bounded number of times. The effects run again when the source arrives.
  useEffect(
    () =>
      whenReady(
        sourceRef,
        view => view.state.doc.lines >= lineNumber,
        view =>
          view.dispatch({
            effects: contextEffect.of({
              active: lineNumber,
              first: firstFunctionLineNumber,
              last: lastFunctionLineNumber,
              filename: absoluteFilename,
              dispatch,
            }),
          })
      ),
    [
      absoluteFilename,
      dispatch,
      firstFunctionLineNumber,
      lastFunctionLineNumber,
      lineNumber,
      source,
    ]
  )

  useEffect(
    () =>
      whenReady(
        sourceRef,
        view => view.state.doc.lines >= lineNumber,
        view => {
          const pos = view.state.doc.line(lineNumber).from
          view.dispatch({
            effects: [
              EditorView.scrollIntoView(pos, { y: 'center' }),
              scrollTargetEffect.of(pos),
            ],
          })
        },
        // An editor that is not laid out yet can't scroll anywhere
        view => view.scrollDOM.clientHeight > 0
      ),
    [lineNumber, source]
  )

  useEffect(
    () =>
      whenReady(
        sourceRef,
        view => view.state.doc.lines > 1,
        view => {
          const fileBreakpoints = (breakpoints[absoluteFilename] || []).filter(
            bp => 1 <= bp && bp <= view.state.doc.lines
          )

          const editorBreakpoints = []
          view.state
            .field(breakpointState)
            .between(0, view.state.doc.length, pos => {
              editorBreakpoints.push(view.state.doc.lineAt(pos).number)
            })
          const breakpointsToAdd = fileBreakpoints.filter(
            bp => !editorBreakpoints.includes(bp)
          )
          const breakpointsToRemove = editorBreakpoints.filter(
            bp => !fileBreakpoints.includes(bp)
          )
          view.dispatch({
            effects: breakpointsToAdd
              .map(bp =>
                breakpointEffect.of({
                  pos: view.state.doc.line(bp).from,
                  on: true,
                })
              )
              .concat(
                breakpointsToRemove.map(bp =>
                  breakpointEffect.of({
                    pos: view.state.doc.line(bp).from,
                    on: false,
                  })
                )
              ),
          })
        }
      ),
    [breakpoints, absoluteFilename, source]
  )

  if (!colorScheme) {
    return null
  }

  return (
    <Paper
      sx={{
        display: 'flex',
        flexDirection: 'row',
        height: '100%',
        minHeight: 0,
        flex: 1,
        colorScheme: `${colorScheme} !important`,
      }}
    >
      <CodeMirror
        ref={sourceRef}
        style={{ flex: 1 }}
        basicSetup={false}
        theme={cmTheme(colorScheme, theme)}
        height="100%"
        extensions={baseExtensions}
        value={source || ''}
      />
    </Paper>
  )
}
