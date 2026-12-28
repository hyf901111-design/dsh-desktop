import CoreAudio
import Foundation

func get<T>(
  _ obj: AudioObjectID, _ key: AudioObjectPropertySelector, _ blank: T,
  _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
) -> T {
  var query = AudioObjectPropertyAddress(
    mSelector: key, mScope: scope, mElement: kAudioObjectPropertyElementMain)
  var n = UInt32(MemoryLayout<T>.size)
  var result = blank
  let e = withUnsafeMutablePointer(to: &result) {
    AudioObjectGetPropertyData(obj, &query, 0, nil, &n, $0)
  }
  return e == 0 ? result : blank
}
let sys = AudioObjectID(kAudioObjectSystemObject)
var query = AudioObjectPropertyAddress(
  mSelector: kAudioHardwarePropertyDevices, mScope: kAudioObjectPropertyScopeGlobal,
  mElement: kAudioObjectPropertyElementMain)
var bytes: UInt32 = 0
_ = AudioObjectGetPropertyDataSize(sys, &query, 0, nil, &bytes)
var items = [AudioObjectID](repeating: 0, count: Int(bytes) / 4)
_ = AudioObjectGetPropertyData(sys, &query, 0, nil, &bytes, &items)
let input = get(sys, kAudioHardwarePropertyDefaultInputDevice, UInt32(0))
let output = get(sys, kAudioHardwarePropertyDefaultOutputDevice, UInt32(0))
for item in items {
  let name = get(item, kAudioObjectPropertyName, "" as CFString) as String
  let trans = get(item, kAudioDevicePropertyTransportType, UInt32(0))
  let virt = trans == kAudioDeviceTransportTypeVirtual
  let active = get(item, kAudioDevicePropertyDeviceIsRunningSomewhere, UInt32(0))
  let rate = get(item, kAudioDevicePropertyNominalSampleRate, Float64(0))
  let buffers = get(item, kAudioDevicePropertyBufferFrameSize, UInt32(0))
  let kind = virt ? "Virtual" : trans == kAudioDeviceTransportTypeBuiltIn ? "Built-in" : "Other"
  let desc = virt ? name : kind
  let di = (input == item ? "default-in" : "")
  let dout = (output == item ? "default-out" : "")
  print(item, desc, di, dout, "active", active, Int(rate), buffers)
}
