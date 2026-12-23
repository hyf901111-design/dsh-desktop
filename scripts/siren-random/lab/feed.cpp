#include <AudioToolbox/AudioToolbox.h>
#include <AudioUnit/AudioUnit.h>
#include <CoreAudio/CoreAudio.h>
#include <CoreFoundation/CoreFoundation.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <mach/mach_time.h>
#include <string>
#include <unistd.h>
#include <vector>
using namespace std;
static void require(bool ok, const char *s) {
  if (!ok) {
    fprintf(stderr, "Stopped: %s\n", s);
    exit(2);
  }
}
static void check(OSStatus err, const char *s) {
  if (err) {
    fprintf(stderr, "%s %d\n", s, (int)err);
    exit(2);
  }
}
template <class T> T get(UInt32 obj, UInt32 prop, UInt32 scope = kAudioObjectPropertyScopeGlobal) {
  AudioObjectPropertyAddress a{prop, scope, kAudioObjectPropertyElementMain};
  T val{};
  UInt32 n = sizeof(val);
  check(AudioObjectGetPropertyData(obj, &a, 0, nullptr, &n, &val), "property");
  return val;
}
static string label(AudioObjectID obj) {
  auto ref = get<CFStringRef>(obj, kAudioObjectPropertyName);
  char str[512] = {};
  CFStringGetCString(ref, str, sizeof(str), kCFStringEncodingUTF8);
  CFRelease(ref);
  return str;
}
static vector<float> samples;
static size_t pos = 0;
static atomic<uint64_t> first{0}, firstClock{0}, lastFrame{0};
static atomic<bool> done{false};
static double ticksPerSecond, rate;
static OSStatus feed(void *, AudioUnitRenderActionFlags *, const AudioTimeStamp *ts, UInt32, UInt32 n,
                     AudioBufferList *io) {
  auto host = (ts->mFlags & kAudioTimeStampHostTimeValid) ? ts->mHostTime : mach_absolute_time();
  if (!first) {
    firstClock = mach_absolute_time();
    first = host;
  }
  for (UInt32 c = 0; c < io->mNumberBuffers; c++) {
    float *buf = reinterpret_cast<float *>(io->mBuffers[c].mData);
    UInt32 channels = io->mBuffers[c].mNumberChannels;
    for (UInt32 i = 0; i < n; i++) {
      float val = pos + i < samples.size() ? samples[pos + i] : 0.0f;
      for (UInt32 z = 0; z < channels; z++)
        buf[channels * i + z] = val;
    }
  }
  pos += n;
  if (pos >= samples.size() && !done) {
    lastFrame = host;
    done = true;
  }
  return noErr;
}
int main(int argc, char **argv) {
  require(argc == 5, "args: virtual-id file.s16 preRollMs test");
  auto id = UInt32(atoi(argv[1]));
  require(string(argv[4]) == "test", "mode");
  require(get<UInt32>(id, kAudioDevicePropertyTransportType) == kAudioDeviceTransportTypeVirtual,
          "virtual output only");
  auto nm = label(id);
  require(nm == "Splashtop Remote Sound", "unexpected device");
  require(id != get<UInt32>(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice),
          "output must stay separate");
  auto def = [&]() {
    return get<UInt32>(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultInputDevice);
  };
  require(def() == id, "wrong source");
  rate = get<Float64>(id, kAudioDevicePropertyNominalSampleRate);
  require(rate == 44100 || rate == 48000, "rate");
  mach_timebase_info_data_t info{};
  mach_timebase_info(&info);
  ticksPerSecond = 1e9 * info.denom / info.numer;
  int pre = atoi(argv[3]);
  require(pre >= 100 && pre <= 5000, "pre");
  vector<int16_t> raw;
  {
    ifstream f(argv[2], ios::binary | ios::ate);
    require(bool(f), "no file");
    long len = f.tellg();
    require(len > 0 && len <= 640000 && len % 2 == 0, "bad pcm");
    raw.resize(len / 2);
    f.seekg(0);
    require(bool(f.read((char *)raw.data(), len)), "read");
  }
  size_t prefix = llround(rate * pre / 1000.), size = llround(rate * raw.size() / 16000.);
  samples.resize(prefix + size + llround(rate * .13));
  for (size_t i = 0; i < size; i++) {
    double x = i * 16000. / rate;
    size_t j = size_t(x);
    size_t j1 = min(j + 1, raw.size() - 1);
    samples[prefix + i] = ((1. - (x - j)) * raw[j] + (x - j) * raw[j1]) / 32768.;
  }
  AudioComponentDescription d{kAudioUnitType_Output, kAudioUnitSubType_HALOutput,
                              kAudioUnitManufacturer_Apple, 0, 0};
  auto c = AudioComponentFindNext(nullptr, &d);
  require(c != nullptr, "no unit");
  AudioUnit u = nullptr;
  check(AudioComponentInstanceNew(c, &u), "AUHAL");
  UInt32 off = 0, on = 1;
  check(
      AudioUnitSetProperty(u, kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Input, 1, &off, sizeof(off)),
      "disable in");
  check(
      AudioUnitSetProperty(u, kAudioOutputUnitProperty_EnableIO, kAudioUnitScope_Output, 0, &on, sizeof(on)),
      "enable out");
  check(AudioUnitSetProperty(u, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &id,
                             sizeof(id)),
        "route");
  AudioStreamBasicDescription asbd{rate,
                                   kAudioFormatLinearPCM,
                                   kAudioFormatFlagsNativeFloatPacked | kAudioFormatFlagIsNonInterleaved,
                                   4,
                                   1,
                                   4,
                                   2,
                                   32,
                                   0};
  check(
      AudioUnitSetProperty(u, kAudioUnitProperty_StreamFormat, kAudioUnitScope_Input, 0, &asbd, sizeof(asbd)),
      "ASBD");
  AURenderCallbackStruct cb{feed, nullptr};
  check(AudioUnitSetProperty(u, kAudioUnitProperty_SetRenderCallback, kAudioUnitScope_Input, 0, &cb,
                             sizeof(cb)),
        "callback");
  check(AudioUnitInitialize(u), "init");
  AudioDeviceID actual = 0;
  UInt32 n = sizeof(actual);
  check(
      AudioUnitGetProperty(u, kAudioOutputUnitProperty_CurrentDevice, kAudioUnitScope_Global, 0, &actual, &n),
      "read route");
  require(actual == id, "route changed");
  auto now = []() {
    return chrono::duration<double, milli>(chrono::system_clock::now().time_since_epoch()).count();
  };
  auto start = now();
  auto begin = mach_absolute_time();
  check(AudioOutputUnitStart(u), "output");
  while (!first && now() - start < 1800)
    usleep(5000);
  require(first > 0, "no callback");
  auto real = start + double(int64_t(first.load()) - int64_t(begin)) / ticksPerSecond * 1000.;
  printf("{\"start\":%.3f,\"rate\":%d,\"duration\":%.3f,\"device\":%d}\n", real + pre, int(rate),
         double(raw.size()) / 16., id);
  fflush(stdout);
  while (!done && now() - start < samples.size() / rate * 1000 + 2200) {
    if (def() != id ||
        id == get<UInt32>(kAudioObjectSystemObject, kAudioHardwarePropertyDefaultOutputDevice)) {
      AudioOutputUnitStop(u);
      return 3;
    }
    usleep(15000);
  }
  usleep(90000);
  AudioOutputUnitStop(u);
  AudioUnitUninitialize(u);
  AudioComponentInstanceDispose(u);
  require(done, "stalled");
  auto elapsed = double(int64_t(lastFrame.load()) - int64_t(first.load())) / ticksPerSecond * 1000.;
  printf("{\"elapsed\":%.3f,\"expected\":%.3f,\"ok\":true}\n", elapsed, samples.size() / rate * 1000);
  return 0;
}
