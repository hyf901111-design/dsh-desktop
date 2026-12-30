<template>
  <main
    @keydown.capture="protectReadOnly"
    @paste.capture="protectReadOnly"
    @cut.capture="protectReadOnly"
    class="deck-app"
    :data-readonly="!editable || undefined"
    @keydown.esc="escapeEditor"
  >
    <input ref="fileInput" type="file" accept=".pptx" hidden @change="importFile" />
    <input ref="imageInput" type="file" accept="image/*" hidden @change="insertImage" />
    <div v-if="!docId" class="empty ew-workspace-empty">
      <span class="ew-welcome-dots" aria-hidden="true"></span>
      <button v-if="recent.length" class="recent" :disabled="!editable" @click="toggle('recent')">
        {{ t('最近使用', 'Recent presentations') }}
        <Glyph name="down" />
      </button>
      <div v-if="menu === 'recent'" class="menu recent-menu">
        <button v-for="d in recent" :key="d.id" @click="open(d.id)">{{ d.title }}</button>
      </div>
      <div class="ew-workspace-empty-hero">
        <span class="presentation-app-icon ew-workspace-empty-icon" aria-hidden="true"></span>
        <h1>{{ t('开始制作演示文稿', 'Start creating a presentation') }}</h1>
        <p>{{ t('导入已有 PowerPoint，或在右侧对话里描述你要制作的演示文稿。', 'Import a PowerPoint file or describe what you want to create in the chat.') }}</p>
        <div class="ew-workspace-empty-actions">
          <button class="primary" :disabled="!ready || !editable" @click="create">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
            {{ t('新建空白演示文稿', 'Create blank presentation') }}
          </button>
          <button class="outline" :disabled="!ready || !editable" @click="fileInput.click()">{{ t('导入 PowerPoint', 'Import PowerPoint') }}</button>
        </div>
      </div>
      <p v-if="notice" class="empty-notice" role="status">{{ noticeLabel }}</p>
    </div>
    <template v-else-if="slide">
      <nav ref="ribbon" class="ribbon" :aria-label="t('演示编辑工具', 'Presentation editing tools')">
        <button :aria-label="t('菜单', 'Menu')" @click="toggle('commands', $event.currentTarget)">
          <Glyph name="menu" />
          <span>{{ t('菜单', 'Menu') }}</span>
          <Glyph name="down" />
        </button>
        <i />
        <button :aria-label="t('保存至知识库', 'Save to Knowledge Base')" :title="t('保存至知识库', 'Save to Knowledge Base')" @click="openArchive">
          <Glyph name="library" /><span>{{ t('保存至知识库', 'Save to Knowledge') }}</span>
        </button>
        <button :disabled="!editable" :title="t('撤销', 'Undo')" :aria-label="t('撤销', 'Undo')" @click="undoEdit"><Glyph name="undo" /></button>
        <button :disabled="!editable" :title="t('重做', 'Redo')" :aria-label="t('重做', 'Redo')" @click="hist.redo"><Glyph name="redo" /></button>
        <i />
        <button :disabled="!editable" :title="t('新建幻灯片', 'New slide')" @click="slideActions.createSlide">
          <Glyph name="newslide" />
          <span>{{ t('新建幻灯片', 'New slide') }}</span>
        </button>
        <button :disabled="!editable" :title="t('版式', 'Layout')" @click="toggle('layout', $event.currentTarget)">
          <Glyph name="layout" />
          <span>{{ t('版式', 'Layout') }}</span>
          <Glyph name="down" />
        </button>
        <i />
        <ToolbarSelect :label="t('字体', 'Font')" class="ribbon-font" :disabled="!editable" :options="fontOptions"
          :model-value="selectedFont" @open="menu = ''" @update:model-value="command('fontname', $event)" />
        <ToolbarSelect :label="t('字号', 'Font size')" class="ribbon-size" :disabled="!editable" :options="sizeOptions"
          :model-value="selectedSize" @open="menu = ''" @update:model-value="command('fontsize', $event + 'px')" />
        <button
          :disabled="!editable" :aria-label="t('加粗', 'Bold')"
          :aria-pressed="Boolean(main.richTextAttrs.bold)"
          @mousedown.prevent
          @click="command('bold')"
        >
          <b>B</b>
        </button>
        <button :disabled="!editable" :aria-label="t('斜体', 'Italic')" @mousedown.prevent @click="command('em')"><em>I</em></button>
        <button :disabled="!editable" :aria-label="t('下划线', 'Underline')" @mousedown.prevent @click="command('underline')"><u>U</u></button>
        <button
          v-if="main.activeElementIdList.length"
          :title="t('对象样式', 'Object style')"
          :aria-label="t('对象样式', 'Object style')"
          :aria-pressed="stylesOpen"
          @click="stylesOpen = !stylesOpen"
        >
          <Glyph name="menu-shape" /><span>{{ t('样式', 'Style') }}</span>
        </button>
        <button :disabled="!editable" :aria-label="t('对齐', 'Align')" @click="toggle('align', $event.currentTarget)"><Glyph name="align" /></button>
        <button :disabled="!editable" :aria-label="t('项目符号', 'Bullets')" @mousedown.prevent @click="command('bulletList')">
          <Glyph name="list" />
        </button>
        <i />
        <button :disabled="!editable" :title="t('插入', 'Insert')" @click="toggle('insert', $event.currentTarget)">
          <Glyph name="insert" />
          <span>{{ t('插入', 'Insert') }}</span>
          <Glyph name="down" />
        </button>
        <button data-editor-control="annotate" :disabled="!editable" :aria-label="t('标注', 'Annotate')" :aria-pressed="marking" @click="marking = !marking">
          <Glyph name="mark" />
          <span>{{ t('标注', 'Annotate') }}</span>
        </button>
        <button :aria-label="t('从当前页放映', 'Play from current slide')" @click="play">
          <Glyph name="play" />
          <span>{{ t('放映', 'Slideshow') }}</span>
        </button>
        <button data-ribbon-more data-ribbon-folded :aria-label="t('更多工具', 'More tools')" :title="t('更多工具', 'More tools')" aria-haspopup="menu" aria-controls="ribbon-overflow" @keydown.down.prevent="focusOverflow"
          :aria-expanded="menu === 'overflow'" @click="toggle('overflow', $event.currentTarget)"><Glyph name="more" /></button>
      </nav>
      <CommandMenu
        v-if="menu === 'commands'"
        :anchor="menuPos"
        :groups="commandTree"
        @run="runCommand"
        @close="menu = ''"
      />
      <CommandMenu
        v-else-if="menu === 'pages'"
        :anchor="menuPos"
        :groups="pageCommands"
        @run="runPage"
        @close="menu = ''"
      />
      <div
        v-else-if="menu && menu !== 'recent'"
        class="menu toolbar-popup" :data-tool-menu="menu"
        :id="menu === 'overflow' ? 'ribbon-overflow' : undefined"
        :role="menu === 'overflow' ? 'menu' : undefined"
        @keydown="toolbarMenuKeys"
        :class="{ 'layout-menu': menu === 'layout', 'ribbon-overflow': menu === 'overflow' }"
        :style="menuPos"
      >
        <template v-if="menu === 'overflow'">
          <template v-for="tool in overflowTools" :key="toolLabel(tool)">
            <button role="menuitem" :data-ribbon-command="toolLabel(tool)" :disabled="tool.disabled"
              :aria-pressed="tool.getAttribute('aria-pressed')" @mousedown.prevent @click="runOverflowTool(tool)">
              <img v-if="tool.querySelector('.glyph')" class="glyph" alt="" :src="tool.querySelector('.glyph').src" />
              <span v-else-if="!tool.classList.contains('deck-choice')" class="overflow-letter" aria-hidden="true">{{ tool.textContent.trim() }}</span>
              {{ toolLabel(tool) }}
              <span v-if="tool.classList.contains('deck-choice')" class="overflow-choice-value">{{ tool.querySelector('.choice-value')?.textContent }}</span>
            </button>
          </template>
        </template>
        <template v-if="menu === 'insert'">
          <button v-for="item in insertCommands" :key="item.id" @click="runCommand(item.id)">
            <Glyph :name="item.icon" />{{ item.label }}
          </button>
        </template>
        <ShapePool v-if="menu === 'shape-pool'" @select="(shape) => insertObject('shape', shape)" />
        <ChartPool v-if="menu === 'chart-pool'" @select="(chart) => insertObject('chart', chart)" />
        <TableGenerator
          v-if="menu === 'table-pool'"
          @close="menu = ''"
          @insert="(size) => insertObject('table', size)"
        />
        <LayoutGallery v-if="menu === 'layout'" :active="slide?.odysseyLayoutId" @choose="chooseLayout" />
        <template v-if="menu === 'align'">
          <button v-for="(v, k) in alignCommands" :key="k" @click="alignText(k)">
            {{ v }}
          </button>
        </template>
      </div>
      <div class="doc-line">
        <Glyph name="slide" />
        <input
          :readonly="!editable"
          :aria-label="t('文稿名称', 'Presentation title')"
          :value="store.title"
          maxlength="256"
          @change="rename($event.target)"
        />
        <span>{{ t(`第 ${index + 1} 页`, `Slide ${index + 1}`) }}{{ caption(slide) ? ' ／ ' + caption(slide) : '' }}</span>
        <SelectionFormatBar v-if="editable" />
      </div>
      <div class="work">
        <aside class="pages">
          <header>
            {{ t('幻灯片', 'Slides') }}
            <button :title="t('新建幻灯片', 'New slide')" :disabled="!editable" @click="slideActions.createSlide"><Glyph name="plus" /></button>
          </header>
          <button
            v-for="(page, i) in store.slides"
            :key="page.id"
            class="page-row"
            :aria-current="i === index ? 'page' : undefined"
            @click="selectSlide(i)"
            @focus="main.setThumbnailsFocus(true)"
            :draggable="editable"
            :data-moving="draggedPage === page.id || undefined"
            :data-drop="dragOverPage === page.id || undefined"
            @dragstart="startPageDrag(page, $event)"
            @dragover.prevent="dragOverPage = page.id"
            @drop.prevent="dropPage(i)"
            @dragend="endPageDrag"
            @contextmenu.prevent="openPageMenu(i, $event)"
            @keydown="pageKey($event, i)"
          >
            <span class="num">{{ i + 1 }}</span>
            <div class="page-detail">
              <div class="thumb" :ref="i === 0 ? observeThumbnail : undefined">
                <ThumbnailSlide v-if="thumbnailWidth" :slide="page" :size="thumbnailWidth" />
              </div>
              <span>{{ caption(page) || t(`幻灯片 ${i + 1}`, `Slide ${i + 1}`) }}</span>
            </div>
          </button>
        </aside>
        <section class="edit-col sherlock-ppt-editor" :data-readonly="!editable || undefined">
          <aside v-if="stylesOpen && main.activeElementIdList.length && editable" class="style-popover">
            <header>
              <div class="style-tabs" role="group" :aria-label="t('对象格式', 'Object formatting')">
                <button :aria-pressed="styleTab === 'style'" @click="styleTab = 'style'">{{ t('样式', 'Style') }}</button>
                <button :aria-pressed="styleTab === 'position'" @click="styleTab = 'position'">{{ t('排列', 'Arrange') }}</button>
              </div>
              <button :title="t('关闭样式', 'Close styles')" :aria-label="t('关闭样式', 'Close styles')" @click="stylesOpen = false">×</button>
            </header>
            <template v-if="styleTab === 'position'"
              ><MultiPositionPanel v-if="main.activeElementIdList.length > 1" /><ElementPositionPanel v-else
            /></template>
            <template v-else
              ><MultiStylePanel v-if="main.activeElementIdList.length > 1" /><ElementStylePanel v-else
            /></template>
          </aside>
          <div ref="stage" class="canvas-slot">
            <div
              class="slide-area"
              :data-slide-index="index"
              :style="{
                '--page-w': store.viewportSize + 'px',
                '--page-h': store.viewportSize * store.viewportRatio + 'px'
              }"
            >
              <Canvas v-if="editable" />
              <ReadOnlySlide v-else :slide="slide" />
            </div>
          </div>
          <div class="notes" :style="{ height: noteHeight + 'px' }">
            <div class="grip" @pointerdown="resizeNotes"></div>
            <textarea
              :readonly="!editable"
              :aria-label="t('演讲者备注', 'Speaker notes')"
              :value="noteText"
              @input="editNotes"
              @pointerup="noteReference"
              @keyup.shift="noteReference"
              :placeholder="t('单击添加备注', 'Click to add notes')"
            ></textarea>
          </div>
        </section>
      </div>
      <ChartDataEditorDialog v-if="editable" />
      <footer>
        <span>{{ t(`第 ${index + 1} 页，共 ${store.slides.length} 页`, `Slide ${index + 1} of ${store.slides.length}`) }}</span>
        <span>{{ ratio }}</span>
        <span v-if="!editable" class="locked-state">{{ t('已锁定 · 只读', 'Locked · Read-only') }}</span>
        <span role="status">{{ !editable && ['只读','已锁定','已保存'].includes(notice) ? '' : noticeLabel || (editable ? t('已保存', 'Saved') : '') }}</span>
        <div class="grow" />
        <button :title="t('缩小', 'Zoom out')" @click="zoom.scaleCanvas('-')"><Glyph name="minus" /></button>
        <button :title="t('适合窗口', 'Fit to window')" :aria-label="t('适合窗口', 'Fit to window')" @click="zoom.resetCanvas">{{ t('适合', 'Fit') }}</button>
        <button :title="t('放大', 'Zoom in')" @click="zoom.scaleCanvas('+')"><Glyph name="plus" /></button>
        <button data-editor-control="play" :title="t('从当前页放映', 'Play from current slide')" :aria-label="t('播放演示文稿', 'Play presentation')" @click="play"><Glyph name="footer-play" /></button>
        <button
          :title="focusLabel"
          :aria-label="focusLabel"
          :aria-pressed="workspaceFocused"
          @click="fullscreen"
        >
          <Glyph :name="focusIcon" />
        </button>
      </footer>
    </template>
    <div
      v-if="playing && slide"
      ref="theater"
      class="theater"
      tabindex="0"
      @click.self="advance(1)"
      @keydown="playKey"
    >
      <div @click="advance(1)"><ThumbnailSlide :slide="slide" :size="screenWidth" /></div>
      <button :aria-label="t('退出放映', 'Exit slideshow')" @click.stop="stopPlaying">×　{{ t('退出放映', 'Exit slideshow') }}</button>
      <span v-if="narrationError" class="narration-error" role="alert">{{ narrationError }}</span>
      <nav :aria-label="t('放映控制', 'Slideshow controls')">
        <button class="narration-button" :data-state="narrationState" :title="narrationTitle"
          :aria-label="narrationLabel" :aria-pressed="narrationActive" :disabled="!noteText.trim()"
          @click.stop="narrator.toggle(noteText, demoNarration)">
          <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true">
            <path v-if="narrationActive" d="M5 3.5h3.5v13H5zm6.5 0H15v13h-3.5z"/>
            <path v-else d="M3 7h3l5-4v14l-5-4H3zm10.2-.8a5 5 0 0 1 0 7.6l-.9-1.2a3.5 3.5 0 0 0 0-5.2zm2.1-2.4a8 8 0 0 1 0 12.4l-1-1.2a6.5 6.5 0 0 0 0-10z"/>
          </svg>
          <span>{{ narrationLabel }}</span>
        </button>
        <button @click="advance(-1)">{{ t('上一页', 'Previous slide') }}</button>
        <span>{{ index + 1 }} / {{ store.slides.length }}</span>
        <button @click="advance(1)">{{ t('下一页', 'Next slide') }}</button>
      </nav>
    </div>
  </main>
