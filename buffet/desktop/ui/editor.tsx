// The code editor. It is the one VS Code uses, so its keys, search and multiple cursors are the same.
import * as monaco from 'monaco-editor'
import {useEffect, useRef, useState} from 'react'
import {toast} from 'sonner'
import {FileX} from 'lucide-react'
import {Button, cn, Empty} from './parts'
import {bad, call, mention, now, onForget, project, put, useApp, type Any} from './store'
self.MonacoEnvironment = {getWorker: (_: string, label: string) => new Worker(`/${({json: 'json', css: 'css', scss: 'css', less: 'css', html: 'html', handlebars: 'html', razor: 'html', typescript: 'ts', javascript: 'ts'} as Any)[label] ?? 'editor'}.worker.js`, {type: 'module'})}
const base = {'editor.background': '#000000', 'editorGutter.background': '#000000', 'editor.lineHighlightBackground': '#0f0f0f', 'editor.lineHighlightBorder': '#00000000', 'editorLineNumber.foreground': '#4d4d4d', 'editorLineNumber.activeForeground': '#c4c4c4', 'editor.selectionBackground': '#3d3d3d', 'editor.inactiveSelectionBackground': '#2a2a2a', 'editorWidget.background': '#1a1a1a', 'editorWidget.border': '#303030', 'editorHoverWidget.background': '#1a1a1a', 'editorSuggestWidget.background': '#1a1a1a', 'editorSuggestWidget.selectedBackground': '#333333', 'input.background': '#262626', 'editorIndentGuide.background1': '#1c1c1c', 'editorIndentGuide.activeBackground1': '#3a3a3a', 'scrollbarSlider.background': '#ffffff1a', 'scrollbarSlider.hoverBackground': '#ffffff2e', 'scrollbarSlider.activeBackground': '#ffffff40', 'editorOverviewRuler.border': '#00000000', 'diffEditor.insertedTextBackground': '#2ea04340', 'diffEditor.removedTextBackground': '#f8514940', 'diffEditor.insertedLineBackground': '#2ea04320', 'diffEditor.removedLineBackground': '#f8514920', 'diffEditor.border': '#212121', ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => [`editorBracketHighlight.foreground${n}`, '#b4b4b4'])), 'menu.background': '#1a1a1a', 'menu.border': '#303030', 'menu.selectionBackground': '#333333', 'editorStickyScroll.background': '#0b0b0b'}
monaco.editor.defineTheme('color', {base: 'vs-dark', inherit: true, rules: [], colors: base})
const grey = (token: string, foreground: string, fontStyle?: string) => ({token, foreground, fontStyle})
monaco.editor.defineTheme('mono', {base: 'vs-dark', inherit: false, colors: base, rules: [grey('', 'e4e4e4'), grey('comment', '6f6f6f', 'italic'), grey('keyword', 'ffffff', 'bold'), grey('tag', 'ffffff', 'bold'), grey('string', 'a8a8a8'), grey('number', 'c9c9c9'), grey('type', 'f5f5f5'), grey('delimiter', '8f8f8f')]})
// The editor sees single files, not the installed packages, so it would mark every import as wrong.
for (const l of [monaco.typescript.typescriptDefaults, monaco.typescript.javascriptDefaults]) {l.setDiagnosticsOptions({noSemanticValidation: true, noSyntaxValidation: false}); l.setCompilerOptions({jsx: 1, allowJs: true, target: 99, module: 99, moduleResolution: 2, allowNonTsExtensions: true})}

