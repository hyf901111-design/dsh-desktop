#include "whisper.h"

#define MINIAUDIO_IMPLEMENTATION
#define MA_NO_DECODING
#define MA_NO_ENCODING
#define MA_NO_ENGINE
#define MA_NO_GENERATION
#ifdef _WIN32
#define NOMINMAX
#define MA_ENABLE_ONLY_SPECIFIC_BACKENDS
#define MA_ENABLE_WASAPI
#endif
#include "miniaudio.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <future>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#include <windows.h>
#else
#include <poll.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace {
using Clock = std::chrono::steady_clock;
using namespace std::chrono_literals;
constexpr size_t Rate = WHISPER_SAMPLE_RATE;
constexpr size_t MaxFrames = Rate * 90;

void emit(const char* type, const std::string& value = {}) {
    // Each event stays on one line even when a transcription contains controls.
    auto text = value.substr(0, 48000);
    for (auto& byte : text) {
        if (static_cast<unsigned char>(byte) < 32) byte = ' ';
    }
    std::printf("%s\t%s\n", type, text.c_str());
    std::fflush(stdout);
}

int fail(const char* code) {
    emit("error", code);
    return 1;
}

struct Reading {
    size_t frames;
    size_t spokenUntil;
    double peak;
};

class Recording {
public:
    Recording() { frames.reserve(MaxFrames); }

    void append(const float* input, size_t count) {
        std::lock_guard<std::mutex> lock(mutex);
        count = std::min(count, MaxFrames - frames.size());
        if (!count) return;
        double energy = 0;
        for (size_t i = 0; i < count; ++i) energy += static_cast<double>(input[i]) * input[i];
        const auto rms = std::sqrt(energy / count);
        frames.insert(frames.end(), input, input + count);
        peak = std::max(peak, rms);
        if (rms >= 0.009) spokenUntil = frames.size();
    }

    Reading read() {
        std::lock_guard<std::mutex> lock(mutex);
        const Reading reading{frames.size(), spokenUntil, peak};
        peak = 0;
        return reading;
    }

    std::vector<float> snapshot() {
        std::lock_guard<std::mutex> lock(mutex);
        return frames;
    }
private:
    std::mutex mutex;
    std::vector<float> frames;
    size_t spokenUntil = 0;
    double peak = 0;
};

void receiveAudio(ma_device* device, void*, const void* input, ma_uint32 count) {
    if (input) static_cast<Recording*>(device->pUserData)->append(static_cast<const float*>(input), count);
}

#if defined(__linux__)
std::string localPulseServer() {
    const char* configured = std::getenv("PULSE_SERVER");
    const std::string server = configured ? configured : "";
    // PulseAudio also accepts TCP addresses and server lists. Only use a local socket.
    if (server.rfind("unix:/", 0) == 0 && server.find_first_of(" \t\r\n") == std::string::npos) return server;
    const char* runtime = std::getenv("XDG_RUNTIME_DIR");
    const auto directory = runtime && *runtime ? runtime : "/run/user/" + std::to_string(getuid());
    const auto socket = directory + "/pulse/native";
    struct stat info;
    if (stat(socket.c_str(), &info) != 0 && stat("/run/pulse/native", &info) == 0 && S_ISSOCK(info.st_mode)) {
        return "unix:/run/pulse/native";
    }
    return "unix:" + socket;
}
#endif

