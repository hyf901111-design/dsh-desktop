import Foundation
import Vision

// Decode only a bounded, orientation-normalized thumbnail over stdin.
// Vision uses a bottom-left origin. Return the editor's top-left coordinates.
if CommandLine.arguments.dropFirst() == ["--version"] {
    print("1")
    exit(0)
}
let bytes = FileHandle.standardInput.readDataToEndOfFile()
guard !bytes.isEmpty && bytes.count <= 12 * 1024 * 1024 else { exit(1) }
let handler = VNImageRequestHandler(data: bytes)
let people = VNDetectHumanRectanglesRequest()
people.upperBodyOnly = false
let faces = VNDetectFaceRectanglesRequest()
let objects = VNGenerateObjectnessBasedSaliencyImageRequest()
let attention = VNGenerateAttentionBasedSaliencyImageRequest()
do {
    try handler.perform([people, faces, objects, attention])
} catch {
    exit(1)
}
struct Subject: Encodable {
    let type: String
    let x, y, width, height: CGFloat
    let confidence: Float
}
var boxes = [Subject]()
func collect(_ results: [VNDetectedObjectObservation]?, _ type: String) {
    for observation in (results ?? []).prefix(16) {
        let r = observation.boundingBox
        boxes.append(Subject(type: type, x: r.minX, y: 1 - r.maxY,
                             width: r.width, height: r.height, confidence: observation.confidence))
    }
}
collect(people.results, "person")
collect(faces.results, "face")
collect(objects.results?.first?.salientObjects, "object")
collect(attention.results?.first?.salientObjects, "attention")
FileHandle.standardOutput.write(try JSONEncoder().encode(boxes))
