import { mergeAttributes, nodeInputRule, type Editor } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  useEditorState,
  type ReactNodeViewProps,
} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  CodeXml,
  Eye,
  FileText,
  ImageOff,
  ImagePlus,
  Loader2,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { Button } from '~/components/ui/button'
import { Textarea } from '~/components/ui/textarea'
import {
  chapterContentToDoc,
  docToChapterContent,
  hasStructuredChapterSyntax,
} from '~/lib/chapter-doc'
import {
  formatNovelImageMarkdown,
  isAllowedRenderImageSrc,
  NOVEL_IMAGE_ACCEPT,
} from '~/lib/novel-image'
import { cn } from '~/lib/utils'

const IMAGE_LINE_INPUT_RE = /^!\[([^\]\r\n]*)\]\(([^\s)\r\n]+)\)$/

function sanitizeDraftAlt(raw: string): string {
  return raw.replace(/[\r\n[\]]/g, '').slice(0, 120)
}

function ChapterImageNodeView({
  node,
  selected,
  updateAttributes,
  deleteNode,
  editor,
}: ReactNodeViewProps) {
  const src = typeof node.attrs.src === 'string' ? node.attrs.src : ''
  const alt = typeof node.attrs.alt === 'string' ? node.attrs.alt : ''
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [composingAlt, setComposingAlt] = useState<string | null>(null)
  const allowed = isAllowedRenderImageSrc(src)
  const broken = !allowed || failedSrc === src
  const editable = editor.isEditable

  return (
    <NodeViewWrapper
      as='figure'
      contentEditable={false}
      data-drag-handle=''
      className='group/img my-5 flex flex-col items-start gap-2 select-none'
    >
      <div
        className={cn(
          'relative inline-flex max-w-full flex-col items-center overflow-hidden rounded-xl border transition-all',
          selected ? 'border-brand ring-2 ring-brand/35' : 'border-border/70 hover:border-border',
        )}
      >
        {broken ? (
          <div className='flex min-h-28 min-w-60 flex-col items-center justify-center gap-1.5 bg-muted/40 px-5 py-4 text-center'>
            <ImageOff className='size-5 text-muted-foreground' aria-hidden='true' />
            <p className='text-xs font-medium text-muted-foreground'>
              {allowed ? '插图加载失败' : '不支持的插图地址'}
            </p>
            {src ? (
              <p className='max-w-xs truncate font-mono text-[11px] text-muted-foreground/70'>
                {src}
              </p>
            ) : null}
          </div>
        ) : (
          <img
            src={src}
            alt={alt || '插图'}
            loading='lazy'
            decoding='async'
            draggable={false}
            onError={() => setFailedSrc(src)}
            className='block max-h-[60vh] w-auto max-w-full object-contain'
          />
        )}

        {editable ? (
          <div
            className={cn(
              'absolute top-2 right-2 flex items-center gap-1 transition-opacity',
              selected
                ? 'opacity-100'
                : 'opacity-0 group-hover/img:opacity-100 focus-within:opacity-100',
            )}
          >
            <Button
              type='button'
              size='icon-xs'
              variant='secondary'
              aria-label='删除插图'
              title='删除插图'
              className='border border-border/70 bg-background/85 text-destructive shadow-sm backdrop-blur-sm hover:bg-destructive hover:text-destructive-foreground'
              onClick={() => deleteNode()}
            >
              <Trash2 className='size-3.5' />
            </Button>
          </div>
        ) : null}
      </div>

      {selected || alt || composingAlt !== null ? (
        <input
          type='text'
          value={composingAlt ?? alt}
          disabled={!editable}
          maxLength={120}
          placeholder='添加插图说明（可选）'
          aria-label='插图说明'
          onCompositionStart={(event) => {
            setComposingAlt(event.currentTarget.value)
          }}
          onCompositionEnd={(event) => {
            const finalValue = sanitizeDraftAlt(event.currentTarget.value)
            setComposingAlt(null)
            updateAttributes({ alt: finalValue })
          }}
          onChange={(event) => {
            if (composingAlt !== null) {
              setComposingAlt(event.target.value)
              return
            }
            updateAttributes({ alt: sanitizeDraftAlt(event.target.value) })
          }}
          className='w-full max-w-md rounded-md border border-transparent bg-transparent px-1 py-0.5 text-left text-xs text-muted-foreground transition-colors placeholder:text-muted-foreground/50 hover:border-border/60 focus:border-brand/50 focus:bg-background/80 focus:text-foreground focus:outline-none'
        />
      ) : null}
    </NodeViewWrapper>
  )
}

