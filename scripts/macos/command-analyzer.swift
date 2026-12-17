import AVFoundation
import Foundation
import Speech

// Consume one bounded, in-memory Mandarin phrase. No asset requests, files or
// network fallback. The streaming recognizer continues to own live captions.
@available(macOS 26.0, *)
@objc(SVCommandAnalyzer)
final class CommandAnalyzer: NSObject {
    @objc static func check(_ complete: @escaping (Bool) -> Void) {
        Task {
            let ready = await SpeechTranscriber.installedLocales.contains { $0.identifier == "zh_CN" || $0.identifier == "zh-CN" }
            await MainActor.run { complete(ready && SpeechTranscriber.isAvailable) }
        }
    }

    private var task: Task<Void, Never>?
    @objc func cancel() { task?.cancel() }

    @objc func analyze(_ samples: Data, rate: Double, complete: @escaping (String, Double) -> Void) {
        cancel()
        task = Task.detached(priority: .userInitiated) {
            let result = try? await Self.transcribe(samples, rate)
            if !Task.isCancelled {
                await MainActor.run { complete(result?.0 ?? "", result?.1 ?? 0) }
            }
        }
    }

    static func transcribe(_ samples: Data, _ rate: Double) async throws -> (String, Double)? {
        let count = AVAudioFrameCount(samples.count / MemoryLayout<Float>.stride)
        guard count > 0, rate >= 8000,
              let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1),
              let raw = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: count),
              let ptr = raw.floatChannelData?[0] else { return nil }
        raw.frameLength = count
        samples.copyBytes(to: UnsafeMutableRawBufferPointer(start: ptr, count: samples.count))
        let model = SpeechTranscriber(locale: Locale(identifier: "zh_CN"), transcriptionOptions: [],
            reportingOptions: [.fastResults], attributeOptions: [.transcriptionConfidence])
        guard let target = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [model]),
              let converter = AVAudioConverter(from: format, to: target),
              let pcm = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: AVAudioFrameCount(ceil(Double(count)*target.sampleRate/rate))+128) else { return nil }
        converter.primeMethod = .none
        var fed = false
        let status = converter.convert(to: pcm, error: nil) { _, flag in
            if fed {
                flag.pointee = .endOfStream
                return nil
            }
            fed = true
            flag.pointee = .haveData
            return raw
        }
        guard status != .error, pcm.frameLength > 0 else { return nil }
        try Task.checkCancellation()
        let analyzer = SpeechAnalyzer(modules: [model])
        let (stream, input) = AsyncStream.makeStream(of: AnalyzerInput.self)
        input.yield(AnalyzerInput(buffer: pcm))
        input.finish()
        try await analyzer.start(inputSequence: stream)
        try await analyzer.finalizeAndFinishThroughEndOfInput()
        var words = ""
        var confidences = [Double]()
        for try await result in model.results where result.isFinal {
            words += String(result.text.characters)
            for run in result.text.runs {
                if let c = run.transcriptionConfidence { confidences.append(Double(c)) }
            }
        }
        return (words.trimmingCharacters(in: .whitespacesAndNewlines), confidences.reduce(0,+) / Double(max(1,confidences.count)))
    }
}
