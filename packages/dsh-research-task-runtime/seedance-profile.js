export const seedanceModel = 'doubao-seedance-2.5'
export const videoRatios = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9']
export const videoResolutions = ['480p', '720p']
export const maxVideoBytes = 64 * 1024 * 1024

export const seedanceFailureMessages = {
  failed: { zh: '方舟未能完成视频生成。', en: 'Ark could not generate the video.' },
  rejected: { zh: '方舟暂时未能接受视频任务。', en: 'Ark could not accept the video task.' },
  expired: { zh: '方舟视频生成任务已超时。', en: 'The Ark video task expired.' },
  cancelled: { zh: '方舟视频生成任务已取消。', en: 'The Ark video task was cancelled.' },
  invalidParameters: { zh: '视频参数与方舟模型要求不匹配。', en: 'The video settings are incompatible with the Ark model.' },
  contentRejected: { zh: '方舟视频内容校验未通过。', en: 'The video did not pass Ark’s content checks.' },
  rateLimited: { zh: '方舟视频服务请求较多，请稍后重试。', en: 'The Ark video service is busy. Try again later.' },
  permissionDenied: { zh: '方舟拒绝了此次视频服务授权。', en: 'Ark denied access to this video request.' },
  serviceError: { zh: '方舟视频服务处理异常。', en: 'The Ark video service encountered an internal error.' }
}

export function safeSeedanceErrorCode(value) {
  return typeof value === 'string' && /^[a-z][a-z\d._-]{0,95}$/i.test(value) ? value : undefined
}

export function requestedVideo(text) {
  if (typeof text !== 'string' || !text.trim()) return false
  const clauses = text.split(/[。！？!?；;，,\n]/u)
  const video = /视频|短片|影片|动画片|预告片|宣传片|\b(?:video|film|clip|animation)\b/iu
  const create = /生成|制作|做(?:成|一|个)|创作|渲染|输出|出(?:一|个)|拍(?:摄|一|个)|(?:变|转)成|文生视频|图生视频|\b(?:generate|make|create|produce|render|animate)\b/iu
  const discussion = /(?:怎么|如何|怎样|教程|原理|要多久|多少钱|支持吗|能生成吗)|视频(?:生成|制作)?(?:模型|接口|工具|功能|提示词|脚本|分镜|封面|海报)|生成视频的(?:提示词|脚本|方案|应用|软件|网页)|视频(?:生成|编辑|剪辑|制作)(?:器|应用|软件|网页)|\b(?:how to|how do|explain|pricing)\b|\b(?:prompt|script|storyboard|poster|thumbnail)\s+(?:for|of)\b|\bvideo\s+(?:generation (?:api|model|app|feature)|editor|script|prompt|thumbnail)\b/iu
  const negative = /(?:不要|别|先不|暂不|不用|无需|禁止).{0,12}(?:生成|制作|做|出)|\b(?:don't|do not|never)\s+(?:generate|make|create|produce|render|animate)\b/iu
  const sourceVideo = /YouTube|哔哩哔哩|bilibili|(?:现有|原始|上传的|指定的|这[段条个])(?:源)?视频|\.(?:mp4|mov|mkv|webm)\b/iu
  const editVideo = /精华|剪辑|截取|抽取|翻译字幕|字幕校订|压制|转码|\b(?:highlights?|subtitle|trim|transcode)\b/iu
  if (sourceVideo.test(text) && editVideo.test(text) || /双语字幕.{0,8}精华/iu.test(text)) return false
  const lastRequest = clauses.findLast(part => video.test(part) && create.test(part) && !discussion.test(part))
  return Boolean(lastRequest && !negative.test(lastRequest))
}

// Duration-only edits need an active video brief to identify their subject.
export function requestedVideoDurationRevision(text) {
  const instruction = text.trim()
  return /^(?:请\s*)?(?:(?:把|将)(?:刚才的|上一版的)?(?:视频|短片|时长)\s*)?(?:再\s*)?(?:缩短|缩减|延长|加长|改|调)(?:成|到|为|至)\s*\d+(?:\.\d+)?\s*(?:秒(?:钟)?|s)\s*(?:吧|即可|就好)?[。！!]?$/iu.test(instruction) ||
    /^(?:please )?(?:(?:shorten|extend|change|set) (?:it|the (?:video|clip|duration)) to|make (?:it|the (?:video|clip))) \d+(?:\.\d+)?\s*(?:s|seconds?)(?:,? please)?[.!]?$/iu.test(instruction)
}

export function requestedVideoRatio(authored) {
  const explicitRatio = /\b(\d{1,2})\s*[:：]\s*(\d{1,2})\b/u.exec(authored)
  return explicitRatio ? explicitRatio[1] + ':' + explicitRatio[2] :
    /竖屏|竖版|\b(?:vertical|portrait)\b/iu.test(authored) ? '9:16' :
    /横屏|横版|\b(?:landscape|horizontal)\b/iu.test(authored) ? '16:9' : undefined
}

export function videoOptions(value = {}, authored = '') {
  const seconds = /(?:^|[^\d.])(\d+(?:\.\d+)?)\s*(?:秒|[- ]?seconds?\b|s\b)/iu.exec(authored)
  const explicitResolution = /\b(?:\d{3,4}p|4k)\b/iu.exec(authored)?.[0].toLowerCase()
  const duration = seconds ? Number(seconds[1]) : value.duration ?? 5
  const ratio = requestedVideoRatio(authored) ?? value.ratio ?? '16:9'
  const resolution = explicitResolution ?? value.resolution ?? '720p'
  const generate_audio = /静音|无声|不要声音|\b(?:silent|muted|no audio)\b/iu.test(authored) ? false :
    /有声|配乐|音效|旁白|\b(?:with (?:audio|music)|sound effects|voice.?over)\b/iu.test(authored) ? true :
      value.generate_audio ?? true
  if (!Number.isInteger(duration) || duration < 4 || duration > 30) throw Error('视频时长请选择 4 到 30 秒。')
  if (!videoRatios.includes(ratio)) throw Error('视频宽高比请选择 16:9、9:16、1:1、4:3、3:4 或 21:9。')
  if (!videoResolutions.includes(resolution) || typeof generate_audio !== 'boolean') throw Error('视频分辨率请选择 480p 或 720p。')
  return { duration, ratio, resolution, generate_audio }
}
