import SwiftUI
import WidgetKit

struct LifeOSWidgetEntry: TimelineEntry {
    let date: Date
}

struct LifeOSWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> LifeOSWidgetEntry {
        LifeOSWidgetEntry(date: Date())
    }

    func getSnapshot(in context: Context, completion: @escaping (LifeOSWidgetEntry) -> Void) {
        completion(LifeOSWidgetEntry(date: Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LifeOSWidgetEntry>) -> Void) {
        let now = Date()
        let next = Calendar.current.date(byAdding: .minute, value: 30, to: now) ?? now.addingTimeInterval(1800)
        completion(Timeline(entries: [LifeOSWidgetEntry(date: now)], policy: .after(next)))
    }
}

private struct QuickActionButton: View {
    let title: String
    let icon: String
    let tintHex: String
    let bgHex: String
    let url: URL
    let compact: Bool

    var body: some View {
        Link(destination: url) {
            if compact {
                VStack(spacing: 3) {
                    Image(systemName: icon)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Color(hex: tintHex))
                    Text(title)
                        .font(.system(size: 9.5, weight: .semibold))
                        .foregroundStyle(Color(hex: "1F2E27"))
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
                .background(Color(hex: bgHex), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                        .stroke(Color(hex: tintHex).opacity(0.18), lineWidth: 0.75)
                )
            } else {
                HStack(spacing: 8) {
                    Image(systemName: icon)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(Color(hex: tintHex))
                        .frame(width: 24, height: 24)
                        .background(Color(hex: tintHex).opacity(0.14), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                    Text(title)
                        .font(.system(size: 12.5, weight: .semibold))
                        .foregroundStyle(Color(hex: "13201A"))
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right")
                        .font(.system(size: 9.5, weight: .bold))
                        .foregroundStyle(Color(hex: "8A958F"))
                }
                .padding(.horizontal, 9)
                .padding(.vertical, 7)
                .frame(maxWidth: .infinity)
                .background(Color(hex: bgHex), in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 11, style: .continuous)
                        .stroke(Color(hex: tintHex).opacity(0.16), lineWidth: 0.75)
                )
            }
        }
    }
}

struct CompanionHomeWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LifeOSWidgetEntry

    private let expenseURL = URL(string: "lifeos://quick?action=expense")!
    private let timeURL = URL(string: "lifeos://quick?action=time")!
    private let notesURL = URL(string: "lifeos://quick?action=notes")!
    private let companionURL = URL(string: "lifeos://companion")!

    private var dateLabel: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "zh_CN")
        f.dateFormat = "M月d日 E"
        return f.string(from: entry.date)
    }

    var body: some View {
        switch family {
        case .systemMedium:
            HStack(spacing: 12) {
                Link(destination: companionURL) {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack(spacing: 5) {
                            Text("LifeOS")
                                .font(.system(size: 13, weight: .bold, design: .rounded))
                                .foregroundStyle(Color(hex: "096149"))
                            Text(dateLabel)
                                .font(.system(size: 10.5, weight: .medium))
                                .foregroundStyle(Color(hex: "6A7770"))
                                .lineLimit(1)
                        }
                        Spacer(minLength: 0)
                        Image("desktop-pet-scene")
                            .resizable()
                            .scaledToFit()
                            .frame(maxWidth: .infinity, maxHeight: 98)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }

                VStack(spacing: 7) {
                    QuickActionButton(
                        title: "记账",
                        icon: "yensign.circle.fill",
                        tintHex: "B57A16",
                        bgHex: "FFFBF0",
                        url: expenseURL,
                        compact: false
                    )
                    QuickActionButton(
                        title: "记录时间",
                        icon: "calendar.badge.plus",
                        tintHex: "096149",
                        bgHex: "F3FAF6",
                        url: timeURL,
                        compact: false
                    )
                    QuickActionButton(
                        title: "知识库书写",
                        icon: "square.and.pencil",
                        tintHex: "4B5EB8",
                        bgHex: "F5F7FF",
                        url: notesURL,
                        compact: false
                    )
                }
                .frame(width: 138)
            }
            .padding(12)
            .containerBackground(for: .widget) {
                LinearGradient(
                    colors: [Color(hex: "FAF8F0"), Color(hex: "F1EFE2")],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            }

        case .accessoryRectangular:
            HStack(spacing: 8) {
                Image("desktop-pet-scene")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 48, height: 32)
                VStack(alignment: .leading, spacing: 2) {
                    Text("LifeOS")
                        .font(.system(size: 13, weight: .bold, design: .rounded))
                    Text("点击陪伴专注")
                        .font(.system(size: 11))
                        .foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
            .containerBackground(.clear, for: .widget)
            .widgetURL(companionURL)

        default:
            VStack(spacing: 6) {
                HStack {
                    Text("LifeOS")
                        .font(.system(size: 12, weight: .bold, design: .rounded))
                        .foregroundStyle(Color(hex: "096149"))
                    Spacer()
                    Text(dateLabel)
                        .font(.system(size: 9.5, weight: .medium))
                        .foregroundStyle(Color(hex: "6A7770"))
                        .lineLimit(1)
                }
                Link(destination: companionURL) {
                    Image("desktop-pet-scene")
                        .resizable()
                        .scaledToFit()
                        .frame(maxWidth: .infinity, maxHeight: 68)
                }
                HStack(spacing: 5) {
                    QuickActionButton(
                        title: "记账",
                        icon: "yensign.circle.fill",
                        tintHex: "B57A16",
                        bgHex: "FFFBF0",
                        url: expenseURL,
                        compact: true
                    )
                    QuickActionButton(
                        title: "时间",
                        icon: "calendar.badge.plus",
                        tintHex: "096149",
                        bgHex: "F3FAF6",
                        url: timeURL,
                        compact: true
                    )
                    QuickActionButton(
                        title: "笔记",
                        icon: "square.and.pencil",
                        tintHex: "4B5EB8",
                        bgHex: "F5F7FF",
                        url: notesURL,
                        compact: true
                    )
                }
            }
            .padding(10)
            .containerBackground(for: .widget) {
                LinearGradient(
                    colors: [Color(hex: "FAF8F0"), Color(hex: "F1EFE2")],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            }
        }
    }
}

struct CompanionHomeWidget: Widget {
    let kind = "LifeOSHomeWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: LifeOSWidgetProvider()) { entry in
            CompanionHomeWidgetView(entry: entry)
        }
        .configurationDisplayName("LifeOS 桌宠快捷")
        .description("桌宠常驻主屏幕，一键直达记账、记录时间和知识库书写。")
        .supportedFamilies([.systemMedium, .systemSmall, .accessoryRectangular])
    }
}

@main
struct CompanionWidgetBundle: WidgetBundle {
    var body: some Widget {
        CompanionHomeWidget()
        if #available(iOS 17.0, *) {
            CompanionLiveActivity()
        }
    }
}
