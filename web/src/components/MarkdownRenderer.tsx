import Markdown, {type Components, type Options} from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import 'katex/dist/katex.min.css'
import type {MarkdownTextProps} from './MarkdownText'

const remarkPlugins = [remarkGfm, remarkMath]
const boardMath: Options['rehypePlugins'] = [[rehypeKatex, {trust: false, maxExpand: 300, maxSize: 20}]]
const messageMath = [rehypeKatex]
const board: Components = {a: ({children}) => <span>{children}</span>}
const inlineBoard: Components = {...board, p: ({children}) => <>{children}</>}
const desktop: Components = {a: ({href, children}) =>
  <span title={href}>{children}{href && <small>（{href}）</small>}</span>}
const web: Components = {a: ({href, children}) =>
  <a href={href} target="_blank" rel="noreferrer">{children}</a>}

export default function MarkdownRenderer({source, inline, links}: MarkdownTextProps) {
  const components = links === 'web' ? web : links === 'desktop' ? desktop : inline ? inlineBoard : board
  return <Markdown remarkPlugins={remarkPlugins} rehypePlugins={links ? messageMath : boardMath}
    components={components} disallowedElements={links ? undefined : ['img']} skipHtml>{source}</Markdown>
}
