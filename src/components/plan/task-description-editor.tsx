import { useServerFn } from '@tanstack/react-start'
import { mergeAttributes, type ChainedCommands, type Editor, type JSONContent } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import { Markdown } from '@tiptap/markdown'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  Bold,
  Code,
  CodeXml,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Quote,
  Redo2,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

import { Button } from '~/components/ui/button'
import { uploadPlanImage } from '~/lib/plan'
import {
  readTaskDescription,
  taskDescriptionLimit,
  writeTaskDescription,
} from '~/lib/plan-description'
import { isPlanImageUrl, planImageAccept, planImageMaxBytes } from '~/lib/plan-image'
import { cn } from '~/lib/utils'

import { descriptionStyles } from './task-description'

const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: { openOnClick: false },
    strike: false,
    underline: false,
    horizontalRule: false,
  }),
  Image.extend({
    renderHTML({ HTMLAttributes }) {
      const { src, ...attributes } = HTMLAttributes
      if (!isPlanImageUrl(src)) return ['span', '不支持外部图片']
      return ['img', mergeAttributes(this.options.HTMLAttributes, attributes, { src })]
    },
  }),
  Markdown,
]

type ToolItem = {
  label: string
  icon: LucideIcon
  active: (editor: Editor) => boolean
  toggle: (chain: ChainedCommands) => ChainedCommands
  dividerAfter?: boolean
}

const tools: ToolItem[] = [
  { label: '粗体', icon: Bold, active: (e) => e.isActive('bold'), toggle: (e) => e.toggleBold() },
  {
    label: '斜体',
    icon: Italic,
    active: (e) => e.isActive('italic'),
    toggle: (e) => e.toggleItalic(),
    dividerAfter: true,
  },
  {
    label: '二级标题',
    icon: Heading2,
    active: (e) => e.isActive('heading', { level: 2 }),
    toggle: (e) => e.toggleHeading({ level: 2 }),
  },
  {
    label: '三级标题',
    icon: Heading3,
    active: (e) => e.isActive('heading', { level: 3 }),
    toggle: (e) => e.toggleHeading({ level: 3 }),
    dividerAfter: true,
  },
  {
    label: '无序列表',
    icon: List,
    active: (e) => e.isActive('bulletList'),
    toggle: (e) => e.toggleBulletList(),
  },
  {
    label: '有序列表',
    icon: ListOrdered,
    active: (e) => e.isActive('orderedList'),
    toggle: (e) => e.toggleOrderedList(),
  },
  {
    label: '引用',
    icon: Quote,
    active: (e) => e.isActive('blockquote'),
    toggle: (e) => e.toggleBlockquote(),
    dividerAfter: true,
  },
  {
    label: '行内代码',
    icon: Code,
    active: (e) => e.isActive('code'),
    toggle: (e) => e.toggleCode(),
  },
  {
    label: '代码块',
    icon: CodeXml,
    active: (e) => e.isActive('codeBlock'),
    toggle: (e) => e.toggleCodeBlock(),
  },
]

function plainDocument(text: string): JSONContent {
  return {
    type: 'doc',
    content: text.split(/\r?\n/).map((line) => ({
      type: 'paragraph',
      content: line ? [{ type: 'text', text: line }] : [],
    })),
  }
}

function firstImageFile(files?: FileList | null) {
  if (!files) return null
  for (const file of files) {
    if (file.type.startsWith('image/')) return file
  }
  return null
}

