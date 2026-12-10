import AppKit
import ApplicationServices
import Foundation

func emitJSON(_ payload: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: payload),
       let json = String(data: data, encoding: .utf8) {
        print(json)
        fflush(stdout)
    }
}

func readSelectedText() -> [String: Any] {
    guard AXIsProcessTrusted() else { return ["status": "permission-required"] }
    let system = AXUIElementCreateSystemWide()
    AXUIElementSetMessagingTimeout(system, 1.2)
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(system, kAXFocusedUIElementAttribute as CFString, &value) == .success,
          let focused = value, CFGetTypeID(focused) == AXUIElementGetTypeID() else {
        return ["status": "no-selection"]
    }
    let element = focused as! AXUIElement
    AXUIElementSetMessagingTimeout(element, 1.2)
    var roleValue: CFTypeRef?
    AXUIElementCopyAttributeValue(element, kAXSubroleAttribute as CFString, &roleValue)
    if roleValue as? String == kAXSecureTextFieldSubrole {
        return ["status": "protected-field"]
    }
    var textValue: CFTypeRef?
    guard AXUIElementCopyAttributeValue(element, kAXSelectedTextAttribute as CFString, &textValue) == .success,
          let raw = textValue as? String else {
        return ["status": "no-selection"]
    }
    let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return ["status": "no-selection"] }
    guard text.utf16.count <= 12000 else { return ["status": "too-long"] }
    return ["status": "ok", "text": text]
}

func isMeaningfulSelection(_ text: String) -> Bool {
    if text.count < 2 || text.utf16.count > 2500 { return false }
    // Require at least one letter (Latin/CJK/etc.) so pure numbers/symbols don't pop a bubble.
    return text.unicodeScalars.contains { CharacterSet.letters.contains($0) }
}

let args = CommandLine.arguments
if !args.contains("--watch") {
    emitJSON(readSelectedText())
    exit(0)
}

// Watch mode: zero-polling global mouse drag / double-click selection observer.
guard AXIsProcessTrusted() else {
    emitJSON(["event": "permission-required"])
    exit(0)
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)

var mouseDownPoint: NSPoint? = nil
var lastEmittedText: String = ""
var lastEmittedAt: TimeInterval = 0
var pendingWork: DispatchWorkItem? = nil

let selfBundleIds: Set<String> = [
    "com.kunkun1234.lifeos.desktop",
    "com.github.Electron",
]

let downMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown]) { _ in
    mouseDownPoint = NSEvent.mouseLocation
    pendingWork?.cancel()
    pendingWork = nil
}

let upMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseUp]) { event in
    let upPoint = NSEvent.mouseLocation
    let dragged: Bool
    if let down = mouseDownPoint {
        dragged = hypot(upPoint.x - down.x, upPoint.y - down.y) > 10.0
    } else {
        dragged = false
    }
    mouseDownPoint = nil

    // Trigger only on real text drag-selection or double/triple-click word/line selection.
    guard dragged || event.clickCount >= 2 else { return }

    pendingWork?.cancel()
    let work = DispatchWorkItem {
        if let frontId = NSWorkspace.shared.frontmostApplication?.bundleIdentifier,
           selfBundleIds.contains(frontId) {
            return
        }
        let result = readSelectedText()
        guard result["status"] as? String == "ok",
              let text = result["text"] as? String,
              isMeaningfulSelection(text) else {
            return
        }
        let now = Date().timeIntervalSince1970
        if text == lastEmittedText && (now - lastEmittedAt) < 2.5 {
            return
        }
        lastEmittedText = text
        lastEmittedAt = now
        emitJSON(["event": "selection", "text": text])
    }
    pendingWork = work
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.14, execute: work)
}

emitJSON(["event": "ready"])

// Exit cleanly if parent Electron process closes stdin.
DispatchQueue.global(qos: .background).async {
    while true {
        var byte: UInt8 = 0
        let count = read(STDIN_FILENO, &byte, 1)
        if count <= 0 {
            DispatchQueue.main.async {
                if let m = downMonitor { NSEvent.removeMonitor(m) }
                if let m = upMonitor { NSEvent.removeMonitor(m) }
                exit(0)
            }
            break
        }
    }
}

app.run()
