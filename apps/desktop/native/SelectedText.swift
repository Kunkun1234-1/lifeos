import AppKit
import ApplicationServices

func finish(_ payload: [String: Any]) -> Never {
    if let data = try? JSONSerialization.data(withJSONObject: payload), let json = String(data: data, encoding: .utf8) { print(json) }
    exit(0)
}
guard AXIsProcessTrusted() else { finish(["status": "permission-required"]) }
let system = AXUIElementCreateSystemWide()
AXUIElementSetMessagingTimeout(system, 1.5)
var value: CFTypeRef?
guard AXUIElementCopyAttributeValue(system, kAXFocusedUIElementAttribute as CFString, &value) == .success,
      let focused = value, CFGetTypeID(focused) == AXUIElementGetTypeID() else { finish(["status": "no-selection"]) }
let element = focused as! AXUIElement
AXUIElementSetMessagingTimeout(element, 1.5)
var roleValue: CFTypeRef?
AXUIElementCopyAttributeValue(element, kAXSubroleAttribute as CFString, &roleValue)
if roleValue as? String == kAXSecureTextFieldSubrole { finish(["status": "protected-field"]) }
var textValue: CFTypeRef?
guard AXUIElementCopyAttributeValue(element, kAXSelectedTextAttribute as CFString, &textValue) == .success,
      let text = textValue as? String, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { finish(["status": "no-selection"]) }
guard text.utf16.count <= 12000 else { finish(["status": "too-long"]) }
finish(["status": "ok", "text": text])