export function TaskDescriptionEditor({
  initial,
  disabled,
}: {
  initial: string
  disabled: boolean
}) {
  const [value, setValue] = useState(initial)
  const [uploading, setUploading] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const upload = useServerFn(uploadPlanImage)
  const locked = disabled || uploading
  const { markdown, text } = readTaskDescription(initial)
  const charCount = readTaskDescription(value).text.length
  const tooLong = charCount > taskDescriptionLimit
  const nearLimit = !tooLong && charCount > taskDescriptionLimit * 0.85

  const editorRef = useRef<Editor | null>(null)

  const insertImage = useEffectEvent(async (file: File) => {
    const currentEditor = editorRef.current
    if (!currentEditor || locked) return
    setUploadMessage('')
    if (!file.size || file.size > planImageMaxBytes) {
      setUploadMessage('请选择不超过 5 MB 的非空图片。')
      return
    }
    setUploading(true)
    try {
      const data = new FormData()
      data.set('file', file)
      const { url } = await upload({ data })
      if (currentEditor.isDestroyed) return
      currentEditor.chain().focus().setImage({ src: url, alt: '任务图片' }).run()
    } catch {
      setUploadMessage('上传失败，请确认图片为 PNG、JPEG、WebP 或 GIF 后重试。')
    } finally {
      setUploading(false)
    }
  })

  const editor = useEditor({
    extensions,
    content: markdown ? text : plainDocument(text),
    contentType: markdown ? 'markdown' : 'json',
    immediatelyRender: false,
    editorProps: {
      attributes: {
        id: 'plan-description',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-labelledby': 'plan-description-label',
        'aria-describedby': 'plan-description-help',
        class: cn(descriptionStyles, 'min-h-36 px-3.5 py-2.5 outline-none'),
      },
      handlePaste: (_view, event) => {
        const file = firstImageFile(event.clipboardData?.files)
        if (!file) return false
        event.preventDefault()
        void insertImage(file)
        return true
      },
      handleDrop: (_view, event) => {
        setDragOver(false)
        const file = firstImageFile(event.dataTransfer?.files)
        if (!file) return false
        event.preventDefault()
        void insertImage(file)
        return true
      },
    },
    onUpdate: ({ editor: current }) =>
      setValue(current.isEmpty ? '' : writeTaskDescription(current.getMarkdown())),
  })

  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            active: tools.map((tool) => tool.active(current)),
            empty: current.isEmpty,
            canUndo: current.can().undo(),
            canRedo: current.can().redo(),
          }
        : { active: [] as boolean[], empty: !text, canUndo: false, canRedo: false },
  })

  const isEmpty = state?.empty ?? !text

  return (
    <div className='grid min-w-0 gap-2' aria-disabled={disabled || undefined}>
      <div className='flex items-center justify-between gap-2'>
        <span id='plan-description-label' className='text-sm leading-none font-medium'>
          任务描述
        </span>
        {uploading ? (
          <span className='inline-flex items-center gap-1.5 text-xs text-brand'>
            <Loader2 className='size-3 animate-spin' aria-hidden='true' />
            正在上传图片…
          </span>
        ) : null}
      </div>
      <input type='hidden' name='description' value={value} />
      {uploading ? <input type='hidden' name='descriptionImagePending' value='1' /> : null}
      <input
        ref={fileInput}
        type='file'
        hidden
        accept={planImageAccept}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void insertImage(file)
        }}
      />
      <div
        className={cn(
          'relative overflow-hidden rounded-xl border border-input bg-background/70 transition-colors focus-within:border-brand/50 focus-within:ring-2 focus-within:ring-brand/20',
          dragOver && 'border-brand bg-brand/5 ring-2 ring-brand/30',
        )}
        onDragEnter={(event) => {
          if (Array.from(event.dataTransfer.types).includes('Files')) setDragOver(true)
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
      >
        <fieldset
          className='flex flex-wrap items-center gap-0.5 border-b border-border/80 bg-muted/35 px-1.5 py-1'
          aria-label='文本格式'
        >
          {tools.map(({ label, icon: Icon, toggle, dividerAfter }, index) => (
            <span key={label} className='inline-flex items-center gap-0.5'>
              <Button
                type='button'
                size='icon-xs'
                variant={state?.active[index] ? 'secondary' : 'ghost'}
                className={cn(state?.active[index] && 'bg-brand/15 text-brand hover:bg-brand/20')}
                aria-label={label}
                title={label}
                aria-pressed={state?.active[index] ?? false}
                disabled={!editor || locked}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  if (editor) toggle(editor.chain().focus()).run()
                }}
              >
                <Icon />
              </Button>
              {dividerAfter ? (
                <span aria-hidden='true' className='mx-0.5 h-3.5 w-px bg-border/80' />
              ) : null}
            </span>
          ))}
          <span aria-hidden='true' className='mx-0.5 h-3.5 w-px bg-border/80' />
          <Button
            type='button'
            size='icon-xs'
            variant='ghost'
            aria-label='上传图片'
            title='上传图片（也可直接粘贴或拖入截图）'
            disabled={!editor || locked}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus />
          </Button>
          <span className='ml-auto inline-flex items-center gap-0.5'>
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
          </span>
        </fieldset>
        <div className='relative'>
          {isEmpty ? (
            <span
              aria-hidden='true'
              className='pointer-events-none absolute top-2.5 left-3.5 text-sm text-muted-foreground/55 select-none'
            >
              输入任务背景、验收标准… 支持 Markdown 快捷键或直接粘贴截图
            </span>
          ) : null}
          <EditorContent
            editor={editor}
            className={cn('min-h-36', locked && 'pointer-events-none opacity-60')}
            inert={locked}
          />
          {dragOver ? (
            <div className='pointer-events-none absolute inset-0 flex items-center justify-center bg-background/80 text-xs font-medium text-brand backdrop-blur-[1px]'>
              松开即可上传并插入图片
            </div>
          ) : null}
        </div>
      </div>
      <div className='flex items-center justify-between gap-2 text-xs'>
        <p
          id='plan-description-help'
          className={cn('text-muted-foreground', tooLong && 'text-destructive')}
        >
          {tooLong
            ? `任务描述不能超过 ${taskDescriptionLimit} 字符（含格式）。`
            : '支持 Markdown、直接粘贴/拖入截图（单张 ≤ 5 MB）'}
        </p>
        {charCount > 0 ? (
          <span
            className={cn(
              'shrink-0 tabular-nums',
              tooLong
                ? 'font-medium text-destructive'
                : nearLimit
                  ? 'text-amber-400'
                  : 'text-muted-foreground/70',
            )}
          >
            {charCount}/{taskDescriptionLimit}
          </span>
        ) : null}
      </div>
      <output
        className={cn(
          'text-xs text-muted-foreground empty:hidden',
          uploadMessage && 'text-destructive',
        )}
      >
        {uploadMessage}
      </output>
    </div>
  )
}