class Microphone {
public:
    bool start(Recording& recording) {
#if defined(__APPLE__)
        const auto backends = std::array{ma_backend_coreaudio};
#elif defined(_WIN32)
        const auto backends = std::array{ma_backend_wasapi};
#else
        const auto backends = std::array{ma_backend_pulseaudio, ma_backend_alsa};
#endif
        auto contextConfig = ma_context_config_init();
#if defined(__linux__)
        const auto pulseServer = localPulseServer();
        contextConfig.pulse.pServerName = pulseServer.c_str();
        contextConfig.pulse.pApplicationName = "EWork Odyssey";
        setenv("PULSE_SERVER", pulseServer.c_str(), 1);
#endif
        for (auto backend : backends) {
            if (ma_context_init(&backend, 1, &contextConfig, &context) != MA_SUCCESS) continue;
            auto config = ma_device_config_init(ma_device_type_capture);
            config.capture.format = ma_format_f32;
            config.capture.channels = 1;
            config.sampleRate = Rate;
            config.periodSizeInMilliseconds = 30;
            config.dataCallback = receiveAudio;
            config.pUserData = &recording;
            if (ma_device_init(&context, &config, &device) == MA_SUCCESS) {
                if (ma_device_start(&device) == MA_SUCCESS) {
                    running = true;
                    return true;
                }
                ma_device_uninit(&device);
            }
            ma_context_uninit(&context);
        }
        return false;
    }

    void stop() {
        if (!running) return;
        running = false;
        ma_device_uninit(&device);
        ma_context_uninit(&context);
    }

    ~Microphone() { stop(); }
private:
    ma_context context{};
    ma_device device{};
    bool running = false;
};

struct Result {
    bool decoded;
    std::string text;
};

Result recognize(whisper_context* model, const char* language, const std::vector<float>& audio, std::atomic<bool>& abort) {
    auto params = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    params.n_threads = std::clamp(std::thread::hardware_concurrency(), 1u, 4u);
    params.language = language;
    params.initial_prompt = std::string(language) == "zh" ? u8"以下是简体中文的普通话。" : nullptr;
    params.no_context = true;
    params.print_progress = false;
    params.print_realtime = false;
    params.print_timestamps = false;
    params.suppress_nst = true;
    params.abort_callback = [](void* flag) { return static_cast<std::atomic<bool>*>(flag)->load(); };
    params.abort_callback_user_data = &abort;
    if (whisper_full(model, params, audio.data(), static_cast<int>(audio.size())) != 0) return {false, {}};
    std::string text;
    for (int i = 0; i < whisper_full_n_segments(model); ++i) text += whisper_full_get_segment_text(model, i);
    return {true, std::move(text)};
}

bool stopRequested(int milliseconds) {
#ifdef _WIN32
    // stdin is a private control pipe. A disconnect also ends capture.
    const auto command = GetStdHandle(STD_INPUT_HANDLE);
    const auto deadline = Clock::now() + std::chrono::milliseconds(milliseconds);
    do {
        DWORD available = 0;
        if (!PeekNamedPipe(command, nullptr, 0, nullptr, &available, nullptr)) std::_Exit(0);
        if (available) {
            char key;
            DWORD read = 0;
            if (!ReadFile(command, &key, 1, &read, nullptr) || read != 1) std::_Exit(0);
            return key == 's';
        }
        Sleep(10);
    } while (Clock::now() < deadline);
    return false;
#else
    struct pollfd command = {STDIN_FILENO, POLLIN, 0};
    if (poll(&command, 1, milliseconds) <= 0) return false;
    char key;
    // A closed control pipe also ends this helper after its parent has exited.
    if (read(STDIN_FILENO, &key, 1) != 1) _exit(0);
    return key == 's';
#endif
}

void listen(Recording& recording, Microphone& microphone, whisper_context* model, const char* language, std::atomic<bool>& abort) {
    const auto started = Clock::now();
    size_t lastPartial = 0;
    std::future<Result> partial;
    while (!stopRequested(80)) {
        const auto reading = recording.read();
        const auto elapsed = Clock::now() - started;
        if (reading.frames >= MaxFrames || elapsed >= 90s ||
            (!reading.spokenUntil && elapsed >= 10s)) break;

        const auto level = std::clamp(std::sqrt(reading.peak) * 2.0, 0.0, 1.0);
        char number[32];
        std::snprintf(number, sizeof number, "%.3f", level);
        emit("level", number);
        if (partial.valid() && partial.wait_for(0ms) == std::future_status::ready) {
            auto result = partial.get();
            if (result.decoded && !result.text.empty()) emit("partial", result.text);
        }
        if (!partial.valid() && reading.spokenUntil > lastPartial && reading.frames >= lastPartial + 4 * Rate) {
            lastPartial = reading.frames;
            partial = std::async(std::launch::async, [model, language, &abort, audio = recording.snapshot()] {
                return recognize(model, language, audio, abort);
            });
        }
    }
    microphone.stop();
    // Final recognition uses the same model after an in-flight partial has stopped.
    abort.store(true);
    if (partial.valid()) partial.wait();
    abort.store(false);
}

