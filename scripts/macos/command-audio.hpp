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
    low = 0;
    blockLow = 1;
    blockCount = 0;
  }
  void append(const float *pcm, size_t count, size_t stride = 1) {
    if (ring.empty()) return;
    const double alpha = 1 - std::exp(-1700 / rate);
    const size_t step = static_cast<size_t>(rate * .02);
    for (size_t offset = 0; offset < count; offset += step) {
      const size_t n = std::min(step, count-offset);
      double squares = 0;
      for (size_t i=0; i<n; ++i) {
        const float x = pcm[(offset+i)*stride];
        ring[total++ % ring.size()] = x;
        low += alpha * (x-low);
        squares += (x-low)*(x-low);
      }
      // Discount rumble when estimating the room floor. The model still
      // gets the unmodified audio, including the onset and end of each word.
      const double rms = std::sqrt(squares/n);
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
        voiced += n;
        last = total;
      }
      floor += (std::min(rms,0.012)-floor) *
        (1 - std::exp(-(n/rate)/(rms < floor ? .14 : (last ? 14. : 1.5))));
    }
  }
  double quiet() const { return last ? (total-last)/rate : 0; }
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
