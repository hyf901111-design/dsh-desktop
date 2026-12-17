import {execFile} from 'node:child_process'
import {isAbsolute} from 'node:path'
import sharp from 'sharp'

// Use the unobscured source, not the composited preview. Never take an
// executable path, file path or URL from a message or model response.
async function detect(data, signal) {
  const binary = process.env.EWORK_IMAGE_SUBJECTS_BINARY
  if (process.platform !== 'darwin' || !binary || !isAbsolute(binary)) return []
  const thumbnail = await sharp(data, {limitInputPixels: 32_000_000})
    .autoOrient().resize(1024, 1024, {fit:'inside', withoutEnlargement:true}).png().toBuffer()
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = execFile(binary, [], {timeout: 4000, signal, maxBuffer: 32768}, (error, stdout) => {
      if (error) return reject(error)
      try { resolve(JSON.parse(stdout)) } catch (error) { reject(error) }
    })
    child.stdin.on('error', reject)
    child.stdin.end(thumbnail)
  })
}

export function subjectBoxes(results) {
  if (!Array.isArray(results)) return []
  return results.slice(0,64).flatMap(box => {
    if (!box || !['person','face','object','attention'].includes(box.type)) return []
    const {type,confidence,x,y,width,height} = box
    if (![x,y,width,height,confidence].every(Number.isFinite) || width<=0 || height<=0 ||
        confidence < (type==='object' ? .28 : .35)) return []
    const left = Math.max(0,x), top = Math.max(0,y)
    const w = Math.min(1,x+width)-left, h = Math.min(1,y+height)-top
    if (w<=0 || h<=0) return []
    // A saliency map can describe the entire scene. It is a preference, not
    // a veto on every possible placement. Faces and bodies remain protected.
    const soft = type==='attention' || type==='object' && w*h>.8
    return [{type, x:left, y:top, width:w, height:h, soft}]
  })
}

export async function detectSubjects(data, signal) {
  signal?.throwIfAborted()
  try {
    const boxes = subjectBoxes(await detect(data,signal))
    signal?.throwIfAborted()
    return boxes
  } catch {
    signal?.throwIfAborted()
    // No local detector or no reliable result: let the selected vision
    // model locate subjects from the original on this same request.
    return []
  }
}
