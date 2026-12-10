import SwiftUI
import WidgetKit
import ActivityKit

@available(iOS 17.0, *)
private func presentation(
    from s: CompanionAttributes.ContentState,
    isStale: Bool
) -> CompanionPresentation {
    CompanionPresentation(
        phase: s.phase, status: s.status, endsAt: s.endsAt,
        remainingSeconds: s.remainingSeconds, totalSeconds: s.totalSeconds,
        round: s.round, accentHex: s.accentHex, isStale: isStale)
}

@available(iOS 17.0, *)
struct CompanionLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: CompanionAttributes.self) { context in
            CompanionLockScreenView(
                p: presentation(from: context.state, isStale: context.isStale))
                .activityBackgroundTint(Color(hex: "F3E6CC"))
                .activitySystemActionForegroundColor(Color(white: 0.17))
                .widgetURL(URL(string: "lifeos://companion"))
        } dynamicIsland: { context in
            let p = presentation(from: context.state, isStale: context.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.center) {
                    CompanionIslandExpandedView(p: p)
                }
            } compactLeading: {
                CompanionHeadView(size: 24)
            } compactTrailing: {
                CompanionCountdownText(
                    p: p,
                    font: .system(size: 13, weight: .semibold, design: .rounded)
                        .monospacedDigit())
                    .foregroundStyle(p.accent)
                    .frame(width: 44, alignment: .trailing)
            } minimal: {
                CompanionHeadView(size: 20)
            }
            .widgetURL(URL(string: "lifeos://companion"))
        }
    }
}