const ChapterImage = Image.extend({
  parseHTML() {
    return [
      {
        tag: 'img[src]',
        getAttrs: (element) => {
          const src = element.getAttribute('src') ?? ''
          if (!isAllowedRenderImageSrc(src)) {
            return false
          }
          return {
            src,
            alt: element.getAttribute('alt') ?? '',
          }
        },
      },
    ]
  },
  renderHTML({ HTMLAttributes }) {
    const { src, ...attributes } = HTMLAttributes
    if (typeof src !== 'string' || !isAllowedRenderImageSrc(src)) {
      return ['span', '不支持的插图地址']
    }
    return ['img', mergeAttributes(this.options.HTMLAttributes, attributes, { src })]
  },
  addInputRules() {
    return [
      nodeInputRule({
        find: IMAGE_LINE_INPUT_RE,
        type: this.type,
        getAttributes: (match) => {
          const alt = match[1] ?? ''
          const src = match[2] ?? ''
          if (!isAllowedRenderImageSrc(src)) {
            return false
          }
          return { src, alt }
        },
      }),
    ]
  },
  addNodeView() {
    return ReactNodeViewRenderer(ChapterImageNodeView, {
      stopEvent: ({ event }) =>
        event.target instanceof HTMLElement && Boolean(event.target.closest('input, button')),
    })
  },
})

const chapterExtensions = [
  StarterKit.configure({
    blockquote: false,
    bold: false,
    bulletList: false,
    code: false,
    hardBreak: false,
    heading: false,
    horizontalRule: false,
    italic: false,
    link: false,
    listItem: false,
    listKeymap: false,
    orderedList: false,
    strike: false,
    trailingNode: false,
    underline: false,
  }),
  ChapterImage.configure({
    inline: false,
    allowBase64: false,
  }),
]

function firstImageFile(files?: FileList | null): File | null {
  if (!files) {
    return null
  }
  for (const file of files) {
    if (file.type.startsWith('image/')) {
      return file
    }
  }
  return null
}

type EditorMode = 'visual' | 'source'

