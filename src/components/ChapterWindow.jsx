import { useState } from 'react'

const size = 200

export default function ChapterWindow({items, focusId, children}) {
  const [selection, select] = useState(null)
  const pages = Math.ceil(items.length / size)
  if (pages <= 1) return items.map(children)

  const focused = focusId ? items.findIndex(ch => ch.id === focusId) : 0
  const page = selection && selection.focusId === focusId
    ? Math.min(selection.page, pages - 1)
    : Math.max(0, Math.floor(focused / size))
  const first = page * size
  return <>
    <div style={{gridColumn:'1 / -1'}}>
      <select aria-label="Khoảng chương" value={page}
        onChange={e => select({page:Number(e.target.value), focusId})}>
        {Array.from({length:pages}, (_, i) =>
          <option key={i} value={i}>{i * size + 1}–{Math.min(items.length, (i + 1) * size)} / {items.length}</option>)}
      </select>
    </div>
    {items.slice(first, first + size).map((chapter, i) => children(chapter, first + i))}
  </>
}
