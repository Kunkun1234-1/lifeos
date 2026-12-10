import SwiftUI
import AppIntents
import WidgetKit

/// Plain value the views render from — decoupled from ActivityKit so the app
/// itself can render the same views for -companionRender (DEBUG).
struct CompanionPresentation {
    var phase: String
    var status: String
    var endsAt: Date?
    var remainingSeconds: Int
    var totalSeconds: Int
    var round: Int
    var accentHex: String
    var isStale: Bool

    var accent: Color { Color(hex: accentHex) }
    var poseImageName: String { phase == "work" ? "companion-work" : "companion-rest" }
    var isRunning: Bool { status == "running" && (endsAt ?? .distantPast) > Date() }
    var isFinished: Bool { status == "finished" || isStale }

    var statusTitle: String {
        switch status {
        case "paused":   return "已暂停"
        case "finished": return phase == "work" ? "专注结束" : "休息结束"
        default:         return phase == "work" ? "专注中" : "休息中"
        }
    }

    var roundTitle: String { "第 \(max(round, 1)) 轮" }

    var countdownInterval: ClosedRange<Date>? {
        guard let ends = endsAt, ends > Date() else { return nil }
        return Date()...ends
    }

    var progressInterval: ClosedRange<Date>? {
        guard let ends = endsAt, ends > Date() else { return nil }
        let start = ends.addingTimeInterval(-TimeInterval(totalSeconds))
        return start...ends
    }

    var pausedText: String {
        let total = max(0, remainingSeconds)
        return String(format: "%02d:%02d", total / 60, total % 60)
    }
}

extension Color {
    init(hex: String) {
        var h = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if h.hasPrefix("#") { h.removeFirst() }
        var v: UInt64 = 0
        Scanner(string: h).scanHexInt64(&v)
        let r, g, b: Double
        if h.count == 6 {
            r = Double((v >> 16) & 0xFF) / 255
            g = Double((v >> 8) & 0xFF) / 255
            b = Double(v & 0xFF) / 255
        } else {
            r = 0.49; g = 0.42; b = 0.94
        }
        self.init(red: r, green: g, blue: b)
    }
}

@available(iOS 17.0, *)
struct CompanionHeadView: View {
    var size: CGFloat
    var body: some View {
        Image("companion-head")
            .resizable()
            .scaledToFill()
            .frame(width: size, height: size)
            .clipShape(Circle())
    }
}

@available(iOS 17.0, *)
struct CompanionPoseView: View {
    var p: CompanionPresentation
    var height: CGFloat
    var body: some View {
        Image(p.poseImageName)
            .resizable()
            .scaledToFit()
            .frame(height: height)
    }
}

/// Countdown digits: live while running, static while paused, 00:00 finished.
@available(iOS 17.0, *)
struct CompanionCountdownText: View {
    var p: CompanionPresentation
    var font: Font = .system(size: 34, weight: .bold, design: .rounded).monospacedDigit()

    var body: some View {
        Group {
            if p.isFinished {
                Text("00:00").font(font)
            } else if p.isRunning, let range = p.countdownInterval {
                Text(timerInterval: range, countsDown: true)
                    .font(font)
                    .multilineTextAlignment(.center)
            } else {
                Text(p.pausedText).font(font)
            }
        }
        .lineLimit(1)
        .minimumScaleFactor(0.55)
        .fixedSize(horizontal: false, vertical: true)
    }
}

@available(iOS 17.0, *)
struct CompanionProgressBar: View {
    var p: CompanionPresentation
    var body: some View {
        if p.isRunning, let range = p.progressInterval {
            ProgressView(timerInterval: range)
                .labelsHidden()
                .tint(p.accent)
        } else if p.isFinished {
            ProgressView(value: 1).labelsHidden().tint(p.accent)
        } else {
            let total = max(1, p.totalSeconds)
            ProgressView(value: 1 - Double(p.remainingSeconds) / Double(total))
                .labelsHidden()
                .tint(p.accent)
        }
    }
}

@available(iOS 17.0, *)
struct CompanionToggleButton: View {
    var p: CompanionPresentation
    var body: some View {
        Button(intent: ToggleCompanionIntent()) {
            Image(systemName: p.isRunning ? "pause.fill" : "play.fill")
                .font(.system(size: 14, weight: .semibold))
                .frame(width: 34, height: 34)
        }
        .buttonStyle(.bordered)
        .tint(p.accent)
    }
}

@available(iOS 17.0, *)
struct CompanionResetButton: View {
    var p: CompanionPresentation
    var body: some View {
        Button(intent: ResetCompanionIntent()) {
            Image(systemName: "arrow.counterclockwise")
                .font(.system(size: 14, weight: .semibold))
                .frame(width: 34, height: 34)
        }
        .buttonStyle(.bordered)
        .tint(.secondary)
    }
}

// MARK: - Lock screen / banner presentation (cream-wood board)

@available(iOS 17.0, *)
struct CompanionLockScreenView: View {
    var p: CompanionPresentation

    var body: some View {
        HStack(spacing: 12) {
            CompanionPoseView(p: p, height: 84)

            VStack(alignment: .leading, spacing: 4) {
                Text(p.isFinished ? "点开继续" : p.statusTitle)
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(.secondary)
                CompanionCountdownText(p: p)
                    .foregroundStyle(Color(white: 0.17))
                CompanionProgressBar(p: p)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            VStack(alignment: .trailing, spacing: 8) {
                Text(p.roundTitle)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(.secondary)
                HStack(spacing: 8) {
                    CompanionToggleButton(p: p)
                    CompanionResetButton(p: p)
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
    }
}

// MARK: - Dynamic Island expanded presentation

@available(iOS 17.0, *)
struct CompanionIslandExpandedView: View {
    var p: CompanionPresentation

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                CompanionPoseView(p: p, height: 44)
                VStack(alignment: .leading, spacing: 2) {
                    Text(p.statusTitle)
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(Color(white: 0.65))
                    CompanionCountdownText(
                        p: p,
                        font: .system(size: 28, weight: .bold, design: .rounded).monospacedDigit())
                        .foregroundStyle(Color(white: 0.92))
                }
                Spacer(minLength: 4)
                Text(p.roundTitle)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(Color(white: 0.65))
            }
            CompanionProgressBar(p: p)
            HStack(spacing: 10) {
                CompanionToggleButton(p: p)
                CompanionResetButton(p: p)
                if p.isFinished {
                    Button(intent: SwitchCompanionPhaseIntent()) {
                        Text(p.phase == "work" ? "切到休息" : "切到工作")
                            .font(.system(size: 12, weight: .semibold))
                    }
                    .buttonStyle(.bordered)
                    .tint(p.accent)
                }
                Spacer()
            }
        }
    }
}