</template>
<script setup>
import { resetMeasuredTextSizes, authoredDeckChange } from './measured-text-sizes'
import { computed, defineComponent, h, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useSlidesStore, useMainStore, useSnapshotStore } from '@/store'
import CommandMenu from './CommandMenu.vue'
import LayoutGallery from './LayoutGallery.vue'
import ToolbarSelect from './ToolbarSelect.vue'
import './toolbar-popovers.css'
import { applyMaster, layoutImage, updatePageNumbers, upgradeLayoutArtwork } from './apply-layout'
import ShapePool from '@/views/Editor/CanvasTool/ShapePool.vue'
import ChartPool from '@/views/Editor/CanvasTool/ChartPool.vue'
import TableGenerator from '@/views/Editor/CanvasTool/TableGenerator.vue'
import ChartDataEditorDialog from '@/views/Editor/ChartDataEditorDialog.vue'
import ElementPositionPanel from '@/views/Editor/Toolbar/ElementPositionPanel.vue'
import MultiPositionPanel from '@/views/Editor/Toolbar/MultiPositionPanel.vue'
import useCombineElement from '@/hooks/useCombineElement'
import ElementStylePanel from '@/views/Editor/Toolbar/ElementStylePanel/index.vue'
import MultiStylePanel from '@/views/Editor/Toolbar/MultiStylePanel.vue'
import Canvas from '@/views/Editor/Canvas/index.vue'
import ReadOnlySlide from './ReadOnlySlide.vue'
import SelectionFormatBar from './SelectionFormatBar.vue'
import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'
import useImport from '@/hooks/useImport'
import useExport from '@/hooks/useExport'
import useCreateElement from '@/hooks/useCreateElement'
import useSlideHandler from '@/hooks/useSlideHandler'
import useScaleCanvas from '@/hooks/useScaleCanvas'
import useHistorySnapshot from '@/hooks/useHistorySnapshot'
import useGlobalHotkey from '@/hooks/useGlobalHotkey'
import usePasteEvent from '@/hooks/usePasteEvent'
import emitter, { EmitterEvents } from '@/utils/emitter'
import { slideTitle } from './presentation-slide-title'
import { editorLocale, editorText as t, setEditorLocale } from './editor-locale'
import { OfficePointer } from './command-office'
import { presentationTextSegments } from './presentation-element-text'
import {restoreOfficeFormatting, trimEmptyOfficeSublists} from './office-import'
import { upgradeEfundTemplate } from './legacy-office'
import { protectMaster } from './master-protection'
import { finalizePptx } from './finalize-pptx'
import { reconcilePointColors } from './powerpoint-point-colors'
import { attachEditorMarks } from './annotations'
import { replyTextBox } from './reply-text'
import { useRibbonOverflow } from './ribbon-overflow'
import { createNarrator } from './narration'
import { runEditGuideAction } from './edit-guide'

