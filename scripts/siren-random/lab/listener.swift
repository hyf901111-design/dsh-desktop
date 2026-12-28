import CoreAudio
import Foundation
import Security

func property(
  _ item: AudioObjectID, _ name: AudioObjectPropertySelector,
  _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal
) -> [UInt32] {
  var p = AudioObjectPropertyAddress(
    mSelector: name, mScope: scope, mElement: kAudioObjectPropertyElementMain)
  var bytes: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(item, &p, 0, nil, &bytes) == noErr, bytes > 0, bytes % 4 == 0
  else { return [] }
  var words = [UInt32](repeating: 0, count: Int(bytes / 4))
  guard AudioObjectGetPropertyData(item, &p, 0, nil, &bytes, &words) == noErr else { return [] }
  return Array(words.prefix(Int(bytes / 4)))
}

// Verify a running code object. A process name alone is insufficient. Only
// export the public version of the matching app, never process lists or paths.
func signedBuild(_ pid: UInt32, _ identity: String) -> String? {
  guard pid > 0 else { return nil }
  let flags = SecCSFlags(rawValue: 0)
  var guest: SecCode?
  var requirement: SecRequirement?
  let match = [kSecGuestAttributePid as String: NSNumber(value: pid)] as CFDictionary
  guard SecCodeCopyGuestWithAttributes(nil, match, flags, &guest) == errSecSuccess,
    let code = guest,
    SecRequirementCreateWithString(identity as CFString, flags, &requirement) == errSecSuccess,
    let claim = requirement,
    SecCodeCheckValidity(code, flags, claim) == errSecSuccess
  else { return nil }
  var disk: SecStaticCode?
  var info: CFDictionary?
  guard SecCodeCopyStaticCode(code, flags, &disk) == errSecSuccess, let disk,
    SecCodeCopySigningInformation(disk, SecCSFlags(rawValue: kSecCSSigningInformation), &info)
      == errSecSuccess,
    let data = (info as? [String: Any])?[kSecCodeInfoPList as String] as? [String: Any],
    let build = data["CFBundleVersion"] as? String,
    let version = data["CFBundleShortVersionString"] as? String,
    [version, build].allSatisfy({
      $0.range(of: "^[a-zA-Z0-9._-]{1,50}$", options: .regularExpression) != nil
    })
  else { return nil }
  return version + "-" + build
}

func fail(_ reason: String) -> Never {
  print(reason)
  exit(1)
}

let args = CommandLine.arguments
guard args.count == 3, let expected = UInt32(args[2]), expected != 0 else {
  fail("invalid arguments")
}
let who: String
switch args[1] {
case "sky":
  who =
    "anchor apple generic and identifier \"com.openai.sky.dive\" and certificate leaf[subject.OU] = \"2DC432GLL2\""
case "siren":
  who = "anchor apple generic and identifier \"com.evanarts.sherlock\""
default:
  fail("unknown product")
}
let sys = AudioObjectID(kAudioObjectSystemObject)
guard property(sys, kAudioHardwarePropertyDefaultInputDevice) == [expected],
  let output = property(sys, kAudioHardwarePropertyDefaultOutputDevice).first, output != 0,
  output != expected,
  property(expected, kAudioDevicePropertyTransportType) == [kAudioDeviceTransportTypeVirtual]
else {
  fail("input must be the designated virtual device")
}
if #available(macOS 14.2, *) {
  let processes = property(sys, kAudioHardwarePropertyProcessObjectList)
  let listeners = processes.filter {
    property($0, kAudioProcessPropertyIsRunningInput) == [1]
      && property($0, kAudioProcessPropertyDevices, kAudioObjectPropertyScopeInput).contains(
        expected)
  }
  guard !listeners.isEmpty else { fail("no listener") }
  let pids = Set(listeners.compactMap { property($0, kAudioProcessPropertyPID).first })
  guard pids.count == 1, let pid = pids.first,
    listeners.allSatisfy({ property($0, kAudioProcessPropertyPID) == [pid] })
  else { fail("multiple listeners") }
  guard let build = signedBuild(pid, who) else { fail("unexpected listener") }
  print("ready", args[1], expected, build)
} else {
  fail("Core Audio process verification unavailable")
}
