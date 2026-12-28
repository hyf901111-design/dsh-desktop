// Only included in a separate, signed diagnostic executable. Each frame
// contains 100 ms of mono audio. No transcript or endpoint can be supplied.
static napi_value FileFrame(napi_env env, napi_callback_info info) {
  napi_value args[2];
  if (!Arguments(env, info, 2, args)) return nullptr;
  AddonState *state = State(env);
  if (!state) return nullptr;
  SVVoiceSession *session = state->controller.session;
  void *data = nullptr;
  size_t length = 0;
  constexpr AVAudioFrameCount count = 4410;
  double delay = 0;
  if (!session.fileInput || session.finished ||
      napi_get_value_double(env, args[1], &delay) != napi_ok ||
      !std::isfinite(delay) || delay < 0 || delay > 400 ||
      napi_get_buffer_info(env, args[0], &data, &length) != napi_ok ||
      !data || length != count * sizeof(float)) {
    napi_throw_error(env, nullptr, "Missing diagnostic session or invalid frame.");
    return nullptr;
  }
  AVAudioFormat *format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:44100 channels:1];
  AVAudioPCMBuffer *frame = [[AVAudioPCMBuffer alloc] initWithPCMFormat:format frameCapacity:count];
  if (!frame.floatChannelData) {
    napi_throw_error(env, nullptr, "Diagnostic audio buffer unavailable.");
    return nullptr;
  }
  frame.frameLength = count;
  memcpy(frame.floatChannelData[0], data, length);
  // The main thread also renders the result and processes recognition.
  // Keep the audio callback off that queue, just like a hardware tap.
  __weak SVVoiceSession *weak = session;
  const double target = Now() + delay / 1000.;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, int64_t(delay * NSEC_PER_MSEC)),
                 dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    SVVoiceSession *owner = weak;
    if (!owner) return;
    const double start = Now();
    owner.fileInput(frame, [AVAudioTime timeWithSampleTime:0 atRate:format.sampleRate]);
    // Check actual acceptance, including any handoff while a reader had
    // the lock. An enqueued buffer alone is not a delivered sample.
    DrainVoiceFrames(owner);
    const double accepted = owner->lastPCM.load();
    const double jitter = accepted < start ? 1000 :
      std::max(std::abs(start - target), std::abs(accepted - target)) * 1000;
    double prev = owner->fileLag.load();
    while (jitter > prev && !owner->fileLag.compare_exchange_weak(prev, jitter)) {}
  });
  return Undefined(env);
}

static napi_value FileTiming(napi_env env, napi_callback_info) {
  AddonState *state = State(env);
  if (!state) return nullptr;
  SVVoiceSession *session = state->controller.session;
  if (!session.fileInput || session.finished || Now() - session->lastPCM.load() > .16) {
    napi_throw_error(env, nullptr, "File input stopped.");
    return nullptr;
  }
  napi_value lag;
  napi_create_double(env, session->fileLag.load(), &lag);
  return lag;
}