const Glyph = defineComponent({
  props: ['name'],
  setup: (p) => () => h('img', { class: 'glyph', alt: '', src: './icons/' + p.name + '.svg' })
})
const store = useSlidesStore(),
  main = useMainStore(),
  snapshots = useSnapshotStore()
const importer = useImport(),
  exporter = useExport(),
  elements = useCreateElement(),
  slideActions = useSlideHandler(),
  hist = useHistorySnapshot(),
  zoom = useScaleCanvas()
useGlobalHotkey()
usePasteEvent()
const editable = ref(true)
watch(editorLocale, () => {
  document.documentElement.lang = t('zh-CN', 'en')
  document.title = t('演示', 'Presentation')
}, { immediate: true })
const workspaceFocused = ref(false)
const stylesOpen = ref(false),
  styleTab = ref('style')
const grouping = useCombineElement()
const fileInput = ref(),
  imageInput = ref(),
  stage = ref(),
  theater = ref(),
  menu = ref(''),
  menuPos = ref({}),
  noteHeight = ref(78)
const docId = ref(''),
  ready = ref(false),
  recent = ref([]),
  notice = ref(''),
  playing = ref(false),
  marking = ref(false),
  screenWidth = ref(1000)
const noticeTranslations = {
  '只读': 'Read-only',
  '已锁定': 'Locked',
  '保存中…': 'Saving…',
  '已保存': 'Saved',
  '正在导入…': 'Importing…',
  '导入失败，原文稿已保留。': 'Import failed. The original presentation was kept.',
  '文件超过 64 MB。': 'The file exceeds 64 MB.',
  '文件读取失败。': 'Could not read the file.',
  '模板读取失败。': 'Could not load the template.',
  '版式未能应用，请重试。': 'Could not apply the layout. Try again.',
  '正在导出…': 'Exporting…',
  '已导出': 'Exported',
  '已取消导出': 'Export canceled',
  '文稿导出失败，请重试。': 'Could not export the presentation. Try again.'
}
const noticeLabel = computed(() => t(notice.value, Object.hasOwn(noticeTranslations, notice.value) ? noticeTranslations[notice.value] : notice.value))
const ribbon = ref()
const overflowTools = useRibbonOverflow(ribbon, (more, count) => {
  if (menu.value !== 'overflow') return
  if (count) menuPos.value = menuPosition('overflow', more)
  else menu.value = ''
})
function focusOverflow() {
  if (menu.value !== 'overflow') toggle('overflow', ribbon.value.querySelector('[data-ribbon-more]'))
  nextTick(() => document.querySelector('#ribbon-overflow button:enabled')?.focus())
}
function toolbarMenuKeys(event) {
  if (event.key === 'Escape') {
    event.preventDefault()
    menu.value = ''
    visibleMenuAnchor(menuAnchor)?.focus({preventScroll: true})
  } else if (['overflow', 'align', 'insert'].includes(menu.value) && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault()
    const items = [...event.currentTarget.querySelectorAll('button:enabled')]
    if (items.length) items[(items.indexOf(event.target) + items.length + (event.key === 'ArrowDown' ? 1 : -1)) % items.length].focus()
  }
}
const toolLabel = tool => tool.getAttribute('aria-label') || tool.title
function runOverflowTool(tool) {
  menu.value = ''
  if (!tool.isConnected || tool.disabled) return
  ribbon.value.querySelector('[data-ribbon-more]').focus({preventScroll: true})
  tool.click()
}
const slide = computed(() => store.currentSlide),
  index = computed(() => store.slideIndex)
const ratio = computed(() =>
  Math.abs(store.viewportRatio - 9 / 16) < 0.002
    ? '16:9'
    : Math.abs(store.viewportRatio - 0.75) < 0.002
      ? '4:3'
      : Math.round((1 / store.viewportRatio) * 100) / 100 + ':1'
)
let revision = 0,
  baseline = '',
  loading = false,
  freeze = false,
  importing = null,
  markViewer,
  hydration = 0