// Tests can pipe known 16 kHz mono float samples into the actual recognizer.
void readSamples(Recording& recording) {
    std::array<float, 480> samples;
    for (size_t total = 0; total < MaxFrames;) {
        const auto count = std::fread(samples.data(), sizeof(float), samples.size(), stdin);
        if (!count) break;
        recording.append(samples.data(), count);
        total += count;
    }
}

#ifdef _WIN32
using ModelPath = const wchar_t*;

whisper_context* loadModel(ModelPath path, whisper_context_params params) {
    // Whisper's narrow-path loader on MinGW cannot open Unicode install paths.
    std::unique_ptr<std::FILE, decltype(&std::fclose)> file(_wfopen(path, L"rb"), std::fclose);
    if (!file) return nullptr;
    whisper_model_loader loader{};
    loader.context = file.get();
    loader.read = [](void* context, void* output, size_t size) {
        return std::fread(output, 1, size, static_cast<std::FILE*>(context));
    };
    loader.eof = [](void* context) { return std::feof(static_cast<std::FILE*>(context)) != 0; };
    loader.close = [](void*) {};
    return whisper_init_with_params(&loader, params);
}
#else
using ModelPath = const char*;

whisper_context* loadModel(ModelPath path, whisper_context_params params) {
    return whisper_init_from_file_with_params(path, params);
}
#endif

int run(int argc, const char* const* argv, ModelPath path) {
    if (argc == 2 && std::string(argv[1]) == "--help") {
        std::puts("Usage: sherlock-research-voice MODEL LANGUAGE [--pcm-stdin]");
        return 0;
    }
    const bool stdinAudio = argc == 4 && std::string(argv[3]) == "--pcm-stdin";
    if (argc != 3 && !stdinAudio) return 2;
    const char* language = argv[2];
    if (whisper_lang_id(language) < 0) return fail("model-unavailable");
    auto params = whisper_context_default_params();
    params.use_gpu = false;
    std::unique_ptr<whisper_context, decltype(&whisper_free)> model(loadModel(path, params), whisper_free);
    if (!model) return fail("model-unavailable");

    Recording recording;
    Microphone microphone;
    if (!stdinAudio && !microphone.start(recording)) return fail("microphone-unavailable");
    emit("state", "listening");
    std::atomic<bool> abort{false};
    if (stdinAudio) readSamples(recording);
    else listen(recording, microphone, model.get(), language, abort);
    if (!recording.read().spokenUntil) return fail("empty-input");
    emit("state", "transcribing");
    const auto result = recognize(model.get(), language, recording.snapshot(), abort);
    if (!result.decoded) return fail("recognition-failed");
    emit("final", result.text);
    return 0;
}
} // namespace

#ifdef _WIN32
int wmain(int argc, wchar_t** argv) {
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
    if (argc < 2 || argc > 4) return 2;
    std::array<std::string, 4> arguments;
    std::array<const char*, 4> pointers{};
    for (int index = 1; index < argc; ++index) {
        const auto bytes = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, argv[index], -1, nullptr, 0, nullptr, nullptr);
        if (!bytes) return 2;
        auto& converted = arguments[index];
        converted.resize(bytes);
        if (!WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, argv[index], -1, converted.data(), bytes, nullptr, nullptr)) return 2;
        converted.pop_back();
        pointers[index] = converted.c_str();
    }
    return run(argc, pointers.data(), argv[1]);
}
#else
int main(int argc, char** argv) {
    return run(argc, argv, argc > 1 ? argv[1] : nullptr);
}
#endif