/* Open files. The editor and the comparison of a file share its text. */
type Doc = {model: monaco.editor.ITextModel, at: number, bom: boolean, saved: number}
const docs = new Map<string, Doc>(), opening = new Map<string, Promise<Any>>(), looks = new Map<string, monaco.editor.ICodeEditorViewState | null>()
const uri = (path: string, side = 'now') => monaco.Uri.from({scheme: 'project', authority: side, path: `/${path}`})
const mark = (path: string) => {const d = docs.get(path), on = !!d && d.model.getAlternativeVersionId() !== d.saved; if (!!now().dirty[path] !== on) put(s => ({dirty: {...s.dirty, [path]: on}}))}
async function load(path: string): Promise<Any> {
 if (docs.has(path)) return {doc: docs.get(path)}
 if (!opening.has(path)) opening.set(path, project('read', path).then(r => {
  if (r.text === undefined) return r
  const model = monaco.editor.createModel(r.text, undefined, uri(path)), doc = {model, at: r.at, bom: r.bom, saved: model.getAlternativeVersionId()}
  docs.set(path, doc); model.onDidChangeContent(() => mark(path))
  return {doc}
 }).finally(() => opening.delete(path)))
 return opening.get(path)
}
onForget(path => {docs.get(path)?.model.dispose(); docs.delete(path); looks.delete(path); put(s => {const {[path]: _, ...dirty} = s.dirty; return {dirty}})})
export async function save(path: string, force = false) {
 const d = docs.get(path)
 if (!d) return
 const version = d.model.getAlternativeVersionId()
 try {
  const r = await project('write', path, d.model.getValue(), {at: force ? undefined : d.at, bom: d.bom})
  if (r.clash) return void toast(`${path.split('/').at(-1)} was changed by someone else meanwhile`, {duration: 15000, action: {label: 'Save mine', onClick: () => save(path, true)}, cancel: {label: 'Take theirs', onClick: () => again(path, true)}})
  d.at = r.at; d.saved = version; mark(path)
 } catch (e) {bad(e)}
}
export const saveAll = () => {for (const path of docs.keys()) if (now().dirty[path]) save(path)}
// An agent changed the file. Show that at once, unless there is something here that is not saved.
async function again(path: string, force = false) {
 const d = docs.get(path)
 if (!d || !force && now().dirty[path]) return
 const r = await project('read', path).catch(() => null)
 if (!r || r.text === undefined || !docs.has(path) || !force && now().dirty[path]) return
 d.at = r.at; d.bom = r.bom
 if (r.text !== d.model.getValue()) d.model.pushEditOperations([], [{range: d.model.getFullModelRange(), text: r.text}], () => null)
 d.saved = d.model.getAlternativeVersionId(); mark(path)
}
useApp.subscribe((s, was) => {if (s.touched !== was.touched) for (const path of docs.keys()) if (s.touched.names.some(n => !n || n === path)) again(path)})
const options: monaco.editor.IStandaloneEditorConstructionOptions = {fontFamily: 'Mono, Consolas, monospace', fontSize: 13, lineHeight: 20, automaticLayout: true, minimap: {enabled: false}, scrollBeyondLastLine: false, padding: {top: 10, bottom: 10}, smoothScrolling: true, cursorSmoothCaretAnimation: 'on', renderLineHighlightOnlyWhenFocus: true, bracketPairColorization: {enabled: false}, overviewRulerBorder: false, fixedOverflowWidgets: true, stickyScroll: {enabled: true}}
function actions(e: monaco.editor.IStandaloneCodeEditor, path: () => string) {
 e.addAction({id: 'buffet.ask', label: 'Ask the agent about this', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyL], contextMenuGroupId: '1_buffet', contextMenuOrder: 1, run: () => {const s = e.getSelection()!; mention(`${path()}:${s.startLineNumber}${s.endLineNumber > s.startLineNumber ? `-${s.endLineNumber}` : ''} `)}})
 e.addAction({id: 'buffet.save', label: 'Save', keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS], run: () => {save(path())}})
 e.addAction({id: 'buffet.vscode', label: 'Open in VS Code', contextMenuGroupId: '1_buffet', contextMenuOrder: 2, run: () => {call('vscode', path(), e.getPosition()?.lineNumber).catch(bad)}})
}
export function Editor({path, line, compare}: {path: string, line?: number, compare: boolean}) {
 const box = useRef<HTMLDivElement>(null), [other, setOther] = useState<Any>(null), color = useApp(s => s.color), n = useApp(s => s.changes)
 useEffect(() => monaco.editor.setTheme(color ? 'color' : 'mono'), [color])
 const before = useRef<monaco.editor.ITextModel | null>(null)
 useEffect(() => {
  let live = true, end = () => {}
  setOther(null)
  load(path).catch(error => ({error: String(error.message)})).then(async r => {
   if (!live) return
   if (!r.doc && !(compare && r.error)) return setOther(r)
   if (compare) {
    const old = monaco.editor.createModel(await project('before', path).catch(() => ''), r.doc?.model.getLanguageId() ?? 'plaintext')
    if (!live) return old.dispose()
    const gone = r.doc ? null : monaco.editor.createModel('', 'plaintext'), e = monaco.editor.createDiffEditor(box.current!, {...options, renderSideBySide: true, useInlineViewWhenSpaceIsLimited: true, hideUnchangedRegions: {enabled: true}, renderOverviewRuler: false, readOnly: !r.doc})
    before.current = old; e.setModel({original: old, modified: r.doc?.model ?? gone}); actions(e.getModifiedEditor(), () => path)
    const first = e.onDidUpdateDiff(() => {first.dispose(); e.revealFirstDiff()})
    end = () => {before.current = null; e.dispose(); old.dispose(); gone?.dispose()}
   } else {
    const e = monaco.editor.create(box.current!, {...options, model: r.doc.model})
    actions(e, () => path)
    const look = looks.get(path); if (look) e.restoreViewState(look)
    if (line) {e.revealLineInCenter(line); e.setPosition({lineNumber: line, column: 1})}
    e.focus()
    end = () => {looks.set(path, e.saveViewState()); e.dispose()}
   }
  })
  return () => {live = false; end()}
 }, [path, line, compare])
 // After a commit the older side is a newer one.
 useEffect(() => {if (compare && before.current) project('before', path).then(t => {const m = before.current; if (m && m.getValue() !== t) m.setValue(t)}, () => {})}, [n])
 return <div className="relative h-full min-h-0"><div ref={box} className={cn('absolute inset-0', other && 'hidden')} />
  {other && <div className="flex h-full overflow-auto">{other.picture ? <img src={other.picture} alt={path} className="m-auto max-h-full max-w-full object-contain p-6" /> : <Empty icon={<FileX />} title={other.error ? 'This file is not here' : other.big ? 'This file is too big to edit here' : 'This is not a text file'}><Button onClick={() => call('reveal', path).catch(bad)}>Show in folder</Button></Empty>}</div>}</div>
}