const parse = (html) => new DOMParser().parseFromString(html || '', 'text/html').body
function plain(html) {
  const root = parse(html)
  root.querySelectorAll('br').forEach((b) => b.replaceWith('\n'))
  root.querySelectorAll('p:not(:last-child)').forEach((p) => p.append('\n'))
  return root.textContent || ''
}
const canUndoAI = ref(false)
function undoEdit() {
  if (!editable.value) return
  menu.value = ''
  if (canUndoAI.value) send('undo')
  else hist.undo()
}
let committedMarkIds = new Set()
const noteText = computed(() => plain(slide.value?.remark))
const narrationState = ref('idle'), narrationError = ref('')
const narrationActive = computed(() => ['playing', 'loading'].includes(narrationState.value))
const narrationLabel = computed(() => ({ playing: t('暂停朗读', 'Pause narration'), loading: t('准备朗读…', 'Preparing narration…'), paused: t('继续朗读', 'Resume narration') })[narrationState.value] || t('演讲者朗读', 'Read speaker notes'))
const narrationTitle = computed(() => !noteText.value.trim() ? t('本页没有演讲者备注', 'This slide has no speaker notes') : narrationActive.value ? t('暂停朗读', 'Pause narration') : narrationLabel.value)
const pendingSpeech = new Map()
let demoNarration = false, autoTurning = false
function loadSpeech(text, demo, signal) {
  if (demo) return (async () => {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    const digest = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
    const response = await fetch('./guide-narration/' + digest + '.mp3', { signal })
    if (!response.ok) throw Error('本页备注与用例录音不匹配。')
    return response.blob()
  })()
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID()
    const cancel = () => {
      send('cancel-narration', { id })
      pendingSpeech.delete(id)
      reject(new DOMException('朗读已停止', 'AbortError'))
    }
    signal.addEventListener('abort', cancel, { once: true })
    pendingSpeech.set(id, d => {
      signal.removeEventListener('abort', cancel)
      pendingSpeech.delete(id)
      if (d.error) reject(Error(d.error))
      else resolve(new Blob([d.bytes], { type: 'audio/mpeg' }))
    })
    send('narrate', { id, documentId: docId.value, text })
  })
}
const narrator = createNarrator({
  load: loadSpeech,
  nextNotes: () => plain(store.slides[index.value + 1]?.remark),
  changed(state, error) { narrationState.value = state; narrationError.value = error },
  finished() {
    if (!playing.value || index.value + 1 >= store.slides.length) return
    autoTurning = true
    try { selectSlide(index.value + 1) } finally { autoTurning = false }
    narrator.toggle(noteText.value, demoNarration)
  }
})
watch([playing, () => slide.value?.id, docId, noteText], () => {
  if (!autoTurning) narrator.stop()
  if (!playing.value) demoNarration = false
}, { flush: 'sync' })
const selectedFont = computed(() => (main.richTextAttrs.fontname || '华文黑体').replace(/^["']|["']$/g, ''))
const selectedSize = computed(() => parseFloat(main.richTextAttrs.fontsize) || 24)
const fontOptions = computed(() => [...new Set([selectedFont.value, '华文黑体', '微软雅黑', '宋体', 'Arial'])])
const sizeOptions = computed(() =>
  [...new Set([12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 60, 72, selectedSize.value])].sort((a, b) => a - b)
)
const caption = (page) => (page ? slideTitle(page, store.viewportSize, store.viewportRatio, plain) : '')
const escape = (t) => t.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const origin = new URLSearchParams(location.search).get('host') || '*'
function send(type, data = {}) {
  window.parent.postMessage({ channel: 'odyssey-presentation', type, ...data }, origin)
}
watch(() => store.slides.map(s => s.id), () => updatePageNumbers(store.slides), { flush: 'sync' })
const snapshot = () => ({
  id: docId.value,
  title: store.title,
  viewportRatio: store.viewportRatio,
  viewportSize: store.viewportSize,
  theme: store.theme,
  slides: store.slides
})
function save(create = false, importId, contentEdit = true) {
  if (loading || !docId.value || !editable.value || freeze || importing) return
  const json = JSON.stringify(snapshot())
  if (!create && json === baseline) { resetMeasuredTextSizes(); return }
  const deck = JSON.parse(json)
  const authored = contentEdit && (create || authoredDeckChange(deck, baseline))
  resetMeasuredTextSizes()
  baseline = json
  canUndoAI.value = false
  notice.value = '保存中…'
  send('save', { deck, revision: revision++, create, importId, contentEdit: authored, slideId: slide.value?.id })
}
watch(
  () => [store.title, store.viewportSize, store.viewportRatio, store.theme, store.slides],
  () => save(),
  { deep: true }
)
function remember() {
  recent.value = [{ id: docId.value, title: store.title }, ...recent.value.filter((d) => d.id !== docId.value)]
}
async function hydrate(d) {
  setEditorLocale(d.locale)
  narrator.stop()
  const seq = ++hydration
  resetMeasuredTextSizes()
  loading = true
  freeze = false
  marking.value = false
  menu.value = ''
  canUndoAI.value = !!d.record.canUndoAI
  revision = d.record.revision
  workspaceFocused.value = !!d.focused
  editable.value = d.editable
  ready.value = true
  document.body.toggleAttribute('data-ds-dark-theme', d.dark)
  notice.value = editable.value ? '' : '只读'
  if (d.recent) recent.value = d.recent
  committedMarkIds = new Set()
  const deck = d.record.deck
  let migrated = false
  docId.value = deck?.id || ''
  main.setActiveElementIdList([])
  if (deck) {
    migrated = await protectMaster(deck.slides, deck.viewportSize, deck.viewportRatio, true)
    const upgraded = await upgradeEfundTemplate(deck).catch(error => { console.warn('Template typography upgrade', error); return false })
    const layoutsUpgraded = await upgradeLayoutArtwork(deck).catch(error => { console.warn('Layout artwork update', error); return false })
    const listsTrimmed = trimEmptyOfficeSublists(deck.slides)
    migrated ||= upgraded || layoutsUpgraded || listsTrimmed
    if (seq !== hydration) return
    store.setSlides(deck.slides)
    store.updateSlideIndex(
      Math.max(
        0,
        deck.slides.findIndex((s) => s.id === d.slideId)
      )
    )
    store.setTitle(deck.title)
    store.setViewportSize(deck.viewportSize)
    store.setViewportRatio(deck.viewportRatio)
    if (deck.theme) store.setTheme(deck.theme)
    remember()
    baseline = migrated ? '' : JSON.stringify(snapshot())
  } else store.setSlides([])
  await nextTick()
  if (seq !== hydration) return
  loading = false
  requestAnimationFrame(() => {
    if (seq === hydration) send('painted', { documentId: docId.value })
  })
  if (migrated && editable.value) save(false, undefined, false)
  if (deck) {
    void snapshots.initSnapshotDatabase()
    send('position', { documentId: docId.value, slideId: slide.value.id })
  }
}
function setEditMode(value) {
  editable.value = !!value
  menu.value = ''
  stylesOpen.value = false
  marking.value = false
  main.setActiveElementIdList([])
  main.setEditorareaFocus(false)
  notice.value = editable.value ? '已保存' : '已锁定'
}
// Only the central, live artboard may resolve a voice reference. A
// thumbnail of the same slide, a master decoration and a covering
// toolbar must never become a text-edit target.
const officePointer = new OfficePointer(document, (x, y) => {
  if (!ready.value || !slide.value || !stage.value || loading || importing) return
  // PPTist's editable-element wrapper has zero height; its absolutely
  // positioned content box owns the actual scaled hit area.
  const node = document.elementFromPoint(x, y)?.closest('.viewport [data-pptx-node-id] .element-content')
  const key = node?.closest('[data-pptx-node-id]')?.dataset.pptxNodeId
  if (!key || !stage.value.contains(node) || !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return
  const matches = slide.value.elements.filter(e => e.id === key)
  if (matches.length !== 1 || matches[0].type !== 'text') return
  const { left, top, width, height } = node.getBoundingClientRect()
  if (width <= 0 || height <= 0 || !node.contains(document.elementFromPoint(left + width / 2, top + height / 2))) return
  return { unit: slide.value.id, key, node, left, top, width, height }
})

function receive(event) {
  if (
    event.source !== parent ||
    event.data?.channel !== 'odyssey-presentation' ||
    (origin !== '*' && event.origin !== origin)
  )
    return
  const d = event.data
  if (d.type === 'siren-watch' && origin !== '*') {
    officePointer.watch(d.active === true)
    return
  }
  if (d.type === 'siren-probe' && origin !== '*') {
    const spot = d.documentId === docId.value && d.slideId === slide.value?.id && d.probe
      ? officePointer.probe(d.probe) : undefined
    send('siren-target', { id: d.id, spot, center: spot && officePointer.center(d.probe.source) })
    return
  }
  if (d.type === 'narration-result') {
    pendingSpeech.get(d.id)?.(d)
    return
  }
  if (d.type === 'edit-guide') {
    try {
      const result = runEditGuideAction(d, {store, documentId:docId.value, editable:editable.value && !loading && !freeze, activeIds:main.activeElementIdList, plain, enableDemoNarration:()=>{demoNarration=true}, resizeNotes:h=>{noteHeight.value=h}})
      if (d.id) send('edit-guide-result', {id:d.id,result})
    } catch (error) { if (d.id) send('edit-guide-result', {id:d.id,error:String(error.message || error)}) }
    return
  }
  if (d.type === 'dismiss-menus') {
    menu.value = ''
    stylesOpen.value = false
  } else if (d.type === 'workspace-focus') workspaceFocused.value = !!d.active
  else if (d.type === 'load') void hydrate(d)
  else if (d.type === 'locale') setEditorLocale(d.locale)
  else if (d.type === 'insert-reply') {
    if (!editable.value || freeze || loading || importing || d.documentId !== docId.value ||
        !slide.value || d.slideId !== slide.value.id || typeof d.text !== 'string' || !d.text.trim())
      return send('flushed', {id:d.id, error:'当前页面已切换或不可编辑。'})
    try {
      if (playing.value) stopPlaying()
      marking.value = false
      menu.value = ''
      const w = store.viewportSize
      const {position, content} = replyTextBox(d.text, w, w * store.viewportRatio, store.theme?.fontName)
      elements.createTextElement(position, {content})
      nextTick(() => { save(); send('flushed', {id:d.id}) })
    } catch (error) {
      send('flushed', {id:d.id, error:String(error.message || error)})
    }
  }
  else if (d.type === 'flush') {
    if (d.locking && (importing || loading)) return send('flushed', { id: d.id, error: '文稿正在载入，请稍后锁定。' })
    document.dispatchEvent(new Event('odyssey:flush-text'))
    nextTick(() => {
      save()
      if (d.locking) setEditMode(false)
      send('flushed', { id: d.id })
    })
  } else if (d.type === 'submitted-marks') {
    if (d.documentId === docId.value && Array.isArray(d.ids)) markViewer?.dismissSubmitted(d.ids)
  } else if (d.type === 'referenced-marks') {
    committedMarkIds = new Set(d.ids)
    markViewer?.redraw()
  } else if (d.type === 'edit-mode') {
    setEditMode(d.editable)
  } else if (d.type === 'header-export') {
    if (docId.value) exportDeck()
  } else if (d.type === 'header-import') {
    if (editable.value) readFile(new File([d.bytes], d.title))
  } else if (d.type === 'import') {
    if (d.revision !== revision || !editable.value || importing || freeze) {
      send('import-error', { importId: d.importId })
      return
    }
    readFile(new File([d.bytes], d.title), d.importId, d.parseOnly === true)
  } else if (d.type === 'theme') document.body.toggleAttribute('data-ds-dark-theme', d.dark)
  else if (d.type === 'saved' && d.revision === revision) {
    notice.value = '已保存'
    remember()
  } else if (d.type === 'status') notice.value = d.message
  else if (d.type === 'error') {
    notice.value = d.message
    if (d.conflict) freeze = true
    if (!ready.value) requestAnimationFrame(() => send('painted', { documentId: docId.value }))
  }
}
function create() {
  if (!ready.value || !editable.value) return
  menu.value = ''
  marking.value = false
  copiedPage.value = null
  docId.value = crypto.randomUUID()
  store.setSlides([{ id: crypto.randomUUID(), elements: [] }])
  store.updateSlideIndex(0)
  store.setViewportSize(1000)
  store.setViewportRatio(9 / 16)
  store.setTitle('未命名演示文稿')
  main.setActiveElementIdList([])
  freeze = false
  save(true, undefined, false)
  void snapshots.initSnapshotDatabase()
}
const open = (id) => {
  menu.value = ''
  send('open', { id })
}
const row = (id, label, icon, children) => ({ id, label, icon, children })
const insertCommands = computed(() => [
  row('text', t('文本框', 'Text box'), 'menu-text'),
  row('shape', t('形状', 'Shape'), 'menu-shape'),
  row('line', t('直线', 'Line'), 'line'),
  row('arrow', t('箭头', 'Arrow'), 'arrow'),
  row('image', t('图片…', 'Image…'), 'menu-image'),
  row('chart', t('图表…', 'Chart…'), 'chart'),
  row('table', t('表格', 'Table'), 'layout')
])
const alignCommands = computed(() => ({ left: t('左对齐', 'Align left'), center: t('居中', 'Center'), right: t('右对齐', 'Align right') }))
function openArchive() { menu.value = ''; send('open-archive') }
const archiveCommand = computed(() => row('archive', t('保存至知识库…', 'Save to Knowledge Base…'), 'library'))
const focusLabel = computed(() => workspaceFocused.value ? t('退出全屏', 'Exit full screen') : t('全屏', 'Full screen'))
const focusIcon = computed(() => workspaceFocused.value ? 'exit-focus' : 'fit')
const commandTree = computed(() => !editable.value ? [archiveCommand.value, row('pptx', t('导出 PowerPoint…', 'Export PowerPoint…'), 'menu-download'), row('first',t('从头放映', 'Play from beginning'),'play'), row('fullscreen',focusLabel.value,focusIcon.value)] : [
  row('file', t('演示文稿', 'Presentation'), 'menu-slide', [
    archiveCommand.value,
    row('import', t('导入 PowerPoint…', 'Import PowerPoint…'), 'menu-upload'),
    row('export', t('导出演示文稿', 'Export presentation'), 'menu-download', [row('pptx', t('PowerPoint 演示文稿 (.pptx)', 'PowerPoint presentation (.pptx)'), 'menu-file')]),
    row('create', t('新建空白演示文稿', 'Create blank presentation'), 'menu-plus'),
    row('template', t('从易方达 V6 模板新建', 'New from E Fund V6 template'), 'menu-slide'),
    ...(recent.value.length > 1
      ? [
          row(
            'files',
            t('最近使用', 'Recent presentations'),
            'menu-file',
            recent.value.map((d) => row('open:' + d.id, d.title, 'slide'))
          )
        ]
      : [])
  ]),
  row('edit', t('编辑', 'Edit'), 'menu-edit', [
    { ...row('undo-ai', t('撤销 AI 修改', 'Undo AI edit'), 'undo'), disabled: !canUndoAI.value },
    row('undo', t('撤销编辑', 'Undo edit'), 'undo'),
    row('redo', t('重做编辑', 'Redo edit'), 'redo')
  ]),
  row('insert', t('插入', 'Insert'), 'menu-plus', insertCommands.value),
  row('format', t('格式', 'Format'), 'menu-text', [
    { ...row('styles', t('对象样式', 'Object style'), 'menu-shape'), disabled: !main.activeElementIdList.length },
    { ...row('position', t('排列与尺寸', 'Arrange and resize'), 'align'), disabled: !main.activeElementIdList.length },
    { ...row('group', t('组合', 'Group'), 'layout'), disabled: main.activeElementIdList.length < 2 },
    { ...row('ungroup', t('取消组合', 'Ungroup'), 'layout'), disabled: !main.activeElementList.some((e) => e.groupId) },
    ...Object.entries(alignCommands.value).map(([id, label]) => row(id, label, 'align'))
  ]),
  row('view', t('视图', 'View'), 'menu-screen', [
    row('first', t('从头放映', 'Play from beginning'), 'play'),
    row('play', t('从当前页放映', 'Play from current slide'), 'play'),
    row('fullscreen', focusLabel.value, focusIcon.value)
  ])
])
function runCommand(id) {
  menu.value = ''
  if (!editable.value && !['archive', 'pptx', 'play', 'first', 'fullscreen'].includes(id) && !id.startsWith('open:')) return
  if (id.startsWith('open:')) return open(id.slice(5))
  const actions = {
    import: () => chooseFile(fileInput.value),
    pptx: exportDeck,
    archive: openArchive,
    create,
    template: importTemplate,
    'undo-ai': () => menuAction('undo'),
    undo: undoEdit,
    redo: hist.redo,
    image: () => chooseFile(imageInput.value),
    styles: () => {
      styleTab.value = 'style'
      stylesOpen.value = true
    },
    position: () => {
      styleTab.value = 'position'
      stylesOpen.value = true
    },
    group: grouping.combineElements,
    ungroup: grouping.uncombineElements,
    first: () => {
      selectSlide(0)
      play()
    },
    play,
    fullscreen
  }
  if (actions[id]) return actions[id]()
  if (['left', 'center', 'right'].includes(id)) return alignText(id)
  insert(id)
}
const draggedPage = ref(null),
  dragOverPage = ref(null)
function startPageDrag(page, event) {
  if (!editable.value) return
  draggedPage.value = page.id
  event.dataTransfer.setData('application/x-odyssey-slide', page.id)
  event.dataTransfer.effectAllowed = 'move'
}
function endPageDrag() {
  draggedPage.value = null
  dragOverPage.value = null
}
function dropPage(index) {
  const from = store.slides.findIndex((s) => s.id === draggedPage.value)
  endPageDrag()
  if (!editable.value || from < 0 || from === index) return
  snapshots.addSnapshot()
  slideActions.sortSlides(index, from)
  snapshots.addSnapshot()
}
const copiedPage = ref(null)
const pageCommands = computed(() =>
  [
    row('new', t('新建幻灯片', 'New slide'), 'newslide'),
    row('duplicate', t('创建副本', 'Duplicate slide'), 'slide'),
    row('copy', t('复制', 'Copy'), 'menu-file'),
    { ...row('paste', t('粘贴', 'Paste'), 'insert'), disabled: !copiedPage.value },
    row('cut', t('剪切', 'Cut'), 'menu-edit'),
    { ...row('up', t('上移一页', 'Move slide up')), disabled: index.value === 0 },
    { ...row('down', t('下移一页', 'Move slide down')), disabled: index.value === store.slides.length - 1 },
    row('layout', t('更改版式', 'Change layout'), 'layout'),
    row('play', t('从此页放映', 'Play from this slide'), 'play'),
    row('delete', t('删除幻灯片', 'Delete slide'), 'minus')
  ].filter((item) => editable.value || ['copy', 'play'].includes(item.id))
)
function openPageMenu(i, e) {
  selectSlide(i)
  menuPos.value = {
    left: Math.max(4, Math.min(e.clientX, innerWidth - 214)) + 'px',
    top: Math.max(4, Math.min(e.clientY, innerHeight - pageCommands.value.length * 32 - 16)) + 'px'
  }
  menu.value = 'pages'
}
function runPage(id) {
  snapshots.addSnapshot()
  menu.value = ''
  if (!editable.value && !['copy', 'play'].includes(id)) return
  if (id === 'new') return slideActions.createSlide()
  if (id === 'play') return play()
  if (id === 'layout') return toggle('layout')
  if (id === 'copy' || id === 'cut') copiedPage.value = JSON.parse(JSON.stringify(slide.value))
  if (id === 'paste' && copiedPage.value)
    return slideActions.createSlideByTemplate(JSON.parse(JSON.stringify(copiedPage.value)))
  if (id === 'duplicate') return slideActions.copyAndPasteSlide()
  if (id === 'delete' || id === 'cut') return slideActions.deleteSlide([slide.value.id])
  const next = index.value + (id === 'up' ? -1 : 1)
  if (['up', 'down'].includes(id) && next >= 0 && next < store.slides.length) {
    slideActions.sortSlides(next, index.value)
    hist.addHistorySnapshot()
  }
}
function pageKey(e, i) {
  if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
    e.preventDefault()
    const box = e.currentTarget.getBoundingClientRect()
    openPageMenu(i, { clientX: box.left + 12, clientY: box.top + 12 })
    return
  }
  const mod = e.ctrlKey || e.metaKey,
    k = e.key.toLowerCase()
  if (mod && k === 'z') {
    e.preventDefault()
    e.stopPropagation()
    if (editable.value) {
      if (e.shiftKey) hist.redo()
      else undoEdit()
    }
    return
  }
  const action = mod
    ? { c: 'copy', x: 'cut', v: 'paste', d: 'duplicate', y: 'redo' }[k]
    : ['Backspace', 'Delete'].includes(e.key)
      ? 'delete'
      : undefined
  if (action) {
    e.preventDefault()
    e.stopPropagation()
    if (action === 'redo') {
      if (editable.value) hist.redo()
      return
    }
    selectSlide(i)
    runPage(action)
    nextTick(() => document.querySelector('.page-row[aria-current="page"]')?.focus())
  }
}
function chooseFile(input) {
  menu.value = ''
  input.click()
}
function menuAction(action) {
  menu.value = ''
  send(action)
}
function alignText(alignment) {
  menu.value = ''
  command('align', alignment)
}
let menuAnchor
function toggle(name, trigger) {
  if (menu.value === name) {
    menu.value = ''
    return
  }
  if (trigger) menuAnchor = trigger
  const keyboard = document.activeElement?.matches(':focus-visible')
  menuPos.value = menuPosition(name, menuAnchor)
  menu.value = name
  if (keyboard) nextTick(() => document.querySelector('.toolbar-popup :is(button:enabled,[tabindex="0"])')?.focus({preventScroll: true}))
}
function visibleMenuAnchor(anchor) {
  if (anchor?.isConnected && anchor.getClientRects().length) return anchor
  return ribbon.value?.querySelector('[data-ribbon-more]')
}
function menuPosition(name, anchor) {
  const rect = visibleMenuAnchor(anchor)?.getBoundingClientRect()
  const preferredWidth = {layout: 520, 'shape-pool': 356, 'chart-pool': 264, 'table-pool': 266}[name] || 210
  const width = Math.min(innerWidth - 16, preferredWidth)
  const top = Math.min((rect?.bottom || 36) + 4, innerHeight - 20)
  return {
    left: Math.max(8, Math.min(rect?.left || 8, innerWidth - width - 8)) + 'px',
    top: top + 'px',
    width: width + 'px',
    maxHeight: Math.max(12, Math.min(name === 'layout' ? 440 : 520, innerHeight - top - 8)) + 'px'
  }
}
function rename(input) {
  const title = input.value.trim()
  if (title && editable.value) store.setTitle(title)
  input.value = store.title
}
function selectSlide(i) {
  menu.value = ''
  main.setActiveElementIdList([])
  store.updateSlideIndex(i)
  main.updateSelectedSlidesIndex([])
}
function reference(ref) {
  send('selection', { reference: ref ? { slideId: slide.value?.id, ...ref } : undefined })
}
function elementReference(element) {
  return {
    kind: 'element',
    id: element.id,
    label: plain(element.content || element.text?.content).trim().slice(0, 45) ||
      { chart: '图表', table: '表格', image: '图片', shape: '形状' }[element.type] || '幻灯片元素'
  }
}
function textReference() {
  if (loading || marking.value || !editable.value) return
  const editor = document.activeElement?.closest('.ProseMirror')
  const id = editor?.closest('.viewport [data-pptx-node-id]')?.dataset.pptxNodeId
  if (!id || id !== main.activeElementIdList.at(-1) || !stage.value?.contains(editor)) return
  const element = slide.value?.elements.find(item => item.id === id)
  if (!element || (element.type !== 'text' && !element.text)) return
  const selection = document.getSelection()
  if (!selection?.rangeCount) return
  const range = selection.getRangeAt(0)
  if (!editor.contains(range.commonAncestorContainer)) return
  const ref = elementReference(element)
  if (range.collapsed) return reference(ref)
  const segments = presentationTextSegments(editor)
  let start, end
  for (const { node, start: offset, text } of segments) {
    if (!node || !range.intersectsNode(node)) continue
    const from = node === range.startContainer ? range.startOffset : 0
    const to = node === range.endContainer ? range.endOffset : text.length
    if (from >= to) continue
    start ??= offset + from
    end = offset + to
  }
  const quote = start === undefined ? '' : segments.map(segment => segment.text).join('').slice(start, end)
  reference(quote.trim() ? { ...ref, start, quote, label: quote.slice(0, 40) } : ref)
}
watch(
  () => slide.value?.id,
  (id) => {
    officePointer.clear()
    reference()
    if (id) send('position', { documentId: docId.value, slideId: id })
    nextTick(() => markViewer?.redraw())
  }
)
watch(
  () => main.activeElementIdList.slice(),
  (ids) => {
    if (loading || marking.value || !slide.value) return
    const e = slide.value.elements.find((el) => el.id === ids.at(-1))
    reference(e ? elementReference(e) : null)
  }
)
function noteReference(event) {
  const t = event.target,
    quote = t.value.slice(t.selectionStart, t.selectionEnd)
  reference(quote ? { kind: 'notes', start: t.selectionStart, quote, label: quote.slice(0, 40) } : null)
}
function editNotes(e) {
  if (!editable.value) return
  slide.value.remark = e.target.value
    .split('\n')
    .map((s) => '<p>' + escape(s) + '</p>')
    .join('')
  hist.addHistorySnapshot()
}
function protectReadOnly(event) {
  if (event.type === 'keydown' && !event.isComposing && docId.value && !playing.value) {
    if (event.key === 'F5' && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault()
      event.stopPropagation()
      if (!event.shiftKey) selectSlide(0)
      play()
      return
    }
    if (editable.value && (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'm') {
      event.preventDefault()
      event.stopPropagation()
      slideActions.createSlide()
      return
    }
  }
  if (editable.value && event.type === 'keydown' && event.target.closest('textarea,input,[contenteditable=true]'))
    return
  if (
    editable.value &&
    event.type === 'keydown' &&
    (event.ctrlKey || event.metaKey) &&
    event.key.toLowerCase() === 'z' &&
    !event.shiftKey &&
    canUndoAI.value
  ) {
    event.preventDefault()
    event.stopPropagation()
    undoEdit()
    return
  }
  if (
    editable.value ||
    playing.value ||
    (event.type === 'keydown' && ['Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key))
  )
    return
  if (event.type === 'keydown' && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') return
  event.preventDefault()
  event.stopPropagation()
}
function resizeNotes(e) {
  const y = e.clientY,
    h = noteHeight.value,
    el = e.currentTarget
  el.setPointerCapture(e.pointerId)
  el.onpointermove = (event) => (noteHeight.value = Math.min(300, Math.max(38, h + y - event.clientY)))
  el.onlostpointercapture = () => (el.onpointermove = null)
}
const command = (command, value) => {
  emitter.emit(EmitterEvents.RICH_TEXT_COMMAND, { action: { command, value } })
}
function insert(kind) {
  menu.value = ''
  if (['shape', 'table', 'chart'].includes(kind)) {
    toggle(kind + '-pool')
    return
  }
  if (kind === 'line' || kind === 'arrow') {
    const width = store.viewportSize
    elements.createLineElement({ left: width * 0.35, top: width * store.viewportRatio / 2, start: [0,0], end: [width * 0.3,0] },
      { style: 'solid', points: ['', kind === 'arrow' ? 'arrow' : ''] })
    return
  }
  if (kind === 'text')
    elements.createTextElement({ left: 64, top: 64, width: 400, height: 52 }, { content: '<p>文本</p>' })
}
function insertObject(kind, value) {
  menu.value = ''
  snapshots.addSnapshot()
  if (kind === 'table') elements.createTableElement(value.row, value.col)
  if (kind === 'chart') elements.createChartElement(value)
  if (kind === 'shape')
    elements.createShapeElement(
      {
        left: store.viewportSize * 0.2,
        top: store.viewportSize * store.viewportRatio * 0.22,
        width: store.viewportSize * 0.25,
        height: store.viewportSize * store.viewportRatio * 0.24
      },
      value
    )
}
async function chooseLayout(layout, action) {
  const documentId = docId.value,
    pageId = slide.value?.id
  menu.value = ''
  try {
    const image = await layoutImage(layout.art)
    if (docId.value !== documentId || slide.value?.id !== pageId || !editable.value || freeze) return
    const page = action === 'new' ? { id: crypto.randomUUID(), elements: [] } : slide.value
    const title = caption(page)
    const titleId = page.elements.find(
      (e) =>
        !e.odysseyMaster &&
        title &&
        plain(e.content || e.text?.content)
          .trim()
          .slice(0, 120) === title
    )?.id
    snapshots.addSnapshot()
    const firstPage = store.slides.flatMap(s => s.elements).find(e => typeof e.odysseyPageNumber === 'number')?.odysseyPageNumber ?? 1
    const next = applyMaster(layout, image, page, store.viewportSize, store.viewportRatio, titleId, firstPage)
    main.setActiveElementIdList([])
    if (action === 'new') store.addSlide(next)
    else store.updateSlide(next, page.id)
    snapshots.addSnapshot()
  } catch {
    notice.value = '版式未能应用，请重试。'
  }
}
function insertImage(e) {
  const f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  const r = new FileReader()
  const pageId = slide.value?.id
  r.onload = () => { if (editable.value && pageId === slide.value?.id) elements.createImageElement(r.result) }
  r.readAsDataURL(f)
}
function readFile(file, importId, parseOnly = false) {
  if (!file || !editable.value || importing) return
  if (file.size > 64 * 1024 * 1024) {
    notice.value = '文件超过 64 MB。'
    return
  }
  const before = store.slides
  importing = { before, file, importId, parseOnly, title: file.name.replace(/\.pptx$/i, '') }
  notice.value = '正在导入…'
  importer.importPPTXFile([file], { cover: true })
}
watch(importer.exporting, async (busy) => {
  if (busy || !importing) return
  const job = importing
  if (store.slides === job.before || !store.slides.length) {
    importing = null
    if (job.importId) send('import-error', { importId: job.importId })
    notice.value = '导入失败，原文稿已保留。'
    return
  }
  await protectMaster(store.slides, store.viewportSize, store.viewportRatio, false)
  trimEmptyOfficeSublists(store.slides)
  await reconcilePointColors(job.file, store.slides).catch(() => {})
  await restoreOfficeFormatting(job.file, store.slides, store.viewportSize).catch(error => console.warn('PowerPoint formatting',error))
  if (importing !== job) return
  docId.value = crypto.randomUUID()
  store.setTitle(job.title)
  marking.value = false
  freeze = false
  main.setActiveElementIdList([])
  importing = null
  save(true, job.importId, !job.parseOnly && !job.importId)
  if (!job.parseOnly) void snapshots.initSnapshotDatabase()
})
function importFile(e) {
  readFile(e.target.files[0])
  e.target.value = ''
}
async function importTemplate() {
  menu.value = ''
  try {
    const r = await fetch('./efund.pptx')
    if (!r.ok) throw Error()
    readFile(new File([await r.blob()], '易方达演示文稿.pptx'))
  } catch {
    notice.value = '模板读取失败。'
  }
}
function exportDeck() {
  menu.value = ''
  notice.value = '正在导出…'
  exporter.exportPPTX(store.slides, true, false)
}
async function exported(event) {
  try {
    const bytes = await finalizePptx(event.detail, store.slides, store.viewportSize)
    send('export', { bytes, title: store.title, format: 'pptx' })
  } catch {
    notice.value = '文稿导出失败，请重试。'
  }
}
watch(marking, async (enabled) => {
  markViewer?.destroy()
  markViewer = null
  if (enabled) {
    await nextTick()
    if (stage.value && marking.value)
      markViewer = attachEditorMarks(stage.value, store, docId.value, reference, hist.addHistorySnapshot, (id) =>
        committedMarkIds.has(id)
      )
  }
})
let playbackOrigin
function play(event) {
  playbackOrigin = event?.currentTarget || document.activeElement
  menu.value = ''
  marking.value = false
  playing.value = true
  nextTick(() => {
    if (!playing.value) return
    theater.value?.focus()
    // The guide clicks this same button programmatically. Stay in the editor
    // for that playback, even if a recent click left user activation available.
    if (event?.isTrusted !== false && navigator.userActivation?.isActive !== false && document.fullscreenEnabled !== false) {
      void theater.value?.requestFullscreen?.().catch(() => {})
    }
    resize()
  })
}
// All directory rows share a grid track. Size the slide renderer to that track's
// content box so scrollbars, pane resizing and selection borders cannot crop it.
const thumbnailWidth = ref(0)
let measuredThumbnail
const thumbnailObserver = new ResizeObserver(([entry]) => {
  if (entry?.target === measuredThumbnail) thumbnailWidth.value = entry.contentRect.width
})
function observeThumbnail(node) {
  if (!node || node === measuredThumbnail) return
  thumbnailObserver.disconnect()
  measuredThumbnail = node
  thumbnailObserver.observe(node)
}
function resize() {
  if (menu.value && !['pages', 'recent'].includes(menu.value)) menuPos.value = menuPosition(menu.value, menuAnchor)
  screenWidth.value = Math.min(innerWidth, innerHeight / store.viewportRatio)
}
function stopPlaying() {
  const origin = playbackOrigin
  playbackOrigin = null
  const currentDoc = docId.value
  playing.value = false
  if (document.fullscreenElement) void document.exitFullscreen()
  // Removing the theater leaves focus on <body>, outside the editor's F5
  // handler. Only restore it if the user hasn't already moved elsewhere.
  if (origin) nextTick(() => {
    if (playing.value || currentDoc !== docId.value || !document.hasFocus() || document.activeElement !== document.body) return
    const target = origin.isConnected && origin !== document.body ? origin : document.querySelector('[data-editor-control="play"]')
    target?.focus({ preventScroll: true })
  })
}
function advance(by) {
  const n = index.value + by
  if (n >= store.slides.length) {
    stopPlaying()
    return
  }
  if (n >= 0) selectSlide(n)
}
function playKey(e) {
  if (e.key === ' ' && e.target.closest('button')) return
  if (['Escape', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', ' '].includes(e.key)) {
    e.stopPropagation()
    e.preventDefault()
    if (e.key === 'Escape') stopPlaying()
    else advance(['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1)
  }
}
function fullscreen() {
  menu.value = ''
  send('workspace-focus', { active: !workspaceFocused.value })
}
function escapeEditor(event) {
  if (event.defaultPrevented || event.isComposing || playing.value) return
  if (menu.value) menu.value = ''
  else if (workspaceFocused.value && !stylesOpen.value && !marking.value && !event.target.closest('input,textarea,[contenteditable=true],[role=dialog]')) {
    send('workspace-focus', { active: false })
  }
}
const fsChanged = () => {
  if (playing.value && !document.fullscreenElement) stopPlaying()
}
let slideGesture
const outside = (e) => {
  send('pointerdown', {trusted: e.isTrusted})
  slideGesture = e.isTrusted && e.button === 0 && e.target.closest('.canvas-slot')
    ? {id: e.pointerId, x: e.clientX, y: e.clientY} : undefined
  if (!e.target.closest('.ribbon,.menu,.recent,.deck-choice-list')) menu.value = ''
}
const notifyGuideEdit = (event) => {
  if (!event.isTrusted) return
  if (event.type === 'click' && !event.target.closest('button, [role=button], [role=menuitem], [role=option]')) return
  if (event.type === 'keydown' && (event.isComposing || !['Delete','Backspace','Enter'].includes(event.key))) return
  send('edit-guide-user-action')
}
const trackSlideDrag = event => {
  if (!event.isTrusted || !slideGesture || event.pointerId !== slideGesture.id) return
  if (!event.buttons) slideGesture = undefined
  else if (Math.hypot(event.clientX-slideGesture.x, event.clientY-slideGesture.y) > 8) {
    slideGesture = undefined
    notifyGuideEdit(event)
  }
}
const guideEditEvents = ['beforeinput','input','compositionstart','click','dragstart','keydown']
onMounted(() => {
  window.addEventListener('message', receive)
  window.addEventListener('odyssey:export', exported)
  window.addEventListener('resize', resize)
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('pointermove', trackSlideDrag, true)
  document.addEventListener('selectionchange', textReference)
  for (const name of guideEditEvents) document.addEventListener(name, notifyGuideEdit, true)
  document.addEventListener('fullscreenchange', fsChanged)
  document.addEventListener('odyssey:undo', hist.undo)
  send('ready')
})
onUnmounted(() => {
  officePointer.watch(false)
  narrator.stop()
  thumbnailObserver.disconnect()
  markViewer?.destroy()
  window.removeEventListener('message', receive)
  window.removeEventListener('odyssey:export', exported)
  window.removeEventListener('resize', resize)
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('pointermove', trackSlideDrag, true)
  document.removeEventListener('selectionchange', textReference)
  for (const name of guideEditEvents) document.removeEventListener(name, notifyGuideEdit, true)
  document.removeEventListener('fullscreenchange', fsChanged)
  document.removeEventListener('odyssey:undo', hist.undo)
})
</script>