export function ChapterContentEditor({
  value,
  onChange,
  onUploadImage,
  disabled,
  uploadingImage,
}: {
  value: string
  onChange: (next: string) => void
  onUploadImage: (file: File) => Promise<string | null>
  disabled: boolean
  uploadingImage: boolean
}) {
  const [mode, setMode] = useState<EditorMode>('visual')
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const editorRef = useRef<Editor | null>(null)
  const valueRef = useRef(value)
  const modeRef = useRef(mode)
  const locked = disabled || uploadingImage

  useEffect(() => {
    valueRef.current = value
  }, [value])

  useEffect(() => {
    modeRef.current = mode
  }, [mode])

  const handleInsertImage = useEffectEvent(async (file: File) => {
    if (locked) {
      return
    }
    const url = await onUploadImage(file)
    if (!url) {
      return
    }

    if (modeRef.current === 'source') {
      const currentValue = valueRef.current
      const markdown = formatNovelImageMarkdown(url)
      const el = textareaRef.current
      const start = el?.selectionStart ?? currentValue.length
      const end = el?.selectionEnd ?? currentValue.length
      const prefix = start > 0 && currentValue[start - 1] !== '\n' ? '\n' : ''
      const suffix = end < currentValue.length && currentValue[end] !== '\n' ? '\n' : ''
      onChange(
        `${currentValue.slice(0, start)}${prefix}${markdown}${suffix}${currentValue.slice(end)}`,
      )
      return
    }

    const currentEditor = editorRef.current
    if (!currentEditor || currentEditor.isDestroyed) {
      return
    }
    currentEditor
      .chain()
      .focus()
      .insertContent([{ type: 'image', attrs: { src: url, alt: '' } }, { type: 'paragraph' }])
      .run()
  })

  // 单组件编辑器沿用 useEditor + <EditorContent />，并关闭 SSR 首次渲染
  const editor = useEditor({
    extensions: chapterExtensions,
    content: chapterContentToDoc(value),
    immediatelyRender: false,
    editable: !locked,
    editorProps: {
      attributes: {
        id: 'chapter-content',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': '章节正文',
        class:
          'min-h-full flex-1 px-5 py-5 pb-24 text-[15px] leading-8 outline-none md:px-10 lg:px-14 [&_p]:min-h-[1.75rem] [&_p+p]:mt-2.5 [&_pre]:my-4 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-border/70 [&_pre]:bg-muted/60 [&_pre]:p-3.5 [&_pre]:font-mono [&_pre]:text-[13px] [&_pre]:leading-6',
      },
      handlePaste: (_view, event) => {
        const file = firstImageFile(event.clipboardData?.files)
        if (file) {
          event.preventDefault()
          void handleInsertImage(file)
          return true
        }
        const plain = event.clipboardData?.getData('text/plain')
        if (plain && hasStructuredChapterSyntax(plain)) {
          const currentEditor = editorRef.current
          if (currentEditor && !currentEditor.isDestroyed && !currentEditor.isActive('codeBlock')) {
            event.preventDefault()
            const parsed = chapterContentToDoc(plain)
            if (parsed.content && parsed.content.length > 0) {
              currentEditor.chain().focus().insertContent(parsed.content).run()
            }
            return true
          }
        }
        return false
      },
      handleDrop: (_view, event) => {
        setDragOver(false)
        const file = firstImageFile(event.dataTransfer?.files)
        if (!file) {
          return false
        }
        event.preventDefault()
        void handleInsertImage(file)
        return true
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(docToChapterContent(current.getJSON()))
    },
  })

  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.setEditable(!locked)
    }
  }, [editor, locked])

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            isCodeBlock: current.isActive('codeBlock'),
            canUndo: current.can().undo(),
            canRedo: current.can().redo(),
            isEmpty: current.isEmpty,
          }
        : {
            isCodeBlock: false,
            canUndo: false,
            canRedo: false,
            isEmpty: !value,
          },
  })

  function switchMode(nextMode: EditorMode) {
    if (nextMode === mode) {
      return
    }
    if (nextMode === 'visual' && editor && !editor.isDestroyed) {
      editor.commands.setContent(chapterContentToDoc(value), { emitUpdate: false })
    }
    setMode(nextMode)
  }

  const isEmpty = state?.isEmpty ?? !value

  return (
    <div
      className={cn(
        'relative flex min-h-0 flex-1 flex-col overflow-hidden bg-background/35 transition-colors',
        dragOver && 'bg-brand/5 ring-2 ring-brand/40 ring-inset',
      )}
      onDragEnter={(event) => {
        if (mode === 'visual' && Array.from(event.dataTransfer.types).includes('Files')) {
          setDragOver(true)
        }
      }}
      onDragLeave={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        ) {
          return
        }
        setDragOver(false)
      }}
      onDrop={() => setDragOver(false)}
    >
      <input
        ref={fileInputRef}
        type='file'
        accept={NOVEL_IMAGE_ACCEPT}
        className='hidden'
        disabled={locked}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) {
            void handleInsertImage(file)
          }
        }}
      />

      <div className='flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/25 px-4 py-1.5 md:px-6'>
        <div className='flex flex-wrap items-center gap-1'>
          <Button
            type='button'
            size='xs'
            variant='outline'
            disabled={locked}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploadingImage ? <Loader2 className='animate-spin' /> : <ImagePlus />}
            {uploadingImage ? '上传中…' : '插入插图'}
          </Button>

          {mode === 'visual' ? (
            <>
              <Button
                type='button'
                size='icon-xs'
                variant={state?.isCodeBlock ? 'secondary' : 'ghost'}
                className={cn(state?.isCodeBlock && 'bg-brand/15 text-brand hover:bg-brand/20')}
                aria-label='代码块'
                title='代码块'
                aria-pressed={state?.isCodeBlock ?? false}
                disabled={!editor || locked}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
              >
                <CodeXml />
              </Button>
              <span aria-hidden='true' className='mx-0.5 h-3.5 w-px bg-border/80' />
              <Button
                type='button'
                size='icon-xs'
                variant='ghost'
                aria-label='撤销'
                title='撤销'
                disabled={!editor || locked || !state?.canUndo}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => editor?.chain().focus().undo().run()}
              >
                <Undo2 />
              </Button>
              <Button
                type='button'
                size='icon-xs'
                variant='ghost'
                aria-label='重做'
                title='重做'
                disabled={!editor || locked || !state?.canRedo}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => editor?.chain().focus().redo().run()}
              >
                <Redo2 />
              </Button>
            </>
          ) : null}
        </div>

        <div className='flex items-center gap-3'>
          <span className='hidden text-xs text-muted-foreground/75 lg:inline'>
            支持直接粘贴或拖入插图 · 按 ⌘S 快捷保存
          </span>
          <fieldset
            aria-label='编辑模式'
            className='inline-flex items-center rounded-lg border border-border/70 bg-background/60 p-0.5'
          >
            <button
              type='button'
              onClick={() => switchMode('visual')}
              aria-pressed={mode === 'visual'}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
                mode === 'visual'
                  ? 'bg-secondary text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Eye className='size-3' aria-hidden='true' />
              可视化
            </button>
            <button
              type='button'
              onClick={() => switchMode('source')}
              aria-pressed={mode === 'source'}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition-colors',
                mode === 'source'
                  ? 'bg-secondary text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <FileText className='size-3' aria-hidden='true' />
              源码
            </button>
          </fieldset>
        </div>
      </div>

      {mode === 'visual' ? (
        <div className='relative flex min-h-0 flex-1 flex-col overflow-y-auto'>
          {isEmpty ? (
            <span
              aria-hidden='true'
              className='pointer-events-none absolute top-5 left-5 text-[15px] leading-8 text-muted-foreground/50 select-none md:left-10 lg:left-14'
            >
              开始书写正文内容… 支持直接粘贴或拖入插图
            </span>
          ) : null}
          <EditorContent
            editor={editor}
            className={cn(
              'flex min-h-full flex-1 flex-col',
              locked && 'pointer-events-none opacity-60',
            )}
          />
          {dragOver ? (
            <div className='pointer-events-none absolute inset-0 flex items-center justify-center bg-background/80 text-sm font-medium text-brand backdrop-blur-[1px]'>
              松开即可上传并插入插图
            </div>
          ) : null}
        </div>
      ) : (
        <Textarea
          ref={textareaRef}
          id='chapter-content'
          aria-label='章节正文'
          placeholder='开始书写正文内容…'
          className='field-sizing-fixed min-h-0 w-full flex-1 resize-none rounded-none border-0 bg-transparent px-5 py-5 text-[15px] leading-8 shadow-none focus-visible:ring-0 md:px-10 lg:px-14'
          value={value}
          disabled={locked}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  )
}
