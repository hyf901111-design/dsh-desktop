#pragma once

#include <algorithm>
#include <cmath>
#include <vector>

// Single writer (the tap). Read or rotate only under the session's audio lock.
// Durations are measured in actual samples. Missing buffers never count as
// silence. Keep pre-roll, and never recognize a suffix of an overlong phrase.
struct CommandAudio {
  double rate = 0, low = 0, floor = 0.00045;
  size_t total = 0, first = 0, last = 0, voiced = 0;
  double frameSquares = 0, previousRms = 0;
  size_t inFrame = 0, lastStrong = 0, strongPairEnd = 0;
  bool leadSent = false;
  double blockLow = 1;
  size_t blockCount = 0;
  std::vector<float> ring;

  void prepare(double hz) {
    rate = hz;
    // Match the hosted command limit. A short navigation can be followed
    // by a paragraph of instructions for the active document in one breath.
    ring.resize(static_cast<size_t>(hz * 30));
  }
  void reset() {
    total = first = last = voiced = 0;
    low = frameSquares = previousRms = 0;
    inFrame = lastStrong = strongPairEnd = 0;
    leadSent = false;
    blockLow = 1;
    blockCount = 0;
  }
  void append(const float *pcm, size_t count, size_t stride = 1) {
    if (ring.empty()) return;
    const double alpha = 1 - std::exp(-1700 / rate);
    const size_t step = static_cast<size_t>(rate * .02);
    // Meter complete 20 ms frames across tap boundaries. At 48 kHz a
    // 1024-sample tap leaves 64 samples, too short to estimate the RMS
    // of a hum. Preserve every raw sample for both recognition paths.
    for (size_t i=0; i<count; ++i) {
      const float x = pcm[i*stride];
      ring[total++ % ring.size()] = x;
      low += alpha * (x-low);
      frameSquares += (x-low)*(x-low);
      if (++inFrame < step) continue;
      // Discount rumble when estimating the room floor. The model still
      // gets the unmodified audio, including the onset and end of each word.
      const size_t n = inFrame;
      const double rms = std::sqrt(frameSquares/n);
      inFrame = 0;
      frameSquares = 0;
      // A fan already running at activation would otherwise look like one
      // unbroken utterance. Learn from troughs, not peaks or key clicks.
      blockLow = std::min(blockLow,rms);
      blockCount += n;
      if (blockCount >= rate*.65) {
        floor = std::max(floor,std::min(.012,blockLow));
        blockLow = 1;
        blockCount = 0;
      }
      if (rms >= std::max(0.00048, floor * 1.85)) {
        if (!last) first = total-n;
        if (lastStrong && lastStrong == total-n) strongPairEnd = total;
        voiced += n;
        last = lastStrong = total;
      } else if (lastStrong && total-lastStrong <= rate*.24 && voiced >= rate*.10 &&
                 std::min(previousRms,rms) >= std::max(.00042,floor*1.55)) {
        // Two adjacent soft frames can extend an existing word briefly,
        // never start speech or make an ineligible clip eligible.
        last = total;
      }
      previousRms = rms;
      floor += (std::min(rms,0.012)-floor) *
        (1 - std::exp(-(n/rate)/(rms < floor ? .14 : (last ? 14. : 1.5))));
    }
  }
  // Two adjacent strong frames may briefly hold a previous result.
  // A late tick cannot revive an old sound. Never change the threshold
  // for exposing samples or treating this as a recognized phrase.
  bool takeLead() {
    if (leadSent || !strongPairEnd || total-strongPairEnd > rate*.04) return false;
    leadSent = true;
    return true;
  }
  // The unmetered part might already contain the next syllable.
  double quiet() const { return last ? (total-inFrame-last)/rate : 0; }
  // An optional local decode can overlap measured silence. This value
  // belongs to this utterance alone. Even a partly filled hardware frame
  // with a new onset must invalidate the candidate before the final.
  size_t quietAfterSample() const {
    if (!eligible() || quiet() < .20) return 0;
    const double soft = std::max(.00042, floor * 1.55);
    if (frameSquares >= soft * soft * std::max<size_t>(inFrame, 1)) return 0;
    return last;
  }
  // A signed-in single phrase can send the first clause for finishing
  // while listening for a continuation. These markers are sample offsets,
  // not wall-clock timers. Any new sound invalidates the previous marker.
  size_t onlinePause() const {
    // A brief opening has a longer end guard. Use some of it to
    // avoid splitting a page from its next instruction. Only actual
    // voiced frames earn the earlier upload finish for long phrases.
    const double tentative = last - first < rate * 1.20 ? .56 :
                             voiced >= rate * 3.0 ? .28 :
                             voiced >= rate * 2.0 ? .32 : .50;
    return quiet() >= tentative ? quietAfterSample() : 0;
  }
  bool onlineEnded() const {
    if (!onlinePause()) return false;
    // A short opening may be followed by a correction or a veto. The
    // faster release requires actual speech, not time spent in a pause.
    const double hold = last - first < rate * 1.20 ? 1.20 :
                        voiced >= rate * 2.0 ? .78 : .86;
    return quiet() >= hold;
  }
  bool eligible() const {
    return last && voiced >= rate*.10 && total-first+rate*.32 < ring.size();
  }
  size_t beginning() const {
    return first > rate*.3 ? first-static_cast<size_t>(rate*.3) : 0;
  }
  std::vector<float> clip(size_t skip = 0) const {
    const size_t start = beginning()+skip;
    if (start >= total || total-start > ring.size()) return {};
    const size_t offset = start % ring.size(), count = total-start;
    const size_t front = std::min(count,ring.size()-offset);
    std::vector<float> samples(count);
    std::copy_n(ring.data()+offset,front,samples.data());
    std::copy_n(ring.data(),count-front,samples.data()+front);
    return samples;
  }
};
