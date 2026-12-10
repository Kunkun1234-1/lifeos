#if DEBUG
import SwiftUI
import os.log

/// `-companionRender <dir>`: renders the Live Activity presentations to PNGs
/// so they can be reviewed without a device Dynamic Island.
enum CompanionRenderDebug {
    private static let log = OSLog(
        subsystem: "com.kunkun1234.lifeos", category: "CompanionRender")

    static var requestedDirectory: String? {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-companionRender"), i + 1 < args.count else {
            return nil
        }
        return args[i + 1]
    }

    @MainActor
    static func renderIfRequested() {
        guard let dir = requestedDirectory else { return }
        guard #available(iOS 17.0, *) else {
            os_log("companionRender needs iOS 17", log: log, type: .error)
            return
        }
        try? FileManager.default.createDirectory(
            atPath: dir, withIntermediateDirectories: true)
        let now = Date()
        let running = CompanionPresentation(
            phase: "work", status: "running",
            endsAt: now.addingTimeInterval(18 * 60 + 42),
            remainingSeconds: 0, totalSeconds: 25 * 60,
            round: 1, accentHex: "#7c6cf0", isStale: false)
        let finished = CompanionPresentation(
            phase: "work", status: "finished", endsAt: now,
            remainingSeconds: 0, totalSeconds: 25 * 60,
            round: 2, accentHex: "#7c6cf0", isStale: false)
        let paused = CompanionPresentation(
            phase: "rest", status: "paused", endsAt: nil,
            remainingSeconds: 3 * 60 + 12, totalSeconds: 5 * 60,
            round: 1, accentHex: "#7c6cf0", isStale: false)

        render(CompanionLockScreenView(p: running)
                .frame(width: 361).background(Color(hex: "F3E6CC")),
               name: "lockscreen-running.png", dir: dir)
        render(CompanionLockScreenView(p: finished)
                .frame(width: 361).background(Color(hex: "F3E6CC")),
               name: "lockscreen-finished.png", dir: dir)
        render(CompanionIslandExpandedView(p: paused)
                .frame(width: 320).padding(10)
                .background(Color.black).preferredColorScheme(.dark),
               name: "island-expanded.png", dir: dir)
        render(HStack(spacing: 8) {
            CompanionHeadView(size: 24)
            CompanionCountdownText(
                p: running,
                font: .system(size: 13, weight: .semibold, design: .rounded)
                    .monospacedDigit())
                .foregroundStyle(Color(hex: "7c6cf0"))
                .frame(width: 44, alignment: .trailing)
        }.padding(4).background(Color.black).preferredColorScheme(.dark),
               name: "island-compact.png", dir: dir)
        os_log("companionRender wrote PNGs to %{public}@", log: log, type: .info, dir)
    }

    @available(iOS 16.0, *)
    @MainActor
    private static func render<V: View>(_ view: V, name: String, dir: String) {
        let renderer = ImageRenderer(content: view)
        renderer.scale = 3
        guard let img = renderer.uiImage,
              let data = img.pngData() else { return }
        let url = URL(fileURLWithPath: dir).appendingPathComponent(name)
        try? data.write(to: url)
    }
}
#endif
