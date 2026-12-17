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

let nonTextRoles: Set<String> = [
    kAXWindowRole as String,
    kAXButtonRole as String,
    kAXScrollBarRole as String,
    kAXSliderRole as String,
    kAXSplitterRole as String,
    kAXToolbarRole as String,
    kAXTabGroupRole as String,
    kAXMenuBarRole as String,
    kAXMenuRole as String,
    kAXMenuItemRole as String,
    kAXPopUpButtonRole as String,
    kAXCheckBoxRole as String,
    kAXRadioButtonRole as String,
]

func enableEnhancedUIForFrontmostApp() {
    guard let pid = NSWorkspace.shared.frontmostApplication?.processIdentifier else { return }
    let appEl = AXUIElementCreateApplication(pid)
    AXUIElementSetMessagingTimeout(appEl, 0.4)
    AXUIElementSetAttributeValue(appEl, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
}

func readViaAccessibility() -> (status: String, text: String?, blockCopyFallback: Bool) {
    guard AXIsProcessTrusted() else { return ("permission-required", nil, true) }
    enableEnhancedUIForFrontmostApp()

    let system = AXUIElementCreateSystemWide()
    AXUIElementSetMessagingTimeout(system, 0.8)
    var value: CFTypeRef?
    guard AXUIElementCopyAttributeValue(system, kAXFocusedUIElementAttribute as CFString, &value) == .success,
          let focused = value, CFGetTypeID(focused) == AXUIElementGetTypeID() else {
        return ("no-selection", nil, false)
    }
    let element = focused as! AXUIElement
    AXUIElementSetMessagingTimeout(element, 0.8)

    var subroleVal: CFTypeRef?
    AXUIElementCopyAttributeValue(element, kAXSubroleAttribute as CFString, &subroleVal)
    if subroleVal as? String == kAXSecureTextFieldSubrole {
        return ("protected-field", nil, true)
    }

    var roleVal: CFTypeRef?
    AXUIElementCopyAttributeValue(element, kAXRoleAttribute as CFString, &roleVal)
    let roleStr = roleVal as? String ?? ""
    if nonTextRoles.contains(roleStr) {
        return ("no-selection", nil, true)
    }

    // 1. Direct AXSelectedText
    var textValue: CFTypeRef?
    if AXUIElementCopyAttributeValue(element, kAXSelectedTextAttribute as CFString, &textValue) == .success,
       let raw = textValue as? String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty {
            return ("ok", trimmed, false)
        }
    }

    // 2. Fallback: AXSelectedTextRange + AXStringForRange (Safari / WebKit / TextView)
    var rangeValue: CFTypeRef?
    if AXUIElementCopyAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, &rangeValue) == .success,
       let rangeRef = rangeValue {
        var rangedString: CFTypeRef?
        if AXUIElementCopyParameterizedAttributeValue(
            element,
            kAXStringForRangeParameterizedAttribute as CFString,
            rangeRef,
            &rangedString
        ) == .success,
           let raw = rangedString as? String {
            let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty {
                return ("ok", trimmed, false)
            }
        }
    }

    return ("no-selection", nil, false)
}

// Snapshot pasteboard items, trigger Cmd+C to read selection from Chromium/Electron/PDF apps,
// and immediately restore the user's original clipboard untouched.
func readViaSilentCopy() -> String? {
    let pb = NSPasteboard.general
    let savedItems: [[(NSPasteboard.PasteboardType, Data)]] = (pb.pasteboardItems ?? []).map { item in
        item.types.compactMap { type in
            guard let data = item.data(forType: type) else { return nil }
            return (type, data)
        }
    }
    let beforeCount = pb.changeCount

    guard let source = CGEventSource(stateID: .hidSystemState),
          let keyDown = CGEvent(keyboardEventSource: source, virtualKey: 8, keyDown: true),
          let keyUp = CGEvent(keyboardEventSource: source, virtualKey: 8, keyDown: false) else {
        return nil
    }
    keyDown.flags = .maskCommand
    keyUp.flags = .maskCommand
    keyDown.post(tap: .cghidEventTap)
    keyUp.post(tap: .cghidEventTap)

    var copied: String? = nil
    for _ in 0..<8 {
        usleep(18_000) // 18ms * 8 = up to 144ms
        if pb.changeCount != beforeCount {
            if let str = pb.string(forType: .string) {
                let trimmed = str.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty {
                    copied = trimmed
                }
            }
            break
        }
    }

    if pb.changeCount != beforeCount {
        // Restore user's original clipboard immediately so Cmd+C leaves zero trace.
        pb.clearContents()
        if !savedItems.isEmpty {
            let restored: [NSPasteboardItem] = savedItems.map { pairs in
                let item = NSPasteboardItem()
                for (type, data) in pairs {
                    item.setData(data, forType: type)
                }
                return item
            }
            pb.writeObjects(restored)
        }
    }

    return copied
}

func readSelectedText(allowCopyFallback: Bool) -> [String: Any] {
    let ax = readViaAccessibility()
    if ax.status == "permission-required" || ax.status == "protected-field" {
        return ["status": ax.status]
    }
    if ax.status == "ok", let text = ax.text {
        guard text.utf16.count <= 12000 else { return ["status": "too-long"] }
        return ["status": "ok", "text": text]
    }
    if allowCopyFallback && !ax.blockCopyFallback {
        if let copied = readViaSilentCopy() {
            guard copied.utf16.count <= 12000 else { return ["status": "too-long"] }
            return ["status": "ok", "text": copied]
        }
    }
    return ["status": "no-selection"]
}

func isMeaningfulSelection(_ text: String) -> Bool {
    if text.count < 2 || text.utf16.count > 2500 { return false }
    return text.unicodeScalars.contains { CharacterSet.letters.contains($0) }
}

let args = CommandLine.arguments
// A status-only check. Do not touch the clipboard or request Accessibility access.
if args.contains("--meeting") {
    let front = NSWorkspace.shared.frontmostApplication
    let known = ["us.zoom.xos", "com.microsoft.teams2", "com.microsoft.teams", "com.tencent.meeting", "com.cisco.webexmeetingsapp", "com.apple.FaceTime"]
    let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String:Any]] ?? []
    let full = windows.contains { entry in
        guard let pid = entry[kCGWindowOwnerPID as String] as? Int32, pid == front?.processIdentifier,
              let bounds = entry[kCGWindowBounds as String] as? [String:CGFloat],
              let width = bounds["Width"], let height = bounds["Height"] else { return false }
        return NSScreen.screens.contains { abs($0.frame.width - width) < 3 && abs($0.frame.height - height) < 3 }
    }
    print(known.contains(front?.bundleIdentifier ?? "") || full ? "yes" : "no")
    exit(0)
}
if !args.contains("--watch") {
    emitJSON(readSelectedText(allowCopyFallback: true))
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

let downMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown]) { event in
    if !event.modifierFlags.intersection([.command, .control, .option]).isEmpty {
        mouseDownPoint = nil
        return
    }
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

    if !event.modifierFlags.intersection([.command, .control, .option]).isEmpty {
        return
    }
    guard dragged || event.clickCount >= 2 else { return }

    pendingWork?.cancel()
    let work = DispatchWorkItem {
        if let frontId = NSWorkspace.shared.frontmostApplication?.bundleIdentifier,
           selfBundleIds.contains(frontId) {
            return
        }
        let result = readSelectedText(allowCopyFallback: true)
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
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.10, execute: work)
}

emitJSON(["event": "ready"])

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
