<template>
  <div class="archive-pages" ref="pages">
    <section v-for="slide in printSlides" :key="slide.id" class="archive-page">
      <ThumbnailSlide :slide="slide" :size="pageWidth" />
    </section>
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref, shallowRef } from 'vue'
import { useSlidesStore } from '@/store'
import useExport from '@/hooks/useExport'
import ThumbnailSlide from '@/views/components/ThumbnailSlide/index.vue'
import { finalizePptx } from './finalize-pptx'
import { parseZipLazyMedia, buildPresentation, renderSlide, RECOMMENDED_ZIP_LIMITS } from '@aiden0z/pptx-renderer'

const store = useSlidesStore()
const exporter = useExport()
const printSlides = shallowRef([])
const pages = ref(null)
const pageWidth = 960
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve))

function setPaper(ratio) {
  const size = document.createElement('style')
  size.textContent = '@page { size: ' + pageWidth + 'px ' + pageWidth * ratio + 'px; margin: 0 }'
  document.head.append(size)
}

// Keep native master slides, artwork, text and charts in the original page
// order. No editor is mounted, and closing the export window releases the deck.
async function printPowerPoint(encoded) {
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0))
  const files = await parseZipLazyMedia(bytes.buffer, RECOMMENDED_ZIP_LIMITS)
  const deck = buildPresentation(files, { lazySlides: true })
  const ratio = deck.height / deck.width
  if (!Number.isFinite(ratio) || ratio < 0.1 || ratio > 8 || !deck.slides.length || deck.slides.length > 400)
    throw Error('演示文稿尺寸或页数超出放映范围。')
  setPaper(ratio)
  const mediaUrlCache = new Map()
  for (const slide of deck.slides) {
    const page = document.createElement('section')
    page.className = 'archive-page'
    Object.assign(page.style, { width: pageWidth + 'px', height: pageWidth * ratio + 'px', overflow: 'hidden' })
    const handle = renderSlide(deck, slide, { mediaUrlCache })
    Object.assign(handle.element.style, { transformOrigin: 'top left', transform: 'scale(' + pageWidth / deck.width + ')' })
    page.append(handle.element)
    pages.value.append(page)
    await handle.ready
  }
  await document.fonts.ready
  await Promise.all([...pages.value.querySelectorAll('img')].map(img => img.decode().catch(() => {})))
  await nextFrame()
  await nextFrame()
  return deck.slides.length
}

onMounted(() => {
  window.renderPresentationArchive = async (deck, format) => {
    if (typeof deck.powerPoint === 'string' && format === 'pdf') return printPowerPoint(deck.powerPoint)
    store.setViewportSize(deck.viewportSize)
    store.setViewportRatio(deck.viewportRatio)
    if (deck.theme) store.setTheme(deck.theme)
    store.setTitle(deck.title)
    store.setSlides(deck.slides)
    if (format === 'pptx') {
      const bytes = await exporter.exportPPTX(store.slides, true, false, true)
      return finalizePptx(bytes, store.slides, deck.viewportSize)
    }
    setPaper(deck.viewportRatio)
    printSlides.value = store.slides
    await nextTick()
    await nextFrame()
    await document.fonts.ready
    await Promise.all([...pages.value.querySelectorAll('img')].map(img => img.decode()))
    await Promise.all([...pages.value.querySelectorAll('.office-chart')].map(chart => chart.odysseyReady))
    await nextFrame()
    await nextFrame()
    return printSlides.value.length
  }
})
</script>

<style>
body:has(.archive-pages), html:has(.archive-pages), #app:has(.archive-pages) {
  height: auto; width: auto; overflow: visible; margin: 0; padding: 0; background: white;
}
.archive-page { break-after: page; break-inside: avoid; position: relative; print-color-adjust: exact; }
.archive-page:last-child { break-after: auto; }
</style>
