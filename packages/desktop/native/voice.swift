import Foundation
import Speech
import AVFoundation
import Accelerate

let outputLock = NSLock()
func emit(_ type: String, _ value: String = "") {
    guard let data = try? JSONSerialization.data(withJSONObject: ["type": type, "value": value]),
          let text = String(data: data, encoding: .utf8) else { return }
    outputLock.lock()
    print(text)
    fflush(stdout)
    outputLock.unlock()
}

let locale = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "en-US"
let engine = AVAudioEngine()
var request: SFSpeechAudioBufferRecognitionRequest?
var task: SFSpeechRecognitionTask?
var finished = false
var lastMeterTime: TimeInterval = 0

func stop(_ message: String? = nil) {
    guard !finished else { return }
    finished = true
    if engine.isRunning { engine.stop(); engine.inputNode.removeTap(onBus: 0) }
    request?.endAudio()
    task?.cancel()
    if let message = message { emit("error", message) } else { emit("end") }
    exit(message == nil ? 0 : 1)
}

func begin() {
    let requested = Locale(identifier: locale)
    let language = requested.languageCode
    let candidates = [requested, Locale.current] + SFSpeechRecognizer.supportedLocales().sorted { $0.identifier < $1.identifier }
    guard let recognizer = candidates
        .filter({ $0.languageCode == language })
        .compactMap({ SFSpeechRecognizer(locale: $0) })
        .first(where: { $0.isAvailable && $0.supportsOnDeviceRecognition }) else {
        stop("On-device speech recognition is unavailable for this language. Try the system language or enable Dictation in macOS settings."); return
    }
    let capture = SFSpeechAudioBufferRecognitionRequest()
    capture.shouldReportPartialResults = true
    capture.requiresOnDeviceRecognition = true
    request = capture
    task = recognizer.recognitionTask(with: capture) { result, error in
        if let result = result {
            emit("result", result.bestTranscription.formattedString)
            if result.isFinal { stop(); return }
        }
        if let error = error { stop("Speech recognition stopped: \(error.localizedDescription)") }
    }
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    guard format.sampleRate > 0 && format.channelCount > 0 else { stop("No microphone is available."); return }
    input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
        capture.append(buffer)
        let now = Date.timeIntervalSinceReferenceDate
        guard now - lastMeterTime >= 0.1, let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
        lastMeterTime = now
        var rms: Float = 0
        vDSP_rmsqv(samples, 1, &rms, vDSP_Length(buffer.frameLength))
        let db = 20 * log10(max(rms, 0.00001))
        let level = max(0, min(1, (db + 55) / 45))
        DispatchQueue.global(qos: .utility).async { emit("level", String(level)) }
    }
    engine.prepare()
    do { try engine.start(); emit("ready") }
    catch { stop("Could not start the microphone: \(error.localizedDescription)") }
}

SFSpeechRecognizer.requestAuthorization { status in
    guard status == .authorized else { stop("Allow Speech Recognition for NYX in macOS Privacy & Security settings."); return }
    AVCaptureDevice.requestAccess(for: .audio) { allowed in
        guard allowed else { stop("Allow Microphone access for NYX in macOS Privacy & Security settings."); return }
        DispatchQueue.main.async { begin() }
    }
}
DispatchQueue.global(qos: .utility).async {
    _ = readLine()
    DispatchQueue.main.async { stop() }
}
RunLoop.main.run()
